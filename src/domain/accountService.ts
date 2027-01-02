import Decimal from 'decimal.js';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type AccountBalanceSummary,
  type AccountCurrencyTotals,
  type AccountItem,
  type CreateAccountDto,
  type CreateTransferDto,
  type IsoTimestampString,
  type LedgerData,
  type TransferItem,
  type UpdateAccountDto,
} from './dtos';
import { AccountType, CurrencyCode } from './enums';
import { MoneyService } from './money';
import { createDomainId, fail, ok, type DomainResult } from './result';

const ZERO = new Decimal(0);
const VALID_ACCOUNT_TYPES = new Set<string>(Object.values(AccountType));

export interface ArchiveOrDeleteAccountResult {
  readonly ledger: LedgerData;
  readonly deleted: boolean;
  readonly accountName: string;
}

export interface AddTransferResult {
  readonly ledger: LedgerData;
  readonly transfer: TransferItem;
  readonly fromAccountName: string;
  readonly toAccountName: string;
  readonly fromCurrency: CurrencyCode;
  readonly toCurrency: CurrencyCode;
}

function parseOptionalPositiveRate(raw: string | undefined): DomainResult<string | undefined> {
  const trimmed = raw?.trim() ?? '';
  if (trimmed === '') {
    return ok(undefined);
  }
  const parsed = MoneyService.tryParseNonNegative(trimmed);
  if (!parsed || parsed.lessThanOrEqualTo(0)) {
    return fail('La tasa de cambio del banco debe ser mayor que cero.');
  }
  return ok(MoneyService.formatTrimmedDecimal(parsed));
}

export function isAccountType(val: unknown): val is AccountType {
  return typeof val === 'string' && VALID_ACCOUNT_TYPES.has(val);
}

