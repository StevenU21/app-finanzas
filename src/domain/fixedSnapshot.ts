import Decimal from 'decimal.js';
import { isoToLocalMonthKey, toLocalMonthKey } from './dateUtils';
import type { BudgetState, MonthlyFixedCategorySnapshot, MonthlyFixedSnapshot } from './dtos';
import type { IncomeCategory } from './enums';
import { MoneyService } from './money';

export function isFixedItemActiveInMonth(createdAtIso: string, monthKey: string): boolean {
  const createdMonthKey = isoToLocalMonthKey(createdAtIso);
  return createdMonthKey !== null && createdMonthKey <= monthKey;
}

function buildMonthFixedSnapshot(state: BudgetState, capturedAtIso: string): MonthlyFixedSnapshot {
  const fixedExpensesTotalDec = MoneyService.sumNonNegative(state.expenses, (item) => item.amountNio);

  let fixedIncomesTotalDec = new Decimal(0);
  const byCategoryAcc = new Map<IncomeCategory, { total: Decimal; count: number }>();

  for (const item of state.fixedIncomes) {
    const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
    fixedIncomesTotalDec = fixedIncomesTotalDec.plus(amount);
    const existing = byCategoryAcc.get(item.category);
    if (existing) {
      existing.total = existing.total.plus(amount);
      existing.count += 1;
    } else {
      byCategoryAcc.set(item.category, { total: amount, count: 1 });
    }
  }

  const fixedIncomesByCategory: Partial<Record<IncomeCategory, MonthlyFixedCategorySnapshot>> = {};
  for (const [cat, entry] of byCategoryAcc.entries()) {
    fixedIncomesByCategory[cat] = {
      totalNio: entry.total.toFixed(4),
      count: entry.count,
    };
  }

  return {
    fixedExpensesTotalNio: fixedExpensesTotalDec.toFixed(4),
    fixedIncomesTotalNio: fixedIncomesTotalDec.toFixed(4),
    fixedIncomesByCategory,
    capturedAt: capturedAtIso,
  };
}

function snapshotsHaveSameTotals(a: MonthlyFixedSnapshot, b: MonthlyFixedSnapshot): boolean {
  if (
    a.fixedExpensesTotalNio !== b.fixedExpensesTotalNio ||
    a.fixedIncomesTotalNio !== b.fixedIncomesTotalNio
  ) {
    return false;
  }
  const keysA = Object.keys(a.fixedIncomesByCategory) as IncomeCategory[];
  const keysB = Object.keys(b.fixedIncomesByCategory) as IncomeCategory[];
  if (keysA.length !== keysB.length) {
    return false;
  }
  return keysA.every((key) => {
    const entryA = a.fixedIncomesByCategory[key];
    const entryB = b.fixedIncomesByCategory[key];
    return entryA?.totalNio === entryB?.totalNio && entryA?.count === entryB?.count;
  });
}

export function captureMonthFixedSnapshot(state: BudgetState, now: Date = new Date()): BudgetState {
  const monthKey = toLocalMonthKey(now);
  const nextSnapshot = buildMonthFixedSnapshot(state, now.toISOString());
  const existing = state.monthlyFixedSnapshots[monthKey];
  if (existing && snapshotsHaveSameTotals(existing, nextSnapshot)) {
    return state;
  }

  return {
    ...state,
    monthlyFixedSnapshots: {
      ...state.monthlyFixedSnapshots,
      [monthKey]: nextSnapshot,
    },
  };
}
