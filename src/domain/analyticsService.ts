import Decimal from 'decimal.js';
import { AccountService } from './accountService';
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
  IsoTimestampString,
  MonthDashboardData,
  MonthKey,
  MonthlyComparisonPoint,
  MonthlyIncomeComparisonPoint,
  NioDecimalString,
  VariableIncomeItem,
} from './dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory } from './enums';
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
      readonly accountName: string;
      readonly accountAmount: string;
      readonly accountCurrency: CurrencyCode;
      readonly amountNio: NioDecimalString;
      readonly occurredAt: IsoTimestampString;
    }
  | {
      readonly id: string;
      readonly kind: 'expense';
      readonly title: string;
      readonly category: ExpenseCategory;
      readonly categoryLabel: string;
      readonly accountName: string;
      readonly accountAmount: string;
      readonly accountCurrency: CurrencyCode;
      readonly amountNio: NioDecimalString;
      readonly occurredAt: IsoTimestampString;
    }
  | {
      readonly id: string;
      readonly kind: 'transfer';
      readonly fromAccountName: string;
      readonly toAccountName: string;
      readonly fromAmountNative: string;
      readonly fromCurrency: CurrencyCode;
      readonly toAmountNative: string;
      readonly toCurrency: CurrencyCode;
      readonly note?: string;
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

function buildExpensePointFromBuckets(
  monthKey: MonthKey,
  expenseBuckets: Map<MonthKey, MonthBucket<DailyExpenseItem>>,
  goalContribByMonth: Map<MonthKey, Decimal>,
): MonthlyComparisonPoint {
  const bucket = expenseBuckets.get(monthKey);
  const dailyTotalDec = bucket ? bucket.totalDec : ZERO;
  const goalContribDec = goalContribByMonth.get(monthKey) ?? ZERO;

  return {
    monthKey,
    shortLabel: formatMonthLabel(monthKey, true),
    fullLabel: formatMonthLabel(monthKey, false),
    dailyTotalNio: MoneyService.toBaseNioString(dailyTotalDec),
    goalContributionsNio: MoneyService.toBaseNioString(goalContribDec),
    combinedTotalNio: MoneyService.toBaseNioString(dailyTotalDec.plus(goalContribDec)),
    transactionCount: bucket ? bucket.items.length : 0,
  };
}

function buildIncomePointFromBuckets(
  monthKey: MonthKey,
  incomeBuckets: Map<MonthKey, MonthBucket<VariableIncomeItem>>,
): MonthlyIncomeComparisonPoint {
  const bucket = incomeBuckets.get(monthKey);
  const totalDec = bucket ? bucket.totalDec : ZERO;

  return {
    monthKey,
    shortLabel: formatMonthLabel(monthKey, true),
    fullLabel: formatMonthLabel(monthKey, false),
    totalNio: MoneyService.toBaseNioString(totalDec),
    transactionCount: bucket ? bucket.items.length : 0,
  };
}

function buildBreakdownFromItems<
  C extends string,
  T extends { readonly category: C; readonly amountNio: NioDecimalString },
>(
  catalog: readonly { readonly code: C }[],
  monthItems: readonly T[],
): { readonly category: C; readonly totalNio: NioDecimalString; readonly count: number; readonly percent: number }[] {
  const totalsByCat = new Map<C, CategoryBucket>();
  for (const cat of catalog) {
    totalsByCat.set(cat.code, { total: ZERO, count: 0 });
  }

  let grandTotal = ZERO;
  for (const item of monthItems) {
    const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
    grandTotal = grandTotal.plus(amount);
    addToCategoryBucket(totalsByCat, item.category, amount);
  }

  return buildCategoryBreakdown(catalog, totalsByCat, grandTotal);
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
    return buildBreakdownFromItems(
      EXPENSE_CATEGORIES,
      this.getDailyExpensesForMonth(dailyExpenses, monthKey),
    );
  },

  calculateMonthlyComparison(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    monthsCount = 6,
    now: Date = new Date(),
  ): readonly MonthlyComparisonPoint[] {
    const expenseBuckets = groupByMonth(state.dailyExpenses);
    const goalContribByMonth = groupGoalContributionsByMonth(state.goals);
    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);

    return buildMonthlySeries(windowEnd, monthsCount, (monthKey) =>
      buildExpensePointFromBuckets(monthKey, expenseBuckets, goalContribByMonth),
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

    const selectedPoint = buildExpensePointFromBuckets(selectedMonthKey, expenseBuckets, goalContribByMonth);
    const dailyTotalDec = MoneyService.parseDecimal(selectedPoint.dailyTotalNio);
    const daysElapsed = getDaysElapsedInMonth(selectedMonthKey, now);
    const dailyAverageNio = daysElapsed > 0 ? MoneyService.toBaseNioString(dailyTotalDec.div(daysElapsed)) : null;

    const comparisonCutoffDay = selectedMonthKey === currentMonthKey ? Math.max(1, now.getDate()) : null;
    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const prevDailyDec = sumBucketUpToDay(expenseBuckets.get(prevMonthKey), comparisonCutoffDay);
    const vsPreviousMonthPct = computeDeltaPct(dailyTotalDec, prevDailyDec);

    const categories = buildBreakdownFromItems(
      EXPENSE_CATEGORIES,
      expenseBuckets.get(selectedMonthKey)?.items ?? [],
    );
    const topCategory = categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const windowEnd = resolveChartWindowEnd(selectedMonthKey, 6, now);
    const monthlySeries = buildMonthlySeries(windowEnd, 6, (monthKey) =>
      buildExpensePointFromBuckets(monthKey, expenseBuckets, goalContribByMonth),
    );

    const historyKeys = new Set<MonthKey>([
      currentMonthKey,
      selectedMonthKey,
      ...expenseBuckets.keys(),
      ...goalContribByMonth.keys(),
    ]);

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildExpensePointFromBuckets(key, expenseBuckets, goalContribByMonth));

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      dailyTotalNio: selectedPoint.dailyTotalNio,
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
  ): readonly IncomeCategoryBreakdownItem[] {
    return buildBreakdownFromItems(
      INCOME_CATEGORIES,
      this.getVariableIncomesForMonth(state.variableIncomes, monthKey),
    );
  },

  calculateMonthlyIncomeComparison(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    monthsCount = 6,
    now: Date = new Date(),
  ): readonly MonthlyIncomeComparisonPoint[] {
    const incomeBuckets = groupByMonth(state.variableIncomes);
    const windowEnd = resolveChartWindowEnd(selectedMonthKey, monthsCount, now);

    return buildMonthlySeries(windowEnd, monthsCount, (monthKey) =>
      buildIncomePointFromBuckets(monthKey, incomeBuckets),
    );
  },

  calculateIncomeDashboard(
    state: BudgetState,
    selectedMonthKey: MonthKey,
    now: Date = new Date(),
  ): IncomeDashboardData {
    const currentMonthKey = toLocalMonthKey(now);
    const incomeBuckets = groupByMonth(state.variableIncomes);

    const selectedPoint = buildIncomePointFromBuckets(selectedMonthKey, incomeBuckets);
    const totalDec = MoneyService.parseDecimal(selectedPoint.totalNio);

    const comparisonCutoffDay = selectedMonthKey === currentMonthKey ? Math.max(1, now.getDate()) : null;
    const prevMonthKey = shiftMonthKey(selectedMonthKey, -1);
    const prevTotalDec = sumBucketUpToDay(incomeBuckets.get(prevMonthKey), comparisonCutoffDay);
    const vsPreviousMonthPct = computeDeltaPct(totalDec, prevTotalDec);

    const categories = buildBreakdownFromItems(
      INCOME_CATEGORIES,
      incomeBuckets.get(selectedMonthKey)?.items ?? [],
    );
    const topCategory = categories.find((cat) => MoneyService.parseDecimal(cat.totalNio).greaterThan(0)) ?? null;

    const windowEnd = resolveChartWindowEnd(selectedMonthKey, 6, now);
    const monthlySeries = buildMonthlySeries(windowEnd, 6, (monthKey) =>
      buildIncomePointFromBuckets(monthKey, incomeBuckets),
    );

    const historyKeys = new Set<MonthKey>([currentMonthKey, selectedMonthKey, ...incomeBuckets.keys()]);

    const monthlyHistoryTable = Array.from(historyKeys)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => buildIncomePointFromBuckets(key, incomeBuckets));

    return {
      selectedMonthKey,
      monthLabel: formatMonthLabel(selectedMonthKey, false),
      totalNio: selectedPoint.totalNio,
      transactionCount: selectedPoint.transactionCount,
      previousMonthTotalNio: MoneyService.toBaseNioString(prevTotalDec),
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
    const accountMap = new Map(state.accounts.map((acc) => [acc.id, acc]));

    const incomeActivities: RecentActivityItem[] = state.variableIncomes
      .filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey)
      .map((item) => {
        const acc = accountMap.get(item.accountId);
        return {
          id: item.id,
          kind: 'income',
          title: item.detail,
          category: item.category,
          categoryLabel: INCOME_CATEGORY_META_MAP[item.category].label,
          accountName: acc?.name ?? AccountService.getAccountName(state, item.accountId),
          accountAmount: item.accountAmount,
          accountCurrency: acc?.currency ?? CurrencyCode.NIO,
          amountNio: item.amountNio,
          occurredAt: item.occurredAt,
        };
      });

    const expenseActivities: RecentActivityItem[] = state.dailyExpenses
      .filter((item) => isoToLocalMonthKey(item.occurredAt) === monthKey)
      .map((item) => {
        const acc = accountMap.get(item.accountId);
        return {
          id: item.id,
          kind: 'expense',
          title: item.detail,
          category: item.category,
          categoryLabel: CATEGORY_META_MAP[item.category].label,
          accountName: acc?.name ?? AccountService.getAccountName(state, item.accountId),
          accountAmount: item.accountAmount,
          accountCurrency: acc?.currency ?? CurrencyCode.NIO,
          amountNio: item.amountNio,
          occurredAt: item.occurredAt,
        };
      });

    const transferActivities: RecentActivityItem[] = state.transfers
      .filter((tr) => isoToLocalMonthKey(tr.occurredAt) === monthKey)
      .map((tr) => {
        const fromAcc = accountMap.get(tr.fromAccountId);
        const toAcc = accountMap.get(tr.toAccountId);
        return {
          id: tr.id,
          kind: 'transfer',
          fromAccountName: fromAcc?.name ?? 'Cuenta',
          toAccountName: toAcc?.name ?? 'Cuenta',
          fromAmountNative: tr.fromAmountNative,
          fromCurrency: fromAcc?.currency ?? CurrencyCode.NIO,
          toAmountNative: tr.toAmountNative,
          toCurrency: toAcc?.currency ?? CurrencyCode.NIO,
          ...(tr.note ? { note: tr.note } : {}),
          occurredAt: tr.occurredAt,
        };
      });

    return [...incomeActivities, ...expenseActivities, ...transferActivities]
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
      .slice(0, limit);
  },
};
