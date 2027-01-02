import Decimal from 'decimal.js';
import { isAccountType } from '../../domain/accounts/accountService';
import {
  createDefaultAccount,
  type AccountItem,
  type BackupBundle,
  type DailyExpenseItem,
  type GoalContribution,
  type GoalItem,
  type LedgerData,
  type TransferItem,
  type VariableIncomeItem,
} from '../../domain/ledger/entities';
import { LedgerBalanceEngine } from '../../domain/ledger/ledgerBalanceEngine';
import { MoneyService } from '../../domain/money/money';
import { toIsoTimestamp } from '../../domain/shared/dateUtils';
import { CurrencyCode, ExpenseCategory, GoalStatus, IncomeCategory } from '../../domain/shared/enums';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type DecimalAmountString,
  type IsoTimestampString,
} from '../../domain/shared/types';
import { isExpenseCategory } from '../../domain/transactions/categories';
import { isIncomeCategory } from '../../domain/transactions/incomeCategories';
import {
  isRecord,
  isValidCurrency,
  readLegacyOriginFallback,
  sanitizeBackupSettings,
  sanitizeIso,
  sanitizeOptionalPositiveDecimalString,
  type LegacyOriginFallback,
} from './sanitizerPrimitives';

export { sanitizeBackupSettings, sanitizeCommonMeta, sanitizeDevicePreferences } from './sanitizerPrimitives';

const ZERO = new Decimal(0);

function sanitizeAccounts(rawAccounts: unknown, nowIso: IsoTimestampString): AccountItem[] {
  if (!Array.isArray(rawAccounts)) {
    return [createDefaultAccount(nowIso)];
  }
  const seenIds = new Set<string>();
  const sanitized: AccountItem[] = [];

  rawAccounts.forEach((raw, idx) => {
    if (!isRecord(raw)) {
      return;
    }
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) {
      return;
    }
    const id = typeof raw.id === 'string' && raw.id && !seenIds.has(raw.id) ? raw.id : `acc-restored-${idx}`;
    seenIds.add(id);
    const exchangeRateNioPerUsd = sanitizeOptionalPositiveDecimalString(raw.exchangeRateNioPerUsd);
    sanitized.push({
      id,
      name,
      type: isAccountType(raw.type) ? raw.type : createDefaultAccount(nowIso).type,
      currency: isValidCurrency(raw.currency) ? raw.currency : CurrencyCode.NIO,
      initialBalanceNative: MoneyService.toNonNegativeNativeString(
        typeof raw.initialBalanceNative === 'string' || typeof raw.initialBalanceNative === 'number'
          ? raw.initialBalanceNative
          : 0,
      ),
      ...(exchangeRateNioPerUsd !== undefined ? { exchangeRateNioPerUsd } : {}),
      ...(raw.isArchived === true ? { isArchived: true } : {}),
      createdAt: sanitizeIso(raw.createdAt, nowIso),
      updatedAt: sanitizeIso(raw.updatedAt, nowIso),
    });
  });

  if (sanitized.length === 0) {
    return [createDefaultAccount(nowIso)];
  }
  if (!sanitized.some((acc) => !acc.isArchived)) {
    sanitized[0] = { ...sanitized[0]!, isArchived: false };
  }
  return sanitized;
}

function resolveItemAccount(
  rawAccountId: unknown,
  accountsById: Map<string, AccountItem>,
  fallbackAccount: AccountItem,
): AccountItem {
  if (typeof rawAccountId === 'string') {
    const found = accountsById.get(rawAccountId);
    if (found) {
      return found;
    }
  }
  return fallbackAccount;
}

