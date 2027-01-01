import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from './enums';

export const DEFAULT_EXCHANGE_RATE_NIO_PER_USD = '36.6243';

declare const NIO_DECIMAL_BRAND: unique symbol;
declare const ISO_TIMESTAMP_BRAND: unique symbol;
declare const MONTH_KEY_BRAND: unique symbol;

/** Nominal monetary amount stored in base currency (NIO) with 4 fixed decimal places (e.g. "1234.5600"). */
export type NioDecimalString = string & { readonly [NIO_DECIMAL_BRAND]: 'NioDecimalString' };

/** Nominal ISO-8601 UTC timestamp string (e.g. "2026-11-10T12:00:00.000Z"). */
export type IsoTimestampString = string & { readonly [ISO_TIMESTAMP_BRAND]: 'IsoTimestampString' };

/** Nominal local calendar month key in YYYY-MM format (e.g. "2026-11"). */
export type MonthKey = string & { readonly [MONTH_KEY_BRAND]: 'MonthKey' };

export interface MonthlyFixedCategorySnapshot {
  readonly totalNio: NioDecimalString;
  readonly count: number;
}

export interface MonthlyFixedSnapshot {
  readonly fixedExpensesTotalNio: NioDecimalString;
  readonly fixedIncomesTotalNio: NioDecimalString;
  readonly fixedIncomesByCategory: Readonly<Partial<Record<IncomeCategory, MonthlyFixedCategorySnapshot>>>;
  readonly capturedAt: IsoTimestampString;
}

