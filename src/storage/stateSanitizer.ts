import Decimal from 'decimal.js';
import { AccountService, isAccountType } from '../domain/accountService';
import { isExpenseCategory } from '../domain/categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../domain/dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  createDefaultAccount,
  type AccountItem,
  type BackupBundle,
  type BackupSettings,
  type DailyExpenseItem,
  type DecimalAmountString,
  type DevicePreferences,
  type GoalContribution,
  type GoalItem,
  type IsoTimestampString,
  type LedgerData,
  type TransferItem,
  type VariableIncomeItem,
} from '../domain/dtos';
import { CurrencyCode, ExpenseCategory, GoalStatus, IncomeCategory, ThemeMode } from '../domain/enums';
import { isIncomeCategory } from '../domain/incomeCategories';
import { MoneyService } from '../domain/money';

const ZERO = new Decimal(0);

interface LegacyOriginFallback {
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
}

function isValidCurrency(val: unknown): val is CurrencyCode {
  return val === CurrencyCode.NIO || val === CurrencyCode.USD;
}

function isValidTheme(val: unknown): val is ThemeMode {
  return val === ThemeMode.LIGHT || val === ThemeMode.DARK;
}

function sanitizeIso(val: unknown, fallback: IsoTimestampString): IsoTimestampString {
  return tryParseIsoTimestamp(val) ?? fallback;
}

function sanitizeOptionalPositiveDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed || parsed.lessThanOrEqualTo(0)) {
    return undefined;
  }
  return MoneyService.formatTrimmedDecimal(parsed);
}

function sanitizeOptionalNonNegativeDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed) {
    return undefined;
  }
  return MoneyService.formatTrimmedDecimal(parsed);
}

/**
 * Read-only helper for upgrading legacy v4 records that carried original* metadata before
 * accountAmount/targetNative became the single source of truth. Never re-emitted on output.
 */
function readLegacyOriginFallback(record: Record<string, unknown>): LegacyOriginFallback {
  const originalCurrency = isValidCurrency(record.originalCurrency) ? record.originalCurrency : undefined;
  const originalAmount = sanitizeOptionalNonNegativeDecimalString(record.originalAmount);
  const recordedExchangeRate = sanitizeOptionalPositiveDecimalString(record.recordedExchangeRate);
  return {
    ...(originalCurrency !== undefined ? { originalCurrency } : {}),
    ...(originalAmount !== undefined ? { originalAmount } : {}),
    ...(recordedExchangeRate !== undefined ? { recordedExchangeRate } : {}),
  };
}

