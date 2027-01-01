import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { createDefaultBudgetState } from './dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from './enums';
import { FinanceService } from './financeService';
import { MoneyService } from './money';

describe('MoneyService', () => {
  it('avoids native floating-point drift on decimal addition', () => {
    const nowIso = '2026-01-01T00:00:00.000Z';
    const baseState = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    let state =
      FinanceService.addFixedIncome(
        baseState,
        { name: 'Salario', amountDisplay: '1.00', category: IncomeCategory.SALARIO },
        nowIso,
      ) ?? baseState;
    state = FinanceService.addExpense(state, { name: 'Item A', amountDisplay: '0.1' }, nowIso) ?? state;
    state = FinanceService.addExpense(state, { name: 'Item B', amountDisplay: '0.2' }, nowIso) ?? state;

    const summary = FinanceService.calculateSummary(state);
    expect(summary.totalExpensesNio).toBe('0.3000');
    expect(summary.remainingNio).toBe('0.7000');
    expect(MoneyService.formatDisplay(summary.totalExpensesNio, CurrencyCode.NIO, new Decimal('36.6243'))).toBe('C$ 0.3');
  });

  it('preserves USD -> NIO -> USD round-trip conversion and updates display when rate changes', () => {
    const rate = new Decimal('36.6243');
    const baseNio = MoneyService.toBaseNio(new Decimal('100'), CurrencyCode.USD, rate);
    expect(baseNio).toBe('3662.4300');

    const roundTripUsd = MoneyService.fromBaseNio(baseNio, CurrencyCode.USD, rate);
    expect(roundTripUsd.toFixed(2)).toBe('100.00');
    expect(MoneyService.formatInputValue(baseNio, CurrencyCode.USD, rate)).toBe('100');

    const newRate = new Decimal('40');
    expect(MoneyService.formatDisplay(baseNio, CurrencyCode.USD, newRate)).toBe('$ 91.56');
  });
});

