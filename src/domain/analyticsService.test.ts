import { describe, expect, it } from 'vitest';
import { AnalyticsService } from './analyticsService';
import { EXPENSE_CATEGORIES } from './categories';
import { isoToLocalMonthKey, shiftMonthKey } from './dateUtils';
import { createDefaultBudgetState } from './dtos';
import { ExpenseCategory, IncomeCategory } from './enums';
import { FinanceService } from './financeService';
import { INCOME_CATEGORIES } from './incomeCategories';

describe('dateUtils', () => {
  it('shifts months across year boundaries without day-31 overflow', () => {
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthKey('2025-12', 1)).toBe('2026-01');
    expect(shiftMonthKey('2026-03', -1)).toBe('2026-02');
  });
});

describe('AnalyticsService - Expenses', () => {
  it('computes 10-category breakdown with exact Decimal totals and percentages', () => {
    const nowIso = '2026-11-28T12:00:00.000Z';
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Supermercado',
          amountDisplay: '3996',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: new Date(2026, 10, 5, 10, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Gasolina',
          amountDisplay: '600',
          category: ExpenseCategory.COMBUSTIBLE,
          occurredAtIso: new Date(2026, 10, 8, 16, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Tarjeta',
          amountDisplay: '2430',
          category: ExpenseCategory.DEUDAS,
          occurredAtIso: new Date(2026, 10, 12, 11, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    const breakdown = AnalyticsService.calculateCategoryBreakdown(state.dailyExpenses, '2026-11');
    expect(breakdown).toHaveLength(EXPENSE_CATEGORIES.length);
    expect(breakdown[0]?.category).toBe(ExpenseCategory.ALIMENTACION);
    expect(breakdown[0]?.totalNio).toBe('3996.0000');
    expect(breakdown[0]?.percent).toBe(56.9);
    expect(breakdown[1]?.category).toBe(ExpenseCategory.DEUDAS);
    expect(breakdown[2]?.category).toBe(ExpenseCategory.COMBUSTIBLE);
  });

  it('produces 6 consecutive monthly comparison points and month-over-month delta percentage', () => {
    const refNow = new Date(2026, 10, 20, 12, 0, 0);
    const nowIso = refNow.toISOString();
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = FinanceService.addExpense(state, { name: 'Renta', amountDisplay: '5000' }, nowIso) ?? state;

    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Almuerzos Oct',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: new Date(2026, 9, 15, 12, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Almuerzos Nov',
          amountDisplay: '1250',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: new Date(2026, 10, 10, 12, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    const dashboard = AnalyticsService.calculateMonthDashboard(state, '2026-11', refNow);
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
    const nowIso = refNow.toISOString();
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '20000', category: IncomeCategory.SALARIO },
        nowIso,
      ) ?? state;

    // Oct variable: 2000
    state =
      FinanceService.addVariableIncome(
        state,
        {
          detail: 'Proyecto web',
          amountDisplay: '2000',
          category: IncomeCategory.FREELANCE,
          occurredAtIso: new Date(2026, 9, 10, 12, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    // Nov variable: 3000 + 2000 = 5000 (+150% vs Oct)
    state =
      FinanceService.addVariableIncome(
        state,
        {
          detail: 'Regalo',
          amountDisplay: '3000',
          category: IncomeCategory.REGALOS,
          occurredAtIso: new Date(2026, 10, 5, 12, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;
    state =
      FinanceService.addVariableIncome(
        state,
        {
          detail: 'Abono préstamo',
          amountDisplay: '2000',
          category: IncomeCategory.ABONOS,
          occurredAtIso: new Date(2026, 10, 15, 12, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    const dashboard = AnalyticsService.calculateIncomeDashboard(state, '2026-11', refNow);
    expect(dashboard.categories).toHaveLength(INCOME_CATEGORIES.length);
    expect(dashboard.fixedTotalNio).toBe('20000.0000');
    expect(dashboard.variableTotalNio).toBe('5000.0000');
    expect(dashboard.combinedTotalNio).toBe('25000.0000');
    expect(dashboard.vsPreviousMonthPct).toBe(150);
    expect(dashboard.topCategory?.category).toBe(IncomeCategory.SALARIO);
    expect(dashboard.topCategory?.percent).toBe(80); // 20000 / 25000 = 80%
    expect(dashboard.monthlySeries).toHaveLength(6);
  });

  it('keeps 6-month chart anchored to current month when inspecting a recent past month', () => {
    const decNow = new Date(2026, 11, 27, 12, 0, 0); // Dec 27, 2026
    const state = FinanceService.resetBudget(createDefaultBudgetState(decNow.toISOString()), decNow.toISOString());

    const expDashboard = AnalyticsService.calculateMonthDashboard(state, '2026-11', decNow);
    expect(expDashboard.monthlySeries.map((p) => p.monthKey)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);

    const incDashboard = AnalyticsService.calculateIncomeDashboard(state, '2026-11', decNow);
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
    const novNow = new Date(2026, 10, 15, 12, 0, 0); // Nov 15, 2026
    const novIso = novNow.toISOString();
    let state = createDefaultBudgetState(novIso);

    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '20000', category: IncomeCategory.SALARIO },
        novIso,
      ) ?? state;
    state = FinanceService.addExpense(state, { name: 'Renta', amountDisplay: '8000' }, novIso) ?? state;

    // Oct 2026 (before createdAt) must NOT show Nov's fixed income or expense
    const octExpDashboard = AnalyticsService.calculateMonthDashboard(state, '2026-10', novNow);
    expect(octExpDashboard.fixedTotalNio).toBe('0.0000');
    const octIncDashboard = AnalyticsService.calculateIncomeDashboard(state, '2026-10', novNow);
    expect(octIncDashboard.fixedTotalNio).toBe('0.0000');

    // In Dec 2026, raise salary and delete rent
    const decNow = new Date(2026, 11, 5, 12, 0, 0); // Dec 5, 2026
    const decIso = decNow.toISOString();
    const salaryId = state.fixedIncomes[0]!.id;
    const rentId = state.expenses[0]!.id;

    state = FinanceService.updateFixedIncomeAmount(state, salaryId, '35000', decIso);
    state = FinanceService.deleteExpense(state, rentId, decIso);

    // Nov 2026 MUST stay frozen at 20,000 income and 8,000 rent
    const novExpAfter = AnalyticsService.calculateMonthDashboard(state, '2026-11', decNow);
    expect(novExpAfter.fixedTotalNio).toBe('8000.0000');
    const novIncAfter = AnalyticsService.calculateIncomeDashboard(state, '2026-11', decNow);
    expect(novIncAfter.fixedTotalNio).toBe('20000.0000');
    expect(novIncAfter.topCategory?.category).toBe(IncomeCategory.SALARIO);

    // Dec 2026 reflects the updated amounts
    const decExpAfter = AnalyticsService.calculateMonthDashboard(state, '2026-12', decNow);
    expect(decExpAfter.fixedTotalNio).toBe('0.0000');
    const decIncAfter = AnalyticsService.calculateIncomeDashboard(state, '2026-12', decNow);
    expect(decIncAfter.fixedTotalNio).toBe('35000.0000');
  });

  it('uses fair Month-to-Date comparison for current month and returns null dailyAverageNio for future months', () => {
    const nov10 = new Date(2026, 10, 10, 12, 0, 0); // Nov 10, 2026
    const nowIso = nov10.toISOString();
    let state = createDefaultBudgetState(nowIso);

    // Oct 5: 1000 (inside Nov 1..10 MTD window)
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Super Oct temprano',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: new Date(2026, 9, 5, 10, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;
    // Oct 28: 5000 (outside Nov 1..10 MTD window)
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Viaje Oct tardío',
          amountDisplay: '5000',
          category: ExpenseCategory.TRANSPORTE,
          occurredAtIso: new Date(2026, 9, 28, 10, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;
    // Nov 8: 1200 (+20% vs Oct 1..10 MTD of 1000)
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Super Nov',
          amountDisplay: '1200',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: new Date(2026, 10, 8, 10, 0, 0).toISOString(),
        },
        nowIso,
      ) ?? state;

    const currentDashboard = AnalyticsService.calculateMonthDashboard(state, '2026-11', nov10);
    expect(currentDashboard.comparisonCutoffDay).toBe(10);
    expect(currentDashboard.previousMonthDailyTotalNio).toBe('1000.0000');
    expect(currentDashboard.vsPreviousMonthPct).toBe(20);
    expect(currentDashboard.dailyAverageNio).toBe('120.0000');

    // Future month must return null dailyAverageNio instead of dividing by 1
    const futureDashboard = AnalyticsService.calculateMonthDashboard(state, '2026-12', nov10);
    expect(futureDashboard.dailyAverageNio).toBeNull();
    expect(futureDashboard.comparisonCutoffDay).toBeNull();
  });

  it('returns null for invalid ISO dates and ignores corrupted records in monthly totals', () => {
    expect(isoToLocalMonthKey('invalid-date')).toBeNull();
    const state = {
      ...createDefaultBudgetState('2026-11-10T12:00:00.000Z'),
      dailyExpenses: [
        {
          id: 'corrupt-1',
          detail: 'Fecha rota',
          amountNio: '999.0000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAt: 'not-a-date',
          createdAt: '2026-11-10T12:00:00.000Z',
          updatedAt: '2026-11-10T12:00:00.000Z',
        },
      ],
    };

    expect(AnalyticsService.calculateMonthDailyTotalNio(state.dailyExpenses, '2026-11')).toBe('0.0000');
    const summary = FinanceService.calculateSummary(state, new Date(2026, 10, 10, 12, 0, 0));
    expect(summary.totalDailyExpensesNio).toBe('0.0000');
  });
});
