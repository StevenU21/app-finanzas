import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { MonthDashboardData } from '../../domain/dtos';
import { CurrencyCode } from '../../domain/enums';
import { renderExpenseAnalyticsDashboardHtml } from './analyticsView';
import { renderGoalsListHtml } from './goalsView';
import { renderHomeRecentActivityHtml } from './homeView';
import { renderBackupCurrentSummaryHtml } from './settingsView';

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
      selectedMonthKey: '2026-12',
      monthLabel: 'Diciembre 2026',
      dailyTotalNio: '1200.0000',
      fixedTotalNio: '5000.0000',
      goalContributionsNio: '0.0000',
      combinedTotalNio: '6200.0000',
      transactionCount: 3,
      dailyAverageNio: null,
      previousMonthDailyTotalNio: '1000.0000',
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
});
