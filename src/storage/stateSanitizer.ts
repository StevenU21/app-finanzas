import { isExpenseCategory } from '../domain/categories';
import { toIsoTimestamp, tryParseIsoTimestamp, tryParseMonthKey } from '../domain/dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  composeBudgetState,
  createDefaultDevicePreferences,
  type BudgetState,
  type DailyExpenseItem,
  type DevicePreferences,
  type ExpenseItem,
  type FixedIncomeItem,
  type GoalContribution,
  type GoalItem,
  type IsoTimestampString,
  type LedgerData,
  type MonthKey,
  type MonthlyFixedCategorySnapshot,
  type MonthlyFixedSnapshot,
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

function sanitizeMonthlyFixedSnapshots(
  raw: unknown,
  nowIso: IsoTimestampString,
): Record<MonthKey, MonthlyFixedSnapshot> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const result: Record<MonthKey, MonthlyFixedSnapshot> = {};
  for (const [monthKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const validMonthKey = tryParseMonthKey(monthKey);
    if (!validMonthKey || !value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    const snap = value as Record<string, unknown>;
    const fixedIncomesByCategory: Partial<Record<IncomeCategory, MonthlyFixedCategorySnapshot>> = {};

    if (
      snap.fixedIncomesByCategory &&
      typeof snap.fixedIncomesByCategory === 'object' &&
      !Array.isArray(snap.fixedIncomesByCategory)
    ) {
      for (const [catKey, catVal] of Object.entries(snap.fixedIncomesByCategory as Record<string, unknown>)) {
        if (!isIncomeCategory(catKey) || !catVal || typeof catVal !== 'object' || Array.isArray(catVal)) {
          continue;
        }
        const entry = catVal as Record<string, unknown>;
        const rawCount = typeof entry.count === 'number' && Number.isFinite(entry.count)
          ? Math.max(0, Math.floor(entry.count))
          : 0;
        const totalNio = MoneyService.toNonNegativeNioString(
          typeof entry.totalNio === 'string' || typeof entry.totalNio === 'number' ? entry.totalNio : 0,
        );
        fixedIncomesByCategory[catKey] = { totalNio, count: rawCount };
      }
    }

    result[validMonthKey] = {
      fixedExpensesTotalNio: MoneyService.toNonNegativeNioString(
        typeof snap.fixedExpensesTotalNio === 'string' || typeof snap.fixedExpensesTotalNio === 'number'
          ? snap.fixedExpensesTotalNio
          : 0,
      ),
      fixedIncomesTotalNio: MoneyService.toNonNegativeNioString(
        typeof snap.fixedIncomesTotalNio === 'string' || typeof snap.fixedIncomesTotalNio === 'number'
          ? snap.fixedIncomesTotalNio
          : 0,
      ),
      fixedIncomesByCategory,
      capturedAt: sanitizeIso(snap.capturedAt, nowIso),
    };
  }

  return result;
}

function sanitizeFixedIncomes(rawIncomes: unknown, nowIso: IsoTimestampString): FixedIncomeItem[] {
  if (!Array.isArray(rawIncomes)) {
    return [];
  }
  return rawIncomes
    .filter((i): i is FixedIncomeItem => Boolean(i && typeof i === 'object' && typeof i.name === 'string'))
    .map((i, idx) => ({
      id: typeof i.id === 'string' && i.id ? i.id : `finc-restored-${idx}`,
      name: i.name.trim(),
      amountNio: MoneyService.toNonNegativeNioString(i.amountNio),
      category: isIncomeCategory(i.category) ? i.category : IncomeCategory.SALARIO,
      ...sanitizeOriginAmountMeta(i as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(i.createdAt, nowIso),
      updatedAt: sanitizeIso(i.updatedAt, nowIso),
    }))
    .filter((i) => i.name.length > 0);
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

export function sanitizeExpenses(rawExpenses: unknown, nowIso: IsoTimestampString): ExpenseItem[] {
  if (!Array.isArray(rawExpenses)) {
    return [];
  }
  return rawExpenses
    .filter((e): e is ExpenseItem => Boolean(e && typeof e === 'object' && typeof e.name === 'string'))
    .map((e, idx) => ({
      id: typeof e.id === 'string' && e.id ? e.id : `exp-restored-${idx}`,
      name: e.name.trim(),
      amountNio: MoneyService.toNonNegativeNioString(e.amountNio),
      ...sanitizeOriginAmountMeta(e as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(e.createdAt, nowIso),
      updatedAt: sanitizeIso(e.updatedAt, nowIso),
    }))
    .filter((e) => e.name.length > 0);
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
    fixedIncomes: sanitizeFixedIncomes(data.fixedIncomes, nowIso),
    variableIncomes: sanitizeVariableIncomes(data.variableIncomes, nowIso),
    expenses: sanitizeExpenses(data.expenses, nowIso),
    dailyExpenses: sanitizeDailyExpenses(data.dailyExpenses, nowIso),
    goals: sanitizeGoals(data.goals, nowIso),
    monthlyFixedSnapshots: sanitizeMonthlyFixedSnapshots(data.monthlyFixedSnapshots, nowIso),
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
