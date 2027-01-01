import { isExpenseCategory } from '../domain/categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../domain/dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  composeBudgetState,
  createDefaultDevicePreferences,
  type BudgetState,
  type DailyExpenseItem,
  type DevicePreferences,
  type GoalContribution,
  type GoalItem,
  type IsoTimestampString,
  type LedgerData,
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

function sanitizeVariableIncomes(rawVarIncomes: unknown, nowIso: IsoTimestampString): VariableIncomeItem[] {
  if (!Array.isArray(rawVarIncomes)) {
    return [];
  }
  return rawVarIncomes
    .filter((v): v is VariableIncomeItem => Boolean(v && typeof v === 'object' && typeof v.detail === 'string'))
    .map((v, idx) => ({
      id: typeof v.id === 'string' && v.id ? v.id : `vinc-restored-${idx}`,
      detail: v.detail.trim(),
      amountNio: MoneyService.toNonNegativeNioString(v.amountNio),
      category: isIncomeCategory(v.category) ? v.category : IncomeCategory.OTROS,
      occurredAt: sanitizeIso(v.occurredAt, nowIso),
      ...sanitizeOriginAmountMeta(v as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(v.createdAt, nowIso),
      updatedAt: sanitizeIso(v.updatedAt, nowIso),
    }))
    .filter((v) => v.detail.length > 0);
}

export function sanitizeDailyExpenses(rawDaily: unknown, nowIso: IsoTimestampString): DailyExpenseItem[] {
  if (!Array.isArray(rawDaily)) {
    return [];
  }
  return rawDaily
    .filter((d): d is DailyExpenseItem => Boolean(d && typeof d === 'object' && typeof d.detail === 'string'))
    .filter((d) => isExpenseCategory(d.category))
    .map((d, idx) => ({
      id: typeof d.id === 'string' && d.id ? d.id : `dexp-restored-${idx}`,
      detail: d.detail.trim(),
      amountNio: MoneyService.toNonNegativeNioString(d.amountNio),
      category: d.category,
      occurredAt: sanitizeIso(d.occurredAt, nowIso),
      ...sanitizeOriginAmountMeta(d as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(d.createdAt, nowIso),
      updatedAt: sanitizeIso(d.updatedAt, nowIso),
    }))
    .filter((d) => d.detail.length > 0);
}

export function sanitizeGoals(rawGoals: unknown, nowIso: IsoTimestampString): GoalItem[] {
  if (!Array.isArray(rawGoals)) {
    return [];
  }
  return rawGoals
    .filter((g): g is GoalItem => Boolean(g && typeof g === 'object' && typeof g.name === 'string'))
    .map((g, idx) => {
      const contributions: GoalContribution[] = Array.isArray(g.contributions)
        ? g.contributions
            .filter((c): c is GoalContribution => Boolean(c && typeof c === 'object'))
            .map((c, cIdx) => {
              const trimmedNote = typeof c.note === 'string' ? c.note.trim() : '';
              return {
                id: typeof c.id === 'string' && c.id ? c.id : `contrib-${idx}-${cIdx}`,
                amountNio: MoneyService.toNonNegativeNioString(c.amountNio),
                ...(trimmedNote ? { note: trimmedNote } : {}),
                ...sanitizeOriginAmountMeta(c as unknown as Record<string, unknown>),
                createdAt: sanitizeIso(c.createdAt, nowIso),
              };
            })
        : [];

      return {
        id: typeof g.id === 'string' && g.id ? g.id : `goal-restored-${idx}`,
        name: g.name.trim(),
        targetNio: MoneyService.toNonNegativeNioString(g.targetNio),
        monthlyNio: MoneyService.toNonNegativeNioString(g.monthlyNio),
        savedNio: MoneyService.toNonNegativeNioString(g.savedNio),
        contributions,
        ...sanitizeOriginGoalMeta(g as unknown as Record<string, unknown>),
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
  return {
    schemaVersion: 4,
    variableIncomes: sanitizeVariableIncomes(data.variableIncomes, nowIso),
    dailyExpenses: sanitizeDailyExpenses(data.dailyExpenses, nowIso),
    goals: sanitizeGoals(data.goals, nowIso),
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