export const AccountService = {
  getEffectiveRateString(
    account: AccountItem,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): string {
    if (account.exchangeRateNioPerUsd) {
      const parsed = MoneyService.tryParseNonNegative(account.exchangeRateNioPerUsd);
      if (parsed && parsed.greaterThan(0)) {
        return MoneyService.formatTrimmedDecimal(parsed);
      }
    }
    const globalParsed = MoneyService.tryParseNonNegative(globalExchangeRate);
    if (globalParsed && globalParsed.greaterThan(0)) {
      return MoneyService.formatTrimmedDecimal(globalParsed);
    }
    return DEFAULT_EXCHANGE_RATE_NIO_PER_USD;
  },

  getEffectiveRate(
    account: AccountItem,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): Decimal {
    return MoneyService.parseDecimal(this.getEffectiveRateString(account, globalExchangeRate));
  },

  getActiveAccounts(ledger: Pick<LedgerData, 'accounts'>): readonly AccountItem[] {
    return ledger.accounts.filter((acc) => !acc.isArchived);
  },

  getArchivedAccounts(ledger: Pick<LedgerData, 'accounts'>): readonly AccountItem[] {
    return ledger.accounts.filter((acc) => Boolean(acc.isArchived));
  },

  getAccountById(ledger: Pick<LedgerData, 'accounts'>, accountId: string): AccountItem | null {
    return ledger.accounts.find((acc) => acc.id === accountId) ?? null;
  },

  getDefaultActiveAccount(ledger: Pick<LedgerData, 'accounts'>): AccountItem | null {
    return this.getActiveAccounts(ledger)[0] ?? null;
  },

  resolveActiveAccount(
    ledger: Pick<LedgerData, 'accounts'>,
    requestedId?: string,
  ): DomainResult<AccountItem> {
    if (requestedId) {
      const found = ledger.accounts.find((acc) => acc.id === requestedId);
      if (!found) {
        return fail('La cuenta seleccionada no existe.');
      }
      if (found.isArchived) {
        return fail(`La cuenta "${found.name}" está archivada. Reactívala en Configuración para usarla.`);
      }
      return ok(found);
    }
    const fallback = this.getDefaultActiveAccount(ledger);
    if (!fallback) {
      return fail('No tienes cuentas activas. Crea una cuenta primero.');
    }
    return ok(fallback);
  },

  resolveTransferRate(
    fromAcc: AccountItem,
    toAcc: AccountItem,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): string {
    const usdAcc = fromAcc.currency === CurrencyCode.USD ? fromAcc : toAcc;
    if (usdAcc.exchangeRateNioPerUsd) {
      return this.getEffectiveRateString(usdAcc, globalExchangeRate);
    }
    const otherAcc = usdAcc.id === fromAcc.id ? toAcc : fromAcc;
    if (otherAcc.exchangeRateNioPerUsd) {
      return this.getEffectiveRateString(otherAcc, globalExchangeRate);
    }
    return this.getEffectiveRateString(usdAcc, globalExchangeRate);
  },

  convertTransferAmount(
    amountNative: Decimal,
    fromCurrency: CurrencyCode,
    toCurrency: CurrencyCode,
    rateNioPerUsd: Decimal,
  ): Decimal {
    if (fromCurrency === toCurrency) {
      return amountNative;
    }
    const safeRate = rateNioPerUsd.greaterThan(0) ? rateNioPerUsd : new Decimal(1);
    if (fromCurrency === CurrencyCode.USD && toCurrency === CurrencyCode.NIO) {
      return amountNative.times(safeRate);
    }
    return amountNative.div(safeRate);
  },

  calculateAccountBalances(
    ledger: LedgerData,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): readonly AccountBalanceSummary[] {
    const accMap = new Map<string, { balance: Decimal; hasTransactions: boolean }>();
    for (const acc of ledger.accounts) {
      accMap.set(acc.id, {
        balance: MoneyService.quantize(MoneyService.toNonNegativeDecimal(acc.initialBalanceNative)),
        hasTransactions: false,
      });
    }

    for (const inc of ledger.variableIncomes) {
      const entry = accMap.get(inc.accountId);
      if (entry) {
        entry.balance = entry.balance.plus(MoneyService.quantize(MoneyService.toNonNegativeDecimal(inc.accountAmount)));
        entry.hasTransactions = true;
      }
    }

    for (const exp of ledger.dailyExpenses) {
      const entry = accMap.get(exp.accountId);
      if (entry) {
        entry.balance = entry.balance.minus(MoneyService.quantize(MoneyService.toNonNegativeDecimal(exp.accountAmount)));
        entry.hasTransactions = true;
      }
    }

    for (const goal of ledger.goals) {
      for (const contrib of goal.contributions) {
        const entry = accMap.get(contrib.accountId);
        if (entry) {
          entry.balance = entry.balance.minus(
            MoneyService.quantize(MoneyService.toNonNegativeDecimal(contrib.accountAmount)),
          );
          entry.hasTransactions = true;
        }
      }
    }

    for (const tr of ledger.transfers) {
      const fromEntry = accMap.get(tr.fromAccountId);
      if (fromEntry) {
        fromEntry.balance = fromEntry.balance.minus(
          MoneyService.quantize(MoneyService.toNonNegativeDecimal(tr.fromAmountNative)),
        );
        fromEntry.hasTransactions = true;
      }
      const toEntry = accMap.get(tr.toAccountId);
      if (toEntry) {
        toEntry.balance = toEntry.balance.plus(
          MoneyService.quantize(MoneyService.toNonNegativeDecimal(tr.toAmountNative)),
        );
        toEntry.hasTransactions = true;
      }
    }

    return ledger.accounts.map((account) => {
      const entry = accMap.get(account.id) ?? { balance: ZERO, hasTransactions: false };
      const quantizedBalance = MoneyService.quantize(entry.balance);
      const effectiveRateStr = this.getEffectiveRateString(account, globalExchangeRate);
      const effectiveRate = MoneyService.parseDecimal(effectiveRateStr);
      const balanceNio = MoneyService.toBaseNioString(
        account.currency === CurrencyCode.NIO ? quantizedBalance : quantizedBalance.times(effectiveRate),
      );
      return {
        account,
        balanceNative: MoneyService.toNativeDecimalString(quantizedBalance),
        balanceNio,
        effectiveRate: effectiveRateStr,
        hasTransactions: entry.hasTransactions,
      };
    });
  },

  getAccountBalanceNative(ledger: LedgerData, accountId: string): Decimal | null {
    const summary = this.calculateAccountBalances(ledger).find((s) => s.account.id === accountId);
    return summary ? MoneyService.parseDecimal(summary.balanceNative) : null;
  },

  summarizeBalancesByCurrency(balances: readonly AccountBalanceSummary[]): AccountCurrencyTotals {
    let hasNio = false;
    let hasUsd = false;
    let totalNioNative = ZERO;
    let totalUsdNative = ZERO;

    for (const entry of balances) {
      const bal = MoneyService.parseDecimal(entry.balanceNative);
      if (entry.account.currency === CurrencyCode.USD) {
        hasUsd = true;
        totalUsdNative = totalUsdNative.plus(bal);
      } else {
        hasNio = true;
        totalNioNative = totalNioNative.plus(bal);
      }
    }

    return {
      hasNio,
      hasUsd,
      totalNioNative: MoneyService.toNativeDecimalString(totalNioNative),
      totalUsdNative: MoneyService.toNativeDecimalString(totalUsdNative),
    };
  },

  addAccount(
    ledger: LedgerData,
    dto: CreateAccountDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para la cuenta.');
    }
    if (!isAccountType(dto.type)) {
      return fail('Selecciona un tipo de cuenta válido.');
    }
    if (dto.currency !== CurrencyCode.NIO && dto.currency !== CurrencyCode.USD) {
      return fail('Selecciona una moneda válida.');
    }

    const duplicate = this.getActiveAccounts(ledger).some(
      (acc) => acc.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      return fail(`Ya existe una cuenta activa llamada "${trimmedName}".`);
    }

    const rawInitial = dto.initialBalanceDisplay.trim();
    const parsedInitial = rawInitial === '' ? ZERO : MoneyService.tryParseNonNegative(rawInitial);
    if (!parsedInitial) {
      return fail('El saldo inicial debe ser un número mayor o igual a cero.');
    }
    const initialDec = MoneyService.quantize(parsedInitial);

    const rateResult = parseOptionalPositiveRate(dto.exchangeRateNioPerUsd);
    if (!rateResult.ok) {
      return rateResult;
    }

    const newAccount: AccountItem = {
      id: createDomainId('acc'),
      name: trimmedName,
      type: dto.type,
      currency: dto.currency,
      initialBalanceNative: MoneyService.toNativeDecimalString(initialDec),
      ...(rateResult.value !== undefined ? { exchangeRateNioPerUsd: rateResult.value } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      accounts: [...ledger.accounts, newAccount],
      updatedAt: nowIso,
    });
  },

  updateAccount(
    ledger: LedgerData,
    dto: UpdateAccountDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const existing = this.getAccountById(ledger, dto.id);
    if (!existing) {
      return fail('No se encontró la cuenta seleccionada.');
    }
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para la cuenta.');
    }
    if (!isAccountType(dto.type)) {
      return fail('Selecciona un tipo de cuenta válido.');
    }

    const duplicate = this.getActiveAccounts(ledger).some(
      (acc) => acc.id !== dto.id && acc.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      return fail(`Ya existe otra cuenta activa llamada "${trimmedName}".`);
    }

    const rawInitial = dto.initialBalanceDisplay.trim();
    const parsedInitial = rawInitial === '' ? ZERO : MoneyService.tryParseNonNegative(rawInitial);
    if (!parsedInitial) {
      return fail('El saldo inicial debe ser un número mayor o igual a cero.');
    }
    const initialDec = MoneyService.quantize(parsedInitial);

    const rateResult = parseOptionalPositiveRate(dto.exchangeRateNioPerUsd);
    if (!rateResult.ok) {
      return rateResult;
    }

    const updatedAccount: AccountItem = {
      ...existing,
      name: trimmedName,
      type: dto.type,
      initialBalanceNative: MoneyService.toNativeDecimalString(initialDec),
      exchangeRateNioPerUsd: rateResult.value,
      updatedAt: nowIso,
    };
    if (rateResult.value === undefined) {
      delete (updatedAccount as { exchangeRateNioPerUsd?: string }).exchangeRateNioPerUsd;
    }

    const candidateLedger: LedgerData = {
      ...ledger,
      accounts: ledger.accounts.map((acc) => (acc.id === dto.id ? updatedAccount : acc)),
      updatedAt: nowIso,
    };

    const nextBalance = this.getAccountBalanceNative(candidateLedger, dto.id);
    if (nextBalance && nextBalance.isNegative()) {
      return fail(
        `No puedes reducir el saldo inicial: "${trimmedName}" quedaría en ${MoneyService.formatNative(nextBalance, existing.currency)}.`,
      );
    }

    return ok(candidateLedger);
  },

  archiveOrDeleteAccount(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<ArchiveOrDeleteAccountResult> {
    const target = this.getAccountById(ledger, id);
    if (!target) {
      return fail('No se encontró la cuenta seleccionada.');
    }

    const active = this.getActiveAccounts(ledger);
    if (!target.isArchived && active.length <= 1) {
      return fail('Debes mantener al menos una cuenta activa.');
    }

    const summary = this.calculateAccountBalances(ledger).find((s) => s.account.id === id);
    const balanceDec = summary ? MoneyService.parseDecimal(summary.balanceNative) : ZERO;
    if (!balanceDec.isZero()) {
      return fail(
        `Traslada el saldo de "${target.name}" (${MoneyService.formatNative(balanceDec, target.currency)}) antes de archivarla o eliminarla.`,
      );
    }

    const hasHistory = summary?.hasTransactions ?? false;
    if (!hasHistory) {
      return ok({
        ledger: {
          ...ledger,
          accounts: ledger.accounts.filter((acc) => acc.id !== id),
          updatedAt: nowIso,
        },
        deleted: true,
        accountName: target.name,
      });
    }

    return ok({
      ledger: {
        ...ledger,
        accounts: ledger.accounts.map((acc) =>
          acc.id === id ? { ...acc, isArchived: true, updatedAt: nowIso } : acc,
        ),
        updatedAt: nowIso,
      },
      deleted: false,
      accountName: target.name,
    });
  },

  unarchiveAccount(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = this.getAccountById(ledger, id);
    if (!target) {
      return fail('No se encontró la cuenta seleccionada.');
    }
    const duplicate = this.getActiveAccounts(ledger).some(
      (acc) => acc.id !== id && acc.name.toLowerCase() === target.name.toLowerCase(),
    );
    if (duplicate) {
      return fail(
        `Ya existe una cuenta activa llamada "${target.name}". Renombra la cuenta activa antes de reactivar esta.`,
      );
    }
    const nextAccount: AccountItem = {
      ...target,
      isArchived: false,
      updatedAt: nowIso,
    };
    return ok({
      ...ledger,
      accounts: ledger.accounts.map((acc) => (acc.id === id ? nextAccount : acc)),
      updatedAt: nowIso,
    });
  },

  addTransfer(
    ledger: LedgerData,
    dto: CreateTransferDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<AddTransferResult> {
    const fromRes = this.resolveActiveAccount(ledger, dto.fromAccountId);
    if (!fromRes.ok) {
      return fromRes;
    }
    const toRes = this.resolveActiveAccount(ledger, dto.toAccountId);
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

    const available = MoneyService.quantize(this.getAccountBalanceNative(ledger, fromAcc.id) ?? ZERO);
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
        const overrideRes = parseOptionalPositiveRate(overrideTrimmed);
        if (!overrideRes.ok || !overrideRes.value) {
          return fail('Ingresa una tasa de cambio válida mayor que cero.');
        }
        rateStr = overrideRes.value;
      } else {
        rateStr = this.resolveTransferRate(fromAcc, toAcc, globalExchangeRate);
      }
      exchangeRateUsed = rateStr;
      toAmountDec = MoneyService.quantize(
        this.convertTransferAmount(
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

    const destBalance = this.getAccountBalanceNative(candidateLedger, target.toAccountId);
    if (destBalance && destBalance.isNegative()) {
      const destAcc = this.getAccountById(ledger, target.toAccountId);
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
    const fromRes = this.resolveActiveAccount(ledger, transfer.fromAccountId);
    if (!fromRes.ok) {
      return fromRes;
    }
    const toRes = this.resolveActiveAccount(ledger, transfer.toAccountId);
    if (!toRes.ok) {
      return toRes;
    }
    const required = MoneyService.quantize(MoneyService.toNonNegativeDecimal(transfer.fromAmountNative));
    const available = MoneyService.quantize(this.getAccountBalanceNative(ledger, transfer.fromAccountId) ?? ZERO);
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
