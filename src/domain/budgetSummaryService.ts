import Decimal from 'decimal.js';
import { AccountService } from './accountService';
import { isoToLocalMonthKey, toLocalMonthKey } from './dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type AccountBalanceSummary,
  type BudgetSummary,
  type LedgerData,
} from './dtos';
import { GoalStatus } from './enums';
import { GoalService } from './goalService';
import { MoneyService } from './money';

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
          // Never overestimate monthly commitment beyond what remains to complete the goal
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

    // Derived directly from native account balances converted with each account's effective rate
    const accountBalances =
      precomputedBalances ?? AccountService.calculateAccountBalances(ledger, globalExchangeRate);
    const availableTotal = accountBalances.reduce(
      (sum, entry) => sum.plus(MoneyService.parseDecimal(entry.balanceNio)),
      ZERO,
    );

    const totalOutflow = totalDailyExpenses.plus(totalGoalContributions);
    const isMonthlyExceeded = totalIncome.minus(totalOutflow).isNegative();

    let dailyPct = '0';
    let goalsPct = '0';
    let allocatedPct = '0';
    let barDailyWidth = 0;
    let barGoalsWidth = 0;

    if (totalIncome.greaterThan(0)) {
      const dailyRatio = totalDailyExpenses.div(totalIncome).times(100);
      const goalsRatio = totalGoalContributions.div(totalIncome).times(100);
      const totalRatio = totalOutflow.div(totalIncome).times(100);

      dailyPct = dailyRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      goalsPct = goalsRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      allocatedPct = totalRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);

      const clampedDaily = Decimal.min(100, Decimal.max(0, dailyRatio));
      const clampedGoals = Decimal.min(new Decimal(100).minus(clampedDaily), Decimal.max(0, goalsRatio));
      barDailyWidth = clampedDaily.toNumber();
      barGoalsWidth = clampedGoals.toNumber();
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
      barDailyWidth,
      barGoalsWidth,
      isMonthlyExceeded,
    };
  },
};
