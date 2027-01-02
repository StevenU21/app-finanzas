import { AccountService } from './accountService';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type CreateVariableIncomeDto,
  type IsoTimestampString,
  type LedgerData,
  type VariableIncomeItem,
} from './dtos';
import { CurrencyCode } from './enums';
import { isIncomeCategory } from './incomeCategories';
import { MoneyService } from './money';
import { createDomainId, fail, ok, type DomainResult } from './result';

export const IncomeService = {
  addVariableIncome(
    ledger: LedgerData,
    dto: CreateVariableIncomeDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const trimmedDetail = dto.detail.trim();
    if (!trimmedDetail) {
      return fail('Ingresa un detalle para el ingreso.');
    }
    if (!isIncomeCategory(dto.category)) {
      return fail('Selecciona una categoría válida.');
    }
    const parsedAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
    const quantizedAmount = parsedAmount ? MoneyService.quantize(parsedAmount) : null;
    if (!quantizedAmount || quantizedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const accRes = AccountService.resolveActiveAccount(ledger, dto.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const account = accRes.value;
    const effectiveRate = AccountService.getEffectiveRate(account, globalExchangeRate);
    const amountNio = MoneyService.toBaseNio(quantizedAmount, account.currency, effectiveRate);
    if (MoneyService.parseDecimal(amountNio).lessThanOrEqualTo(0)) {
      return fail('El monto es demasiado pequeño para registrar.');
    }
    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;

    const newItem: VariableIncomeItem = {
      id: createDomainId('vinc'),
      accountId: account.id,
      accountAmount: MoneyService.toNativeDecimalString(quantizedAmount),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      variableIncomes: [...ledger.variableIncomes, newItem],
      updatedAt: nowIso,
    });
  },

  deleteVariableIncome(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = ledger.variableIncomes.find((item) => item.id === id);
    if (!target) {
      return fail('No se encontró el ingreso seleccionado.');
    }

    const candidateLedger: LedgerData = {
      ...ledger,
      variableIncomes: ledger.variableIncomes.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };

    const nextBalance = AccountService.getAccountBalanceNative(candidateLedger, target.accountId);
    if (nextBalance && nextBalance.isNegative()) {
      const account = AccountService.getAccountById(ledger, target.accountId);
      const name = account?.name ?? 'la cuenta';
      const currency = account?.currency ?? CurrencyCode.NIO;
      return fail(
        `No puedes eliminar este ingreso: "${name}" quedaría con saldo negativo (${MoneyService.formatNative(nextBalance, currency)}).`,
      );
    }

    return ok(candidateLedger);
  },

  restoreVariableIncome(
    ledger: LedgerData,
    item: VariableIncomeItem,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    if (ledger.variableIncomes.some((v) => v.id === item.id)) {
      return fail('Este ingreso ya existe.');
    }
    const accRes = AccountService.resolveActiveAccount(ledger, item.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    return ok({
      ...ledger,
      variableIncomes: [...ledger.variableIncomes, { ...item, updatedAt: nowIso }],
      updatedAt: nowIso,
    });
  },
};
