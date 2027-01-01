import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { tryParseMonthKey } from '../../domain/dateUtils';
import type { MonthDashboardData, MonthKey } from '../../domain/dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory } from '../../domain/enums';
import { MoneyService } from '../../domain/money';
import { resolveOptionalDetail } from '../dom';
import { renderExpenseAnalyticsDashboardHtml } from './analyticsView';
import {
  renderDailyExpensesListHtml,
  renderExpenseCategoryPickerGridHtml,
  renderFixedExpensesListHtml,
} from './expensesView';
import { renderContributePresetsHtml, renderGoalsListHtml } from './goalsView';
import { renderHomeNextGoalHtml, renderHomeRecentActivityHtml } from './homeView';
import {
  renderFixedIncomesListHtml,
  renderIncomeCategoryPickerGridHtml,
  renderVariableIncomesListHtml,
} from './incomesView';
import { renderBackupCurrentSummaryHtml } from './settingsView';

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid test MonthKey: ${raw}`);
  return parsed;
}

const nio = (raw: string) => MoneyService.toNonNegativeNioString(raw);

describe('Pure View Renderers', () => {
  it('escapes HTML/XSS payloads in recent activity and goal cards', () => {
    const activityHtml = renderHomeRecentActivityHtml(
      [
        {
          kind: 'expense',
          title: '<script>alert("xss")</script>',
          categoryLabel: 'Alimentación',
          categoryIcon: 'utensils',
          badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
          formattedAmount: 'C$ 100',
          formattedDate: '10 Nov · 12:00',
        },
      ],
      'Noviembre 2026',
    );
    expect(activityHtml).not.toContain('<script>');
    expect(activityHtml).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');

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

  it('renders future-month daily average placeholder and MTD cutoff label', () => {
    const baseDashboard: MonthDashboardData = {
      selectedMonthKey: mk('2026-12'),
      monthLabel: 'Diciembre 2026',
      dailyTotalNio: nio('1200'),
      fixedTotalNio: nio('5000'),
      goalContributionsNio: nio('0'),
      combinedTotalNio: nio('6200'),
      transactionCount: 3,
      dailyAverageNio: null,
      previousMonthDailyTotalNio: nio('1000'),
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
  });

  it('renders backup summary counts cleanly', () => {
    const html = renderBackupCurrentSummaryHtml({
      fixedIncomes: 2,
      variableIncomes: 5,
      fixedExpenses: 3,
      dailyExpenses: 12,
      goals: 1,
      totalContributions: 4,
    });
    expect(html).toContain('Ing. fijos:');
    expect(html).toContain('>12<');
    expect(html).toContain('>4<');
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

    const incomeHtml = renderIncomeCategoryPickerGridHtml(IncomeCategory.INVERSIONES, 'pick-var-income-category');
    expect(incomeHtml).toContain('Freelance');
    expect(incomeHtml).toContain('Inversión');
    expect(incomeHtml).toContain('aria-label="Freelance / Extra"');
    expect(incomeHtml).toContain('aria-label="Inversiones"');
    expect(incomeHtml).toMatch(/data-category="INVERSIONES"[\s\S]*?aria-pressed="true"/);
    expect(incomeHtml).toMatch(/data-category="SALARIO"[\s\S]*?aria-pressed="false"/);
  });

  it('renders home empty recent activity prioritizing Gasto and escapes next goal card', () => {
    const emptyActivity = renderHomeRecentActivityHtml([], 'Noviembre 2026');
    const gastoIdx = emptyActivity.indexOf('modal-add-daily-expense');
    const ingresoIdx = emptyActivity.indexOf('modal-add-variable-income');
    expect(gastoIdx).toBeGreaterThan(-1);
    expect(ingresoIdx).toBeGreaterThan(gastoIdx);

    const emptyGoal = renderHomeNextGoalHtml(null);
    expect(emptyGoal).toContain('No tienes metas pendientes');

    const goalHtml = renderHomeNextGoalHtml({
      name: '<script>xss()</script>',
      label: '3 meses',
      dateLabel: 'Feb 2027',
      progressPct: 40,
      savedDisplay: 'C$ 4,000',
      targetDisplay: 'C$ 10,000',
    });
    expect(goalHtml).not.toContain('<script>');
    expect(goalHtml).toContain('&lt;script&gt;xss()&lt;/script&gt;');
  });

  it('groups daily expenses and variable incomes by date and uses tap-to-edit on fixed lists and goals', () => {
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

    const fixedExpRead = renderFixedExpensesListHtml([
      { id: 'e1', name: 'Renta', pct: '30', inputVal: '8000', formattedAmount: 'C$ 8,000', symbol: 'C$', isEditing: false },
    ]);
    expect(fixedExpRead).toContain('data-action="start-edit-expense"');
    expect(fixedExpRead).not.toContain('<input');

    const fixedExpEdit = renderFixedExpensesListHtml([
      { id: 'e1', name: 'Renta', pct: '30', inputVal: '8000', formattedAmount: 'C$ 8,000', symbol: 'C$', isEditing: true },
    ]);
    expect(fixedExpEdit).toContain('<input');
    expect(fixedExpEdit).toContain('data-action="finish-edit-expense"');

    const fixedIncRead = renderFixedIncomesListHtml([
      {
        id: 'fi1',
        name: 'Salario',
        categoryLabel: 'Salario',
        categoryIcon: 'briefcase',
        badgeClass: 'bg-emerald-50',
        pct: '100',
        inputVal: '25000',
        formattedAmount: 'C$ 25,000',
        symbol: 'C$',
        isEditing: false,
      },
    ]);
    expect(fixedIncRead).toContain('data-action="start-edit-fixed-income"');
    expect(fixedIncRead).not.toContain('<input');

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
});
