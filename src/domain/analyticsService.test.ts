import { describe, expect, it } from 'vitest';
import { AnalyticsService } from './analyticsService';
import { BudgetSummaryService } from './budgetSummaryService';
import { EXPENSE_CATEGORIES } from './categories';
import { isoToLocalMonthKey, shiftMonthKey, toIsoTimestamp, tryParseIsoTimestamp, tryParseMonthKey } from './dateUtils';
import { createDefaultBudgetState, type IsoTimestampString, type MonthKey } from './dtos';
import { ExpenseCategory, IncomeCategory } from './enums';
import { ExpenseService } from './expenseService';
import { INCOME_CATEGORIES } from './incomeCategories';
import { IncomeService } from './incomeService';
import { MoneyService } from './money';

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid test MonthKey: ${raw}`);
  return parsed;
}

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

describe('dateUtils', () => {
  it('shifts months across year boundaries without day-31 overflow', () => {
    expect(shiftMonthKey(mk('2026-01'), -1)).toBe('2025-12');
    expect(shiftMonthKey(mk('2025-12'), 1)).toBe('2026-01');
    expect(shiftMonthKey(mk('2026-03'), -1)).toBe('2026-02');
  });
});

describe('AnalyticsService - Expenses', () => {
  it('computes 10-category breakdown with exact Decimal totals and percentages', () => {
    const nowIso = iso('2026-11-28T12:00:00.000Z');
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Supermercado',
          amountDisplay: '3996',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 5, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Gasolina',
          amountDisplay: '600',
          category: ExpenseCategory.COMBUSTIBLE,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 8, 16, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Tarjeta',
          amountDisplay: '2430',
          category: ExpenseCategory.DEUDAS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 12, 11, 0, 0)),
        },
        nowIso,
      ),
    );

    const breakdown = AnalyticsService.calculateCategoryBreakdown(state.dailyExpenses, mk('2026-11'));
    expect(breakdown).toHaveLength(EXPENSE_CATEGORIES.length);
    expect(breakdown[0]?.category).toBe(ExpenseCategory.ALIMENTACION);
    expect(breakdown[0]?.totalNio).toBe('3996.0000');
    expect(breakdown[0]?.percent).toBe(56.9);
    expect(breakdown[1]?.category).toBe(ExpenseCategory.DEUDAS);
    expect(breakdown[2]?.category).toBe(ExpenseCategory.COMBUSTIBLE);
  });

  it('produces 6 consecutive monthly comparison points and month-over-month delta percentage', () => {
    const refNow = new Date(2026, 10, 20, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = unwrap(ExpenseService.addExpense(state, { name: 'Renta', amountDisplay: '5000' }, nowIso));

    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Almuerzos Oct',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 15, 12, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Almuerzos Nov',
          amountDisplay: '1250',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 10, 12, 0, 0)),
        },
        nowIso,
      ),
    );

    const dashboard = AnalyticsService.calculateMonthDashboard(state, mk('2026-11'), refNow);
    expect(dashboard.monthlySeries).toHaveLength(6);
    expect(dashboard.monthlySeries.map((p) => p.monthKey)).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ]);
    expect(dashboard.dailyTotalNio).toBe('1250.0000');
    expect(dashboard.combinedTotalNio).toBe('6250.0000');
    expect(dashboard.vsPreviousMonthPct).toBe(25);
    expect(dashboard.dailyAverageNio).toBe('62.5000');
  });
});

describe('AnalyticsService - Incomes', () => {
  it('aggregates fixed and variable incomes by category and builds 6-month series with delta %', () => {
    const refNow = new Date(2026, 10, 20, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

    state = unwrap(
      IncomeService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '20000', category: IncomeCategory.SALARIO },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          detail: 'Proyecto web',
          amountDisplay: '2000',
          category: IncomeCategory.FREELANCE,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 10, 12, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          detail: 'Regalo',
          amountDisplay: '3000',
          category: IncomeCategory.REGALOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 5, 12, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          detail: 'Abono préstamo',
          amountDisplay: '2000',
          category: IncomeCategory.ABONOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 15, 12, 0, 0)),
        },
        nowIso,
      ),
    );

    const dashboard = AnalyticsService.calculateIncomeDashboard(state, mk('2026-11'), refNow);
    expect(dashboard.categories).toHaveLength(INCOME_CATEGORIES.length);
    expect(dashboard.fixedTotalNio).toBe('20000.0000');
    expect(dashboard.variableTotalNio).toBe('5000.0000');
    expect(dashboard.combinedTotalNio).toBe('25000.0000');
    expect(dashboard.vsPreviousMonthPct).toBe(150);
    expect(dashboard.topCategory?.category).toBe(IncomeCategory.SALARIO);
    expect(dashboard.topCategory?.percent).toBe(80);
    expect(dashboard.monthlySeries).toHaveLength(6);

    // Recent activity must stay free of UI presentation fields
    const recent = AnalyticsService.getRecentMonthlyActivity(state, mk('2026-11'), 2);
    expect(recent).toHaveLength(2);
    expect('badgeClass' in recent[0]!).toBe(false);
    expect('categoryIcon' in recent[0]!).toBe(false);
    expect(recent[0]?.category).toBe(IncomeCategory.ABONOS);
  });

  it('keeps 6-month chart anchored to current month when inspecting a recent past month', () => {
    const decNow = new Date(2026, 11, 27, 12, 0, 0);
    const state = BudgetSummaryService.resetBudget(createDefaultBudgetState(toIsoTimestamp(decNow)), toIsoTimestamp(decNow));

    const expDashboard = AnalyticsService.calculateMonthDashboard(state, mk('2026-11'), decNow);
    expect(expDashboard.monthlySeries.map((p) => p.monthKey)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);

    const incDashboard = AnalyticsService.calculateIncomeDashboard(state, mk('2026-11'), decNow);
    expect(incDashboard.monthlySeries.map((p) => p.monthKey)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
  });
});

describe('AnalyticsService - P0 Historical Integrity & MTD Accuracy', () => {
  it('excludes newly created fixed items from prior months and preserves frozen monthly snapshots', () => {
    const novNow = new Date(2026, 10, 15, 12, 0, 0);
    const novIso = toIsoTimestamp(novNow);
    let state = createDefaultBudgetState(novIso);

    state = unwrap(
      IncomeService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '20000', category: IncomeCategory.SALARIO },
        novIso,
      ),
    );
    state = unwrap(ExpenseService.addExpense(state, { name: 'Renta', amountDisplay: '8000' }, novIso));

    const octExpDashboard = AnalyticsService.calculateMonthDashboard(state, mk('2026-10'), novNow);
    expect(octExpDashboard.fixedTotalNio).toBe('0.0000');
    const octIncDashboard = AnalyticsService.calculateIncomeDashboard(state, mk('2026-10'), novNow);
    expect(octIncDashboard.fixedTotalNio).toBe('0.0000');

    const decNow = new Date(2026, 11, 5, 12, 0, 0);
    const decIso = toIsoTimestamp(decNow);
    const salaryId = state.fixedIncomes[0]!.id;
    const rentId = state.expenses[0]!.id;

    state = unwrap(IncomeService.updateFixedIncomeAmount(state, salaryId, '35000', decIso));
    state = ExpenseService.deleteExpense(state, rentId, decIso);

    const novExpAfter = AnalyticsService.calculateMonthDashboard(state, mk('2026-11'), decNow);
    expect(novExpAfter.fixedTotalNio).toBe('8000.0000');
    const novIncAfter = AnalyticsService.calculateIncomeDashboard(state, mk('2026-11'), decNow);
    expect(novIncAfter.fixedTotalNio).toBe('20000.0000');
    expect(novIncAfter.topCategory?.category).toBe(IncomeCategory.SALARIO);

    const decExpAfter = AnalyticsService.calculateMonthDashboard(state, mk('2026-12'), decNow);
    expect(decExpAfter.fixedTotalNio).toBe('0.0000');
    const decIncAfter = AnalyticsService.calculateIncomeDashboard(state, mk('2026-12'), decNow);
    expect(decIncAfter.fixedTotalNio).toBe('35000.0000');
  });

  it('uses fair Month-to-Date comparison for current month and returns null dailyAverageNio for future months', () => {
    const nov10 = new Date(2026, 10, 10, 12, 0, 0);
    const nowIso = toIsoTimestamp(nov10);
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Super Oct temprano',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 5, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Viaje Oct tardío',
          amountDisplay: '5000',
          category: ExpenseCategory.TRANSPORTE,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 28, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Super Nov',
          amountDisplay: '1200',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 8, 10, 0, 0)),
        },
        nowIso,
      ),
    );

    const currentDashboard = AnalyticsService.calculateMonthDashboard(state, mk('2026-11'), nov10);
    expect(currentDashboard.comparisonCutoffDay).toBe(10);
    expect(currentDashboard.previousMonthDailyTotalNio).toBe('1000.0000');
    expect(currentDashboard.vsPreviousMonthPct).toBe(20);
    expect(currentDashboard.dailyAverageNio).toBe('120.0000');

    const futureDashboard = AnalyticsService.calculateMonthDashboard(state, mk('2026-12'), nov10);
    expect(futureDashboard.dailyAverageNio).toBeNull();
    expect(futureDashboard.comparisonCutoffDay).toBeNull();
  });

  it('returns null for invalid ISO dates and ignores corrupted records in monthly totals', () => {
    expect(isoToLocalMonthKey('invalid-date')).toBeNull();
    const validIso = iso('2026-11-10T12:00:00.000Z');
    const state = {
      ...createDefaultBudgetState(validIso),
      dailyExpenses: [
        {
          id: 'corrupt-1',
          detail: 'Fecha rota',
          amountNio: MoneyService.toNonNegativeNioString('999'),
          category: ExpenseCategory.ALIMENTACION,
          // Intentionally corrupted persisted timestamp to verify runtime resilience
          occurredAt: 'not-a-date' as unknown as IsoTimestampString,
          createdAt: validIso,
          updatedAt: validIso,
        },
      ],
    };

    expect(AnalyticsService.calculateMonthDailyTotalNio(state.dailyExpenses, mk('2026-11'))).toBe('0.0000');
    const summary = BudgetSummaryService.calculateSummary(state, new Date(2026, 10, 10, 12, 0, 0));
    expect(summary.totalDailyExpensesNio).toBe('0.0000');
  });
});
