import Decimal from 'decimal.js';
import type { IncomeDashboardData, MonthDashboardData } from '../../domain/analytics/readModels';
import { MoneyService } from '../../domain/money/money';
import type { CurrencyCode } from '../../domain/shared/enums';
import type { NioDecimalString } from '../../domain/shared/types';
import { CATEGORY_META_MAP } from '../../domain/transactions/categories';
import { INCOME_CATEGORY_META_MAP } from '../../domain/transactions/incomeCategories';
import {
  EXPENSE_CATEGORY_STYLES,
  INCOME_CATEGORY_STYLES,
  type CategoryVisualStyle,
} from '../categoryStyles';
import {
  buildCategoryDonutSvg,
  buildIncomeColumnChartSvg,
  buildIncomeDonutSvg,
  buildMonthlyColumnChartSvg,
} from '../charts';
import { escapeHtml } from '../dom';

interface CategoryDistributionRow {
  readonly label: string;
  readonly style: CategoryVisualStyle;
  readonly totalNio: NioDecimalString;
  readonly count: number;
  readonly percent: number;
}

interface AnalyticsKpiCardSpec {
  readonly label: string;
  readonly valueText: string;
  readonly valueClass: string;
  readonly subHtml: string;
}

function buildDeltaBadgeHtml(
  vsPreviousMonthPct: number | null,
  comparisonCutoffDay: number | null,
  upColorClass: string,
  downColorClass: string,
): string {
  if (vsPreviousMonthPct === null) {
    return '<span class="text-xs text-slate-400 block truncate">Sin mes ant.</span>';
  }
  if (vsPreviousMonthPct === 0) {
    return '<span class="text-xs font-semibold text-slate-500 block truncate">Igual mes ant.</span>';
  }
  const isUp = vsPreviousMonthPct > 0;
  const color = isUp ? upColorClass : downColorClass;
  const icon = isUp ? 'trending-up' : 'trending-down';
  const sign = isUp ? '+' : '';
  const comparisonLabel =
    comparisonCutoffDay !== null
      ? `${sign}${vsPreviousMonthPct}% (al día ${comparisonCutoffDay})`
      : `${sign}${vsPreviousMonthPct}% vs ant.`;
  const comparisonTitle =
    comparisonCutoffDay !== null
      ? ` title="Comparado del día 1 al ${comparisonCutoffDay} del mes anterior"`
      : '';
  return `
    <span${comparisonTitle} class="inline-flex items-center gap-0.5 text-xs font-bold ${color} max-w-full truncate">
      <i data-lucide="${icon}" class="w-3 h-3 shrink-0"></i>
      <span class="truncate">${comparisonLabel}</span>
    </span>
  `;
}

function renderCategoryDistributionCardHtml(opts: {
  readonly title: string;
  readonly donutSvg: string;
  readonly rows: readonly CategoryDistributionRow[];
  readonly emptyLegendMsg: string;
  readonly emptyBarsMsg: string;
  readonly showZeroCategories: boolean;
  readonly toggleZeroAction: string;
  readonly accentToggleClass: string;
  readonly currency: CurrencyCode;
  readonly rate: Decimal;
}): string {
  const nonZero = opts.rows.filter((r) => MoneyService.parseDecimal(r.totalNio).greaterThan(0));
  const visible = opts.showZeroCategories ? opts.rows : nonZero;

  const topLegend = nonZero
    .slice(0, 4)
    .map(
      (c) => `
        <div class="flex items-center justify-between gap-2 text-xs">
          <span class="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium truncate">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${c.style.colorHex}"></span>
            <span class="truncate">${escapeHtml(c.label)}</span>
          </span>
          <span class="font-bold text-slate-900 dark:text-slate-100 shrink-0">${c.percent}%</span>
        </div>
      `,
    )
    .join('');

  const barsHtml =
    visible.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">${escapeHtml(opts.emptyBarsMsg)}</p>`
      : visible
          .map((item) => {
            const amountStr = MoneyService.formatDisplay(item.totalNio, opts.currency, opts.rate);
            return `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${item.style.badgeClass}">
                      <i data-lucide="${item.style.icon}" class="w-3.5 h-3.5"></i>
                    </span>
                    <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.label)}</span>
                    ${item.count > 0 ? `<span class="text-xs text-slate-400 shrink-0">(${item.count})</span>` : ''}
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-xs font-extrabold text-slate-900 dark:text-slate-100">${escapeHtml(amountStr)}</span>
                    <span class="text-xs text-slate-400 ml-1">${item.percent}%</span>
                  </div>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-300" style="width: ${Math.min(100, item.percent)}%; background-color: ${item.style.colorHex}"></div>
                </div>
              </div>
            `;
          })
          .join('');

  return `
    <div class="lg:col-span-5 bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${escapeHtml(opts.title)}</h2>
        <button type="button" data-action="${escapeHtml(opts.toggleZeroAction)}"
          class="text-xs font-semibold ${opts.accentToggleClass} hover:underline cursor-pointer">
          ${opts.showZeroCategories ? 'Ocultar en 0' : `Ver todas (${opts.rows.length})`}
        </button>
      </div>
      <div class="flex items-center gap-4">
        ${opts.donutSvg}
        <div class="flex-1 min-w-0 space-y-2">
          ${topLegend || `<p class="text-xs text-slate-400">${escapeHtml(opts.emptyLegendMsg)}</p>`}
        </div>
      </div>
      <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        ${barsHtml}
      </div>
    </div>
  `;
}

