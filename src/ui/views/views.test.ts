import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { MonthDashboardData } from '../../domain/analytics/readModels';
import { GoalService } from '../../domain/goals/goalService';
import { MoneyService } from '../../domain/money/money';
import { tryParseMonthKey } from '../../domain/shared/dateUtils';
import { AccountType, CurrencyCode, ExpenseCategory, IncomeCategory } from '../../domain/shared/enums';
import type { IsoTimestampString, MonthKey } from '../../domain/shared/types';
import { renderAccountChipsHtml, renderAccountsStripHtml, renderHomeAccountsPreviewHtml } from '../accountPicker';
import { resolveOptionalDetail } from '../dom';
import { computeAllocationBarWidths } from '../presenters/allocationBar';
import {
  renderExpenseAnalyticsDashboardHtml,
  renderIncomeAnalyticsDashboardHtml,
} from '../presenters/analyticsDashboard';
import { formatGoalTimeline } from '../presenters/goalPresenter';
import { renderTransfersHistoryHtml } from './accountsView';
import { renderDailyExpensesListHtml, renderExpenseCategoryPickerGridHtml } from './expensesView';
import { renderContributePresetsHtml, renderGoalsListHtml } from './goalsView';
import { renderHomeRecentActivityHtml } from './homeView';
import { renderIncomeCategoryPickerGridHtml, renderVariableIncomesListHtml } from './incomesView';
import { renderBackupCurrentSummaryHtml } from './settingsView';

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid test MonthKey: ${raw}`);
  return parsed;
}

const nio = (raw: string) => MoneyService.toNonNegativeNioString(raw);
const amt = (raw: string) => MoneyService.toNonNegativeNativeString(raw);

describe('Pure View Renderers', () => {
  it('escapes HTML/XSS payloads in recent activity and goal cards', () => {
    const activityHtml = renderHomeRecentActivityHtml(
      [
        {
          kind: 'expense',
          title: '<script>alert("xss")</script>',
          categoryLabel: 'Alimentación',
          accountName: 'Efectivo',
          categoryIcon: 'utensils',
          badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
          formattedAmount: 'C$ 100',
          formattedDate: '10 Nov · 12:00',
        },
        {
          kind: 'transfer',
          title: 'Efectivo → Banpro',
          subtitle: 'Traslado · Cajero',
          formattedAmount: 'C$ 300',
          formattedDate: '10 Nov · 13:00',
        },
      ],
      'Noviembre 2026',
    );
    expect(activityHtml).not.toContain('<script>');
    expect(activityHtml).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(activityHtml).toContain('Efectivo → Banpro');
    expect(activityHtml).not.toContain('data-action="delete-transfer"');

    const goalsHtml = renderGoalsListHtml([
      {
        id: 'goal-1',
        name: '<img src=x onerror=alert(1)>',
        isDone: false,
        progressPct: 25,
        savedDisplay: 'C$ 250',
        targetDisplay: 'C$ 1,000',
        remainingDisplay: 'C$ 750',
        monthlyInputVal: '',
        hasMonthlyPlan: false,
        symbol: 'C$',
        timeLabel: 'A tu ritmo',
        dateLabel: 'Abonos libres',
      },
    ]);
    expect(goalsHtml).not.toContain('<img ');
    expect(goalsHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(goalsHtml).toContain('id="btn-goal-abonar-goal-1"');
    expect(goalsHtml).toContain('data-action="open-contribute-goal"');
    expect(goalsHtml).not.toContain('disabled');
    expect(goalsHtml).toContain('Definir meta mensual');

    const presetsHtml = renderContributePresetsHtml([
      { label: 'Sugerido: C$ 500', amountInputVal: '500' },
      { label: 'Completar: C$ 750', amountInputVal: '750' },
    ]);
    expect(presetsHtml).toContain('data-action="fill-contribute-preset"');
    expect(presetsHtml).toContain('data-amount="500"');
    expect(presetsHtml).toContain('Completar: C$ 750');
  });

  it('renders future-month daily average placeholder and MTD cutoff label without fixed references', () => {
    const baseDashboard: MonthDashboardData = {
      selectedMonthKey: mk('2026-12'),
      monthLabel: 'Diciembre 2026',
      dailyTotalNio: nio('1200'),
      goalContributionsNio: nio('0'),
      combinedTotalNio: nio('1200'),
      transactionCount: 3,
      dailyAverageNio: null,
      comparisonCutoffDay: 10,
      vsPreviousMonthPct: 20,
      topCategory: null,
      categories: [],
      monthlySeries: [],
      monthlyHistoryTable: [],
    };

    const html = renderExpenseAnalyticsDashboardHtml(
      baseDashboard,
      CurrencyCode.NIO,
      new Decimal('36.6243'),
      'daily',
      false,
    );
    expect(html).toContain('Mes futuro');
    expect(html).toContain('+20% (al día 10)');
    expect(html).toContain('data-action="toggle-expense-zero-categories"');
    expect(html).toContain('Sin abonos');
    expect(html).not.toContain('Fijos');

    const incHtml = renderIncomeAnalyticsDashboardHtml(
      {
        selectedMonthKey: mk('2026-12'),
        monthLabel: 'Diciembre 2026',
        totalNio: nio('5000'),
        transactionCount: 1,
        averagePerMovementNio: nio('5000'),
        comparisonCutoffDay: null,
        vsPreviousMonthPct: null,
        topCategory: null,
        categories: [],
        monthlySeries: [],
        monthlyHistoryTable: [],
      },
      CurrencyCode.NIO,
      new Decimal('36.6243'),
      false,
    );
    expect(incHtml).toContain('data-action="toggle-income-zero-categories"');
    expect(incHtml).toContain('Sin mes ant.');
  });

  it('renders unified backup summary counts cleanly', () => {
    const html = renderBackupCurrentSummaryHtml({
      accounts: 2,
      transfers: 3,
      incomes: 5,
      expenses: 12,
      goals: 1,
      totalContributions: 4,
    });
    expect(html).toContain('Cuentas:');
    expect(html).toContain('Traslados:');
    expect(html).toContain('Ingresos:');
    expect(html).toContain('Gastos:');
    expect(html).toContain('>12<');
    expect(html).toContain('>4<');
  });

  it('renders account strip and account picker chips escaping names and showing native currencies', () => {
    const nowIso = '2027-01-01T12:00:00.000Z' as IsoTimestampString;
    const balances = [
      {
        account: {
          id: 'acc-1',
          name: 'Banpro <C$>',
          type: AccountType.BANK,
          currency: CurrencyCode.NIO,
          initialBalanceNative: amt('5000'),
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        balanceNative: amt('5000'),
        balanceNio: nio('5000'),
        effectiveRate: '36.6243',
        hasTransactions: false,
      },
      {
        account: {
          id: 'acc-2',
          name: 'Lafise $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceNative: amt('100'),
          exchangeRateNioPerUsd: '37.1',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        balanceNative: amt('100'),
        balanceNio: nio('3710'),
        effectiveRate: '37.1',
        hasTransactions: false,
      },
    ];

    const strip = renderAccountsStripHtml(balances);
    expect(strip).toContain('Banpro &lt;C$&gt;');
    expect(strip).toContain('C$ 5,000');
    expect(strip).toContain('$ 100');
    expect(strip).toContain('Tasa 37.1');

    const preview = renderHomeAccountsPreviewHtml(balances);
    expect(preview).toContain('Banpro &lt;C$&gt;');
    expect(preview).toContain('C$ 5,000');
    expect(preview).toContain('$ 100');
    expect(preview).toContain('data-tab="cuentas"');
    expect(preview).not.toContain('data-action="edit-account"');

    const chips = renderAccountChipsHtml(balances, 'acc-2', 'pick-expense-account', 'rose', 'acc-1');
    expect(chips).toContain('aria-pressed="true"');
    expect(chips).toContain('disabled');
  });

  it('renders transfers history empty state, escapes payloads, and exposes delete action', () => {
    const emptyHtml = renderTransfersHistoryHtml([]);
    expect(emptyHtml).toContain('Sin traslados registrados');

    const listHtml = renderTransfersHistoryHtml([
      {
        id: 'trf-42',
        title: 'Efectivo → <Lafise>',
        subtitle: '<img src=x onerror=alert(1)> · Tasa C$ 36.6243',
        formattedAmount: 'C$ 366.24 → $ 10',
        formattedDate: '12 Nov · 14:20',
      },
    ]);
    expect(listHtml).toContain('Efectivo → &lt;Lafise&gt;');
    expect(listHtml).not.toContain('<img ');
    expect(listHtml).toContain('Tasa C$ 36.6243');
    expect(listHtml).toContain('C$ 366.24 → $ 10');
    expect(listHtml).toContain('data-action="delete-transfer"');
    expect(listHtml).toContain('data-id="trf-42"');
  });

  it('resolves optional transaction notes using category label as fallback', () => {
    expect(resolveOptionalDetail('  Café en la esquina  ', 'Alimentación')).toBe('Café en la esquina');
    expect(resolveOptionalDetail('', 'Alimentación')).toBe('Alimentación');
    expect(resolveOptionalDetail('   ', 'Freelance / Extra')).toBe('Freelance / Extra');
  });

  it('renders compact category pickers with short labels, full aria-labels, and pressed state', () => {
    const expenseHtml = renderExpenseCategoryPickerGridHtml(ExpenseCategory.ENTRETENIMIENTO);
    expect(expenseHtml).toContain('Comida');
    expect(expenseHtml).toContain('Ocio');
    expect(expenseHtml).toContain('aria-label="Alimentación"');
    expect(expenseHtml).toContain('aria-label="Entretenimiento"');
    expect(expenseHtml).toMatch(/data-category="ENTRETENIMIENTO"[\s\S]*?aria-pressed="true"/);
    expect(expenseHtml).toMatch(/data-category="ALIMENTACION"[\s\S]*?aria-pressed="false"/);

    const incomeHtml = renderIncomeCategoryPickerGridHtml(IncomeCategory.INVERSIONES);
    expect(incomeHtml).toContain('Freelance');
    expect(incomeHtml).toContain('Inversión');
    expect(incomeHtml).toContain('aria-label="Freelance / Extra"');
    expect(incomeHtml).toContain('aria-label="Inversiones"');
    expect(incomeHtml).toMatch(/data-category="INVERSIONES"[\s\S]*?aria-pressed="true"/);
    expect(incomeHtml).toMatch(/data-category="SALARIO"[\s\S]*?aria-pressed="false"/);
  });

  it('renders read-only home empty recent activity without duplicate action buttons', () => {
    const emptyActivity = renderHomeRecentActivityHtml([], 'Noviembre 2026');
    expect(emptyActivity).toContain('Sin movimientos registrados en Noviembre 2026');
    expect(emptyActivity).not.toContain('data-modal="modal-add-daily-expense"');
    expect(emptyActivity).not.toContain('data-modal="modal-add-variable-income"');
  });

  it('groups expenses and incomes by date and uses tap-to-edit on goal monthly reference', () => {
    const dailyHtml = renderDailyExpensesListHtml(
      [
        {
          id: 'd1',
          detail: 'Café',
          categoryLabel: 'Alimentación',
          categoryIcon: 'utensils',
          badgeClass: 'bg-orange-50',
          formattedAmount: 'C$ 85',
          formattedDate: '15 Nov · 09:00',
          dateGroup: 'Hoy',
        },
        {
          id: 'd2',
          detail: 'Almuerzo',
          categoryLabel: 'Alimentación',
          categoryIcon: 'utensils',
          badgeClass: 'bg-orange-50',
          formattedAmount: 'C$ 220',
          formattedDate: '14 Nov · 12:30',
          dateGroup: 'Ayer',
        },
      ],
      'en este mes',
    );
    expect(dailyHtml).toContain('>Hoy<');
    expect(dailyHtml).toContain('>Ayer<');
    expect(dailyHtml).toContain('divide-y');
    expect(dailyHtml).toContain('data-action="edit-daily-expense"');
    expect(dailyHtml).toContain('data-id="d1"');

    const varIncHtml = renderVariableIncomesListHtml(
      [
        {
          id: 'vi1',
          detail: '<script>bad</script>',
          categoryLabel: 'Regalos',
          categoryIcon: 'gift',
          badgeClass: 'bg-pink-50',
          formattedAmount: 'C$ 500',
          formattedDate: '15 Nov · 11:00',
          dateGroup: 'Hoy',
        },
      ],
      'en este mes',
    );
    expect(varIncHtml).toContain('>Hoy<');
    expect(varIncHtml).not.toContain('<script>');
    expect(varIncHtml).toContain('data-action="edit-variable-income"');
    expect(varIncHtml).toContain('data-id="vi1"');

    const goalRead = renderGoalsListHtml([
      {
        id: 'g1',
        name: 'Laptop',
        isDone: false,
        progressPct: 10,
        savedDisplay: 'C$ 3,000',
        targetDisplay: 'C$ 30,000',
        remainingDisplay: 'C$ 27,000',
        monthlyInputVal: '3000',
        monthlyDisplay: 'C$ 3,000',
        hasMonthlyPlan: true,
        isEditingMonthly: false,
        symbol: 'C$',
        timeLabel: '9 meses',
        dateLabel: 'Oct 2027',
      },
    ]);
    expect(goalRead).toContain('data-action="start-edit-goal-monthly"');
    expect(goalRead).toContain('Ref.: C$ 3,000/mes');
    expect(goalRead).not.toContain('<input');
  });

  it('formats GoalTimeline labels and computes clamped stacked bar widths inside UI presenters', () => {
    const jan31 = new Date(2026, 0, 31);
    expect(formatGoalTimeline(GoalService.calculateGoalTime('2000', '2000', '0', jan31))).toEqual({
      label: '1 mes',
      dateLabel: 'Feb 2026',
    });
    expect(formatGoalTimeline(GoalService.calculateGoalTime('1000', '0', '200', jan31))).toEqual({
      label: 'A tu ritmo',
      dateLabel: 'Abonos libres',
    });
    expect(formatGoalTimeline(GoalService.calculateGoalTime('1000', '100', '1000', jan31))).toEqual({
      label: '¡Completada!',
      dateLabel: 'Lista para comprar',
    });

    const normalBar = computeAllocationBarWidths(nio('600'), nio('200'), nio('1000'));
    expect(normalBar).toEqual({ dailyWidth: 60, goalsWidth: 20 });

    const exceededBar = computeAllocationBarWidths(nio('800'), nio('500'), nio('1000'));
    expect(exceededBar.dailyWidth).toBe(80);
    expect(exceededBar.goalsWidth).toBe(20);
    expect(exceededBar.dailyWidth + exceededBar.goalsWidth).toBeLessThanOrEqual(100);

    expect(computeAllocationBarWidths(nio('500'), nio('100'), nio('0'))).toEqual({
      dailyWidth: 0,
      goalsWidth: 0,
    });
  });
});
