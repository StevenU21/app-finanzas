import Decimal from 'decimal.js';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from './categories';
import {
  formatMonthLabel,
  getDaysElapsedInMonth,
  isoToLocalMonthKey,
  shiftMonthKey,
  toLocalMonthKey,
} from './dateUtils';
import type {
  BudgetState,
  CategoryBreakdownItem,
  DailyExpenseItem,
  GoalItem,
  IncomeCategoryBreakdownItem,
  IncomeDashboardData,
  MonthDashboardData,
  MonthlyComparisonPoint,
  MonthlyIncomeComparisonPoint,
  VariableIncomeItem,
} from './dtos';
import { ExpenseCategory, IncomeCategory } from './enums';
import { INCOME_CATEGORIES, INCOME_CATEGORY_META_MAP } from './incomeCategories';
import { MoneyService } from './money';

export interface RecentActivityItem {
  readonly id: string;
  readonly kind: 'income' | 'expense';
  readonly title: string;
  readonly categoryLabel: string;
  readonly categoryIcon: string;
  readonly badgeClass: string;
  readonly amountNio: string;
  readonly occurredAt: string;
}

function resolveChartWindowEnd(selectedMonthKey: string, monthsCount: number, now: Date): string {
  const currentMonthKey = toLocalMonthKey(now);
  const minWindowStart = shiftMonthKey(currentMonthKey, -(monthsCount - 1));
  if (selectedMonthKey <= currentMonthKey && selectedMonthKey >= minWindowStart) {
    return currentMonthKey;
  }
  return selectedMonthKey;
}

function calculateGoalContributionsForMonthDec(
  goals: readonly GoalItem[],
  monthKey: string,
): Decimal {
  return goals.reduce((goalSum, goal) => {
    const contribInMonth = goal.contributions.reduce((cSum, contrib) => {
      if (isoToLocalMonthKey(contrib.createdAt) !== monthKey) {
        return cSum;
      }
      return cSum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(contrib.amountNio)));
    }, new Decimal(0));
    return goalSum.plus(contribInMonth);
  }, new Decimal(0));
}

function buildExpenseMonthPoint(
  state: BudgetState,
  monthKey: string,
  fixedTotalDec: Decimal,
): MonthlyComparisonPoint {
  const monthItems = state.dailyExpenses.filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey);
  const dailyTotalDec = monthItems.reduce(
    (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
    new Decimal(0),
  );
  const goalContribDec = calculateGoalContributionsForMonthDec(state.goals, monthKey);

  return {
    monthKey,
    shortLabel: formatMonthLabel(monthKey, true),
    fullLabel: formatMonthLabel(monthKey, false),
    dailyTotalNio: dailyTotalDec.toFixed(4),
    fixedTotalNio: fixedTotalDec.toFixed(4),
    goalContributionsNio: goalContribDec.toFixed(4),
    combinedTotalNio: dailyTotalDec.plus(fixedTotalDec).plus(goalContribDec).toFixed(4),
    transactionCount: monthItems.length,
  };
}

function buildIncomeMonthPoint(
  state: BudgetState,
  monthKey: string,
  fixedTotalDec: Decimal,
): MonthlyIncomeComparisonPoint {
  const monthItems = state.variableIncomes.filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey);
  const variableTotalDec = monthItems.reduce(
    (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
    new Decimal(0),
  );

  return {
    monthKey,
    shortLabel: formatMonthLabel(monthKey, true),
    fullLabel: formatMonthLabel(monthKey, false),
    variableTotalNio: variableTotalDec.toFixed(4),
    fixedTotalNio: fixedTotalDec.toFixed(4),
    combinedTotalNio: variableTotalDec.plus(fixedTotalDec).toFixed(4),
    transactionCount: monthItems.length,
  };
}

