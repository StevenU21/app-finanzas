import { isExpenseCategory } from '../domain/categories';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type BudgetState,
  type DailyExpenseItem,
  type ExpenseItem,
  type FixedIncomeItem,
  type GoalContribution,
  type GoalItem,
  type MonthlyFixedCategorySnapshot,
  type MonthlyFixedSnapshot,
  type VariableIncomeItem,
} from '../domain/dtos';
import { CurrencyCode, IncomeCategory, ThemeMode } from '../domain/enums';
import { isIncomeCategory } from '../domain/incomeCategories';
import { MoneyService } from '../domain/money';

interface LegacyExpenseV1 {
  id?: unknown;
  name?: unknown;
  amount?: unknown;
}

interface LegacyGoalV1 {
  id?: unknown;
  name?: unknown;
  target?: unknown;
  monthly?: unknown;
  saved?: unknown;
}

interface LegacyStateV1 {
  currency?: unknown;
  income?: unknown;
  expenses?: unknown;
  goals?: unknown;
}

function isValidCurrency(val: unknown): val is CurrencyCode {
  return val === CurrencyCode.NIO || val === CurrencyCode.USD;
}

function isValidTheme(val: unknown): val is ThemeMode {
  return val === ThemeMode.LIGHT || val === ThemeMode.DARK;
}

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function sanitizeIso(val: unknown, fallback: string): string {
  if (typeof val !== 'string' || val.trim().length === 0) {
    return fallback;
  }
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
}

function sanitizeOptionalPositiveDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed || parsed.lessThanOrEqualTo(0)) {
    return undefined;
  }
  return parsed.toFixed(4).replace(/\.?0+$/, '');
}

function sanitizeOptionalNonNegativeDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed) {
    return undefined;
  }
  return parsed.toFixed(4).replace(/\.?0+$/, '');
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
  nowIso: string,
): Record<string, MonthlyFixedSnapshot> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const result: Record<string, MonthlyFixedSnapshot> = {};
  for (const [monthKey, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!MONTH_KEY_PATTERN.test(monthKey) || !value || typeof value !== 'object' || Array.isArray(value)) {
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
        const totalNio = MoneyService.clampNonNegative(
          MoneyService.parseDecimal(
            typeof entry.totalNio === 'string' || typeof entry.totalNio === 'number' ? entry.totalNio : 0,
          ),
        ).toFixed(4);
        fixedIncomesByCategory[catKey] = { totalNio, count: rawCount };
      }
    }

    result[monthKey] = {
      fixedExpensesTotalNio: MoneyService.clampNonNegative(
        MoneyService.parseDecimal(
          typeof snap.fixedExpensesTotalNio === 'string' || typeof snap.fixedExpensesTotalNio === 'number'
            ? snap.fixedExpensesTotalNio
            : 0,
        ),
      ).toFixed(4),
      fixedIncomesTotalNio: MoneyService.clampNonNegative(
        MoneyService.parseDecimal(
          typeof snap.fixedIncomesTotalNio === 'string' || typeof snap.fixedIncomesTotalNio === 'number'
            ? snap.fixedIncomesTotalNio
            : 0,
        ),
      ).toFixed(4),
      fixedIncomesByCategory,
      capturedAt: sanitizeIso(snap.capturedAt, nowIso),
    };
  }

  return result;
}

function sanitizeFixedIncomes(rawIncomes: unknown, nowIso: string): FixedIncomeItem[] {
  if (!Array.isArray(rawIncomes)) {
    return [];
  }
  return rawIncomes
    .filter((i): i is FixedIncomeItem => Boolean(i && typeof i === 'object' && typeof i.name === 'string'))
    .map((i, idx) => ({
      id: typeof i.id === 'string' && i.id ? i.id : `finc-restored-${idx}`,
      name: i.name.trim(),
      amountNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(i.amountNio)).toFixed(4),
      category: isIncomeCategory(i.category) ? i.category : IncomeCategory.SALARIO,
      ...sanitizeOriginAmountMeta(i as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(i.createdAt, nowIso),
      updatedAt: sanitizeIso(i.updatedAt, nowIso),
    }))
    .filter((i) => i.name.length > 0);
}

function sanitizeVariableIncomes(rawVarIncomes: unknown, nowIso: string): VariableIncomeItem[] {
  if (!Array.isArray(rawVarIncomes)) {
    return [];
  }
  return rawVarIncomes
    .filter((v): v is VariableIncomeItem => Boolean(v && typeof v === 'object' && typeof v.detail === 'string'))
    .map((v, idx) => ({
      id: typeof v.id === 'string' && v.id ? v.id : `vinc-restored-${idx}`,
      detail: v.detail.trim(),
      amountNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(v.amountNio)).toFixed(4),
      category: isIncomeCategory(v.category) ? v.category : IncomeCategory.OTROS,
      occurredAt: sanitizeIso(v.occurredAt, nowIso),
      ...sanitizeOriginAmountMeta(v as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(v.createdAt, nowIso),
      updatedAt: sanitizeIso(v.updatedAt, nowIso),
    }))
    .filter((v) => v.detail.length > 0);
}

