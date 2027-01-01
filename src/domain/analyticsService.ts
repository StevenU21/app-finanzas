import Decimal from 'decimal.js';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from './categories';
import {
  formatMonthLabel,
  getDaysElapsedInMonth,
  isoToLocalDayOfMonth,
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

function isFixedItemActiveInMonth(createdAtIso: string, monthKey: string): boolean {
  const createdMonthKey = isoToLocalMonthKey(createdAtIso);
  return createdMonthKey !== null && createdMonthKey <= monthKey;
}

function resolveFixedExpenseTotalForMonth(
  state: BudgetState,
  monthKey: string,
  now: Date,
): Decimal {
  const currentMonthKey = toLocalMonthKey(now);
  const snapshot = state.monthlyFixedSnapshots[monthKey];
  if (monthKey < currentMonthKey && snapshot) {
    return MoneyService.clampNonNegative(MoneyService.parseDecimal(snapshot.fixedExpensesTotalNio));
  }

  return state.expenses.reduce((sum, item) => {
    if (!isFixedItemActiveInMonth(item.createdAt, monthKey)) {
      return sum;
    }
    return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio)));
  }, new Decimal(0));
}

function resolveFixedIncomeForMonth(
  state: BudgetState,
  monthKey: string,
  now: Date,
): {
  readonly totalDec: Decimal;
  readonly byCategory: Map<IncomeCategory, { total: Decimal; count: number }>;
} {
  const currentMonthKey = toLocalMonthKey(now);
  const byCategory = new Map<IncomeCategory, { total: Decimal; count: number }>();
  const snapshot = state.monthlyFixedSnapshots[monthKey];

  if (monthKey < currentMonthKey && snapshot) {
    for (const [catKey, entry] of Object.entries(snapshot.fixedIncomesByCategory)) {
      if (!entry) continue;
      const cat = catKey as IncomeCategory;
      byCategory.set(cat, {
        total: MoneyService.clampNonNegative(MoneyService.parseDecimal(entry.totalNio)),
        count: entry.count,
      });
    }
    return {
      totalDec: MoneyService.clampNonNegative(MoneyService.parseDecimal(snapshot.fixedIncomesTotalNio)),
      byCategory,
    };
  }

  let totalDec = new Decimal(0);
  for (const item of state.fixedIncomes) {
    if (!isFixedItemActiveInMonth(item.createdAt, monthKey)) {
      continue;
    }
    const amount = MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio));
    totalDec = totalDec.plus(amount);
    const existing = byCategory.get(item.category);
    if (existing) {
      existing.total = existing.total.plus(amount);
      existing.count += 1;
    } else {
      byCategory.set(item.category, { total: amount, count: 1 });
    }
  }

  return { totalDec, byCategory };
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
  now: Date,
): MonthlyComparisonPoint {
  const fixedTotalDec = resolveFixedExpenseTotalForMonth(state, monthKey, now);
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
  now: Date,
): MonthlyIncomeComparisonPoint {
  const { totalDec: fixedTotalDec } = resolveFixedIncomeForMonth(state, monthKey, now);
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

function sumOccurredInMonthUpToDay<T extends { readonly occurredAt: string; readonly amountNio: string }>(
  items: readonly T[],
  monthKey: string,
  cutoffDay: number | null,
): string {
  const total = items.reduce((sum, item) => {
    if (isoToLocalMonthKey(item.occurredAt) !== monthKey) {
      return sum;
    }
    if (cutoffDay !== null) {
      const day = isoToLocalDayOfMonth(item.occurredAt);
      if (day === null || day > cutoffDay) {
        return sum;
      }
    }
    return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio)));
  }, new Decimal(0));
  return total.toFixed(4);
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
    return sumOccurredInMonthUpToDay(dailyExpenses, monthKey, null);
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
    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);
    const series: MonthlyComparisonPoint[] = [];
    for (let offset = -(monthsCount - 1); offset <= 0; offset += 1) {
      const monthKey = shiftMonthKey(windowEnd, offset);
      series.push(buildExpenseMonthPoint(state, monthKey, now));
    }
    return series;
  },

  calculateMonthDashboard(
    state: BudgetState,
    selectedMonthKey: string,
    now: Date = new Date(),
  ): MonthDashboardData {
    const currentMonthKey = toLocalMonthKey(now);
    const selectedPoint = buildExpenseMonthPoint(state, selectedMonthKey, now);
    const dailyTotalDec = MoneyService.parseDecimal(selectedPoint.dailyTotalNio);
    const daysElapsed = getDaysElapsedInMonth(selectedMonthKey, now);
    const dailyAverageNio = daysElapsed > 0 ? dailyTotalDec.div(daysElapsed).toFixed(4) : null;

    const isCurrentMonth = selectedMonthKey === currentMonthKey;
    const comparisonCutoffDay = isCurrentMonth ? Math.max(1, now.getDate()) : null;
    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const previousMonthDailyTotalNio = sumOccurredInMonthUpToDay(
      state.dailyExpenses,
      prevMonthKey,
      comparisonCutoffDay,
    );
    const prevDailyDec = MoneyService.parseDecimal(previousMonthDailyTotalNio);

    const vsPreviousMonthPct = prevDailyDec.greaterThan(0)
      ? dailyTotalDec.minus(prevDailyDec).div(prevDailyDec).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : null;

    const categories = this.calculateCategoryBreakdown(state.dailyExpenses, selectedMonthKey);
    const topCategory =
      categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const monthlySeries = this.calculateMonthlyComparison(state, selectedMonthKey, 6, now);

    const historyKeys = new Set<string>([currentMonthKey, selectedMonthKey]);
    for (const item of state.dailyExpenses) {
      const key = isoToLocalMonthKey(item.occurredAt);
      if (key) historyKeys.add(key);
    }
    for (const goal of state.goals) {
      for (const contrib of goal.contributions) {
        const key = isoToLocalMonthKey(contrib.createdAt);
        if (key) historyKeys.add(key);
      }
    }
    for (const snapKey of Object.keys(state.monthlyFixedSnapshots)) {
      historyKeys.add(snapKey);
    }

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildExpenseMonthPoint(state, key, now));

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
      comparisonCutoffDay,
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
    return sumOccurredInMonthUpToDay(variableIncomes, monthKey, null);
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
    now: Date = new Date(),
  ): readonly IncomeCategoryBreakdownItem[] {
    const monthVarItems = this.getVariableIncomesForMonth(state.variableIncomes, monthKey);
    const { totalDec: fixedTotalDec, byCategory: fixedByCat } = resolveFixedIncomeForMonth(state, monthKey, now);
    const totalsByCat = new Map<IncomeCategory, { total: Decimal; count: number }>();

    for (const cat of INCOME_CATEGORIES) {
      const fixedEntry = fixedByCat.get(cat.code);
      totalsByCat.set(cat.code, {
        total: fixedEntry ? fixedEntry.total : new Decimal(0),
        count: fixedEntry ? fixedEntry.count : 0,
      });
    }

    let grandTotal = fixedTotalDec;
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
    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);
    const series: MonthlyIncomeComparisonPoint[] = [];
    for (let offset = -(monthsCount - 1); offset <= 0; offset += 1) {
      const monthKey = shiftMonthKey(windowEnd, offset);
      series.push(buildIncomeMonthPoint(state, monthKey, now));
    }
    return series;
  },

  calculateIncomeDashboard(
    state: BudgetState,
    selectedMonthKey: string,
    now: Date = new Date(),
  ): IncomeDashboardData {
    const currentMonthKey = toLocalMonthKey(now);
    const selectedPoint = buildIncomeMonthPoint(state, selectedMonthKey, now);
    const variableTotalDec = MoneyService.parseDecimal(selectedPoint.variableTotalNio);

    const isCurrentMonth = selectedMonthKey === currentMonthKey;
    const comparisonCutoffDay = isCurrentMonth ? Math.max(1, now.getDate()) : null;
    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const previousMonthVariableTotalNio = sumOccurredInMonthUpToDay(
      state.variableIncomes,
      prevMonthKey,
      comparisonCutoffDay,
    );
    const prevVarDec = MoneyService.parseDecimal(previousMonthVariableTotalNio);

    const vsPreviousMonthPct = prevVarDec.greaterThan(0)
      ? variableTotalDec.minus(prevVarDec).div(prevVarDec).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : null;

    const categories = this.calculateIncomeCategoryBreakdown(state, selectedMonthKey, now);
    const topCategory =
      categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const { byCategory: resolvedFixedByCat } = resolveFixedIncomeForMonth(state, selectedMonthKey, now);
    let fixedCount = 0;
    for (const entry of resolvedFixedByCat.values()) {
      fixedCount += entry.count;
    }

    const monthlySeries = this.calculateMonthlyIncomeComparison(state, selectedMonthKey, 6, now);

    const historyKeys = new Set<string>([currentMonthKey, selectedMonthKey]);
    for (const item of state.variableIncomes) {
      const key = isoToLocalMonthKey(item.occurredAt);
      if (key) historyKeys.add(key);
    }
    for (const snapKey of Object.keys(state.monthlyFixedSnapshots)) {
      historyKeys.add(snapKey);
    }

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildIncomeMonthPoint(state, key, now));

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      variableTotalNio: selectedPoint.variableTotalNio,
      fixedTotalNio: selectedPoint.fixedTotalNio,
      combinedTotalNio: selectedPoint.combinedTotalNio,
      transactionCount: selectedPoint.transactionCount,
      fixedCount,
      previousMonthVariableTotalNio,
      comparisonCutoffDay,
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