function renderAnalyticsDashboardLayoutHtml(opts: {
  readonly kpis: readonly AnalyticsKpiCardSpec[];
  readonly chartTitle: string;
  readonly chartHeaderExtraHtml?: string;
  readonly chartLegendHtml?: string;
  readonly columnChartSvg: string;
  readonly historyTitle: string;
  readonly historyHeadersHtml: string;
  readonly historyRowsHtml: string;
  readonly distributionCardHtml: string;
}): string {
  const kpiCardsHtml = opts.kpis
    .map(
      (kpi) => `
        <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1 min-w-0">
          <span class="text-xs font-semibold text-slate-400 uppercase block truncate">${escapeHtml(kpi.label)}</span>
          <span class="text-sm lg:text-xl font-extrabold ${kpi.valueClass} block truncate tabular-nums">${escapeHtml(kpi.valueText)}</span>
          ${kpi.subHtml}
        </div>
      `,
    )
    .join('');

  return `
    <div class="grid grid-cols-3 gap-2.5 lg:gap-4">${kpiCardsHtml}</div>
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
      <div class="lg:col-span-7 space-y-4">
        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${escapeHtml(opts.chartTitle)}</h2>
              <p class="text-xs text-slate-400">Toca una barra para ver ese mes</p>
            </div>
            ${opts.chartHeaderExtraHtml ?? ''}
          </div>
          ${opts.chartLegendHtml ?? ''}
          ${opts.columnChartSvg}
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${escapeHtml(opts.historyTitle)}</h2>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead><tr class="text-xs font-bold uppercase text-slate-400">${opts.historyHeadersHtml}</tr></thead>
              <tbody>${opts.historyRowsHtml}</tbody>
            </table>
          </div>
        </div>
      </div>
      ${opts.distributionCardHtml}
    </div>
  `;
}