export interface FixedIncomeItem {
  readonly id: string;
  readonly name: string;
  readonly amountNio: NioDecimalString;
  readonly category: IncomeCategory;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface VariableIncomeItem {
  readonly id: string;
  readonly detail: string;
  readonly amountNio: NioDecimalString;
  readonly category: IncomeCategory;
  readonly occurredAt: IsoTimestampString;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface ExpenseItem {
  readonly id: string;
  readonly name: string;
  readonly amountNio: NioDecimalString;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface DailyExpenseItem {
  readonly id: string;
  readonly detail: string;
  readonly amountNio: NioDecimalString;
  readonly category: ExpenseCategory;
  readonly occurredAt: IsoTimestampString;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface GoalContribution {
  readonly id: string;
  readonly amountNio: NioDecimalString;
  readonly note?: string;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: IsoTimestampString;
}

export interface GoalItem {
  readonly id: string;
  readonly name: string;
  readonly targetNio: NioDecimalString;
  readonly monthlyNio: NioDecimalString;
  readonly savedNio: NioDecimalString;
  readonly contributions: readonly GoalContribution[];
  readonly originalCurrency?: CurrencyCode;
  readonly originalTarget?: string;
  readonly originalMonthly?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface BudgetState {
  readonly schemaVersion: 4;
  readonly displayCurrency: CurrencyCode;
  readonly theme: ThemeMode;
  readonly exchangeRateNioPerUsd: string;
  readonly fixedIncomes: readonly FixedIncomeItem[];
  readonly variableIncomes: readonly VariableIncomeItem[];
  readonly expenses: readonly ExpenseItem[];
  readonly dailyExpenses: readonly DailyExpenseItem[];
  readonly goals: readonly GoalItem[];
  readonly monthlyFixedSnapshots: Readonly<Record<MonthKey, MonthlyFixedSnapshot>>;
  readonly updatedAt: IsoTimestampString;
}

export interface CreateFixedIncomeDto {
  readonly name: string;
  readonly amountDisplay: string;
  readonly category: IncomeCategory;
}

export interface CreateVariableIncomeDto {
  readonly detail: string;
  readonly amountDisplay: string;
  readonly category: IncomeCategory;
  readonly occurredAtIso: IsoTimestampString;
}

export interface CreateExpenseDto {
  readonly name: string;
  readonly amountDisplay: string;
}

export interface CreateDailyExpenseDto {
  readonly detail: string;
  readonly amountDisplay: string;
  readonly category: ExpenseCategory;
  readonly occurredAtIso: IsoTimestampString;
}

export interface CreateGoalDto {
  readonly name: string;
  readonly targetDisplay: string;
  readonly monthlyDisplay: string;
  readonly savedDisplay: string;
}

export interface AddGoalContributionDto {
  readonly goalId: string;
  readonly amountDisplay: string;
  readonly note?: string;
  readonly occurredAtIso: IsoTimestampString;
}

export interface GoalTimeline {
  readonly completed: boolean;
  readonly monthsCeil: number;
  readonly label: string;
  readonly dateLabel: string;
}

export interface BudgetSummary {
  readonly totalFixedIncomeNio: NioDecimalString;
  readonly totalVariableIncomeNio: NioDecimalString;
  readonly totalIncomeNio: NioDecimalString;
  readonly totalExpensesNio: NioDecimalString;
  readonly totalDailyExpensesNio: NioDecimalString;
  readonly totalGoalContributionsNio: NioDecimalString;
  readonly plannedGoalsMonthlyNio: NioDecimalString;
  readonly totalOutflowNio: NioDecimalString;
  readonly remainingNio: NioDecimalString;
  readonly expensePct: string;
  readonly dailyPct: string;
  readonly goalsPct: string;
  readonly allocatedPct: string;
  readonly barExpWidth: number;
  readonly barDailyWidth: number;
  readonly barGoalsWidth: number;
  readonly isExceeded: boolean;
}

export interface CategoryBreakdownItem {
  readonly category: ExpenseCategory;
  readonly totalNio: NioDecimalString;
  readonly count: number;
  readonly percent: number;
}

export interface MonthlyComparisonPoint {
  readonly monthKey: MonthKey;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly dailyTotalNio: NioDecimalString;
  readonly fixedTotalNio: NioDecimalString;
  readonly goalContributionsNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
}

export interface MonthDashboardData {
  readonly selectedMonthKey: MonthKey;
  readonly monthLabel: string;
  readonly dailyTotalNio: NioDecimalString;
  readonly fixedTotalNio: NioDecimalString;
  readonly goalContributionsNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
  readonly dailyAverageNio: NioDecimalString | null;
  readonly previousMonthDailyTotalNio: NioDecimalString;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: CategoryBreakdownItem | null;
  readonly categories: readonly CategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyComparisonPoint[];
}

export interface IncomeCategoryBreakdownItem {
  readonly category: IncomeCategory;
  readonly totalNio: NioDecimalString;
  readonly count: number;
  readonly percent: number;
}

export interface MonthlyIncomeComparisonPoint {
  readonly monthKey: MonthKey;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly variableTotalNio: NioDecimalString;
  readonly fixedTotalNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
}

export interface IncomeDashboardData {
  readonly selectedMonthKey: MonthKey;
  readonly monthLabel: string;
  readonly variableTotalNio: NioDecimalString;
  readonly fixedTotalNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
  readonly fixedCount: number;
  readonly previousMonthVariableTotalNio: NioDecimalString;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: IncomeCategoryBreakdownItem | null;
  readonly categories: readonly IncomeCategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyIncomeComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyIncomeComparisonPoint[];
}

export interface DevicePreferences {
  readonly displayCurrency: CurrencyCode;
  readonly theme: ThemeMode;
  readonly exchangeRateNioPerUsd: string;
  readonly updatedAt: IsoTimestampString;
}

export interface LedgerData {
  readonly schemaVersion: 4;
  readonly fixedIncomes: readonly FixedIncomeItem[];
  readonly variableIncomes: readonly VariableIncomeItem[];
  readonly expenses: readonly ExpenseItem[];
  readonly dailyExpenses: readonly DailyExpenseItem[];
  readonly goals: readonly GoalItem[];
  readonly monthlyFixedSnapshots: Readonly<Record<MonthKey, MonthlyFixedSnapshot>>;
  readonly updatedAt: IsoTimestampString;
}

export function createDefaultDevicePreferences(
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): DevicePreferences {
  return {
    displayCurrency: CurrencyCode.NIO,
    theme: ThemeMode.LIGHT,
    exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    updatedAt: nowIso,
  };
}

export function createDefaultLedgerData(
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): LedgerData {
  return {
    schemaVersion: 4,
    fixedIncomes: [],
    variableIncomes: [],
    expenses: [],
    dailyExpenses: [],
    goals: [],
    monthlyFixedSnapshots: {},
    updatedAt: nowIso,
  };
}

export function composeBudgetState(ledger: LedgerData, preferences: DevicePreferences): BudgetState {
  return {
    schemaVersion: ledger.schemaVersion,
    displayCurrency: preferences.displayCurrency,
    theme: preferences.theme,
    exchangeRateNioPerUsd: preferences.exchangeRateNioPerUsd,
    fixedIncomes: ledger.fixedIncomes,
    variableIncomes: ledger.variableIncomes,
    expenses: ledger.expenses,
    dailyExpenses: ledger.dailyExpenses,
    goals: ledger.goals,
    monthlyFixedSnapshots: ledger.monthlyFixedSnapshots,
    updatedAt: ledger.updatedAt,
  };
}

export function extractDevicePreferences(
  state: BudgetState,
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): DevicePreferences {
  return {
    displayCurrency: state.displayCurrency,
    theme: state.theme,
    exchangeRateNioPerUsd: state.exchangeRateNioPerUsd,
    updatedAt: nowIso,
  };
}

export function extractLedgerData(state: BudgetState): LedgerData {
  return {
    schemaVersion: state.schemaVersion,
    fixedIncomes: state.fixedIncomes,
    variableIncomes: state.variableIncomes,
    expenses: state.expenses,
    dailyExpenses: state.dailyExpenses,
    goals: state.goals,
    monthlyFixedSnapshots: state.monthlyFixedSnapshots,
    updatedAt: state.updatedAt,
  };
}

export function createDefaultBudgetState(
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): BudgetState {
  return composeBudgetState(createDefaultLedgerData(nowIso), createDefaultDevicePreferences(nowIso));
}