function sanitizeAccounts(rawAccounts: unknown, nowIso: IsoTimestampString): AccountItem[] {
  if (!Array.isArray(rawAccounts)) {
    return [createDefaultAccount(nowIso)];
  }
  const seenIds = new Set<string>();
  const sanitized: AccountItem[] = [];

  rawAccounts.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      return;
    }
    const r = raw as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!name) {
      return;
    }
    const id = typeof r.id === 'string' && r.id && !seenIds.has(r.id) ? r.id : `acc-restored-${idx}`;
    seenIds.add(id);
    const exchangeRateNioPerUsd = sanitizeOptionalPositiveDecimalString(r.exchangeRateNioPerUsd);
    sanitized.push({
      id,
      name,
      type: isAccountType(r.type) ? r.type : createDefaultAccount(nowIso).type,
      currency: isValidCurrency(r.currency) ? r.currency : CurrencyCode.NIO,
      initialBalanceNative: MoneyService.toNonNegativeNativeString(
        typeof r.initialBalanceNative === 'string' || typeof r.initialBalanceNative === 'number'
          ? r.initialBalanceNative
          : 0,
      ),
      ...(exchangeRateNioPerUsd !== undefined ? { exchangeRateNioPerUsd } : {}),
      ...(r.isArchived === true ? { isArchived: true } : {}),
      createdAt: sanitizeIso(r.createdAt, nowIso),
      updatedAt: sanitizeIso(r.updatedAt, nowIso),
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
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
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
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && typeof v.detail === 'string'))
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
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && typeof d.detail === 'string'))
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
        // Never silently drop expense records with unknown/legacy categories; preserve under OTROS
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
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object' && typeof g.name === 'string'))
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
        ? g.contributions
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c, cIdx) => {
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

      // Reconcile initialSavedNative and savedNative strictly against targetNative & contributions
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

export function sanitizeCommonMeta(data: Record<string, unknown>, nowIso: IsoTimestampString): DevicePreferences {
  const displayCurrency = isValidCurrency(data.displayCurrency) ? data.displayCurrency : CurrencyCode.NIO;
  const theme = isValidTheme(data.theme) ? data.theme : ThemeMode.LIGHT;
  const parsedRate = MoneyService.parseDecimal(
    typeof data.exchangeRateNioPerUsd === 'string' || typeof data.exchangeRateNioPerUsd === 'number'
      ? data.exchangeRateNioPerUsd
      : DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  );
  const exchangeRateNioPerUsd = parsedRate.greaterThan(0)
    ? MoneyService.formatTrimmedDecimal(parsedRate)
    : DEFAULT_EXCHANGE_RATE_NIO_PER_USD;

  return {
    displayCurrency,
    theme,
    exchangeRateNioPerUsd,
    updatedAt: sanitizeIso(data.updatedAt, nowIso),
  };
}

export function sanitizeBackupSettings(raw: unknown): BackupSettings {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const meta = sanitizeCommonMeta(data, toIsoTimestamp());
  return {
    displayCurrency: meta.displayCurrency,
    exchangeRateNioPerUsd: meta.exchangeRateNioPerUsd,
  };
}

export function sanitizeDevicePreferences(raw: unknown): DevicePreferences | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const data = raw as Record<string, unknown>;
  if (!('theme' in data) && !('displayCurrency' in data) && !('exchangeRateNioPerUsd' in data)) {
    return null;
  }

  return sanitizeCommonMeta(data, toIsoTimestamp());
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const data = raw as Record<string, unknown>;
  if (data.schemaVersion !== 4) {
    return null;
  }

  const nowIso = toIsoTimestamp();
  const accounts = sanitizeAccounts(data.accounts, nowIso);
  const accountsById = new Map(accounts.map((acc) => [acc.id, acc]));
  const fallbackAccount = accounts.find((acc) => !acc.isArchived) ?? accounts[0]!;
  const fallbackRate = resolveFallbackRate(data, preferredFallbackRate);

  const transfers = sanitizeTransfers(data.transfers, accountsById, nowIso);
  const variableIncomes = sanitizeVariableIncomes(
    data.variableIncomes,
    accountsById,
    fallbackAccount,
    fallbackRate,
    nowIso,
  );
  const dailyExpenses = sanitizeDailyExpenses(
    data.dailyExpenses,
    accountsById,
    fallbackAccount,
    fallbackRate,
    nowIso,
  );
  const goals = sanitizeGoals(data.goals, accountsById, fallbackAccount, fallbackRate, nowIso);

  const ledger: LedgerData = {
    schemaVersion: 4,
    accounts,
    transfers,
    variableIncomes,
    dailyExpenses,
    goals,
    updatedAt: sanitizeIso(data.updatedAt, nowIso),
  };

  // Invariant guard: an archived account with a non-zero balance must never remain hidden
  if (accounts.some((a) => a.isArchived)) {
    const balances = AccountService.calculateAccountBalances(ledger, fallbackRate);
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  if ('ledger' in record) {
    const settings = sanitizeBackupSettings(record.settings);
    const ledger = sanitizeLedgerData(record.ledger, settings.exchangeRateNioPerUsd);
    if (!ledger) {
      return null;
    }
    return { ledger, settings };
  }

  const settings = sanitizeBackupSettings(record);
  const ledger = sanitizeLedgerData(record, settings.exchangeRateNioPerUsd);
  if (!ledger) {
    return null;
  }
  return { ledger, settings };
}