function resolveItemAccountAmount(
  rawAccountAmount: unknown,
  amountNio: string,
  account: AccountItem,
  legacyFallback: LegacyOriginFallback,
  fallbackRate: string,
): DecimalAmountString {
  if (typeof rawAccountAmount === 'string' || typeof rawAccountAmount === 'number') {
    const parsed = MoneyService.tryParseNonNegative(rawAccountAmount);
    if (parsed !== null) {
      return MoneyService.toNativeDecimalString(parsed);
    }
  }
  if (legacyFallback.originalCurrency === account.currency && legacyFallback.originalAmount !== undefined) {
    const orig = MoneyService.tryParseNonNegative(legacyFallback.originalAmount);
    if (orig !== null) {
      return MoneyService.toNativeDecimalString(orig);
    }
  }
  const rateStr = legacyFallback.recordedExchangeRate ?? account.exchangeRateNioPerUsd ?? fallbackRate;
  const converted = MoneyService.fromBaseNio(
    amountNio,
    account.currency,
    MoneyService.parseDecimal(rateStr),
  );
  return MoneyService.toNativeDecimalString(MoneyService.clampNonNegative(converted));
}

function sanitizeTransfers(
  rawTransfers: unknown,
  accountsById: Map<string, AccountItem>,
  nowIso: IsoTimestampString,
): TransferItem[] {
  if (!Array.isArray(rawTransfers)) {
    return [];
  }
  return rawTransfers
    .filter(isRecord)
    .map((t, idx) => {
      const fromAccountId = typeof t.fromAccountId === 'string' ? t.fromAccountId : '';
      const toAccountId = typeof t.toAccountId === 'string' ? t.toAccountId : '';
      if (!accountsById.has(fromAccountId) || !accountsById.has(toAccountId) || fromAccountId === toAccountId) {
        return null;
      }
      const fromAmountNative = MoneyService.toNonNegativeNativeString(
        typeof t.fromAmountNative === 'string' || typeof t.fromAmountNative === 'number' ? t.fromAmountNative : 0,
      );
      const toAmountNative = MoneyService.toNonNegativeNativeString(
        typeof t.toAmountNative === 'string' || typeof t.toAmountNative === 'number' ? t.toAmountNative : 0,
      );
      if (
        MoneyService.parseDecimal(fromAmountNative).lessThanOrEqualTo(0) ||
        MoneyService.parseDecimal(toAmountNative).lessThanOrEqualTo(0)
      ) {
        return null;
      }
      const exchangeRateUsed = sanitizeOptionalPositiveDecimalString(t.exchangeRateUsed);
      const note = typeof t.note === 'string' ? t.note.trim() : '';
      return {
        id: typeof t.id === 'string' && t.id ? t.id : `trf-restored-${idx}`,
        fromAccountId,
        toAccountId,
        fromAmountNative,
        toAmountNative,
        ...(exchangeRateUsed !== undefined ? { exchangeRateUsed } : {}),
        ...(note ? { note } : {}),
        occurredAt: sanitizeIso(t.occurredAt, nowIso),
        createdAt: sanitizeIso(t.createdAt, nowIso),
      } satisfies TransferItem;
    })
    .filter((t): t is TransferItem => t !== null);
}

function sanitizeVariableIncomes(
  rawVarIncomes: unknown,
  accountsById: Map<string, AccountItem>,
  fallbackAccount: AccountItem,
  fallbackRate: string,
  nowIso: IsoTimestampString,
): VariableIncomeItem[] {
  if (!Array.isArray(rawVarIncomes)) {
    return [];
  }
  return rawVarIncomes
    .filter((v): v is Record<string, unknown> => isRecord(v) && typeof v.detail === 'string')
    .map((v, idx) => {
      const account = resolveItemAccount(v.accountId, accountsById, fallbackAccount);
      const amountNio = MoneyService.toNonNegativeNioString(
        typeof v.amountNio === 'string' || typeof v.amountNio === 'number' ? v.amountNio : 0,
      );
      const legacyFallback = readLegacyOriginFallback(v);
      return {
        id: typeof v.id === 'string' && v.id ? v.id : `vinc-restored-${idx}`,
        accountId: account.id,
        accountAmount: resolveItemAccountAmount(v.accountAmount, amountNio, account, legacyFallback, fallbackRate),
        detail: (v.detail as string).trim(),
        amountNio,
        category: isIncomeCategory(v.category) ? v.category : IncomeCategory.OTROS,
        occurredAt: sanitizeIso(v.occurredAt, nowIso),
        createdAt: sanitizeIso(v.createdAt, nowIso),
        updatedAt: sanitizeIso(v.updatedAt, nowIso),
      };
    })
    .filter((v) => v.detail.length > 0);
}

