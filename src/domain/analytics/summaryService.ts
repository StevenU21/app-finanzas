import Decimal from 'decimal.js';
import { GoalService } from '../goals/goalService';
import type { LedgerData } from '../ledger/entities';
import { LedgerBalanceEngine, type AccountBalanceSummary } from '../ledger/ledgerBalanceEngine';
import { MoneyService } from '../money/money';
import { isoToLocalMonthKey, toLocalMonthKey } from '../shared/dateUtils';
import { GoalStatus } from '../shared/enums';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD } from '../shared/types';
import type { BudgetSummary } from './readModels';

const ZERO = new Decimal(0);

export const BudgetSummaryService = {
  calculateSummary(
    ledger: LedgerData,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    now: Date = new Date(),
    precomputedBalances?: readonly AccountBalanceSummary[],
  ): BudgetSummary {
    const currentMonthKey = toLocalMonthKey(now);
    const globalRate = MoneyService.parseDecimal(globalExchangeRate);

    let totalIncome = ZERO;
    for (const item of ledger.variableIncomes) {
      if (isoToLocalMonthKey(item.occurredAt) === currentMonthKey) {
        totalIncome = totalIncome.plus(MoneyService.toNonNegativeDecimal(item.amountNio));
      }
    }

    let totalDailyExpenses = ZERO;
    for (const item of ledger.dailyExpenses) {
      if (isoToLocalMonthKey(item.occurredAt) === currentMonthKey) {
        totalDailyExpenses = totalDailyExpenses.plus(MoneyService.toNonNegativeDecimal(item.amountNio));
      }
    }

    let totalGoalContributions = ZERO;
    let plannedGoalsMonthly = ZERO;
    for (const goal of ledger.goals) {
      if (goal.status !== GoalStatus.ARCHIVED) {
        const totals = GoalService.getGoalNativeTotals(goal);
        if (!totals.completed && totals.remainingNative.greaterThan(0) && totals.monthlyNative.greaterThan(0)) {
          const effectiveMonthlyNative = Decimal.min(totals.monthlyNative, totals.remainingNative);
          const monthlyNioDec = MoneyService.parseDecimal(
            MoneyService.toBaseNio(effectiveMonthlyNative, goal.currency, globalRate),
          );
          plannedGoalsMonthly = plannedGoalsMonthly.plus(monthlyNioDec);
        }
      }

      for (const contrib of goal.contributions) {
        if (isoToLocalMonthKey(contrib.createdAt) === currentMonthKey) {
          totalGoalContributions = totalGoalContributions.plus(MoneyService.toNonNegativeDecimal(contrib.amountNio));
        }
      }
    }

    const accountBalances =
      precomputedBalances ?? LedgerBalanceEngine.calculateAccountBalances(ledger, globalExchangeRate);
    const availableTotal = accountBalances.reduce(
      (sum, entry) => sum.plus(MoneyService.parseDecimal(entry.balanceNio)),
      ZERO,
    );

    const totalOutflow = totalDailyExpenses.plus(totalGoalContributions);
    const isMonthlyExceeded = totalIncome.minus(totalOutflow).isNegative();

    let dailyPct = '0';
    let goalsPct = '0';
    let allocatedPct = '0';

    if (totalIncome.greaterThan(0)) {
      dailyPct = totalDailyExpenses.div(totalIncome).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      goalsPct = totalGoalContributions.div(totalIncome).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      allocatedPct = totalOutflow.div(totalIncome).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
    }

    return {
      availableTotalNio: MoneyService.toBaseNioString(availableTotal),
      isTotalNegative: availableTotal.isNegative(),
      totalIncomeNio: MoneyService.toBaseNioString(totalIncome),
      totalDailyExpensesNio: MoneyService.toBaseNioString(totalDailyExpenses),
      totalGoalContributionsNio: MoneyService.toBaseNioString(totalGoalContributions),
      plannedGoalsMonthlyNio: MoneyService.toBaseNioString(plannedGoalsMonthly),
      totalOutflowNio: MoneyService.toBaseNioString(totalOutflow),
      dailyPct,
      goalsPct,
      allocatedPct,
      isMonthlyExceeded,
    };
  },
};