export function renderExpenseAnalyticsDashboardHtml(
  dashboard: MonthDashboardData,
  currency: CurrencyCode,
  rate: Decimal,
  chartMode: 'daily' | 'combined',
  showZeroCategories: boolean,
  toggleZeroAction = 'toggle-expense-zero-categories',
): string {
  const goalContribDec = MoneyService.parseDecimal(dashboard.goalContributionsNio);
  const deltaBadge = buildDeltaBadgeHtml(
    dashboard.vsPreviousMonthPct,
    dashboard.comparisonCutoffDay,
    'text-rose-600 dark:text-rose-400',
    'text-emerald-600 dark:text-emerald-400',
  );

  const chartModeToggleHtml = `
    <div class="bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl flex items-center border border-slate-200/80 dark:border-slate-700 shrink-0">
      <button type="button" data-action="set-analytics-chart-mode" data-mode="daily"
        class="min-h-8 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
          chartMode === 'daily' ? 'bg-white dark:bg-slate-700 text-rose-600 dark:text-rose-400 shadow-xs' : 'text-slate-500 dark:text-slate-400'
        }">Gastos</button>
      <button type="button" data-action="set-analytics-chart-mode" data-mode="combined"
        class="min-h-8 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
          chartMode === 'combined' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 dark:text-slate-400'
        }">Con Metas</button>
    </div>
  `;

  const historyRowsHtml = dashboard.monthlyHistoryTable
    .map((row) => {
      const isSelected = row.monthKey === dashboard.selectedMonthKey;
      return `
        <tr data-action="select-analytics-month" data-month="${escapeHtml(row.monthKey)}"
          class="cursor-pointer transition-colors ${isSelected ? 'bg-rose-50/70 dark:bg-rose-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'} border-t border-slate-100 dark:border-slate-800">
          <td class="py-2.5 px-2 text-xs font-bold ${isSelected ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'}">${escapeHtml(row.fullLabel)}</td>
          <td class="py-2.5 px-2 text-xs text-slate-500 dark:text-slate-400 text-center">${row.transactionCount}</td>
          <td class="py-2.5 px-2 text-xs font-bold text-rose-600 dark:text-rose-400 text-right">${escapeHtml(MoneyService.formatDisplay(row.dailyTotalNio, currency, rate, true))}</td>
          <td class="py-2.5 px-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 text-right">${escapeHtml(MoneyService.formatDisplay(row.combinedTotalNio, currency, rate, true))}</td>
        </tr>
      `;
    })
    .join('');

  return renderAnalyticsDashboardLayoutHtml({
    kpis: [
      {
        label: 'Gastos',
        valueText: MoneyService.formatDisplay(dashboard.dailyTotalNio, currency, rate, true),
        valueClass: 'text-rose-600 dark:text-rose-400',
        subHtml: `<span class="text-xs text-slate-400 block truncate">${dashboard.transactionCount} mov.</span>${deltaBadge}`,
      },
      {
        label: 'Salidas',
        valueText: MoneyService.formatDisplay(dashboard.combinedTotalNio, currency, rate, true),
        valueClass: 'text-slate-900 dark:text-slate-100',
        subHtml: `<span class="text-xs block truncate ${goalContribDec.greaterThan(0) ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'}">${
          goalContribDec.greaterThan(0)
            ? `Metas: ${escapeHtml(MoneyService.formatDisplay(dashboard.goalContributionsNio, currency, rate, true))}`
            : 'Sin abonos'
        }</span>`,
      },
      {
        label: 'Prom / Día',
        valueText:
          dashboard.dailyAverageNio !== null
            ? MoneyService.formatDisplay(dashboard.dailyAverageNio, currency, rate, true)
            : '—',
        valueClass: 'text-slate-900 dark:text-slate-100',
        subHtml: `<span class="text-xs text-slate-400 block truncate">${
          dashboard.dailyAverageNio === null
            ? 'Mes futuro'
            : dashboard.topCategory
              ? `Top: ${escapeHtml(CATEGORY_META_MAP[dashboard.topCategory.category].label)}`
              : 'Sin datos'
        }</span>`,
      },
    ],
    chartTitle: 'Comparativa Gastos (6m)',
    chartHeaderExtraHtml: chartModeToggleHtml,
    chartLegendHtml:
      chartMode === 'combined'
        ? `<div class="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-rose-600"></span>Gastos</span>
            <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span>Abonos Metas</span>
          </div>`
        : '',
    columnChartSvg: buildMonthlyColumnChartSvg(
      dashboard.monthlySeries,
      dashboard.selectedMonthKey,
      chartMode,
      currency,
      rate,
    ),
    historyTitle: 'Historial Mensual (Gastos)',
    historyHeadersHtml:
      '<th class="py-1.5 px-2">Mes</th><th class="py-1.5 px-2 text-center">Mov.</th><th class="py-1.5 px-2 text-right">Gastos</th><th class="py-1.5 px-2 text-right">Total</th>',
    historyRowsHtml,
    distributionCardHtml: renderCategoryDistributionCardHtml({
      title: 'Gastos por Categoría',
      donutSvg: buildCategoryDonutSvg(dashboard.categories, dashboard.dailyTotalNio, currency, rate),
      rows: dashboard.categories.map((c) => ({
        label: CATEGORY_META_MAP[c.category].label,
        style: EXPENSE_CATEGORY_STYLES[c.category],
        totalNio: c.totalNio,
        count: c.count,
        percent: c.percent,
      })),
      emptyLegendMsg: 'Registra gastos para ver su distribución.',
      emptyBarsMsg: `Sin gastos registrados en ${dashboard.monthLabel}.`,
      showZeroCategories,
      toggleZeroAction,
      accentToggleClass: 'text-rose-600 dark:text-rose-400',
      currency,
      rate,
    }),
  });
}

