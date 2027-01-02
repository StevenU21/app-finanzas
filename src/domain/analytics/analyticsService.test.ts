import { describe, expect, it } from 'vitest';
import { GoalService } from '../goals/goalService';
import { createDefaultLedgerData } from '../ledger/entities';
import { MoneyService } from '../money/money';
import {
  isoToLocalMonthKey,
  shiftMonthKey,
  toIsoTimestamp,
  tryParseIsoTimestamp,
  tryParseMonthKey,
} from '../shared/dateUtils';
import { CurrencyCode, ExpenseCategory, IncomeCategory } from '../shared/enums';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type IsoTimestampString,
  type MonthKey,
} from '../shared/types';
import { EXPENSE_CATEGORIES } from '../transactions/categories';
import { ExpenseService } from '../transactions/expenseService';
import { INCOME_CATEGORIES } from '../transactions/incomeCategories';
import { IncomeService } from '../transactions/incomeService';
import { AnalyticsService } from './analyticsService';
import { BudgetSummaryService } from './summaryService';

const RATE = DEFAULT_EXCHANGE_RATE_NIO_PER_USD;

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
  it('computes category breakdown with exact Decimal totals and percentages', () => {
    const refNow = new Date(2026, 10, 28, 12, 0, 0);
    const nowIso = iso('2026-11-28T12:00:00.000Z');
    let ledger = createDefaultLedgerData(nowIso);

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Fondo', amountDisplay: '10000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );

    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Supermercado',
          amountDisplay: '3996',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 5, 10, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Gasolina',
          amountDisplay: '600',
          category: ExpenseCategory.COMBUSTIBLE,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 8, 16, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Tarjeta',
          amountDisplay: '2430',
          category: ExpenseCategory.DEUDAS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 12, 11, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );

    const dashboard = AnalyticsService.calculateMonthDashboard(ledger, mk('2026-11'), refNow);
    expect(dashboard.categories).toHaveLength(EXPENSE_CATEGORIES.length);
    expect(dashboard.categories[0]?.category).toBe(ExpenseCategory.ALIMENTACION);
    expect(dashboard.categories[0]?.totalNio).toBe('3996.0000');
    expect(dashboard.categories[0]?.percent).toBe(56.9);
    expect(dashboard.categories[1]?.category).toBe(ExpenseCategory.DEUDAS);
    expect(dashboard.categories[2]?.category).toBe(ExpenseCategory.COMBUSTIBLE);
  });

  it('produces 6 consecutive monthly comparison points combining expenses and goal contributions', () => {
    const refNow = new Date(2026, 10, 20, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let ledger = createDefaultLedgerData(nowIso);

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Fondo', amountDisplay: '10000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );

    ledger = unwrap(
      GoalService.addGoal(
        ledger,
        { name: 'Moto', targetDisplay: '90000', monthlyDisplay: '', savedDisplay: '0' },
        RATE,
        CurrencyCode.NIO,
        nowIso,
      ),
    );
    const goalId = ledger.goals[0]!.id;
    ledger = unwrap(
      GoalService.addContributionToGoal(
        ledger,
        { goalId, amountDisplay: '500', occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    ).ledger;

    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Almuerzos Oct',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 15, 12, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Almuerzos Nov',
          amountDisplay: '1250',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 10, 12, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );

    const dashboard = AnalyticsService.calculateMonthDashboard(ledger, mk('2026-11'), refNow);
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
    expect(dashboard.goalContributionsNio).toBe('500.0000');
    expect(dashboard.combinedTotalNio).toBe('1750.0000');
    expect(dashboard.vsPreviousMonthPct).toBe(25);
    expect(dashboard.dailyAverageNio).toBe('62.5000');
  });
});