describe('FinanceService', () => {
  it('starts with an empty default budget state and zeroed summary totals', () => {
    const refNow = new Date(2026, 11, 27, 12, 0, 0);
    const state = createDefaultBudgetState(refNow.toISOString());

    expect(state.exchangeRateNioPerUsd).toBe('36.6243');
    expect(state.fixedIncomes).toEqual([]);
    expect(state.variableIncomes).toEqual([]);
    expect(state.expenses).toEqual([]);
    expect(state.dailyExpenses).toEqual([]);
    expect(state.goals).toEqual([]);

    const summary = FinanceService.calculateSummary(state, refNow);
    expect(summary.totalIncomeNio).toBe('0.0000');
    expect(summary.totalOutflowNio).toBe('0.0000');
    expect(summary.remainingNio).toBe('0.0000');
  });

  it('defaults theme to light, updates via setTheme, and preserves theme on resetBudget', () => {
    const nowIso = '2026-12-27T12:00:00.000Z';
    const initial = createDefaultBudgetState(nowIso);
    expect(initial.theme).toBe(ThemeMode.LIGHT);

    // No-op when setting the same theme returns the exact same state reference
    expect(FinanceService.setTheme(initial, ThemeMode.LIGHT, nowIso)).toBe(initial);

    const darkState = FinanceService.setTheme(initial, ThemeMode.DARK, '2026-12-28T08:00:00.000Z');
    expect(darkState.theme).toBe(ThemeMode.DARK);
    expect(darkState.updatedAt).toBe('2026-12-28T08:00:00.000Z');

    const withExpense = FinanceService.addExpense(darkState, { name: 'Agua', amountDisplay: '150' }, nowIso) ?? darkState;
    const resetState = FinanceService.resetBudget(withExpense, '2026-12-29T00:00:00.000Z');
    expect(resetState.theme).toBe(ThemeMode.DARK);
    expect(resetState.expenses).toEqual([]);
  });

  it('fixes the day-31 month overflow bug in calculateGoalTime', () => {
    const jan31 = new Date(2026, 0, 31);
    const timeline = FinanceService.calculateGoalTime('2000', '2000', '0', jan31);

    expect(timeline.completed).toBe(false);
    expect(timeline.monthsCeil).toBe(1);
    expect(timeline.label).toBe('1 mes');
    expect(timeline.dateLabel).toBe('Feb 2026');
  });

  it('only counts goals as monthly outflow once a contribution is actively recorded', () => {
    const refNow = new Date(2026, 4, 10, 12, 0, 0); // May 10, 2026
    const nowIso = refNow.toISOString();
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '1000', category: IncomeCategory.SALARIO },
        nowIso,
      ) ?? state;
    state = FinanceService.addExpense(state, { name: 'Renta', amountDisplay: '700' }, nowIso) ?? state;
    state =
      FinanceService.addGoal(
        state,
        { name: 'Laptop', targetDisplay: '2000', monthlyDisplay: '500', savedDisplay: '0' },
        nowIso,
      ) ?? state;

    // Before clicking Abonar: planned quota (500) is NOT deducted from remainingNio
    const beforeAbono = FinanceService.calculateSummary(state, refNow);
    expect(beforeAbono.totalGoalContributionsNio).toBe('0.0000');
    expect(beforeAbono.plannedGoalsMonthlyNio).toBe('500.0000');
    expect(beforeAbono.remainingNio).toBe('300.0000');
    expect(beforeAbono.isExceeded).toBe(false);

    // After clicking Abonar in May: 500 IS deducted from May's remainingNio (300 - 500 = -200)
    const goalId = state.goals[0]?.id ?? '';
    const abonoResult = FinanceService.addMonthSavingToGoal(state, goalId, nowIso);
    expect(abonoResult).not.toBeNull();
    const afterAbono = FinanceService.calculateSummary(abonoResult!.state, refNow);
    expect(afterAbono.totalGoalContributionsNio).toBe('500.0000');
    expect(afterAbono.totalOutflowNio).toBe('1200.0000');
    expect(afterAbono.remainingNio).toBe('-200.0000');
    expect(afterAbono.isExceeded).toBe(true);
  });

  it('caps saved amount at target and records ISO timestamped contributions', () => {
    const nowIso = '2026-05-01T12:00:00.000Z';
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state =
      FinanceService.addGoal(
        state,
        { name: 'Audífonos', targetDisplay: '1000', monthlyDisplay: '600', savedDisplay: '500' },
        nowIso,
      ) ?? state;

    const goalId = state.goals[0]?.id ?? '';
    const contribIso = '2026-05-15T09:30:00.000Z';
    const result = FinanceService.addMonthSavingToGoal(state, goalId, contribIso);
    expect(result).not.toBeNull();
    expect(result?.completed).toBe(true);
    expect(result?.addedNio).toBe('500.0000');

    const updatedGoal = result?.state.goals[0];
    expect(updatedGoal?.savedNio).toBe('1000.0000');
    expect(updatedGoal?.contributions).toHaveLength(1);
    expect(updatedGoal?.contributions[0]?.createdAt).toBe(contribIso);
    expect(updatedGoal?.contributions[0]?.amountNio).toBe('500.0000');
  });

  it('adds fixed and variable incomes plus daily expenses with USD conversion and month filtering', () => {
    const refNow = new Date(2026, 10, 15, 12, 0, 0); // Nov 15, 2026 local
    const nowIso = refNow.toISOString();
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '10000', category: IncomeCategory.SALARIO },
        nowIso,
      ) ?? state;

    // Variable income in Nov 2026 ($100 * 36.6243 = 3662.4300 NIO)
    state = FinanceService.setCurrency(state, CurrencyCode.USD, nowIso);
    state =
      FinanceService.addVariableIncome(
        state,
        {
          detail: 'Regalo',
          amountDisplay: '100',
          category: IncomeCategory.REGALOS,
          occurredAtIso: new Date(2026, 10, 12, 10, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    // Variable income in Oct 2026 (ignored in Nov summary)
    state =
      FinanceService.addVariableIncome(
        state,
        {
          detail: 'Cobro Octubre',
          amountDisplay: '50',
          category: IncomeCategory.ABONOS,
          occurredAtIso: new Date(2026, 9, 25, 10, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    // Daily expense in Nov 2026 ($10 * 36.6243 = 366.2430 NIO)
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Café y pan',
          amountDisplay: '10',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: new Date(2026, 10, 10, 9, 30, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    const summary = FinanceService.calculateSummary(state, refNow);
    expect(summary.totalFixedIncomeNio).toBe('10000.0000');
    expect(summary.totalVariableIncomeNio).toBe('3662.4300');
    expect(summary.totalIncomeNio).toBe('13662.4300');
    expect(summary.totalDailyExpensesNio).toBe('366.2430');
    expect(summary.remainingNio).toBe('13296.1870');
  });

  it('validates strict non-negative parsing via tryParseNonNegative', () => {
    expect(MoneyService.tryParseNonNegative('')).toBeNull();
    expect(MoneyService.tryParseNonNegative('   ')).toBeNull();
    expect(MoneyService.tryParseNonNegative('-10')).toBeNull();
    expect(MoneyService.tryParseNonNegative('abc')).toBeNull();
    expect(MoneyService.tryParseNonNegative(null)).toBeNull();
    expect(MoneyService.tryParseNonNegative('0')?.toFixed(2)).toBe('0.00');
    expect(MoneyService.tryParseNonNegative('25.5')?.toFixed(2)).toBe('25.50');
  });

  it('reports real allocatedPct above 100% while capping visual bar widths', () => {
    const refNow = new Date(2026, 5, 15, 12, 0, 0);
    const nowIso = refNow.toISOString();
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '1000', category: IncomeCategory.SALARIO },
        nowIso,
      ) ?? state;
    state = FinanceService.addExpense(state, { name: 'Renta', amountDisplay: '1200' }, nowIso) ?? state;
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Super',
          amountDisplay: '550',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ) ?? state;

    const summary = FinanceService.calculateSummary(state, refNow);
    expect(summary.allocatedPct).toBe('175');
    expect(summary.isExceeded).toBe(true);
    expect(summary.barExpWidth + summary.barDailyWidth + summary.barGoalsWidth).toBeLessThanOrEqual(100);
  });

  it('records original currency metadata, ignores blank inline updates, and clears snapshots on reset', () => {
    const novDate = new Date(2026, 10, 10, 12, 0, 0);
    const novIso = novDate.toISOString();
    let state = FinanceService.setCurrency(createDefaultBudgetState(novIso), CurrencyCode.USD, novIso);
    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Consultoría', amountDisplay: '500', category: IncomeCategory.FREELANCE },
        novIso,
      ) ?? state;
    state = FinanceService.addExpense(state, { name: 'Hosting', amountDisplay: '20' }, novIso) ?? state;

    const inc = state.fixedIncomes[0]!;
    const exp = state.expenses[0]!;
    expect(inc.originalCurrency).toBe(CurrencyCode.USD);
    expect(inc.originalAmount).toBe('500');
    expect(inc.recordedExchangeRate).toBe('36.6243');
    expect(state.monthlyFixedSnapshots['2026-11']).toBeDefined();

    // Blank inline update must be a no-op (never silently resets to 0)
    expect(FinanceService.updateFixedIncomeAmount(state, inc.id, '', novIso)).toBe(state);
    expect(FinanceService.updateExpenseAmount(state, exp.id, '   ', novIso)).toBe(state);

    // Adding a second item produces a distinct ID
    const stateWithTwo =
      FinanceService.addExpense(state, { name: 'Dominio', amountDisplay: '15' }, novIso) ?? state;
    expect(stateWithTwo.expenses[0]?.id).not.toBe(stateWithTwo.expenses[1]?.id);

    const reset = FinanceService.resetBudget(stateWithTwo, novIso);
    expect(reset.monthlyFixedSnapshots).toEqual({});
  });
});