export function renderIncomeAnalyticsDashboardHtml(
  dashboard: IncomeDashboardData,
  currency: CurrencyCode,
  rate: Decimal,
  showZeroCategories: boolean,
  toggleZeroAction = 'toggle-income-zero-categories',
): string {
  const deltaBadge = buildDeltaBadgeHtml(
    dashboard.vsPreviousMonthPct,
    dashboard.comparisonCutoffDay,
    'text-emerald-600 dark:text-emerald-400',
    'text-amber-600 dark:text-amber-400',
  );

  const historyRowsHtml = dashboard.monthlyHistoryTable
    .map((row) => {
      const isSelected = row.monthKey === dashboard.selectedMonthKey;
      return `
        <tr data-action="select-analytics-month" data-month="${escapeHtml(row.monthKey)}"
          class="cursor-pointer transition-colors ${isSelected ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'} border-t border-slate-100 dark:border-slate-800">
          <td class="py-2.5 px-2 text-xs font-bold ${isSelected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}">${escapeHtml(row.fullLabel)}</td>
          <td class="py-2.5 px-2 text-xs text-slate-500 dark:text-slate-400 text-center">${row.transactionCount}</td>
          <td class="py-2.5 px-2 text-xs font-extrabold text-emerald-600 dark:text-emerald-400 text-right">${escapeHtml(MoneyService.formatDisplay(row.totalNio, currency, rate, true))}</td>
        </tr>
      `;
    })
    .join('');

  return renderAnalyticsDashboardLayoutHtml({
    kpis: [
      {
        label: 'Ingresos',
        valueText: MoneyService.formatDisplay(dashboard.totalNio, currency, rate, true),
        valueClass: 'text-emerald-600 dark:text-emerald-400',
        subHtml: deltaBadge,
      },
      {
        label: 'Movimientos',
        valueText: String(dashboard.transactionCount),
        valueClass: 'text-slate-900 dark:text-slate-100',
        subHtml: `<span class="text-xs text-slate-400 block truncate">${
          dashboard.averagePerMovementNio !== null
            ? `Prom: ${escapeHtml(MoneyService.formatDisplay(dashboard.averagePerMovementNio, currency, rate, true))}`
            : 'Sin entradas'
        }</span>`,
      },
      {
        label: 'Top Fuente',
        valueText: dashboard.topCategory ? INCOME_CATEGORY_META_MAP[dashboard.topCategory.category].label : '—',
        valueClass: 'text-slate-900 dark:text-slate-100',
        subHtml: `<span class="text-xs text-slate-400 block truncate">${
          dashboard.topCategory ? `${dashboard.topCategory.percent}% del mes` : 'Sin datos'
        }</span>`,
      },
    ],
    chartTitle: 'Comparativa Ingresos (6m)',
    columnChartSvg: buildIncomeColumnChartSvg(dashboard.monthlySeries, dashboard.selectedMonthKey, currency, rate),
    historyTitle: 'Historial Mensual (Ingresos)',
    historyHeadersHtml:
      '<th class="py-1.5 px-2">Mes</th><th class="py-1.5 px-2 text-center">Mov.</th><th class="py-1.5 px-2 text-right">Ingresos</th>',
    historyRowsHtml,
    distributionCardHtml: renderCategoryDistributionCardHtml({
      title: 'Ingresos por Categoría',
      donutSvg: buildIncomeDonutSvg(dashboard.categories, dashboard.totalNio, currency, rate),
      rows: dashboard.categories.map((c) => ({
        label: INCOME_CATEGORY_META_MAP[c.category].label,
        style: INCOME_CATEGORY_STYLES[c.category],
        totalNio: c.totalNio,
        count: c.count,
        percent: c.percent,
      })),
      emptyLegendMsg: 'Registra ingresos para ver su distribución.',
      emptyBarsMsg: `Sin ingresos registrados en ${dashboard.monthLabel}.`,
      showZeroCategories,
      toggleZeroAction,
      accentToggleClass: 'text-emerald-600 dark:text-emerald-400',
      currency,
      rate,
    }),
  });
}
