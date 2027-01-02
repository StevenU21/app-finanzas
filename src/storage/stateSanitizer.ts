import { isAccountType } from '../domain/accountService';
import { isExpenseCategory } from '../domain/categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../domain/dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  composeBudgetState,
  createDefaultAccount,
  createDefaultDevicePreferences,
  type AccountItem,
  type BudgetState,
  type DailyExpenseItem,
  type DevicePreferences,
  type GoalContribution,
  type GoalItem,
  type IsoTimestampString,
  type LedgerData,
  type TransferItem,
  type VariableIncomeItem,
} from '../domain/dtos';
import { CurrencyCode, IncomeCategory, ThemeMode } from '../domain/enums';
import { isIncomeCategory } from '../domain/incomeCategories';
import { MoneyService } from '../domain/money';
import { formatOriginDecimal } from '../domain/result';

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
  return formatOriginDecimal(parsed);
}

function sanitizeOptionalNonNegativeDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed) {
    return undefined;
  }
  return formatOriginDecimal(parsed);
}

function sanitizeOriginAmountMeta(record: Record<string, unknown>): {
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
} {
  const originalCurrency = isValidCurrency(record.originalCurrency) ? record.originalCurrency : undefined;
  const originalAmount = sanitizeOptionalNonNegativeDecimalString(record.originalAmount);
  const recordedExchangeRate = sanitizeOptionalPositiveDecimalString(record.recordedExchangeRate);
  return {
    ...(originalCurrency !== undefined ? { originalCurrency } : {}),
    ...(originalAmount !== undefined ? { originalAmount } : {}),
    ...(recordedExchangeRate !== undefined ? { recordedExchangeRate } : {}),
  };
}