function sanitizeExpenses(rawExpenses: unknown, nowIso: string): ExpenseItem[] {
  if (!Array.isArray(rawExpenses)) {
    return [];
  }
  return rawExpenses
    .filter((e): e is ExpenseItem => Boolean(e && typeof e === 'object' && typeof e.name === 'string'))
    .map((e, idx) => ({
      id: typeof e.id === 'string' && e.id ? e.id : `exp-restored-${idx}`,
      name: e.name.trim(),
      amountNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(e.amountNio)).toFixed(4),
      ...sanitizeOriginAmountMeta(e as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(e.createdAt, nowIso),
      updatedAt: sanitizeIso(e.updatedAt, nowIso),
    }))
    .filter((e) => e.name.length > 0);
}

function sanitizeDailyExpenses(rawDaily: unknown, nowIso: string): DailyExpenseItem[] {
  if (!Array.isArray(rawDaily)) {
    return [];
  }
  return rawDaily
    .filter((d): d is DailyExpenseItem => Boolean(d && typeof d === 'object' && typeof d.detail === 'string'))
    .filter((d) => isExpenseCategory(d.category))
    .map((d, idx) => ({
      id: typeof d.id === 'string' && d.id ? d.id : `dexp-restored-${idx}`,
      detail: d.detail.trim(),
      amountNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(d.amountNio)).toFixed(4),
      category: d.category,
      occurredAt: sanitizeIso(d.occurredAt, nowIso),
      ...sanitizeOriginAmountMeta(d as unknown as Record<string, unknown>),
      createdAt: sanitizeIso(d.createdAt, nowIso),
      updatedAt: sanitizeIso(d.updatedAt, nowIso),
    }))
    .filter((d) => d.detail.length > 0);
}

function sanitizeGoals(rawGoals: unknown, nowIso: string): GoalItem[] {
  if (!Array.isArray(rawGoals)) {
    return [];
  }
  return rawGoals
    .filter((g): g is GoalItem => Boolean(g && typeof g === 'object' && typeof g.name === 'string'))
    .map((g, idx) => {
      const contributions: GoalContribution[] = Array.isArray(g.contributions)
        ? g.contributions
            .filter((c): c is GoalContribution => Boolean(c && typeof c === 'object'))
            .map((c, cIdx) => ({
              id: typeof c.id === 'string' && c.id ? c.id : `contrib-${idx}-${cIdx}`,
              amountNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(c.amountNio)).toFixed(4),
              createdAt: sanitizeIso(c.createdAt, nowIso),
            }))
        : [];

      return {
        id: typeof g.id === 'string' && g.id ? g.id : `goal-restored-${idx}`,
        name: g.name.trim(),
        targetNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(g.targetNio)).toFixed(4),
        monthlyNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(g.monthlyNio)).toFixed(4),
        savedNio: MoneyService.clampNonNegative(MoneyService.parseDecimal(g.savedNio)).toFixed(4),
        contributions,
        ...sanitizeOriginGoalMeta(g as unknown as Record<string, unknown>),
        createdAt: sanitizeIso(g.createdAt, nowIso),
        updatedAt: sanitizeIso(g.updatedAt, nowIso),
      };
    })
    .filter((g) => g.name.length > 0);
}

function sanitizeCommonMeta(data: Record<string, unknown>, nowIso: string) {
  const displayCurrency = isValidCurrency(data.displayCurrency) ? data.displayCurrency : CurrencyCode.NIO;
  const theme = isValidTheme(data.theme) ? data.theme : ThemeMode.LIGHT;
  const parsedRate = MoneyService.parseDecimal(
    typeof data.exchangeRateNioPerUsd === 'string' || typeof data.exchangeRateNioPerUsd === 'number'
      ? data.exchangeRateNioPerUsd
      : DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  );
  const exchangeRateNioPerUsd = parsedRate.greaterThan(0)
    ? parsedRate.toFixed(4).replace(/\.?0+$/, '')
    : DEFAULT_EXCHANGE_RATE_NIO_PER_USD;

  return {
    displayCurrency,
    theme,
    exchangeRateNioPerUsd,
    updatedAt: sanitizeIso(data.updatedAt, nowIso),
  };
}

