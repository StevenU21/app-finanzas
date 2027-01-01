import Decimal from 'decimal.js';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from './categories';
import {
  formatMonthLabel,
  getDaysElapsedInMonth,
  isoToLocalDayOfMonth,
  isoToLocalMonthKey,
  shiftMonthKey,
  toLocalMonthKey,
  tryParseMonthKey,
} from './dateUtils';
import type {
  BudgetState,
  CategoryBreakdownItem,
  DailyExpenseItem,
  GoalItem,
  IncomeCategoryBreakdownItem,
  IncomeDashboardData,
  IsoTimestampString,
  MonthDashboardData,
  MonthKey,
  MonthlyComparisonPoint,
  MonthlyIncomeComparisonPoint,
  NioDecimalString,
  VariableIncomeItem,
} from './dtos';
import { ExpenseCategory, IncomeCategory } from './enums';
import { isFixedItemActiveInMonth } from './fixedSnapshot';
import { INCOME_CATEGORIES, INCOME_CATEGORY_META_MAP } from './incomeCategories';
import { MoneyService } from './money';

const ZERO = new Decimal(0);

interface CategoryBucket {
  total: Decimal;
  count: number;
}

interface MonthBucket<T> {
  readonly items: T[];
  totalDec: Decimal;
}

export type RecentActivityItem =
  | {
      readonly id: string;
      readonly kind: 'income';
      readonly title: string;
      readonly category: IncomeCategory;
      readonly categoryLabel: string;
      readonly amountNio: NioDecimalString;
      readonly occurredAt: IsoTimestampString;
    }
  | {
      readonly id: string;
      readonly kind: 'expense';
      readonly title: string;
      readonly category: ExpenseCategory;
      readonly categoryLabel: string;
      readonly amountNio: NioDecimalString;
      readonly occurredAt: IsoTimestampString;
    };

function resolveChartWindowEnd(selectedMonthKey: MonthKey, monthsCount: number, now: Date): MonthKey {
  const currentMonthKey = toLocalMonthKey(now);
  const minWindowStart = shiftMonthKey(currentMonthKey, -(monthsCount - 1));
  if (selectedMonthKey <= currentMonthKey && selectedMonthKey >= minWindowStart) {
    return currentMonthKey;
  }
  return selectedMonthKey;
}

function groupByMonth<T extends { readonly occurredAt: IsoTimestampString; readonly amountNio: NioDecimalString }>(
  items: readonly T[],
): Map<MonthKey, MonthBucket<T>> {
  const buckets = new Map<MonthKey, MonthBucket<T>>();
  for (const item of items) {
    const key = isoToLocalMonthKey(item.occurredAt);
    if (!key) {
      continue;
    }
    const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(item);
      existing.totalDec = existing.totalDec.plus(amount);
    } else {
      buckets.set(key, { items: [item], totalDec: amount });
    }
  }
  return buckets;
}

function groupGoalContributionsByMonth(goals: readonly GoalItem[]): Map<MonthKey, Decimal> {
  const totals = new Map<MonthKey, Decimal>();
  for (const goal of goals) {
    for (const contrib of goal.contributions) {
      const key = isoToLocalMonthKey(contrib.createdAt);
      if (!key) {
        continue;
      }
      const amount = MoneyService.toNonNegativeDecimal(contrib.amountNio);
      totals.set(key, (totals.get(key) ?? ZERO).plus(amount));
    }
  }
  return totals;
}

function sumBucketUpToDay<T extends { readonly occurredAt: IsoTimestampString; readonly amountNio: NioDecimalString }>(
  bucket: MonthBucket<T> | undefined,
  cutoffDay: number | null,
): Decimal {
  if (!bucket) {
    return ZERO;
  }
  if (cutoffDay === null) {
    return bucket.totalDec;
  }
  let total = ZERO;
  for (const item of bucket.items) {
    const day = isoToLocalDayOfMonth(item.occurredAt);
    if (day !== null && day <= cutoffDay) {
      total = total.plus(MoneyService.toNonNegativeDecimal(item.amountNio));
    }
  }
  return total;
}

function filterTransactionsForMonth<
  C extends string,
  T extends { readonly occurredAt: IsoTimestampString; readonly category: C },
