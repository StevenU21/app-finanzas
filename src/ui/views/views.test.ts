import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { tryParseMonthKey } from '../../domain/dateUtils';
import type { MonthDashboardData, MonthKey } from '../../domain/dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory } from '../../domain/enums';
import { MoneyService } from '../../domain/money';
import { resolveOptionalDetail } from '../dom';
import { renderExpenseAnalyticsDashboardHtml } from './analyticsView';
import { renderExpenseCategoryPickerGridHtml } from './expensesView';
import { renderGoalsListHtml } from './goalsView';
import { renderHomeNextGoalHtml, renderHomeRecentActivityHtml } from './homeView';
import { renderIncomeCategoryPickerGridHtml } from './incomesView';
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
        canContribute: false,
        progressPct: 25,
        savedDisplay: 'C$ 250',
        targetDisplay: 'C$ 1,000',
        remainingDisplay: 'C$ 750',
        monthlyInputVal: '',
        symbol: 'C$',
        timeLabel: 'Sin ahorro mensual',
        dateLabel: 'Define cuota',
      },
    ]);
    expect(goalsHtml).not.toContain('<img ');
    expect(goalsHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(goalsHtml).toContain('id="btn-goal-abonar-goal-1"');
    expect(goalsHtml).toContain('disabled');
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
});