function sanitizeOriginGoalMeta(record: Record<string, unknown>): {
  readonly originalCurrency?: CurrencyCode;
  readonly originalTarget?: string;
  readonly originalMonthly?: string;
  readonly recordedExchangeRate?: string;
} {
  const originalCurrency = isValidCurrency(record.originalCurrency) ? record.originalCurrency : undefined;
  const originalTarget = sanitizeOptionalNonNegativeDecimalString(record.originalTarget);
  const originalMonthly = sanitizeOptionalNonNegativeDecimalString(record.originalMonthly);
  const recordedExchangeRate = sanitizeOptionalPositiveDecimalString(record.recordedExchangeRate);
  return {
    ...(originalCurrency !== undefined ? { originalCurrency } : {}),
    ...(originalTarget !== undefined ? { originalTarget } : {}),
    ...(originalMonthly !== undefined ? { originalMonthly } : {}),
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
      initialBalanceNative: MoneyService.toNonNegativeNioString(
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
  originMeta: {
    readonly originalCurrency?: CurrencyCode;
    readonly originalAmount?: string;
    readonly recordedExchangeRate?: string;
  },
  fallbackRate: string,
): string {
  if (typeof rawAccountAmount === 'string' || typeof rawAccountAmount === 'number') {
    const parsed = MoneyService.tryParseNonNegative(rawAccountAmount);
    if (parsed !== null) {
      return parsed.toFixed(4);
    }
  }
  if (originMeta.originalCurrency === account.currency && originMeta.originalAmount !== undefined) {
    const orig = MoneyService.tryParseNonNegative(originMeta.originalAmount);
    if (orig !== null) {
      return orig.toFixed(4);
    }
  }
  const rateStr = originMeta.recordedExchangeRate ?? account.exchangeRateNioPerUsd ?? fallbackRate;
  const converted = MoneyService.fromBaseNio(
    amountNio,
    account.currency,
    MoneyService.parseDecimal(rateStr),
  );
  return MoneyService.clampNonNegative(converted).toFixed(4);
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
      const fromAmountNative = MoneyService.toNonNegativeNioString(
        typeof t.fromAmountNative === 'string' || typeof t.fromAmountNative === 'number' ? t.fromAmountNative : 0,
      ) as string;
      const toAmountNative = MoneyService.toNonNegativeNioString(
        typeof t.toAmountNative === 'string' || typeof t.toAmountNative === 'number' ? t.toAmountNative : 0,
      ) as string;
      if (MoneyService.parseDecimal(fromAmountNative).lessThanOrEqualTo(0)) {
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
      const originMeta = sanitizeOriginAmountMeta(v);
      return {
        id: typeof v.id === 'string' && v.id ? v.id : `vinc-restored-${idx}`,
        accountId: account.id,
        accountAmount: resolveItemAccountAmount(v.accountAmount, amountNio, account, originMeta, fallbackRate),
        detail: (v.detail as string).trim(),
        amountNio,
        category: isIncomeCategory(v.category) ? v.category : IncomeCategory.OTROS,
        occurredAt: sanitizeIso(v.occurredAt, nowIso),
        ...originMeta,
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
    .filter((d) => isExpenseCategory(d.category))
    .map((d, idx) => {
      const account = resolveItemAccount(d.accountId, accountsById, fallbackAccount);
      const amountNio = MoneyService.toNonNegativeNioString(
        typeof d.amountNio === 'string' || typeof d.amountNio === 'number' ? d.amountNio : 0,
      );
      const originMeta = sanitizeOriginAmountMeta(d);
      return {
        id: typeof d.id === 'string' && d.id ? d.id : `dexp-restored-${idx}`,
        accountId: account.id,
        accountAmount: resolveItemAccountAmount(d.accountAmount, amountNio, account, originMeta, fallbackRate),
        detail: (d.detail as string).trim(),
        amountNio,
        category: d.category as DailyExpenseItem['category'],
        occurredAt: sanitizeIso(d.occurredAt, nowIso),
        ...originMeta,
        createdAt: sanitizeIso(d.createdAt, nowIso),
        updatedAt: sanitizeIso(d.updatedAt, nowIso),
      };
    })
    .filter((d) => d.detail.length > 0);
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
      const contributions: GoalContribution[] = Array.isArray(g.contributions)
        ? g.contributions
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c, cIdx) => {
              const account = resolveItemAccount(c.accountId, accountsById, fallbackAccount);
              const amountNio = MoneyService.toNonNegativeNioString(
                typeof c.amountNio === 'string' || typeof c.amountNio === 'number' ? c.amountNio : 0,
              );
              const originMeta = sanitizeOriginAmountMeta(c);
              const trimmedNote = typeof c.note === 'string' ? c.note.trim() : '';
              return {
                id: typeof c.id === 'string' && c.id ? c.id : `contrib-${idx}-${cIdx}`,
                accountId: account.id,
                accountAmount: resolveItemAccountAmount(c.accountAmount, amountNio, account, originMeta, fallbackRate),
                amountNio,
                ...(trimmedNote ? { note: trimmedNote } : {}),
                ...originMeta,
                createdAt: sanitizeIso(c.createdAt, nowIso),
              };
            })
        : [];

      return {
        id: typeof g.id === 'string' && g.id ? g.id : `goal-restored-${idx}`,
        name: (g.name as string).trim(),
        targetNio: MoneyService.toNonNegativeNioString(
          typeof g.targetNio === 'string' || typeof g.targetNio === 'number' ? g.targetNio : 0,
        ),
        monthlyNio: MoneyService.toNonNegativeNioString(
          typeof g.monthlyNio === 'string' || typeof g.monthlyNio === 'number' ? g.monthlyNio : 0,
        ),
        savedNio: MoneyService.toNonNegativeNioString(
          typeof g.savedNio === 'string' || typeof g.savedNio === 'number' ? g.savedNio : 0,
        ),
        contributions,
        ...sanitizeOriginGoalMeta(g),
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
    ? formatOriginDecimal(parsedRate)
    : DEFAULT_EXCHANGE_RATE_NIO_PER_USD;

  return {
    displayCurrency,
    theme,
    exchangeRateNioPerUsd,
    updatedAt: sanitizeIso(data.updatedAt, nowIso),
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

export function sanitizeLedgerData(raw: unknown): LedgerData | null {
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
  const fallbackRate = sanitizeCommonMeta(data, nowIso).exchangeRateNioPerUsd;

  return {
    schemaVersion: 4,
    accounts,
    transfers: sanitizeTransfers(data.transfers, accountsById, nowIso),
    variableIncomes: sanitizeVariableIncomes(data.variableIncomes, accountsById, fallbackAccount, fallbackRate, nowIso),
    dailyExpenses: sanitizeDailyExpenses(data.dailyExpenses, accountsById, fallbackAccount, fallbackRate, nowIso),
    goals: sanitizeGoals(data.goals, accountsById, fallbackAccount, fallbackRate, nowIso),
    updatedAt: sanitizeIso(data.updatedAt, nowIso),
  };
}

export function sanitizeV4State(raw: unknown): BudgetState | null {
  const ledger = sanitizeLedgerData(raw);
  if (!ledger) {
    return null;
  }

  const preferences = sanitizeDevicePreferences(raw) ?? createDefaultDevicePreferences(ledger.updatedAt);
  return composeBudgetState(ledger, preferences);
}