>(items: readonly T[], monthKey: MonthKey, categoryFilter: C | 'ALL'): readonly T[] {
  return items
    .filter((item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== monthKey) {
        return false;
      }
      return categoryFilter === 'ALL' || item.category === categoryFilter;
    })
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
}

function addToCategoryBucket<C extends string>(
  map: Map<C, CategoryBucket>,
  category: C,
  amount: Decimal,
): void {
  const entry = map.get(category);
  if (entry) {
    entry.total = entry.total.plus(amount);
    entry.count += 1;
  }
}

function buildCategoryBreakdown<C extends string>(
  catalog: readonly { readonly code: C }[],
  totalsByCat: Map<C, CategoryBucket>,
  grandTotal: Decimal,
): { readonly category: C; readonly totalNio: NioDecimalString; readonly count: number; readonly percent: number }[] {
  return catalog
    .map((cat) => {
      const entry = totalsByCat.get(cat.code) ?? { total: ZERO, count: 0 };
      const percent = grandTotal.greaterThan(0)
        ? entry.total.div(grandTotal).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
        : 0;
      return {
        category: cat.code,
        totalNio: MoneyService.toBaseNioString(entry.total),
        count: entry.count,
        percent,
      };
    })
    .sort((a, b) => {
      const diff = MoneyService.parseDecimal(b.totalNio).comparedTo(MoneyService.parseDecimal(a.totalNio));
      return diff !== 0 ? diff : b.count - a.count;
    });
}

function buildMonthlySeries<TPoint>(
  windowEnd: MonthKey,
  monthsCount: number,
  buildPoint: (monthKey: MonthKey) => TPoint,
): readonly TPoint[] {
  const series: TPoint[] = [];
  for (let offset = -(monthsCount - 1); offset <= 0; offset += 1) {
    series.push(buildPoint(shiftMonthKey(windowEnd, offset)));
  }
  return series;
}

function computeDeltaPct(currentDec: Decimal, previousDec: Decimal): number | null {
  if (previousDec.lessThanOrEqualTo(0)) {
    return null;
  }
  return currentDec
    .minus(previousDec)
    .div(previousDec)
    .times(100)
    .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    .toNumber();
}

function resolveFixedExpenseTotalForMonth(
  state: BudgetState,
  monthKey: MonthKey,
  currentMonthKey: MonthKey,
): Decimal {
  const snapshot = state.monthlyFixedSnapshots[monthKey];
  if (monthKey < currentMonthKey && snapshot) {
    return MoneyService.toNonNegativeDecimal(snapshot.fixedExpensesTotalNio);
  }
  return state.expenses.reduce((sum, item) => {
    if (!isFixedItemActiveInMonth(item.createdAt, monthKey)) {
      return sum;
    }
    return sum.plus(MoneyService.toNonNegativeDecimal(item.amountNio));
  }, ZERO);
}

