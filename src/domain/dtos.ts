import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from './enums';

export const DEFAULT_EXCHANGE_RATE_NIO_PER_USD = '36.6243';

export interface MonthlyFixedCategorySnapshot {
  readonly totalNio: string;
  readonly count: number;
}

export interface MonthlyFixedSnapshot {
  readonly fixedExpensesTotalNio: string;
  readonly fixedIncomesTotalNio: string;
  readonly fixedIncomesByCategory: Readonly<Partial<Record<IncomeCategory, MonthlyFixedCategorySnapshot>>>;
  readonly capturedAt: string;
}

export interface FixedIncomeItem {
  readonly id: string;
  readonly name: string;
  readonly amountNio: string;
  readonly category: IncomeCategory;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface VariableIncomeItem {
  readonly id: string;
  readonly detail: string;
  readonly amountNio: string;
  readonly category: IncomeCategory;
  readonly occurredAt: string;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ExpenseItem {
  readonly id: string;
  readonly name: string;
  readonly amountNio: string;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DailyExpenseItem {
  readonly id: string;
  readonly detail: string;
  readonly amountNio: string;
  readonly category: ExpenseCategory;
  readonly occurredAt: string;
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GoalContribution {
  readonly id: string;
  readonly amountNio: string;
  readonly createdAt: string;
}

export interface GoalItem {
  readonly id: string;
  readonly name: string;
  readonly targetNio: string;
  readonly monthlyNio: string;
  readonly savedNio: string;
  readonly contributions: readonly GoalContribution[];
  readonly originalCurrency?: CurrencyCode;
  readonly originalTarget?: string;
  readonly originalMonthly?: string;
  readonly recordedExchangeRate?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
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
  readonly monthlyFixedSnapshots: Readonly<Record<string, MonthlyFixedSnapshot>>;
  readonly updatedAt: string;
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
  readonly occurredAtIso: string;
}

export interface CreateExpenseDto {
  readonly name: string;
  readonly amountDisplay: string;
}

export interface CreateDailyExpenseDto {
  readonly detail: string;
  readonly amountDisplay: string;
  readonly category: ExpenseCategory;
  readonly occurredAtIso: string;
}

export interface CreateGoalDto {
  readonly name: string;
  readonly targetDisplay: string;
  readonly monthlyDisplay: string;
  readonly savedDisplay: string;
}

export interface GoalTimeline {
  readonly completed: boolean;
  readonly monthsCeil: number;
  readonly label: string;
  readonly dateLabel: string;
}

export interface BudgetSummary {
  readonly totalFixedIncomeNio: string;
  readonly totalVariableIncomeNio: string;
  readonly totalIncomeNio: string;
  readonly totalExpensesNio: string;
  readonly totalDailyExpensesNio: string;
  readonly totalGoalContributionsNio: string;
  readonly plannedGoalsMonthlyNio: string;
  readonly totalOutflowNio: string;
  readonly remainingNio: string;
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
  readonly totalNio: string;
  readonly count: number;
  readonly percent: number;
}

export interface MonthlyComparisonPoint {
  readonly monthKey: string;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly dailyTotalNio: string;
  readonly fixedTotalNio: string;
  readonly goalContributionsNio: string;
  readonly combinedTotalNio: string;
  readonly transactionCount: number;
}

export interface MonthDashboardData {
  readonly selectedMonthKey: string;
  readonly monthLabel: string;
  readonly dailyTotalNio: string;
  readonly fixedTotalNio: string;
  readonly goalContributionsNio: string;
  readonly combinedTotalNio: string;
  readonly transactionCount: number;
  readonly dailyAverageNio: string | null;
  readonly previousMonthDailyTotalNio: string;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: CategoryBreakdownItem | null;
  readonly categories: readonly CategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyComparisonPoint[];
}

export interface IncomeCategoryBreakdownItem {
  readonly category: IncomeCategory;
  readonly totalNio: string;
  readonly count: number;
  readonly percent: number;
}

export interface MonthlyIncomeComparisonPoint {
  readonly monthKey: string;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly variableTotalNio: string;
  readonly fixedTotalNio: string;
  readonly combinedTotalNio: string;
  readonly transactionCount: number;
}

export interface IncomeDashboardData {
  readonly selectedMonthKey: string;
  readonly monthLabel: string;
  readonly variableTotalNio: string;
  readonly fixedTotalNio: string;
  readonly combinedTotalNio: string;
  readonly transactionCount: number;
  readonly fixedCount: number;
  readonly previousMonthVariableTotalNio: string;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: IncomeCategoryBreakdownItem | null;
  readonly categories: readonly IncomeCategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyIncomeComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyIncomeComparisonPoint[];
}

export function createDefaultBudgetState(nowIso: string = new Date().toISOString()): BudgetState {
  return {
    schemaVersion: 4,
    displayCurrency: CurrencyCode.NIO,
    theme: ThemeMode.LIGHT,
    exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    fixedIncomes: [],
    variableIncomes: [],
    expenses: [],
    dailyExpenses: [],
    goals: [],
    monthlyFixedSnapshots: {},
    updatedAt: nowIso,
  };
}