export function sanitizeDailyExpenses(
  rawDaily: unknown,
  accountsById: Map<string, AccountItem>,
  fallbackAccount: AccountItem,
  fallbackRate: string,
  nowIso: IsoTimestampString,
): DailyExpenseItem[] {
  if (!Array.isArray(rawDaily)) {
    return [];
  }
  return rawDaily
    .filter((d): d is Record<string, unknown> => isRecord(d) && typeof d.detail === 'string')
    .map((d, idx) => {
      const account = resolveItemAccount(d.accountId, accountsById, fallbackAccount);
      const amountNio = MoneyService.toNonNegativeNioString(
        typeof d.amountNio === 'string' || typeof d.amountNio === 'number' ? d.amountNio : 0,
      );
      const legacyFallback = readLegacyOriginFallback(d);
      return {
        id: typeof d.id === 'string' && d.id ? d.id : `dexp-restored-${idx}`,
        accountId: account.id,
        accountAmount: resolveItemAccountAmount(d.accountAmount, amountNio, account, legacyFallback, fallbackRate),
        detail: (d.detail as string).trim(),
        amountNio,
        category: isExpenseCategory(d.category) ? d.category : ExpenseCategory.OTROS,
        occurredAt: sanitizeIso(d.occurredAt, nowIso),
        createdAt: sanitizeIso(d.createdAt, nowIso),
        updatedAt: sanitizeIso(d.updatedAt, nowIso),
      };
    })
    .filter((d) => d.detail.length > 0);
}

function resolveGoalNativeField(
  rawNative: unknown,
  legacyOriginal: unknown,
  nioFallback: string,
  currency: CurrencyCode,
  rateDec: Decimal,
): Decimal {
  if (typeof rawNative === 'string' || typeof rawNative === 'number') {
    const parsed = MoneyService.tryParseNonNegative(rawNative);
    if (parsed !== null) {
      return MoneyService.quantize(parsed);
    }
  }
  if (typeof legacyOriginal === 'string' || typeof legacyOriginal === 'number') {
    const parsed = MoneyService.tryParseNonNegative(legacyOriginal);
    if (parsed !== null) {
      return MoneyService.quantize(parsed);
    }
  }
  if (currency === CurrencyCode.NIO) {
    return MoneyService.quantize(MoneyService.toNonNegativeDecimal(nioFallback));
  }
  return MoneyService.quantize(
    MoneyService.clampNonNegative(MoneyService.fromBaseNio(nioFallback, CurrencyCode.USD, rateDec)),
  );
}

