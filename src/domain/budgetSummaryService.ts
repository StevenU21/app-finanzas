import Decimal from 'decimal.js';
import { isoToLocalMonthKey, toLocalMonthKey } from './dateUtils';
import type { BudgetState, BudgetSummary } from './dtos';
import { MoneyService } from './money';

export const BudgetSummaryService = {
  calculateSummary(state: BudgetState, now: Date = new Date()): BudgetSummary {
    const currentMonthKey = toLocalMonthKey(now);

    const totalFixedIncome = MoneyService.sumNonNegative(state.fixedIncomes, (item) => item.amountNio);
    const totalVariableIncome = state.variableIncomes.reduce((sum, item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== currentMonthKey) {
        return sum;
      }
      return sum.plus(MoneyService.toNonNegativeDecimal(item.amountNio));
    }, new Decimal(0));

    const totalIncome = totalFixedIncome.plus(totalVariableIncome);
    const totalExpenses = MoneyService.sumNonNegative(state.expenses, (item) => item.amountNio);

    const totalDailyExpenses = state.dailyExpenses.reduce((sum, item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== currentMonthKey) {
        return sum;
      }
      return sum.plus(MoneyService.toNonNegativeDecimal(item.amountNio));
    }, new Decimal(0));

    // Goals only count as a monthly expense once the user actually records a contribution in this month.
    const totalGoalContributions = state.goals.reduce((goalSum, goal) => {
      const contribInMonth = goal.contributions.reduce((cSum, contrib) => {
        if (isoToLocalMonthKey(contrib.createdAt) !== currentMonthKey) {
          return cSum;
        }
        return cSum.plus(MoneyService.toNonNegativeDecimal(contrib.amountNio));
      }, new Decimal(0));
      return goalSum.plus(contribInMonth);
    }, new Decimal(0));

    const plannedGoalsMonthly = state.goals.reduce((sum, item) => {
      const saved = MoneyService.toNonNegativeDecimal(item.savedNio);
      const target = MoneyService.toNonNegativeDecimal(item.targetNio);
      if (saved.lessThan(target)) {
        return sum.plus(MoneyService.toNonNegativeDecimal(item.monthlyNio));
      }
      return sum;
    }, new Decimal(0));

    const totalOutflow = totalExpenses.plus(totalDailyExpenses).plus(totalGoalContributions);
    const remaining = totalIncome.minus(totalOutflow);

    let expensePct = '0';
    let dailyPct = '0';
    let goalsPct = '0';
    let allocatedPct = '0';
    let barExpWidth = 0;
    let barDailyWidth = 0;
    let barGoalsWidth = 0;

    if (totalIncome.greaterThan(0)) {
      const expRatio = totalExpenses.div(totalIncome).times(100);
      const dailyRatio = totalDailyExpenses.div(totalIncome).times(100);
      const goalsRatio = totalGoalContributions.div(totalIncome).times(100);
      const totalRatio = totalOutflow.div(totalIncome).times(100);

      expensePct = expRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      dailyPct = dailyRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      goalsPct = goalsRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      allocatedPct = totalRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);

      const clampedExp = Decimal.min(100, Decimal.max(0, expRatio));
      const clampedDaily = Decimal.min(new Decimal(100).minus(clampedExp), Decimal.max(0, dailyRatio));
      const clampedGoals = Decimal.min(
        new Decimal(100).minus(clampedExp).minus(clampedDaily),
        Decimal.max(0, goalsRatio),
      );
      barExpWidth = clampedExp.toNumber();
      barDailyWidth = clampedDaily.toNumber();
      barGoalsWidth = clampedGoals.toNumber();
    }

    return {
      totalFixedIncomeNio: totalFixedIncome.toFixed(4),
      totalVariableIncomeNio: totalVariableIncome.toFixed(4),
      totalIncomeNio: totalIncome.toFixed(4),
      totalExpensesNio: totalExpenses.toFixed(4),
      totalDailyExpensesNio: totalDailyExpenses.toFixed(4),
      totalGoalContributionsNio: totalGoalContributions.toFixed(4),
      plannedGoalsMonthlyNio: plannedGoalsMonthly.toFixed(4),
      totalOutflowNio: totalOutflow.toFixed(4),
      remainingNio: remaining.toFixed(4),
      expensePct,
      dailyPct,
      goalsPct,
      allocatedPct,
      barExpWidth,
      barDailyWidth,
      barGoalsWidth,
      isExceeded: remaining.isNegative(),
    };
  },

  calculatePercentOfTotal(partNio: string, totalNio: string): string {
    const total = MoneyService.parseDecimal(totalNio);
    if (total.lessThanOrEqualTo(0)) {
      return '0';
    }
    const part = MoneyService.toNonNegativeDecimal(partNio);
    return part.div(total).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  },

  resetBudget(state: BudgetState, nowIso: string = new Date().toISOString()): BudgetState {
    return {
      schemaVersion: 4,
      displayCurrency: state.displayCurrency,
      theme: state.theme,
      exchangeRateNioPerUsd: state.exchangeRateNioPerUsd,
      fixedIncomes: [],
      variableIncomes: [],
      expenses: [],
      dailyExpenses: [],
      goals: [],
      monthlyFixedSnapshots: {},
      updatedAt: nowIso,
    };
  },
};
