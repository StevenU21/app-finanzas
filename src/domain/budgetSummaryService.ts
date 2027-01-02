import Decimal from 'decimal.js';
import { AccountService } from './accountService';
import { isoToLocalMonthKey, toIsoTimestamp, toLocalMonthKey } from './dateUtils';
import {
  createDefaultAccount,
  type BudgetState,
  type BudgetSummary,
  type IsoTimestampString,
  type NioDecimalString,
} from './dtos';
import { MoneyService } from './money';

const ZERO = new Decimal(0);

export const BudgetSummaryService = {
  calculateSummary(state: BudgetState, now: Date = new Date()): BudgetSummary {
    const currentMonthKey = toLocalMonthKey(now);

    let cumulativeIncome = ZERO;
    let totalIncome = ZERO;
    for (const item of state.variableIncomes) {
      const monthKey = isoToLocalMonthKey(item.occurredAt);
      if (monthKey === null) {
        continue;
      }
      const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
      cumulativeIncome = cumulativeIncome.plus(amount);
      if (monthKey === currentMonthKey) {
        totalIncome = totalIncome.plus(amount);
      }
    }

    let cumulativeExpenses = ZERO;
    let totalDailyExpenses = ZERO;
    for (const item of state.dailyExpenses) {
      const monthKey = isoToLocalMonthKey(item.occurredAt);
      if (monthKey === null) {
        continue;
      }
      const amount = MoneyService.toNonNegativeDecimal(item.amountNio);
      cumulativeExpenses = cumulativeExpenses.plus(amount);
      if (monthKey === currentMonthKey) {
        totalDailyExpenses = totalDailyExpenses.plus(amount);
      }
    }

    let cumulativeGoalContributions = ZERO;
    let totalGoalContributions = ZERO;
    let plannedGoalsMonthly = ZERO;
    for (const goal of state.goals) {
      const saved = MoneyService.toNonNegativeDecimal(goal.savedNio);
      const target = MoneyService.toNonNegativeDecimal(goal.targetNio);
      if (saved.lessThan(target)) {
        plannedGoalsMonthly = plannedGoalsMonthly.plus(MoneyService.toNonNegativeDecimal(goal.monthlyNio));
      }
      for (const contrib of goal.contributions) {
        const monthKey = isoToLocalMonthKey(contrib.createdAt);
        if (monthKey === null) {
          continue;
        }
        const amount = MoneyService.toNonNegativeDecimal(contrib.amountNio);
        cumulativeGoalContributions = cumulativeGoalContributions.plus(amount);
        if (monthKey === currentMonthKey) {
          totalGoalContributions = totalGoalContributions.plus(amount);
        }
      }
    }

    // Derived directly from native account balances converted with each account's effective rate
    const accountBalances = AccountService.calculateAccountBalances(state);
    const availableTotal = accountBalances.reduce(
      (sum, entry) => sum.plus(MoneyService.parseDecimal(entry.balanceNio)),
      ZERO,
    );

    const totalOutflow = totalDailyExpenses.plus(totalGoalContributions);
    const monthlyRemaining = totalIncome.minus(totalOutflow);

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
      cumulativeIncomeNio: MoneyService.toBaseNioString(cumulativeIncome),
      cumulativeExpensesNio: MoneyService.toBaseNioString(cumulativeExpenses),
      cumulativeGoalContributionsNio: MoneyService.toBaseNioString(cumulativeGoalContributions),
      availableTotalNio: MoneyService.toBaseNioString(availableTotal),
      isTotalNegative: availableTotal.isNegative(),
      totalIncomeNio: MoneyService.toBaseNioString(totalIncome),
      totalDailyExpensesNio: MoneyService.toBaseNioString(totalDailyExpenses),
      totalGoalContributionsNio: MoneyService.toBaseNioString(totalGoalContributions),
      plannedGoalsMonthlyNio: MoneyService.toBaseNioString(plannedGoalsMonthly),
      totalOutflowNio: MoneyService.toBaseNioString(totalOutflow),
      monthlyRemainingNio: MoneyService.toBaseNioString(monthlyRemaining),
      dailyPct,
      goalsPct,
      allocatedPct,
      barDailyWidth,
      barGoalsWidth,
      isMonthlyExceeded: monthlyRemaining.isNegative(),
    };
  },

  calculatePercentOfTotal(partNio: NioDecimalString, totalNio: NioDecimalString): string {
    const total = MoneyService.parseDecimal(totalNio);
    if (total.lessThanOrEqualTo(0)) {
      return '0';
    }
    const part = MoneyService.toNonNegativeDecimal(partNio);
    return part.div(total).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  },

  resetBudget(state: BudgetState, nowIso: IsoTimestampString = toIsoTimestamp()): BudgetState {
    return {
      schemaVersion: 4,
      displayCurrency: state.displayCurrency,
      theme: state.theme,
      exchangeRateNioPerUsd: state.exchangeRateNioPerUsd,
      accounts: [createDefaultAccount(nowIso)],
      transfers: [],
      variableIncomes: [],
      dailyExpenses: [],
      goals: [],
      updatedAt: nowIso,
    };
  },
};