export function sanitizeGoals(
  rawGoals: unknown,
  accountsById: Map<string, AccountItem>,
  fallbackAccount: AccountItem,
  fallbackRate: string,
  nowIso: IsoTimestampString,
): GoalItem[] {
  if (!Array.isArray(rawGoals)) {
    return [];
  }
  return rawGoals
    .filter((g): g is Record<string, unknown> => isRecord(g) && typeof g.name === 'string')
    .map((g, idx) => {
      const legacyGoalRate = sanitizeOptionalPositiveDecimalString(g.recordedExchangeRate);
      const currency = isValidCurrency(g.currency)
        ? g.currency
        : isValidCurrency(g.originalCurrency)
          ? g.originalCurrency
          : CurrencyCode.NIO;
      const goalRateStr = legacyGoalRate ?? fallbackRate;
      const goalRateDec = MoneyService.parseDecimal(goalRateStr);

      const rawTargetNio = MoneyService.toNonNegativeNioString(
        typeof g.targetNio === 'string' || typeof g.targetNio === 'number' ? g.targetNio : 0,
      );
      const rawMonthlyNio = MoneyService.toNonNegativeNioString(
        typeof g.monthlyNio === 'string' || typeof g.monthlyNio === 'number' ? g.monthlyNio : 0,
      );
      const rawSavedNio = MoneyService.toNonNegativeNioString(
        typeof g.savedNio === 'string' || typeof g.savedNio === 'number' ? g.savedNio : 0,
      );

      const legacyOrigCurrencyMatches = !isValidCurrency(g.originalCurrency) || g.originalCurrency === currency;
      const targetNativeDec = resolveGoalNativeField(
        g.targetNative,
        legacyOrigCurrencyMatches ? g.originalTarget : undefined,
        rawTargetNio,
        currency,
        goalRateDec,
      );
      const monthlyNativeDec = resolveGoalNativeField(
        g.monthlyNative,
        legacyOrigCurrencyMatches ? g.originalMonthly : undefined,
        rawMonthlyNio,
        currency,
        goalRateDec,
      );

      let contributionsNativeSum = ZERO;
      const contributions: GoalContribution[] = Array.isArray(g.contributions)
        ? g.contributions.filter(isRecord).map((c, cIdx) => {
            const account = resolveItemAccount(c.accountId, accountsById, fallbackAccount);
            const amountNio = MoneyService.toNonNegativeNioString(
              typeof c.amountNio === 'string' || typeof c.amountNio === 'number' ? c.amountNio : 0,
            );
            const legacyFallback = readLegacyOriginFallback(c);
            const trimmedNote = typeof c.note === 'string' ? c.note.trim() : '';
            const contribRateDec = MoneyService.parseDecimal(
              legacyFallback.recordedExchangeRate ?? account.exchangeRateNioPerUsd ?? goalRateStr,
            );
            const goalAmountNativeDec = resolveGoalNativeField(
              c.goalAmountNative,
              legacyFallback.originalCurrency === currency ? legacyFallback.originalAmount : undefined,
              amountNio,
              currency,
              contribRateDec,
            );
            contributionsNativeSum = contributionsNativeSum.plus(goalAmountNativeDec);
            return {
              id: typeof c.id === 'string' && c.id ? c.id : `contrib-${idx}-${cIdx}`,
              accountId: account.id,
              accountAmount: resolveItemAccountAmount(
                c.accountAmount,
                amountNio,
                account,
                legacyFallback,
                fallbackRate,
              ),
              goalAmountNative: MoneyService.toNativeDecimalString(goalAmountNativeDec),
              amountNio,
              ...(trimmedNote ? { note: trimmedNote } : {}),
              createdAt: sanitizeIso(c.createdAt, nowIso),
            };
          })
        : [];

      let initialSavedDec: Decimal;
      if (typeof g.initialSavedNative === 'string' || typeof g.initialSavedNative === 'number') {
        const parsedInit = MoneyService.tryParseNonNegative(g.initialSavedNative);
        initialSavedDec = parsedInit ? MoneyService.quantize(parsedInit) : ZERO;
      } else {
        const declaredSavedNative = resolveGoalNativeField(undefined, undefined, rawSavedNio, currency, goalRateDec);
        initialSavedDec = MoneyService.quantize(Decimal.max(ZERO, declaredSavedNative.minus(contributionsNativeSum)));
      }

      let reconciledInitialSaved = ZERO;
      let reconciledSavedNative = ZERO;
      if (targetNativeDec.greaterThan(0)) {
        const maxInitialAllowed = Decimal.max(ZERO, targetNativeDec.minus(contributionsNativeSum));
        reconciledInitialSaved = MoneyService.quantize(Decimal.min(initialSavedDec, maxInitialAllowed));
        reconciledSavedNative = MoneyService.quantize(
          Decimal.min(targetNativeDec, reconciledInitialSaved.plus(contributionsNativeSum)),
        );
      }

      const status: GoalStatus =
        g.status === GoalStatus.ARCHIVED
          ? GoalStatus.ARCHIVED
          : targetNativeDec.greaterThan(0) && reconciledSavedNative.greaterThanOrEqualTo(targetNativeDec)
            ? GoalStatus.COMPLETED
            : GoalStatus.ACTIVE;

      const targetNio = MoneyService.toBaseNio(targetNativeDec, currency, goalRateDec);
      const monthlyNio = MoneyService.toBaseNio(monthlyNativeDec, currency, goalRateDec);
      const savedNio = MoneyService.toBaseNio(reconciledSavedNative, currency, goalRateDec);

      return {
        id: typeof g.id === 'string' && g.id ? g.id : `goal-restored-${idx}`,
        name: (g.name as string).trim(),
        currency,
        status,
        targetNative: MoneyService.toNativeDecimalString(targetNativeDec),
        monthlyNative: MoneyService.toNativeDecimalString(monthlyNativeDec),
        initialSavedNative: MoneyService.toNativeDecimalString(reconciledInitialSaved),
        targetNio,
        monthlyNio,
        savedNio,
        contributions,
        createdAt: sanitizeIso(g.createdAt, nowIso),
        updatedAt: sanitizeIso(g.updatedAt, nowIso),
      };
    })
    .filter((g) => g.name.length > 0);
}

