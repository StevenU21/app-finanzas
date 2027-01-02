import type { ExpenseCategory, IncomeCategory } from '../shared/enums';
import type { MonthKey, NioDecimalString } from '../shared/types';

export interface BudgetSummary {
  // Disponible consolidado actual (derivado directamente de los saldos nativos de cuentas)
  readonly availableTotalNio: NioDecimalString;
  readonly isTotalNegative: boolean;

  // Mes actual (métricas puras de dominio, sin anchos CSS ni textos de presentación)
  readonly totalIncomeNio: NioDecimalString;
  readonly totalDailyExpensesNio: NioDecimalString;
  readonly totalGoalContributionsNio: NioDecimalString;
  readonly plannedGoalsMonthlyNio: NioDecimalString;
  readonly totalOutflowNio: NioDecimalString;
  readonly dailyPct: string;
  readonly goalsPct: string;
  readonly allocatedPct: string;
  readonly isMonthlyExceeded: boolean;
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
  readonly goalContributionsNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
}

export interface MonthDashboardData {
  readonly selectedMonthKey: MonthKey;
  readonly monthLabel: string;
  readonly dailyTotalNio: NioDecimalString;
  readonly goalContributionsNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
  readonly dailyAverageNio: NioDecimalString | null;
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
  readonly totalNio: NioDecimalString;
  readonly transactionCount: number;
}

export interface IncomeDashboardData {
  readonly selectedMonthKey: MonthKey;
  readonly monthLabel: string;
  readonly totalNio: NioDecimalString;
  readonly transactionCount: number;
  readonly averagePerMovementNio: NioDecimalString | null;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: IncomeCategoryBreakdownItem | null;
  readonly categories: readonly IncomeCategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyIncomeComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyIncomeComparisonPoint[];
}