export const AnalyticsService = {
  // ==========================================
  // EXPENSE ANALYTICS
  // ==========================================
  getDailyExpensesForMonth(
    dailyExpenses: readonly DailyExpenseItem[],
    monthKey: string,
    categoryFilter: ExpenseCategory | 'ALL' = 'ALL',
  ): readonly DailyExpenseItem[] {
    return dailyExpenses
      .filter((item) => {
        if (isoToLocalMonthKey(item.occurredAt) !== monthKey) {
          return false;
        }
        return categoryFilter === 'ALL' || item.category === categoryFilter;
      })
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  },

  calculateMonthDailyTotalNio(dailyExpenses: readonly DailyExpenseItem[], monthKey: string): string {
    const total = dailyExpenses.reduce((sum, item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== monthKey) {
        return sum;
      }
      return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio)));
    }, new Decimal(0));
    return total.toFixed(4);
  },

  calculateCategoryBreakdown(
    dailyExpenses: readonly DailyExpenseItem[],
    monthKey: string,
  ): readonly CategoryBreakdownItem[] {
    const monthItems = this.getDailyExpensesForMonth(dailyExpenses, monthKey);
    const totalsByCat = new Map<ExpenseCategory, { total: Decimal; count: number }>();

    for (const cat of EXPENSE_CATEGORIES) {
      totalsByCat.set(cat.code, { total: new Decimal(0), count: 0 });
    }

    let grandTotal = new Decimal(0);
    for (const item of monthItems) {
      const amount = MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio));
      grandTotal = grandTotal.plus(amount);
      const entry = totalsByCat.get(item.category);
      if (entry) {
        entry.total = entry.total.plus(amount);
        entry.count += 1;
      }
    }

    const breakdown: CategoryBreakdownItem[] = EXPENSE_CATEGORIES.map((cat) => {
      const entry = totalsByCat.get(cat.code) ?? { total: new Decimal(0), count: 0 };
      const percent = grandTotal.greaterThan(0)
        ? entry.total.div(grandTotal).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
        : 0;

      return {
        category: cat.code,
        totalNio: entry.total.toFixed(4),
        count: entry.count,
        percent,
      };
    });

    return breakdown.sort((a, b) => {
      const diff = MoneyService.parseDecimal(b.totalNio).comparedTo(MoneyService.parseDecimal(a.totalNio));
      if (diff !== 0) {
        return diff;
      }
      return b.count - a.count;
    });
  },

  calculateMonthlyComparison(
    state: BudgetState,
    selectedMonthKey: string,
    monthsCount = 6,
    now: Date = new Date(),
  ): readonly MonthlyComparisonPoint[] {
    const fixedTotalDec = state.expenses.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );

    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);
    const series: MonthlyComparisonPoint[] = [];
    for (let offset = -(monthsCount - 1); offset <= 0; offset += 1) {
      const monthKey = shiftMonthKey(windowEnd, offset);
      series.push(buildExpenseMonthPoint(state, monthKey, fixedTotalDec));
    }
    return series;
  },

  calculateMonthDashboard(
    state: BudgetState,
    selectedMonthKey: string,
    now: Date = new Date(),
  ): MonthDashboardData {
    const fixedTotalDec = state.expenses.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );

    const selectedPoint = buildExpenseMonthPoint(state, selectedMonthKey, fixedTotalDec);
    const dailyTotalDec = MoneyService.parseDecimal(selectedPoint.dailyTotalNio);
    const daysElapsed = getDaysElapsedInMonth(selectedMonthKey, now);
    const dailyAverageNio = dailyTotalDec.div(daysElapsed).toFixed(4);

    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const previousMonthDailyTotalNio = this.calculateMonthDailyTotalNio(state.dailyExpenses, prevMonthKey);
    const prevDailyDec = MoneyService.parseDecimal(previousMonthDailyTotalNio);

    const vsPreviousMonthPct = prevDailyDec.greaterThan(0)
      ? dailyTotalDec.minus(prevDailyDec).div(prevDailyDec).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : null;

    const categories = this.calculateCategoryBreakdown(state.dailyExpenses, selectedMonthKey);
    const topCategory =
      categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const monthlySeries = this.calculateMonthlyComparison(state, selectedMonthKey, 6, now);

    const historyKeys = new Set<string>([toLocalMonthKey(now), selectedMonthKey]);
    for (const item of state.dailyExpenses) {
      historyKeys.add(isoToLocalMonthKey(item.occurredAt, now));
    }
    for (const goal of state.goals) {
      for (const contrib of goal.contributions) {
        historyKeys.add(isoToLocalMonthKey(contrib.createdAt, now));
      }
    }

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildExpenseMonthPoint(state, key, fixedTotalDec));

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      dailyTotalNio: selectedPoint.dailyTotalNio,
      fixedTotalNio: selectedPoint.fixedTotalNio,
      goalContributionsNio: selectedPoint.goalContributionsNio,
      combinedTotalNio: selectedPoint.combinedTotalNio,
      transactionCount: selectedPoint.transactionCount,
      dailyAverageNio,
      previousMonthDailyTotalNio,
      vsPreviousMonthPct,
      topCategory,
      categories,
      monthlySeries,
      monthlyHistoryTable,
    };
  },

  // ==========================================
  // INCOME ANALYTICS
  // ==========================================
  getVariableIncomesForMonth(
    variableIncomes: readonly VariableIncomeItem[],
    monthKey: string,
    categoryFilter: IncomeCategory | 'ALL' = 'ALL',
  ): readonly VariableIncomeItem[] {
    return variableIncomes
      .filter((item) => {
        if (isoToLocalMonthKey(item.occurredAt) !== monthKey) {
          return false;
        }
        return categoryFilter === 'ALL' || item.category === categoryFilter;
      })
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  },

  calculateMonthVariableIncomeTotalNio(variableIncomes: readonly VariableIncomeItem[], monthKey: string): string {
    const total = variableIncomes.reduce((sum, item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== monthKey) {
        return sum;
      }
      return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio)));
    }, new Decimal(0));
    return total.toFixed(4);
  },

  calculateFixedIncomeTotalNio(state: BudgetState): string {
    const total = state.fixedIncomes.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );
    return total.toFixed(4);
  },

  calculateIncomeCategoryBreakdown(
    state: BudgetState,
    monthKey: string,
  ): readonly IncomeCategoryBreakdownItem[] {
    const monthVarItems = this.getVariableIncomesForMonth(state.variableIncomes, monthKey);
    const totalsByCat = new Map<IncomeCategory, { total: Decimal; count: number }>();

    for (const cat of INCOME_CATEGORIES) {
      totalsByCat.set(cat.code, { total: new Decimal(0), count: 0 });
    }

    let grandTotal = new Decimal(0);
    for (const fixed of state.fixedIncomes) {
      const amount = MoneyService.clampNonNegative(MoneyService.parseDecimal(fixed.amountNio));
      grandTotal = grandTotal.plus(amount);
      const entry = totalsByCat.get(fixed.category);
      if (entry) {
        entry.total = entry.total.plus(amount);
        entry.count += 1;
      }
    }

    for (const item of monthVarItems) {
      const amount = MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio));
      grandTotal = grandTotal.plus(amount);
      const entry = totalsByCat.get(item.category);
      if (entry) {
        entry.total = entry.total.plus(amount);
        entry.count += 1;
      }
    }

    const breakdown: IncomeCategoryBreakdownItem[] = INCOME_CATEGORIES.map((cat) => {
      const entry = totalsByCat.get(cat.code) ?? { total: new Decimal(0), count: 0 };
      const percent = grandTotal.greaterThan(0)
        ? entry.total.div(grandTotal).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
        : 0;

      return {
        category: cat.code,
        totalNio: entry.total.toFixed(4),
        count: entry.count,
        percent,
      };
    });

    return breakdown.sort((a, b) => {
      const diff = MoneyService.parseDecimal(b.totalNio).comparedTo(MoneyService.parseDecimal(a.totalNio));
      if (diff !== 0) {
        return diff;
      }
      return b.count - a.count;
    });
  },

  calculateMonthlyIncomeComparison(
    state: BudgetState,
    selectedMonthKey: string,
    monthsCount = 6,
    now: Date = new Date(),
  ): readonly MonthlyIncomeComparisonPoint[] {
    const fixedTotalDec = state.fixedIncomes.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );

    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);
    const series: MonthlyIncomeComparisonPoint[] = [];
    for (let offset = -(monthsCount - 1); offset <= 0; offset += 1) {
      const monthKey = shiftMonthKey(windowEnd, offset);
      series.push(buildIncomeMonthPoint(state, monthKey, fixedTotalDec));
    }
    return series;
  },

  calculateIncomeDashboard(
    state: BudgetState,
    selectedMonthKey: string,
    now: Date = new Date(),
  ): IncomeDashboardData {
    const fixedTotalDec = state.fixedIncomes.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );

    const selectedPoint = buildIncomeMonthPoint(state, selectedMonthKey, fixedTotalDec);
    const variableTotalDec = MoneyService.parseDecimal(selectedPoint.variableTotalNio);

    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const previousMonthVariableTotalNio = this.calculateMonthVariableIncomeTotalNio(
      state.variableIncomes,
      prevMonthKey,
    );
    const prevVarDec = MoneyService.parseDecimal(previousMonthVariableTotalNio);

    const vsPreviousMonthPct = prevVarDec.greaterThan(0)
      ? variableTotalDec.minus(prevVarDec).div(prevVarDec).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : null;

    const categories = this.calculateIncomeCategoryBreakdown(state, selectedMonthKey);
    const topCategory =
      categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const monthlySeries = this.calculateMonthlyIncomeComparison(state, selectedMonthKey, 6, now);

    const historyKeys = new Set<string>([toLocalMonthKey(now), selectedMonthKey]);
    for (const item of state.variableIncomes) {
      historyKeys.add(isoToLocalMonthKey(item.occurredAt, now));
    }

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildIncomeMonthPoint(state, key, fixedTotalDec));

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      variableTotalNio: selectedPoint.variableTotalNio,
      fixedTotalNio: selectedPoint.fixedTotalNio,
      combinedTotalNio: selectedPoint.combinedTotalNio,
      transactionCount: selectedPoint.transactionCount,
      fixedCount: state.fixedIncomes.length,
      previousMonthVariableTotalNio,
      vsPreviousMonthPct,
      topCategory,
      categories,
      monthlySeries,
      monthlyHistoryTable,
    };
  },

  getRecentMonthlyActivity(
    state: BudgetState,
    monthKey: string,
    limit = 5,
  ): readonly RecentActivityItem[] {
    const incomeActivities: RecentActivityItem[] = state.variableIncomes
      .filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey)
      .map((item) => {
        const meta = INCOME_CATEGORY_META_MAP[item.category];
        return {
          id: item.id,
          kind: 'income',
          title: item.detail,
          categoryLabel: meta.label,
          categoryIcon: meta.icon,
          badgeClass: meta.badgeClass,
          amountNio: item.amountNio,
          occurredAt: item.occurredAt,
        };
      });

    const expenseActivities: RecentActivityItem[] = state.dailyExpenses
      .filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey)
      .map((item) => {
        const meta = CATEGORY_META_MAP[item.category];
        return {
          id: item.id,
          kind: 'expense',
          title: item.detail,
          categoryLabel: meta.label,
          categoryIcon: meta.icon,
          badgeClass: meta.badgeClass,
          amountNio: item.amountNio,
          occurredAt: item.occurredAt,
        };
      });

    return [...incomeActivities, ...expenseActivities]
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
      .slice(0, limit);
  },
};