function resolveFallbackRate(data: Record<string, unknown>, preferredFallbackRate?: string): string {
  const fromPayload = sanitizeOptionalPositiveDecimalString(data.exchangeRateNioPerUsd);
  if (fromPayload !== undefined) {
    return fromPayload;
  }
  const fromPrefs = sanitizeOptionalPositiveDecimalString(preferredFallbackRate);
  if (fromPrefs !== undefined) {
    return fromPrefs;
  }
  return DEFAULT_EXCHANGE_RATE_NIO_PER_USD;
}

export function sanitizeLedgerData(raw: unknown, preferredFallbackRate?: string): LedgerData | null {
  if (!isRecord(raw) || raw.schemaVersion !== 4) {
    return null;
  }

  const nowIso = toIsoTimestamp();
  const accounts = sanitizeAccounts(raw.accounts, nowIso);
  const accountsById = new Map(accounts.map((acc) => [acc.id, acc]));
  const fallbackAccount = accounts.find((acc) => !acc.isArchived) ?? accounts[0]!;
  const fallbackRate = resolveFallbackRate(raw, preferredFallbackRate);

  const transfers = sanitizeTransfers(raw.transfers, accountsById, nowIso);
  const variableIncomes = sanitizeVariableIncomes(
    raw.variableIncomes,
    accountsById,
    fallbackAccount,
    fallbackRate,
    nowIso,
  );
  const dailyExpenses = sanitizeDailyExpenses(
    raw.dailyExpenses,
    accountsById,
    fallbackAccount,
    fallbackRate,
    nowIso,
  );
  const goals = sanitizeGoals(raw.goals, accountsById, fallbackAccount, fallbackRate, nowIso);

  const ledger: LedgerData = {
    schemaVersion: 4,
    accounts,
    transfers,
    variableIncomes,
    dailyExpenses,
    goals,
    updatedAt: sanitizeIso(raw.updatedAt, nowIso),
  };

  // Invariant guard: an archived account with a non-zero balance must never remain hidden
  if (accounts.some((a) => a.isArchived)) {
    const balances = LedgerBalanceEngine.calculateAccountBalances(ledger, fallbackRate);
    const nonZeroArchivedIds = new Set(
      balances
        .filter((b) => b.account.isArchived && !MoneyService.parseDecimal(b.balanceNative).isZero())
        .map((b) => b.account.id),
    );
    if (nonZeroArchivedIds.size > 0) {
      return {
        ...ledger,
        accounts: accounts.map((acc) =>
          nonZeroArchivedIds.has(acc.id) ? { ...acc, isArchived: false } : acc,
        ),
      };
    }
  }

  return ledger;
}

/**
 * Sanitizes either a v2 structured backup payload (`{ ledger, settings }`)
 * or a legacy flat v4 backup payload (`{ schemaVersion: 4, displayCurrency, ... }`),
 * strictly excluding device-local theme preferences.
 */
export function sanitizeV4Backup(raw: unknown): BackupBundle | null {
  if (!isRecord(raw)) {
    return null;
  }

  if ('ledger' in raw) {
    const settings = sanitizeBackupSettings(raw.settings);
    const ledger = sanitizeLedgerData(raw.ledger, settings.exchangeRateNioPerUsd);
    if (!ledger) {
      return null;
    }
    return { ledger, settings };
  }

  const settings = sanitizeBackupSettings(raw);
  const ledger = sanitizeLedgerData(raw, settings.exchangeRateNioPerUsd);
  if (!ledger) {
    return null;
  }
  return { ledger, settings };
}
