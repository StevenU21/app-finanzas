import { CurrencyCode, ExpenseCategory, IncomeCategory } from './enums';

export const DEFAULT_EXCHANGE_RATE_NIO_PER_USD = '36.62';

export interface FixedIncomeItem {
  readonly id: string;
  readonly name: string;
  readonly amountNio: string;
  readonly category: IncomeCategory;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface VariableIncomeItem {
  readonly id: string;
  readonly detail: string;
  readonly amountNio: string;
  readonly category: IncomeCategory;
  readonly occurredAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ExpenseItem {
  readonly id: string;
  readonly name: string;
  readonly amountNio: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DailyExpenseItem {
  readonly id: string;
  readonly detail: string;
  readonly amountNio: string;
  readonly category: ExpenseCategory;
  readonly occurredAt: string;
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
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BudgetState {
  readonly schemaVersion: 4;
  readonly displayCurrency: CurrencyCode;
  readonly exchangeRateNioPerUsd: string;
  readonly fixedIncomes: readonly FixedIncomeItem[];
  readonly variableIncomes: readonly VariableIncomeItem[];
  readonly expenses: readonly ExpenseItem[];
  readonly dailyExpenses: readonly DailyExpenseItem[];
  readonly goals: readonly GoalItem[];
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
  readonly dailyAverageNio: string;
  readonly previousMonthDailyTotalNio: string;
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
    exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    fixedIncomes: [
      {
        id: 'finc-1',
        name: 'Salario Mensual',
        amountNio: '25000.0000',
        category: IncomeCategory.SALARIO,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    variableIncomes: [],
    expenses: [
      {
        id: 'exp-1',
        name: 'Comida y Supermercado',
        amountNio: '7500.0000',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'exp-2',
        name: 'Servicios (Luz, Agua, Internet)',
        amountNio: '3000.0000',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'exp-3',
        name: 'Transporte',
        amountNio: '2500.0000',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'exp-4',
        name: 'Entretenimiento',
        amountNio: '2000.0000',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    dailyExpenses: [],
    goals: [
      {
        id: 'goal-1',
        name: 'Laptop Nueva',
        targetNio: '32000.0000',
        monthlyNio: '4000.0000',
        savedNio: '8000.0000',
        contributions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'goal-2',
        name: 'Fondo de Emergencia',
        targetNio: '50000.0000',
        monthlyNio: '3500.0000',
        savedNio: '15000.0000',
        contributions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    updatedAt: nowIso,
  };
}
