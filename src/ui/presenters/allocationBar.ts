import Decimal from 'decimal.js';
import { MoneyService } from '../../domain/money/money';
import type { NioDecimalString } from '../../domain/shared/types';

export interface StackedBarWidths {
  readonly dailyWidth: number;
  readonly goalsWidth: number;
}

/**
 * Computes CSS stacked-bar percentage widths for HomeView (kept in UI so Domain never owns CSS layout).
 */
export function computeAllocationBarWidths(
  dailyExpensesNio: NioDecimalString,
  goalContributionsNio: NioDecimalString,
  incomeNio: NioDecimalString,
): StackedBarWidths {
  const income = MoneyService.toNonNegativeDecimal(incomeNio);
  if (income.lessThanOrEqualTo(0)) {
    return { dailyWidth: 0, goalsWidth: 0 };
  }

  const dailyRatio = MoneyService.toNonNegativeDecimal(dailyExpensesNio).div(income).times(100);
  const goalsRatio = MoneyService.toNonNegativeDecimal(goalContributionsNio).div(income).times(100);

  const clampedDaily = Decimal.min(100, Decimal.max(0, dailyRatio));
  const clampedGoals = Decimal.min(new Decimal(100).minus(clampedDaily), Decimal.max(0, goalsRatio));

  return {
    dailyWidth: clampedDaily.toNumber(),
    goalsWidth: clampedGoals.toNumber(),
  };
}