function scalarIncomeToFixedIncomes(rawIncome: unknown, nowIso: string): FixedIncomeItem[] {
  const incomeDec = MoneyService.clampNonNegative(
    MoneyService.parseDecimal(
      typeof rawIncome === 'string' || typeof rawIncome === 'number' ? rawIncome : 0,
    ),
  );
  if (incomeDec.lessThanOrEqualTo(0)) {
    return [];
  }
  return [
    {
      id: 'finc-migrated-1',
      name: 'Salario Mensual',
      amountNio: incomeDec.toFixed(4),
      category: IncomeCategory.SALARIO,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function sanitizeV4State(raw: unknown): BudgetState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const data = raw as Record<string, unknown>;
  if (data.schemaVersion !== 4) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const meta = sanitizeCommonMeta(data, nowIso);

  return {
    schemaVersion: 4,
    ...meta,
    fixedIncomes: sanitizeFixedIncomes(data.fixedIncomes, nowIso),
    variableIncomes: sanitizeVariableIncomes(data.variableIncomes, nowIso),
    expenses: sanitizeExpenses(data.expenses, nowIso),
    dailyExpenses: sanitizeDailyExpenses(data.dailyExpenses, nowIso),
    goals: sanitizeGoals(data.goals, nowIso),
    monthlyFixedSnapshots: sanitizeMonthlyFixedSnapshots(data.monthlyFixedSnapshots, nowIso),
  };
}

export function migrateV2OrV3ToV4(raw: unknown): BudgetState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const data = raw as Record<string, unknown>;
  if (data.schemaVersion !== 3 && data.schemaVersion !== 2) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const meta = sanitizeCommonMeta(data, nowIso);

  return {
    schemaVersion: 4,
    ...meta,
    fixedIncomes: scalarIncomeToFixedIncomes(data.incomeNio, nowIso),
    variableIncomes: [],
    expenses: sanitizeExpenses(data.expenses, nowIso),
    dailyExpenses: data.schemaVersion === 3 ? sanitizeDailyExpenses(data.dailyExpenses, nowIso) : [],
    goals: sanitizeGoals(data.goals, nowIso),
    monthlyFixedSnapshots: {},
  };
}

export function migrateLegacyV1ToV4(rawJson: string): BudgetState | null {
  try {
    const parsed = JSON.parse(rawJson) as LegacyStateV1;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    const nowIso = new Date().toISOString();
    const displayCurrency = isValidCurrency(parsed.currency) ? parsed.currency : CurrencyCode.NIO;

    const expenses: ExpenseItem[] = Array.isArray(parsed.expenses)
      ? parsed.expenses
          .filter((item): item is LegacyExpenseV1 => Boolean(item && typeof item === 'object'))
          .map((item, idx) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `exp-mig-${idx}`,
            name: typeof item.name === 'string' ? item.name.trim() : '',
            amountNio: MoneyService.clampNonNegative(
              MoneyService.parseDecimal(
                typeof item.amount === 'number' || typeof item.amount === 'string' ? item.amount : 0,
              ),
            ).toFixed(4),
            createdAt: nowIso,
            updatedAt: nowIso,
          }))
          .filter((item) => item.name.length > 0)
      : [];

    const goals: GoalItem[] = Array.isArray(parsed.goals)
      ? parsed.goals
          .filter((item): item is LegacyGoalV1 => Boolean(item && typeof item === 'object'))
          .map((item, idx) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `goal-mig-${idx}`,
            name: typeof item.name === 'string' ? item.name.trim() : '',
            targetNio: MoneyService.clampNonNegative(
              MoneyService.parseDecimal(
                typeof item.target === 'number' || typeof item.target === 'string' ? item.target : 0,
              ),
            ).toFixed(4),
            monthlyNio: MoneyService.clampNonNegative(
              MoneyService.parseDecimal(
                typeof item.monthly === 'number' || typeof item.monthly === 'string' ? item.monthly : 0,
              ),
            ).toFixed(4),
            savedNio: MoneyService.clampNonNegative(
              MoneyService.parseDecimal(
                typeof item.saved === 'number' || typeof item.saved === 'string' ? item.saved : 0,
              ),
            ).toFixed(4),
            contributions: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          }))
          .filter((item) => item.name.length > 0)
      : [];

    return {
      schemaVersion: 4,
      displayCurrency,
      theme: ThemeMode.LIGHT,
      exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
      fixedIncomes: scalarIncomeToFixedIncomes(parsed.income, nowIso),
      variableIncomes: [],
      expenses,
      dailyExpenses: [],
      goals,
      monthlyFixedSnapshots: {},
      updatedAt: nowIso,
    };
  } catch {
    return null;
  }
}

export function sanitizeAnyBudgetState(raw: unknown): BudgetState | null {
  return sanitizeV4State(raw) ?? migrateV2OrV3ToV4(raw);
}
