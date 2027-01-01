import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { tryParseMonthKey } from '../domain/dateUtils';
import type {
  CategoryBreakdownItem,
  IncomeCategoryBreakdownItem,
  MonthKey,
  MonthlyComparisonPoint,
  MonthlyIncomeComparisonPoint,
} from '../domain/dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory } from '../domain/enums';
import { MoneyService } from '../domain/money';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from './categoryStyles';
import {
  buildCategoryDonutSvg,
  buildIncomeColumnChartSvg,
  buildIncomeDonutSvg,
  buildMonthlyColumnChartSvg,
} from './charts';

const BCN_RATE = new Decimal('36.6243');

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid test MonthKey: ${raw}`);
  return parsed;
}

const nio = (raw: string) => MoneyService.toNonNegativeNioString(raw);

describe('SVG Charts', () => {
  it('renders monthly expense column chart in daily and combined modes with highlight and XSS escaping', () => {
    // Intentionally hostile persisted monthKey to verify SVG attribute escaping
    const hostileMonthKey = '2026-11" onclick="alert(1)' as MonthKey;
    const series: readonly MonthlyComparisonPoint[] = [
      {
        monthKey: mk('2026-10'),
        shortLabel: 'Oct',
        fullLabel: 'Octubre 2026',
        dailyTotalNio: nio('1500'),
        fixedTotalNio: nio('3000'),
        goalContributionsNio: nio('500'),
        combinedTotalNio: nio('5000'),
        transactionCount: 4,
      },
      {
        monthKey: hostileMonthKey,
        shortLabel: '<script>alert(1)</script>',
        fullLabel: 'Noviembre 2026',
        dailyTotalNio: nio('3662.43'),
        fixedTotalNio: nio('0'),
        goalContributionsNio: nio('0'),
        combinedTotalNio: nio('3662.43'),
        transactionCount: 2,
      },
    ];

    const dailySvg = buildMonthlyColumnChartSvg(series, mk('2026-10'), 'daily', CurrencyCode.NIO, BCN_RATE);
    expect(dailySvg).toContain('var(--chart-highlight)');
    expect(dailySvg).toContain('1.5k');
    expect(dailySvg).toContain('var(--chart-exp-selected)');
    expect(dailySvg).not.toContain('var(--chart-fixed-selected)');
    expect(dailySvg).not.toContain('<script>');
    expect(dailySvg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(dailySvg).toContain('data-month="2026-11&quot; onclick=&quot;alert(1)"');
    expect(dailySvg).not.toMatch(/NaN|Infinity/);

    const combinedSvg = buildMonthlyColumnChartSvg(series, mk('2026-10'), 'combined', CurrencyCode.USD, BCN_RATE);
    expect(combinedSvg).toContain('var(--chart-fixed-selected)');
    expect(combinedSvg).toContain('var(--chart-exp-selected)');
    expect(combinedSvg).toContain('var(--chart-goal-selected)');
    expect(combinedSvg).toContain('>100<');
    expect(combinedSvg).not.toMatch(/NaN|Infinity/);
  });

  it('handles zero-value expense series without producing NaN or Infinity', () => {
    const zeroSeries: readonly MonthlyComparisonPoint[] = [
      {
        monthKey: mk('2026-11'),
        shortLabel: 'Nov',
        fullLabel: 'Noviembre 2026',
        dailyTotalNio: nio('0'),
        fixedTotalNio: nio('0'),
        goalContributionsNio: nio('0'),
        combinedTotalNio: nio('0'),
        transactionCount: 0,
      },
    ];

    const svg = buildMonthlyColumnChartSvg(zeroSeries, mk('2026-11'), 'combined', CurrencyCode.NIO, BCN_RATE);
    expect(svg).toContain('var(--chart-empty-selected)');
    expect(svg).not.toMatch(/NaN|Infinity/);
  });

  it('renders monthly income column chart in variable and combined modes', () => {
    const series: readonly MonthlyIncomeComparisonPoint[] = [
      {
        monthKey: mk('2026-11'),
        shortLabel: 'Nov',
        fullLabel: 'Noviembre 2026',
        variableTotalNio: nio('2500'),
        fixedTotalNio: nio('18000'),
        combinedTotalNio: nio('20500'),
        transactionCount: 2,
      },
    ];

    const variableSvg = buildIncomeColumnChartSvg(series, mk('2026-11'), 'variable', CurrencyCode.NIO, BCN_RATE);
    expect(variableSvg).toContain('data-action="select-analytics-month"');
    expect(variableSvg).toContain('var(--chart-inc-selected)');
    expect(variableSvg).not.toContain('var(--chart-inc-fixed-selected)');
    expect(variableSvg).toContain('2.5k');
    expect(variableSvg).toContain('Nov');

    const combinedSvg = buildIncomeColumnChartSvg(series, mk('2026-11'), 'combined', CurrencyCode.NIO, BCN_RATE);
    expect(combinedSvg).toContain('var(--chart-inc-fixed-selected)');
    expect(combinedSvg).toContain('var(--chart-inc-selected)');
    expect(combinedSvg).toContain('20.5k');
    expect(combinedSvg).not.toMatch(/NaN|Infinity/);
  });

  it('renders expense category donut chart, handles empty/zero totals, and compacts large amounts', () => {
    const categories: readonly CategoryBreakdownItem[] = [
      { category: ExpenseCategory.ALIMENTACION, totalNio: nio('75000'), count: 5, percent: 60 },
      { category: ExpenseCategory.TRANSPORTE, totalNio: nio('50000'), count: 3, percent: 40 },
    ];

    const svg = buildCategoryDonutSvg(categories, nio('125000'), CurrencyCode.NIO, BCN_RATE);
    expect(svg).toContain(`stroke="${EXPENSE_CATEGORY_STYLES[ExpenseCategory.ALIMENTACION].colorHex}"`);
    expect(svg).toContain(`stroke="${EXPENSE_CATEGORY_STYLES[ExpenseCategory.TRANSPORTE].colorHex}"`);
    expect(svg).toMatch(/stroke-dasharray="\d+\.\d{2} \d+\.\d{2}"/);
    expect(svg).toContain('C$ 125.0k');
    expect(svg).not.toMatch(/NaN|Infinity/);

    const emptySvg = buildCategoryDonutSvg([], nio('0'), CurrencyCode.NIO, BCN_RATE);
    expect(emptySvg).toContain('var(--chart-empty)');
    expect(emptySvg).toContain('C$ 0');
    expect(emptySvg).not.toMatch(/NaN|Infinity/);
  });

  it('renders income category donut chart with category style colors and formatted total', () => {
    const categories: readonly IncomeCategoryBreakdownItem[] = [
      { category: IncomeCategory.SALARIO, totalNio: nio('20000'), count: 1, percent: 80 },
      { category: IncomeCategory.FREELANCE, totalNio: nio('5000'), count: 2, percent: 20 },
    ];

    const svg = buildIncomeDonutSvg(categories, nio('25000'), CurrencyCode.NIO, BCN_RATE);
    expect(svg).toContain(`stroke="${INCOME_CATEGORY_STYLES[IncomeCategory.SALARIO].colorHex}"`);
    expect(svg).toContain(`stroke="${INCOME_CATEGORY_STYLES[IncomeCategory.FREELANCE].colorHex}"`);
    expect(svg).toContain('C$ 25,000');
    expect(svg).not.toMatch(/NaN|Infinity/);
  });
});
