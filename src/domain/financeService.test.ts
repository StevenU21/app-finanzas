import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { BudgetSummaryService } from './budgetSummaryService';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from './categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import { createDefaultBudgetState, type IsoTimestampString } from './dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from './enums';
import { ExpenseService } from './expenseService';
import { GoalService } from './goalService';
import { INCOME_CATEGORIES, INCOME_CATEGORY_META_MAP } from './incomeCategories';
import { IncomeService } from './incomeService';
import { MoneyService } from './money';
import { PreferencesService } from './preferencesService';

function iso(raw: string): IsoTimestampString {
  const parsed = tryParseIsoTimestamp(raw);
  if (!parsed) throw new Error(`Invalid test IsoTimestampString: ${raw}`);
  return parsed;
}

function unwrap<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.value;
}

describe('MoneyService', () => {
  it('avoids native floating-point drift on decimal addition', () => {
    const nowIso = iso('2026-01-01T12:00:00.000Z');
    const refNow = new Date(2026, 0, 1, 12, 0, 0);
    const baseState = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    let state = unwrap(
      IncomeService.addVariableIncome(
        baseState,
        {
          detail: 'Salario',
          amountDisplay: '1.00',
          category: IncomeCategory.SALARIO,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Item A',
          amountDisplay: '0.1',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Item B',
          amountDisplay: '0.2',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.totalDailyExpensesNio).toBe('0.3000');
    expect(summary.availableTotalNio).toBe('0.7000');
    expect(summary.monthlyRemainingNio).toBe('0.7000');
    expect(MoneyService.formatDisplay(summary.totalDailyExpensesNio, CurrencyCode.NIO, new Decimal('36.6243'))).toBe('C$ 0.3');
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

describe('Split Domain Services', () => {
  it('starts with an empty default budget state, BCN rate, and zeroed summary totals', () => {
    const refNow = new Date(2026, 11, 27, 12, 0, 0);
    const state = createDefaultBudgetState(toIsoTimestamp(refNow));

    expect(state.exchangeRateNioPerUsd).toBe('36.6243');
    expect(state.variableIncomes).toEqual([]);
    expect(state.dailyExpenses).toEqual([]);
    expect(state.goals).toEqual([]);

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.cumulativeIncomeNio).toBe('0.0000');
    expect(summary.availableTotalNio).toBe('0.0000');
    expect(summary.totalIncomeNio).toBe('0.0000');
    expect(summary.totalOutflowNio).toBe('0.0000');
    expect(summary.monthlyRemainingNio).toBe('0.0000');
    expect(summary.isTotalNegative).toBe(false);
    expect(summary.isMonthlyExceeded).toBe(false);
  });

  it('defaults theme to light, updates via PreferencesService.setTheme without altering ledger updatedAt, and preserves on resetBudget', () => {
    const nowIso = iso('2026-12-27T12:00:00.000Z');
    const initial = createDefaultBudgetState(nowIso);
    expect(initial.theme).toBe(ThemeMode.LIGHT);
    expect(PreferencesService.setTheme(initial, ThemeMode.LIGHT)).toBe(initial);

    const darkState = PreferencesService.setTheme(initial, ThemeMode.DARK);
    expect(darkState.theme).toBe(ThemeMode.DARK);
    expect(darkState.updatedAt).toBe(nowIso);

    const withExpense = unwrap(
      ExpenseService.addDailyExpense(
        darkState,
        {
          detail: 'Agua',
          amountDisplay: '150',
          category: ExpenseCategory.SERVICIOS,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    const resetState = BudgetSummaryService.resetBudget(withExpense, iso('2026-12-29T00:00:00.000Z'));
    expect(resetState.theme).toBe(ThemeMode.DARK);
    expect(resetState.dailyExpenses).toEqual([]);
  });

  it('fixes the day-31 month overflow bug in GoalService.calculateGoalTime', () => {
    const jan31 = new Date(2026, 0, 31);
    const timeline = GoalService.calculateGoalTime(
      MoneyService.toNonNegativeNioString('2000'),
      MoneyService.toNonNegativeNioString('2000'),
      MoneyService.toNonNegativeNioString('0'),
      jan31,
    );

    expect(timeline.completed).toBe(false);
    expect(timeline.monthsCeil).toBe(1);
    expect(timeline.label).toBe('1 mes');
    expect(timeline.dateLabel).toBe('Feb 2026');
  });

  it('separates cumulative available balance across months from current-month income and outflow', () => {
    const febNow = new Date(2027, 1, 10, 12, 0, 0);
    const janIso = toIsoTimestamp(new Date(2027, 0, 15, 12, 0, 0));
    const febIso = toIsoTimestamp(febNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(janIso), janIso);

    // January net surplus: +10,000 income - 2,000 expense = +8,000 carried into February
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario Ene', amountDisplay: '10000', category: IncomeCategory.SALARIO, occurredAtIso: janIso },
        janIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Comida Ene', amountDisplay: '2000', category: ExpenseCategory.ALIMENTACION, occurredAtIso: janIso },
        janIso,
      ),
    );

    // February: +3,000 income - 4,000 expense = -1,000 monthly, yet +7,000 cumulative available
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Freelance Feb', amountDisplay: '3000', category: IncomeCategory.FREELANCE, occurredAtIso: febIso },
        febIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Viaje Feb', amountDisplay: '4000', category: ExpenseCategory.TRANSPORTE, occurredAtIso: febIso },
        febIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, febNow);
    expect(summary.cumulativeIncomeNio).toBe('13000.0000');
    expect(summary.cumulativeExpensesNio).toBe('6000.0000');
    expect(summary.availableTotalNio).toBe('7000.0000');
    expect(summary.isTotalNegative).toBe(false);

    expect(summary.totalIncomeNio).toBe('3000.0000');
    expect(summary.totalDailyExpensesNio).toBe('4000.0000');
    expect(summary.totalOutflowNio).toBe('4000.0000');
    expect(summary.monthlyRemainingNio).toBe('-1000.0000');
    expect(summary.isMonthlyExceeded).toBe(true);
    expect(summary.allocatedPct).toBe('133');

    // Overspending past total cumulative balance marks isTotalNegative true
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Emergencia', amountDisplay: '8000', category: ExpenseCategory.SALUD, occurredAtIso: febIso },
        febIso,
      ),
    );
    const negativeSummary = BudgetSummaryService.calculateSummary(state, febNow);
    expect(negativeSummary.availableTotalNio).toBe('-1000.0000');
    expect(negativeSummary.isTotalNegative).toBe(true);
  });

  it('only counts goals as outflow once a contribution is actively recorded', () => {
    const refNow = new Date(2026, 4, 10, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario', amountDisplay: '1000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Renta', amountDisplay: '700', category: ExpenseCategory.VIVIENDA, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Laptop', targetDisplay: '2000', monthlyDisplay: '500', savedDisplay: '0' },
        nowIso,
      ),
    );

    const beforeAbono = BudgetSummaryService.calculateSummary(state, refNow);
    expect(beforeAbono.totalGoalContributionsNio).toBe('0.0000');
    expect(beforeAbono.plannedGoalsMonthlyNio).toBe('500.0000');
    expect(beforeAbono.availableTotalNio).toBe('300.0000');
    expect(beforeAbono.isTotalNegative).toBe(false);

    const goalId = state.goals[0]?.id ?? '';
    const abono = unwrap(
      GoalService.addContributionToGoal(
        state,
        { goalId, amountDisplay: '500', occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const afterAbono = BudgetSummaryService.calculateSummary(abono.state, refNow);
    expect(afterAbono.totalGoalContributionsNio).toBe('500.0000');
    expect(afterAbono.totalOutflowNio).toBe('1200.0000');
    expect(afterAbono.availableTotalNio).toBe('-200.0000');
    expect(afterAbono.isTotalNegative).toBe(true);
    expect(afterAbono.isMonthlyExceeded).toBe(true);
  });

  it('caps saved amount at target and records flexible contributions with note, currency, and custom date', () => {
    const nowIso = iso('2026-05-01T12:00:00.000Z');
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Audífonos', targetDisplay: '1000', monthlyDisplay: '', savedDisplay: '200' },
        nowIso,
      ),
    );

    const flexGoal = state.goals[0]!;
    expect(flexGoal.monthlyNio).toBe('0.0000');
    expect(flexGoal.originalMonthly).toBeUndefined();
    const flexTimeline = GoalService.calculateGoalTime(flexGoal.targetNio, flexGoal.monthlyNio, flexGoal.savedNio);
    expect(flexTimeline.label).toBe('A tu ritmo');
    expect(flexTimeline.dateLabel).toBe('Abonos libres');

    const firstIso = iso('2026-05-10T09:30:00.000Z');
    const first = unwrap(
      GoalService.addContributionToGoal(
        state,
        { goalId: flexGoal.id, amountDisplay: '300', note: '  Ahorro extra  ', occurredAtIso: firstIso },
        nowIso,
      ),
    );
    expect(first.completed).toBe(false);
    expect(first.wasCapped).toBe(false);
    expect(first.addedNio).toBe('300.0000');
    expect(first.state.goals[0]?.contributions[0]?.note).toBe('Ahorro extra');
    expect(first.state.goals[0]?.contributions[0]?.originalCurrency).toBe(CurrencyCode.NIO);
    expect(first.state.goals[0]?.contributions[0]?.originalAmount).toBe('300');
    expect(first.state.goals[0]?.contributions[0]?.createdAt).toBe(firstIso);

    const secondIso = iso('2026-05-15T14:00:00.000Z');
    const result = unwrap(
      GoalService.addContributionToGoal(
        first.state,
        { goalId: flexGoal.id, amountDisplay: '900', occurredAtIso: secondIso },
        secondIso,
      ),
    );
    expect(result.completed).toBe(true);
    expect(result.wasCapped).toBe(true);
    expect(result.addedNio).toBe('500.0000');

    const updatedGoal = result.state.goals[0];
    expect(updatedGoal?.savedNio).toBe('1000.0000');
    expect(updatedGoal?.contributions).toHaveLength(2);
    expect(updatedGoal?.contributions[1]?.createdAt).toBe(secondIso);
    expect(updatedGoal?.contributions[1]?.amountNio).toBe('500.0000');
    expect(updatedGoal?.contributions[1]?.originalAmount).toBe('500');

    expect(
      GoalService.addContributionToGoal(
        state,
        { goalId: flexGoal.id, amountDisplay: '0', occurredAtIso: firstIso },
        firstIso,
      ).ok,
    ).toBe(false);
    expect(
      GoalService.addContributionToGoal(
        result.state,
        { goalId: flexGoal.id, amountDisplay: '50', occurredAtIso: secondIso },
        secondIso,
      ).ok,
    ).toBe(false);
  });

  it('adds incomes and expenses with USD conversion and separates cumulative vs monthly totals', () => {
    const refNow = new Date(2026, 10, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario', amountDisplay: '10000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );

    state = PreferencesService.setCurrency(state, CurrencyCode.USD);
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          detail: 'Regalo',
          amountDisplay: '100',
          category: IncomeCategory.REGALOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 12, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          detail: 'Cobro Octubre',
          amountDisplay: '50',
          category: IncomeCategory.ABONOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 25, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Café y pan',
          amountDisplay: '10',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 10, 9, 30, 0)),
        },
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.totalIncomeNio).toBe('13662.4300');
    expect(summary.cumulativeIncomeNio).toBe('15493.6450');
    expect(summary.totalDailyExpensesNio).toBe('366.2430');
    expect(summary.monthlyRemainingNio).toBe('13296.1870');
    expect(summary.availableTotalNio).toBe('15127.4020');
  });

  it('validates strict non-negative parsing via tryParseNonNegative and NIO formatting helpers', () => {
    expect(MoneyService.tryParseNonNegative('')).toBeNull();
    expect(MoneyService.tryParseNonNegative('   ')).toBeNull();
    expect(MoneyService.tryParseNonNegative('-10')).toBeNull();
    expect(MoneyService.tryParseNonNegative('abc')).toBeNull();
    expect(MoneyService.tryParseNonNegative(null)).toBeNull();
    expect(MoneyService.tryParseNonNegative('0')?.toFixed(2)).toBe('0.00');
    expect(MoneyService.tryParseNonNegative('25.5')?.toFixed(2)).toBe('25.50');

    expect(MoneyService.toNonNegativeNioString('-10')).toBe('0.0000');
    expect(MoneyService.toNonNegativeNioString('NaN')).toBe('0.0000');
    expect(MoneyService.toNonNegativeNioString('   ')).toBe('0.0000');
    expect(MoneyService.toNonNegativeNioString('123.45678')).toBe('123.4568');
    expect(MoneyService.toBaseNioString(new Decimal('-42.5'))).toBe('-42.5000');
    expect(MoneyService.toBaseNioString(new Decimal('100'))).toBe('100.0000');
  });

  it('reports real allocatedPct above 100% while capping visual bar widths', () => {
    const refNow = new Date(2026, 5, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario', amountDisplay: '1000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Renta', amountDisplay: '1200', category: ExpenseCategory.VIVIENDA, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Super', amountDisplay: '550', category: ExpenseCategory.ALIMENTACION, occurredAtIso: nowIso },
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.allocatedPct).toBe('175');
    expect(summary.isMonthlyExceeded).toBe(true);
    expect(summary.isTotalNegative).toBe(true);
    expect(summary.barDailyWidth + summary.barGoalsWidth).toBeLessThanOrEqual(100);
  });

  it('returns explicit DomainResult errors for invalid writes and keeps dynamic category maps consistent', () => {
    const novDate = new Date(2026, 10, 10, 12, 0, 0);
    const novIso = toIsoTimestamp(novDate);
    let state = PreferencesService.setCurrency(createDefaultBudgetState(novIso), CurrencyCode.USD);

    expect(PreferencesService.setExchangeRate(state, '0').ok).toBe(false);
    expect(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Bono', amountDisplay: '0', category: IncomeCategory.OTROS, occurredAtIso: novIso },
        novIso,
      ).ok,
    ).toBe(false);
    expect(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Pan', amountDisplay: '-5', category: ExpenseCategory.ALIMENTACION, occurredAtIso: novIso },
        novIso,
      ).ok,
    ).toBe(false);
    expect(
      GoalService.addGoal(
        state,
        { name: 'Moto', targetDisplay: '100', monthlyDisplay: '-10', savedDisplay: '0' },
        novIso,
      ).ok,
    ).toBe(false);

    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          detail: 'Consultoría',
          amountDisplay: '500',
          category: IncomeCategory.FREELANCE,
          occurredAtIso: novIso,
        },
        novIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Hosting',
          amountDisplay: '20',
          category: ExpenseCategory.SERVICIOS,
          occurredAtIso: novIso,
        },
        novIso,
      ),
    );
    const inc = state.variableIncomes[0]!;
    expect(inc.originalCurrency).toBe(CurrencyCode.USD);
    expect(inc.originalAmount).toBe('500');
    expect(inc.recordedExchangeRate).toBe('36.6243');

    const stateWithTwo = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Dominio',
          amountDisplay: '15',
          category: ExpenseCategory.SERVICIOS,
          occurredAtIso: novIso,
        },
        novIso,
      ),
    );
    expect(stateWithTwo.dailyExpenses[0]?.id).not.toBe(stateWithTwo.dailyExpenses[1]?.id);

    for (const cat of EXPENSE_CATEGORIES) {
      expect(CATEGORY_META_MAP[cat.code]).toEqual(cat);
    }
    for (const cat of INCOME_CATEGORIES) {
      expect(INCOME_CATEGORY_META_MAP[cat.code]).toEqual(cat);
    }
  });
});
