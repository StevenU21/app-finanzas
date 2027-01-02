import Decimal from 'decimal.js';
import type { CreateTransferDto } from '../ledger/commands';
import type { LedgerData, TransferItem } from '../ledger/entities';
import { LedgerBalanceEngine } from '../ledger/ledgerBalanceEngine';
import { ExchangeRateService } from '../money/exchangeRate';
import { MoneyService } from '../money/money';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../shared/dateUtils';
import { CurrencyCode } from '../shared/enums';
import { createDomainId, fail, ok, type DomainResult } from '../shared/result';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD, type IsoTimestampString } from '../shared/types';
import { AccountService } from './accountService';

const ZERO = new Decimal(0);

export interface AddTransferResult {
  readonly ledger: LedgerData;
  readonly transfer: TransferItem;
  readonly fromAccountName: string;
  readonly toAccountName: string;
  readonly fromCurrency: CurrencyCode;
  readonly toCurrency: CurrencyCode;
}

/**
 * Inter-account transfer engine (same-currency and cross-currency) with non-overdraft guarantees (SRP).
 */
export const TransferService = {
  addTransfer(
    ledger: LedgerData,
    dto: CreateTransferDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<AddTransferResult> {
    const fromRes = AccountService.resolveActiveAccount(ledger, dto.fromAccountId);
    if (!fromRes.ok) {
      return fromRes;
    }
    const toRes = AccountService.resolveActiveAccount(ledger, dto.toAccountId);
    if (!toRes.ok) {
      return toRes;
    }
    const fromAcc = fromRes.value;
    const toAcc = toRes.value;

    if (fromAcc.id === toAcc.id) {
      return fail('Elige una cuenta destino diferente a la de origen.');
    }

    const parsedAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
    const quantizedFrom = parsedAmount ? MoneyService.quantize(parsedAmount) : ZERO;
    if (!parsedAmount || quantizedFrom.lessThanOrEqualTo(0)) {
      return fail('Ingresa un monto mayor que cero para trasladar.');
    }

    const available = MoneyService.quantize(
      LedgerBalanceEngine.getAccountBalanceNative(ledger, fromAcc.id) ?? ZERO,
    );
    if (quantizedFrom.greaterThan(available)) {
      return fail(
        `Fondos insuficientes en "${fromAcc.name}". Disponible: ${MoneyService.formatNative(available, fromAcc.currency)}.`,
      );
    }

    const isCrossCurrency = fromAcc.currency !== toAcc.currency;
    let exchangeRateUsed: string | undefined;
    let toAmountDec = quantizedFrom;

    if (isCrossCurrency) {
      const overrideTrimmed = dto.exchangeRateOverride?.trim() ?? '';
      let rateStr: string;
      if (overrideTrimmed !== '') {
        const overrideRes = ExchangeRateService.parseOptionalPositiveRate(overrideTrimmed);
        if (!overrideRes.ok || !overrideRes.value) {
          return fail('Ingresa una tasa de cambio válida mayor que cero.');
        }
        rateStr = overrideRes.value;
      } else {
        rateStr = ExchangeRateService.resolveTransferRate(fromAcc, toAcc, globalExchangeRate);
      }
      exchangeRateUsed = rateStr;
      toAmountDec = MoneyService.quantize(
        ExchangeRateService.convertAmount(
          quantizedFrom,
          fromAcc.currency,
          toAcc.currency,
          MoneyService.parseDecimal(rateStr),
        ),
      );
      if (toAmountDec.lessThanOrEqualTo(0)) {
        return fail('El monto convertido es demasiado pequeño para acreditar en la cuenta destino.');
      }
    }

    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;
    const trimmedNote = dto.note?.trim() ?? '';

    const transfer: TransferItem = {
      id: createDomainId('trf'),
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      fromAmountNative: MoneyService.toNativeDecimalString(quantizedFrom),
      toAmountNative: MoneyService.toNativeDecimalString(toAmountDec),
      ...(exchangeRateUsed !== undefined ? { exchangeRateUsed } : {}),
      ...(trimmedNote ? { note: trimmedNote } : {}),
      occurredAt,
      createdAt: nowIso,
    };

    return ok({
      ledger: {
        ...ledger,
        transfers: [...ledger.transfers, transfer],
        updatedAt: nowIso,
      },
      transfer,
      fromAccountName: fromAcc.name,
      toAccountName: toAcc.name,
      fromCurrency: fromAcc.currency,
      toCurrency: toAcc.currency,
    });
  },

  deleteTransfer(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = ledger.transfers.find((tr) => tr.id === id);
    if (!target) {
      return fail('No se encontró el traslado seleccionado.');
    }

    const candidateLedger: LedgerData = {
      ...ledger,
      transfers: ledger.transfers.filter((tr) => tr.id !== id),
      updatedAt: nowIso,
    };

    const destBalance = LedgerBalanceEngine.getAccountBalanceNative(candidateLedger, target.toAccountId);
    if (destBalance && destBalance.isNegative()) {
      const destAcc = AccountService.getAccountById(ledger, target.toAccountId);
      const destName = destAcc?.name ?? 'destino';
      const destCurrency = destAcc?.currency ?? CurrencyCode.NIO;
      return fail(
        `No puedes eliminar este traslado: "${destName}" quedaría con saldo negativo (${MoneyService.formatNative(destBalance, destCurrency)}).`,
      );
    }

    return ok(candidateLedger);
  },

  restoreTransfer(
    ledger: LedgerData,
    transfer: TransferItem,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    if (ledger.transfers.some((tr) => tr.id === transfer.id)) {
      return fail('Este traslado ya existe.');
    }
    const fromRes = AccountService.resolveActiveAccount(ledger, transfer.fromAccountId);
    if (!fromRes.ok) {
      return fromRes;
    }
    const toRes = AccountService.resolveActiveAccount(ledger, transfer.toAccountId);
    if (!toRes.ok) {
      return toRes;
    }
    const required = MoneyService.quantize(MoneyService.toNonNegativeDecimal(transfer.fromAmountNative));
    const available = MoneyService.quantize(
      LedgerBalanceEngine.getAccountBalanceNative(ledger, transfer.fromAccountId) ?? ZERO,
    );
    if (required.greaterThan(available)) {
      return fail(
        `No se puede restaurar el traslado: fondos insuficientes en "${fromRes.value.name}".`,
      );
    }
    return ok({
      ...ledger,
      transfers: [...ledger.transfers, transfer],
      updatedAt: nowIso,
    });
  },
};