describe('AnalyticsService - Incomes', () => {
  it('aggregates incomes by category and builds 6-month series with delta %', () => {
    const refNow = new Date(2026, 10, 20, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let ledger = createDefaultLedgerData(nowIso);

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          detail: 'Salario',
          amountDisplay: '20000',
          category: IncomeCategory.SALARIO,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 1, 12, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          detail: 'Proyecto web',
          amountDisplay: '2000',
          category: IncomeCategory.FREELANCE,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 10, 12, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          detail: 'Regalo',
          amountDisplay: '3000',
          category: IncomeCategory.REGALOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 5, 12, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          detail: 'Abono préstamo',
          amountDisplay: '2000',
          category: IncomeCategory.ABONOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 15, 12, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );

    const dashboard = AnalyticsService.calculateIncomeDashboard(ledger, mk('2026-11'), refNow);
    expect(dashboard.categories).toHaveLength(INCOME_CATEGORIES.length);
    expect(dashboard.totalNio).toBe('25000.0000');
    expect(dashboard.transactionCount).toBe(3);
    expect(dashboard.averagePerMovementNio).toBe('8333.3333');
    expect(dashboard.vsPreviousMonthPct).toBe(1150);
    expect(dashboard.topCategory?.category).toBe(IncomeCategory.SALARIO);
    expect(dashboard.topCategory?.percent).toBe(80);
    expect(dashboard.monthlySeries).toHaveLength(6);

    expect(AnalyticsService.countMonthTransactions(ledger, mk('2026-11'))).toEqual({
      incomes: 3,
      expenses: 0,
    });
    expect(AnalyticsService.countMonthTransactions(ledger, mk('2026-10'))).toEqual({
      incomes: 1,
      expenses: 0,
    });

    const recent = AnalyticsService.getRecentMonthlyActivity(ledger, mk('2026-11'), 2);
    expect(recent).toHaveLength(2);
    expect('badgeClass' in recent[0]!).toBe(false);
    expect('categoryIcon' in recent[0]!).toBe(false);
    expect(recent[0]?.kind).toBe('income');
    if (recent[0]?.kind === 'income') {
      expect(recent[0].category).toBe(IncomeCategory.ABONOS);
    }
  });

  it('keeps 6-month chart anchored to current month when inspecting a recent past month', () => {
    const decNow = new Date(2026, 11, 27, 12, 0, 0);
    const ledger = createDefaultLedgerData(toIsoTimestamp(decNow));

    const expDashboard = AnalyticsService.calculateMonthDashboard(ledger, mk('2026-11'), decNow);
    expect(expDashboard.monthlySeries.map((p) => p.monthKey)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);

    const incDashboard = AnalyticsService.calculateIncomeDashboard(ledger, mk('2026-11'), decNow);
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

describe('AnalyticsService - MTD Accuracy & Resilience', () => {
  it('uses fair Month-to-Date comparison for current month and returns null dailyAverageNio for future months', () => {
    const nov10 = new Date(2026, 10, 10, 12, 0, 0);
    const nowIso = toIsoTimestamp(nov10);
    let ledger = createDefaultLedgerData(nowIso);

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Fondo', amountDisplay: '20000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );

    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Super Oct temprano',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 5, 10, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Viaje Oct tardío',
          amountDisplay: '5000',
          category: ExpenseCategory.TRANSPORTE,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 28, 10, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Super Nov',
          amountDisplay: '1200',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 8, 10, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );

    const currentDashboard = AnalyticsService.calculateMonthDashboard(ledger, mk('2026-11'), nov10);
    expect(currentDashboard.comparisonCutoffDay).toBe(10);
    expect(currentDashboard.vsPreviousMonthPct).toBe(20);
    expect(currentDashboard.dailyAverageNio).toBe('120.0000');

    const futureDashboard = AnalyticsService.calculateMonthDashboard(ledger, mk('2026-12'), nov10);
    expect(futureDashboard.dailyAverageNio).toBeNull();
    expect(futureDashboard.comparisonCutoffDay).toBeNull();
  });

  it('returns null for invalid ISO dates and ignores corrupted records in monthly totals', () => {
    expect(isoToLocalMonthKey('invalid-date')).toBeNull();
    const validIso = iso('2026-11-10T12:00:00.000Z');
    const ledger = {
      ...createDefaultLedgerData(validIso),
      dailyExpenses: [
        {
          id: 'corrupt-1',
          accountId: 'acc-cash-default',
          accountAmount: MoneyService.toNonNegativeNativeString('999'),
          detail: 'Fecha rota',
          amountNio: MoneyService.toNonNegativeNioString('999'),
          category: ExpenseCategory.ALIMENTACION,
          occurredAt: 'not-a-date' as unknown as IsoTimestampString,
          createdAt: validIso,
          updatedAt: validIso,
        },
      ],
    };

    expect(AnalyticsService.calculateMonthDailyTotalNio(ledger.dailyExpenses, mk('2026-11'))).toBe('0.0000');
    const summary = BudgetSummaryService.calculateSummary(ledger, RATE, new Date(2026, 10, 10, 12, 0, 0));
    expect(summary.totalDailyExpensesNio).toBe('0.0000');
  });
});