function resolveFixedIncomeForMonth(
  state: BudgetState,
  monthKey: MonthKey,
  currentMonthKey: MonthKey,
): { readonly totalDec: Decimal; readonly byCategory: Map<IncomeCategory, CategoryBucket> } {
  const byCategory = new Map<IncomeCategory, CategoryBucket>();
  const snapshot = state.monthlyFixedSnapshots[monthKey];

  if (monthKey < currentMonthKey && snapshot) {
    for (const [catKey, entry] of Object.entries(snapshot.fixedIncomesByCategory)) {
      if (!entry) continue;
      byCategory.set(catKey as IncomeCategory, {
        total: MoneyService.toNonNegativeDecimal(entry.totalNio),
        count: entry.count,
      });
    }
    return {
      totalDec: MoneyService.toNonNegativeDecimal(snapshot.fixedIncomesTotalNio),
      byCategory,
    };
  }

  let totalDec = ZERO;
  for (const item of state.fixedIncomes) {
    if (!isFixedItemActiveInMonth(item.createdAt, monthKey)) {
      continue;
    }
    const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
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

function buildExpensePointFromBuckets(
  state: BudgetState,
  monthKey: MonthKey,
  currentMonthKey: MonthKey,
  expenseBuckets: Map<MonthKey, MonthBucket<DailyExpenseItem>>,
  goalContribByMonth: Map<MonthKey, Decimal>,
): MonthlyComparisonPoint {
  const bucket = expenseBuckets.get(monthKey);
  const dailyTotalDec = bucket ? bucket.totalDec : ZERO;
  const fixedTotalDec = resolveFixedExpenseTotalForMonth(state, monthKey, currentMonthKey);
  const goalContribDec = goalContribByMonth.get(monthKey) ?? ZERO;

  return {
    monthKey,
    shortLabel: formatMonthLabel(monthKey, true),
    fullLabel: formatMonthLabel(monthKey, false),
    dailyTotalNio: MoneyService.toBaseNioString(dailyTotalDec),
    fixedTotalNio: MoneyService.toBaseNioString(fixedTotalDec),
    goalContributionsNio: MoneyService.toBaseNioString(goalContribDec),
    combinedTotalNio: MoneyService.toBaseNioString(dailyTotalDec.plus(fixedTotalDec).plus(goalContribDec)),
    transactionCount: bucket ? bucket.items.length : 0,
  };
}

function buildIncomePointFromBuckets(
  state: BudgetState,
  monthKey: MonthKey,
  currentMonthKey: MonthKey,
  incomeBuckets: Map<MonthKey, MonthBucket<VariableIncomeItem>>,
): MonthlyIncomeComparisonPoint {
  const bucket = incomeBuckets.get(monthKey);
  const variableTotalDec = bucket ? bucket.totalDec : ZERO;
  const { totalDec: fixedTotalDec } = resolveFixedIncomeForMonth(state, monthKey, currentMonthKey);

  return {
    monthKey,
    shortLabel: formatMonthLabel(monthKey, true),
    fullLabel: formatMonthLabel(monthKey, false),
    variableTotalNio: MoneyService.toBaseNioString(variableTotalDec),
    fixedTotalNio: MoneyService.toBaseNioString(fixedTotalDec),
    combinedTotalNio: MoneyService.toBaseNioString(variableTotalDec.plus(fixedTotalDec)),
    transactionCount: bucket ? bucket.items.length : 0,
  };
}

function buildExpenseBreakdownFromItems(
  monthItems: readonly DailyExpenseItem[],
): readonly CategoryBreakdownItem[] {
  const totalsByCat = new Map<ExpenseCategory, CategoryBucket>();
  for (const cat of EXPENSE_CATEGORIES) {
    totalsByCat.set(cat.code, { total: ZERO, count: 0 });
  }

  let grandTotal = ZERO;
  for (const item of monthItems) {
    const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
    grandTotal = grandTotal.plus(amount);
    addToCategoryBucket(totalsByCat, item.category, amount);
  }

  return buildCategoryBreakdown(EXPENSE_CATEGORIES, totalsByCat, grandTotal);
}

function buildIncomeBreakdownFromItems(
  state: BudgetState,
  monthKey: MonthKey,
  currentMonthKey: MonthKey,
  monthVarItems: readonly VariableIncomeItem[],
): { readonly categories: readonly IncomeCategoryBreakdownItem[]; readonly fixedCount: number } {
  const { totalDec: fixedTotalDec, byCategory: fixedByCat } = resolveFixedIncomeForMonth(
    state,
    monthKey,
    currentMonthKey,
  );
  const totalsByCat = new Map<IncomeCategory, CategoryBucket>();
  let fixedCount = 0;

  for (const cat of INCOME_CATEGORIES) {
    const fixedEntry = fixedByCat.get(cat.code);
    if (fixedEntry) {
      fixedCount += fixedEntry.count;
    }
    totalsByCat.set(cat.code, {
      total: fixedEntry ? fixedEntry.total : ZERO,
      count: fixedEntry ? fixedEntry.count : 0,
    });
  }

  let grandTotal = fixedTotalDec;
  for (const item of monthVarItems) {
    const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
    grandTotal = grandTotal.plus(amount);
    addToCategoryBucket(totalsByCat, item.category, amount);
  }

  return {
    categories: buildCategoryBreakdown(INCOME_CATEGORIES, totalsByCat, grandTotal),
    fixedCount,
  };
}

export const AnalyticsService = {
  // ==========================================
  // EXPENSE ANALYTICS
  // ==========================================
  getDailyExpensesForMonth(
    dailyExpenses: readonly DailyExpenseItem[],
    monthKey: MonthKey,
    categoryFilter: ExpenseCategory | 'ALL' = 'ALL',
  ): readonly DailyExpenseItem[] {
    return filterTransactionsForMonth(dailyExpenses, monthKey, categoryFilter);
  },

  calculateMonthDailyTotalNio(
    dailyExpenses: readonly DailyExpenseItem[],
    monthKey: MonthKey,
  ): NioDecimalString {
    const bucket = groupByMonth(dailyExpenses).get(monthKey);
    return MoneyService.toBaseNioString(bucket ? bucket.totalDec : ZERO);
  },

  calculateCategoryBreakdown(
    dailyExpenses: readonly DailyExpenseItem[],
    monthKey: MonthKey,
  ): readonly CategoryBreakdownItem[] {
    return buildExpenseBreakdownFromItems(this.getDailyExpensesForMonth(dailyExpenses, monthKey));
  },

  calculateMonthlyComparison(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    monthsCount = 6,
    now: Date = new Date(),
  ): readonly MonthlyComparisonPoint[] {
    const currentMonthKey = toLocalMonthKey(now);
    const expenseBuckets = groupByMonth(state.dailyExpenses);
    const goalContribByMonth = groupGoalContributionsByMonth(state.goals);
    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);

    return buildMonthlySeries(windowEnd, monthsCount, (monthKey) =>
      buildExpensePointFromBuckets(state, monthKey, currentMonthKey, expenseBuckets, goalContribByMonth),
    );
  },

  calculateMonthDashboard(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    now: Date = new Date(),
  ): MonthDashboardData {
    const currentMonthKey = toLocalMonthKey(now);
    const expenseBuckets = groupByMonth(state.dailyExpenses);
    const goalContribByMonth = groupGoalContributionsByMonth(state.goals);

    const selectedPoint = buildExpensePointFromBuckets(
      state,
      selectedMonthKey,
      currentMonthKey,
      expenseBuckets,
      goalContribByMonth,
    );
    const dailyTotalDec = MoneyService.parseDecimal(selectedPoint.dailyTotalNio);
    const daysElapsed = getDaysElapsedInMonth(selectedMonthKey, now);
    const dailyAverageNio = daysElapsed > 0 ? MoneyService.toBaseNioString(dailyTotalDec.div(daysElapsed)) : null;

    const comparisonCutoffDay = selectedMonthKey === currentMonthKey ? Math.max(1, now.getDate()) : null;
    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const prevDailyDec = sumBucketUpToDay(expenseBuckets.get(prevMonthKey), comparisonCutoffDay);
    const vsPreviousMonthPct = computeDeltaPct(dailyTotalDec, prevDailyDec);

    const categories = buildExpenseBreakdownFromItems(expenseBuckets.get(selectedMonthKey)?.items ?? []);
    const topCategory = categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const windowEnd = resolveChartWindowEnd(selectedMonthKey, 6, now);
    const monthlySeries = buildMonthlySeries(windowEnd, 6, (monthKey) =>
      buildExpensePointFromBuckets(state, monthKey, currentMonthKey, expenseBuckets, goalContribByMonth),
    );

    const historyKeys = new Set<MonthKey>([
      currentMonthKey,
      selectedMonthKey,
      ...expenseBuckets.keys(),
      ...goalContribByMonth.keys(),
    ]);
    for (const rawKey of Object.keys(state.monthlyFixedSnapshots)) {
      const validKey = tryParseMonthKey(rawKey);
      if (validKey) {
        historyKeys.add(validKey);
      }
    }

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) =>
        buildExpensePointFromBuckets(state, key, currentMonthKey, expenseBuckets, goalContribByMonth),
      );

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      dailyTotalNio: selectedPoint.dailyTotalNio,
      fixedTotalNio: selectedPoint.fixedTotalNio,
      goalContributionsNio: selectedPoint.goalContributionsNio,
      combinedTotalNio: selectedPoint.combinedTotalNio,
      transactionCount: selectedPoint.transactionCount,
      dailyAverageNio,
      previousMonthDailyTotalNio: MoneyService.toBaseNioString(prevDailyDec),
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
    monthKey: MonthKey,
    categoryFilter: IncomeCategory | 'ALL' = 'ALL',
  ): readonly VariableIncomeItem[] {
    return filterTransactionsForMonth(variableIncomes, monthKey, categoryFilter);
  },

  calculateMonthVariableIncomeTotalNio(
    variableIncomes: readonly VariableIncomeItem[],
    monthKey: MonthKey,
  ): NioDecimalString {
    const bucket = groupByMonth(variableIncomes).get(monthKey);
    return MoneyService.toBaseNioString(bucket ? bucket.totalDec : ZERO);
  },

  calculateIncomeCategoryBreakdown(
    state: BudgetState,
    monthKey: MonthKey,
    now: Date = new Date(),
  ): readonly IncomeCategoryBreakdownItem[] {
    const monthVarItems = this.getVariableIncomesForMonth(state.variableIncomes, monthKey);
    return buildIncomeBreakdownFromItems(state, monthKey, toLocalMonthKey(now), monthVarItems).categories;
  },

  calculateMonthlyIncomeComparison(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    monthsCount = 6,
    now: Date = new Date(),
  ): readonly MonthlyIncomeComparisonPoint[] {
    const currentMonthKey = toLocalMonthKey(now);
    const incomeBuckets = groupByMonth(state.variableIncomes);
    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);

    return buildMonthlySeries(windowEnd, monthsCount, (monthKey) =>
      buildIncomePointFromBuckets(state, monthKey, currentMonthKey, incomeBuckets),
    );
  },

  calculateIncomeDashboard(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    now: Date = new Date(),
  ): IncomeDashboardData {
    const currentMonthKey = toLocalMonthKey(now);
    const incomeBuckets = groupByMonth(state.variableIncomes);

    const selectedPoint = buildIncomePointFromBuckets(state, selectedMonthKey, currentMonthKey, incomeBuckets);
    const variableTotalDec = MoneyService.parseDecimal(selectedPoint.variableTotalNio);

    const comparisonCutoffDay = selectedMonthKey === currentMonthKey ? Math.max(1, now.getDate()) : null;
    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const prevVarDec = sumBucketUpToDay(incomeBuckets.get(prevMonthKey), comparisonCutoffDay);
    const vsPreviousMonthPct = computeDeltaPct(variableTotalDec, prevVarDec);

    const { categories, fixedCount } = buildIncomeBreakdownFromItems(
      state,
      selectedMonthKey,
      currentMonthKey,
      incomeBuckets.get(selectedMonthKey)?.items ?? [],
    );
    const topCategory = categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const windowEnd = resolveChartWindowEnd(selectedMonthKey, 6, now);
    const monthlySeries = buildMonthlySeries(windowEnd, 6, (monthKey) =>
      buildIncomePointFromBuckets(state, monthKey, currentMonthKey, incomeBuckets),
    );

    const historyKeys = new Set<MonthKey>([
      currentMonthKey,
      selectedMonthKey,
      ...incomeBuckets.keys(),
    ]);
    for (const rawKey of Object.keys(state.monthlyFixedSnapshots)) {
      const validKey = tryParseMonthKey(rawKey);
      if (validKey) {
        historyKeys.add(validKey);
      }
    }

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildIncomePointFromBuckets(state, key, currentMonthKey, incomeBuckets));

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      variableTotalNio: selectedPoint.variableTotalNio,
      fixedTotalNio: selectedPoint.fixedTotalNio,
      combinedTotalNio: selectedPoint.combinedTotalNio,
      transactionCount: selectedPoint.transactionCount,
      fixedCount,
      previousMonthVariableTotalNio: MoneyService.toBaseNioString(prevVarDec),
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
    monthKey: MonthKey,
    limit = 5,
  ): readonly RecentActivityItem[] {
    const incomeActivities: RecentActivityItem[] = state.variableIncomes
      .filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey)
      .map((item) => ({
        id: item.id,
        kind: 'income',
        title: item.detail,
        category: item.category,
        categoryLabel: INCOME_CATEGORY_META_MAP[item.category].label,
        amountNio: item.amountNio,
        occurredAt: item.occurredAt,
      }));

    const expenseActivities: RecentActivityItem[] = state.dailyExpenses
      .filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey)
      .map((item) => ({
        id: item.id,
        kind: 'expense',
        title: item.detail,
        category: item.category,
        categoryLabel: CATEGORY_META_MAP[item.category].label,
        amountNio: item.amountNio,
        occurredAt: item.occurredAt,
      }));

    return [...incomeActivities, ...expenseActivities]
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
      .slice(0, limit);
  },
};
