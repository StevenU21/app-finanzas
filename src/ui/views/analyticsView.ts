import Decimal from 'decimal.js';
import { AnalyticsService } from '../../domain/analyticsService';
import { CATEGORY_META_MAP } from '../../domain/categories';
import { formatMonthLabel, toLocalMonthKey, tryParseMonthKey } from '../../domain/dateUtils';
import type { IncomeDashboardData, MonthDashboardData } from '../../domain/dtos';
import { AnalyticsMode, CurrencyCode, TabId } from '../../domain/enums';
import { INCOME_CATEGORY_META_MAP } from '../../domain/incomeCategories';
import { MoneyService } from '../../domain/money';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from '../categoryStyles';
import {
  buildCategoryDonutSvg,
  buildIncomeColumnChartSvg,
  buildIncomeDonutSvg,
  buildMonthlyColumnChartSvg,
} from '../charts';
import { byId, escapeHtml, setActiveAttr, updateReturnToCurrentMonthButton } from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

function buildDeltaBadgeHtml(
  vsPreviousMonthPct: number | null,
  comparisonCutoffDay: number | null,
  upColorClass: string,
  downColorClass: string,
): string {
  if (vsPreviousMonthPct === null) {
    return '<span class="text-[10px] text-slate-400">Sin mes previo</span>';
  }
  if (vsPreviousMonthPct === 0) {
    return '<span class="text-[10px] font-bold text-slate-500">Igual al mes ant.</span>';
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
    <span${comparisonTitle} class="inline-flex items-center gap-0.5 text-[10px] font-bold ${color}">
      <i data-lucide="${icon}" class="w-3 h-3"></i>
      ${comparisonLabel}
    </span>
  `;
}

export function renderExpenseAnalyticsDashboardHtml(
  dashboard: MonthDashboardData,
  currency: CurrencyCode,
  rate: Decimal,
  chartMode: 'daily' | 'combined',
  showZeroCategories: boolean,
): string {
  const goalContribDec = MoneyService.parseDecimal(dashboard.goalContributionsNio);
  const deltaBadge = buildDeltaBadgeHtml(
    dashboard.vsPreviousMonthPct,
    dashboard.comparisonCutoffDay,
    'text-rose-600 dark:text-rose-400',
    'text-emerald-600 dark:text-emerald-400',
  );

  const columnChartSvg = buildMonthlyColumnChartSvg(
    dashboard.monthlySeries,
    dashboard.selectedMonthKey,
    chartMode,
    currency,
    rate,
  );

  const donutSvg = buildCategoryDonutSvg(dashboard.categories, dashboard.dailyTotalNio, currency, rate);

  const visibleCategories = showZeroCategories
    ? dashboard.categories
    : dashboard.categories.filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0));

  const topLegend = dashboard.categories
    .filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0))
    .slice(0, 4)
    .map((c) => {
      const meta = CATEGORY_META_MAP[c.category];
      const style = EXPENSE_CATEGORY_STYLES[c.category];
      return `
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span class="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium truncate">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${style.colorHex}"></span>
            <span class="truncate">${escapeHtml(meta.label)}</span>
          </span>
          <span class="font-bold text-slate-900 dark:text-slate-100 shrink-0">${c.percent}%</span>
        </div>
      `;
    })
    .join('');

  const categoryBarsHtml =
    visibleCategories.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">Sin gastos diarios registrados en ${escapeHtml(dashboard.monthLabel)}.</p>`
      : visibleCategories
          .map((item) => {
            const meta = CATEGORY_META_MAP[item.category];
            const style = EXPENSE_CATEGORY_STYLES[item.category];
            const amountStr = MoneyService.formatDisplay(item.totalNio, currency, rate);
            return `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${style.badgeClass}">
                      <i data-lucide="${style.icon}" class="w-3.5 h-3.5"></i>
                    </span>
                    <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(meta.label)}</span>
                    ${item.count > 0 ? `<span class="text-[10px] text-slate-400 shrink-0">(${item.count})</span>` : ''}
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-xs font-extrabold text-slate-900 dark:text-slate-100">${escapeHtml(amountStr)}</span>
                    <span class="text-[10px] text-slate-400 ml-1">${item.percent}%</span>
                  </div>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-300" style="width: ${Math.min(100, item.percent)}%; background-color: ${style.colorHex}"></div>
                </div>
              </div>
            `;
          })
          .join('');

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

  return `
    <div class="grid grid-cols-3 gap-2.5 lg:gap-4">
      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Diarios</span>
        <span class="text-sm lg:text-xl font-extrabold text-rose-600 dark:text-rose-400 block truncate">${escapeHtml(MoneyService.formatDisplay(dashboard.dailyTotalNio, currency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block">${dashboard.transactionCount} mov.</span>
        ${deltaBadge}
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Total Salidas</span>
        <span class="text-sm lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 block truncate">${escapeHtml(MoneyService.formatDisplay(dashboard.combinedTotalNio, currency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">Fijos: ${escapeHtml(MoneyService.formatDisplay(dashboard.fixedTotalNio, currency, rate, true))}</span>
        ${
          goalContribDec.greaterThan(0)
            ? `<span class="text-[10px] lg:text-xs text-emerald-600 dark:text-emerald-400 font-semibold block truncate">Metas: ${escapeHtml(MoneyService.formatDisplay(dashboard.goalContributionsNio, currency, rate, true))}</span>`
            : ''
        }
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Prom / Día</span>
        <span class="text-sm lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 block truncate">${
          dashboard.dailyAverageNio !== null
            ? escapeHtml(MoneyService.formatDisplay(dashboard.dailyAverageNio, currency, rate, true))
            : '—'
        }</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">${
          dashboard.dailyAverageNio === null
            ? 'Mes futuro'
            : dashboard.topCategory
              ? `Top: ${escapeHtml(CATEGORY_META_MAP[dashboard.topCategory.category].label)}`
              : 'Sin categoría top'
        }</span>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
      <div class="lg:col-span-7 space-y-4">
        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Comparativa Gastos (6m)</h2>
              <p class="text-[10px] text-slate-400">Toca una barra para ver ese mes</p>
            </div>
            <div class="bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl flex items-center border border-slate-200/80 dark:border-slate-700 shrink-0">
              <button type="button" data-action="set-analytics-chart-mode" data-mode="daily"
                class="px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                  chartMode === 'daily' ? 'bg-white dark:bg-slate-700 text-rose-600 dark:text-rose-400 shadow-xs' : 'text-slate-500 dark:text-slate-400'
                }">
                Diarios
              </button>
              <button type="button" data-action="set-analytics-chart-mode" data-mode="combined"
                class="px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                  chartMode === 'combined' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 dark:text-slate-400'
                }">
                Totales
              </button>
            </div>
          </div>

          ${
            chartMode === 'combined'
              ? `
                <div class="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500"></span>Fijos</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-rose-600"></span>Diarios</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span>Abonos Metas</span>
                </div>
              `
              : ''
          }

          ${columnChartSvg}
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Historial Mensual (Gastos)</h2>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="text-[10px] font-bold uppercase text-slate-400">
                  <th class="py-1.5 px-2">Mes</th>
                  <th class="py-1.5 px-2 text-center">Mov.</th>
                  <th class="py-1.5 px-2 text-right">Diarios</th>
                  <th class="py-1.5 px-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                ${historyRowsHtml}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="lg:col-span-5 bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Gastos por Categoría</h2>
          <button type="button" data-action="toggle-zero-categories"
            class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer">
            ${showZeroCategories ? 'Ocultar en 0' : 'Ver todas (10)'}
          </button>
        </div>

        <div class="flex items-center gap-4">
          ${donutSvg}
          <div class="flex-1 min-w-0 space-y-2">
            ${topLegend || '<p class="text-xs text-slate-400">Registra gastos diarios para ver su distribución.</p>'}
          </div>
        </div>

        <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          ${categoryBarsHtml}
        </div>
      </div>
    </div>
  `;
}

export function renderIncomeAnalyticsDashboardHtml(
  dashboard: IncomeDashboardData,
  currency: CurrencyCode,
  rate: Decimal,
  chartMode: 'variable' | 'combined',
  showZeroCategories: boolean,
): string {
  const deltaBadge = buildDeltaBadgeHtml(
    dashboard.vsPreviousMonthPct,
    dashboard.comparisonCutoffDay,
    'text-emerald-600 dark:text-emerald-400',
    'text-amber-600 dark:text-amber-400',
  );

  const columnChartSvg = buildIncomeColumnChartSvg(
    dashboard.monthlySeries,
    dashboard.selectedMonthKey,
    chartMode,
    currency,
    rate,
  );

  const donutSvg = buildIncomeDonutSvg(dashboard.categories, dashboard.combinedTotalNio, currency, rate);

  const visibleCategories = showZeroCategories
    ? dashboard.categories
    : dashboard.categories.filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0));

  const topLegend = dashboard.categories
    .filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0))
    .slice(0, 4)
    .map((c) => {
      const meta = INCOME_CATEGORY_META_MAP[c.category];
      const style = INCOME_CATEGORY_STYLES[c.category];
      return `
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span class="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium truncate">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${style.colorHex}"></span>
            <span class="truncate">${escapeHtml(meta.label)}</span>
          </span>
          <span class="font-bold text-slate-900 dark:text-slate-100 shrink-0">${c.percent}%</span>
        </div>
      `;
    })
    .join('');

  const categoryBarsHtml =
    visibleCategories.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">Sin ingresos registrados en ${escapeHtml(dashboard.monthLabel)}.</p>`
      : visibleCategories
          .map((item) => {
            const meta = INCOME_CATEGORY_META_MAP[item.category];
            const style = INCOME_CATEGORY_STYLES[item.category];
            const amountStr = MoneyService.formatDisplay(item.totalNio, currency, rate);
            return `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${style.badgeClass}">
                      <i data-lucide="${style.icon}" class="w-3.5 h-3.5"></i>
                    </span>
                    <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(meta.label)}</span>
                    ${item.count > 0 ? `<span class="text-[10px] text-slate-400 shrink-0">(${item.count})</span>` : ''}
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-xs font-extrabold text-slate-900 dark:text-slate-100">${escapeHtml(amountStr)}</span>
                    <span class="text-[10px] text-slate-400 ml-1">${item.percent}%</span>
                  </div>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-300" style="width: ${Math.min(100, item.percent)}%; background-color: ${style.colorHex}"></div>
                </div>
              </div>
            `;
          })
          .join('');

  const historyRowsHtml = dashboard.monthlyHistoryTable
    .map((row) => {
      const isSelected = row.monthKey === dashboard.selectedMonthKey;
      return `
        <tr data-action="select-analytics-month" data-month="${escapeHtml(row.monthKey)}"
          class="cursor-pointer transition-colors ${isSelected ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'} border-t border-slate-100 dark:border-slate-800">
          <td class="py-2.5 px-2 text-xs font-bold ${isSelected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}">${escapeHtml(row.fullLabel)}</td>
          <td class="py-2.5 px-2 text-xs text-slate-500 dark:text-slate-400 text-center">${row.transactionCount}</td>
          <td class="py-2.5 px-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 text-right">${escapeHtml(MoneyService.formatDisplay(row.variableTotalNio, currency, rate, true))}</td>
          <td class="py-2.5 px-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 text-right">${escapeHtml(MoneyService.formatDisplay(row.combinedTotalNio, currency, rate, true))}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="grid grid-cols-3 gap-2.5 lg:gap-4">
      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Variables</span>
        <span class="text-sm lg:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 block truncate">${escapeHtml(MoneyService.formatDisplay(dashboard.variableTotalNio, currency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block">${dashboard.transactionCount} mov.</span>
        ${deltaBadge}
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Total Mes</span>
        <span class="text-sm lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 block truncate">${escapeHtml(MoneyService.formatDisplay(dashboard.combinedTotalNio, currency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">Fijos + Var.</span>
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Fijos</span>
        <span class="text-sm lg:text-xl font-extrabold text-sky-600 dark:text-sky-400 block truncate">${escapeHtml(MoneyService.formatDisplay(dashboard.fixedTotalNio, currency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">${
          dashboard.topCategory
            ? `Top: ${escapeHtml(INCOME_CATEGORY_META_MAP[dashboard.topCategory.category].label)}`
            : `${dashboard.fixedCount} fuentes`
        }</span>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
      <div class="lg:col-span-7 space-y-4">
        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Comparativa Ingresos (6m)</h2>
              <p class="text-[10px] text-slate-400">Toca una barra para ver ese mes</p>
            </div>
            <div class="bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl flex items-center border border-slate-200/80 dark:border-slate-700 shrink-0">
              <button type="button" data-action="set-income-chart-mode" data-mode="variable"
                class="px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                  chartMode === 'variable' ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs' : 'text-slate-500 dark:text-slate-400'
                }">
                Variables
              </button>
              <button type="button" data-action="set-income-chart-mode" data-mode="combined"
                class="px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                  chartMode === 'combined' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 dark:text-slate-400'
                }">
                Con Fijos
              </button>
            </div>
          </div>

          ${
            chartMode === 'combined'
              ? `
                <div class="flex items-center gap-4 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-sky-500"></span>Fijos Mensuales</span>
                  <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-600"></span>Variables</span>
                </div>
              `
              : ''
          }

          ${columnChartSvg}
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Historial Mensual (Ingresos)</h2>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="text-[10px] font-bold uppercase text-slate-400">
                  <th class="py-1.5 px-2">Mes</th>
                  <th class="py-1.5 px-2 text-center">Mov.</th>
                  <th class="py-1.5 px-2 text-right">Variables</th>
                  <th class="py-1.5 px-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                ${historyRowsHtml}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="lg:col-span-5 bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Ingresos por Categoría</h2>
          <button type="button" data-action="toggle-zero-categories"
            class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer">
            ${showZeroCategories ? 'Ocultar en 0' : 'Ver todas (7)'}
          </button>
        </div>

        <div class="flex items-center gap-4">
          ${donutSvg}
          <div class="flex-1 min-w-0 space-y-2">
            ${topLegend || '<p class="text-xs text-slate-400">Registra ingresos para ver su distribución.</p>'}
          </div>
        </div>

        <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          ${categoryBarsHtml}
        </div>
      </div>
    </div>
  `;
}

export class AnalyticsView implements AppView {
  readonly tabId = TabId.ANALISIS;
  private analyticsMode: AnalyticsMode = AnalyticsMode.EXPENSES;
  private expenseChartMode: 'daily' | 'combined' = 'daily';
  private incomeChartMode: 'variable' | 'combined' = 'variable';
  private showZeroCategories = false;

  render(ctx: AppViewContext): void {
    const state = ctx.getState();
    const now = new Date();
    const currentMonthKey = toLocalMonthKey(now);
    const selectedMonthKey = ctx.getSelectedMonthKey();
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);

    byId('analytics-month-label').textContent = formatMonthLabel(selectedMonthKey, false);
    updateReturnToCurrentMonthButton('btn-analytics-today', selectedMonthKey, currentMonthKey);

    const isExpenses = this.analyticsMode === AnalyticsMode.EXPENSES;
    setActiveAttr(byId('analytics-mode-expenses'), isExpenses, 'aria-pressed');
    setActiveAttr(byId('analytics-mode-incomes'), !isExpenses, 'aria-pressed');

    if (isExpenses) {
      const dashboard = AnalyticsService.calculateMonthDashboard(state, selectedMonthKey, now);
      byId('analytics-dashboard-content').innerHTML = renderExpenseAnalyticsDashboardHtml(
        dashboard,
        state.displayCurrency,
        rate,
        this.expenseChartMode,
        this.showZeroCategories,
      );
    } else {
      const dashboard = AnalyticsService.calculateIncomeDashboard(state, selectedMonthKey, now);
      byId('analytics-dashboard-content').innerHTML = renderIncomeAnalyticsDashboardHtml(
        dashboard,
        state.displayCurrency,
        rate,
        this.incomeChartMode,
        this.showZeroCategories,
      );
    }
  }

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'set-analytics-mode': {
        const mode = el.dataset.mode;
        if (mode === AnalyticsMode.EXPENSES || mode === AnalyticsMode.INCOMES) {
          this.analyticsMode = mode;
          this.render(ctx);
          renderIcons();
        }
        return true;
      }
      case 'set-analytics-chart-mode': {
        const mode = el.dataset.mode;
        if (mode === 'daily' || mode === 'combined') {
          this.expenseChartMode = mode;
          this.render(ctx);
          renderIcons();
        }
        return true;
      }
      case 'set-income-chart-mode': {
        const mode = el.dataset.mode;
        if (mode === 'variable' || mode === 'combined') {
          this.incomeChartMode = mode;
          this.render(ctx);
          renderIcons();
        }
        return true;
      }
      case 'toggle-zero-categories':
        this.showZeroCategories = !this.showZeroCategories;
        this.render(ctx);
        renderIcons();
        return true;
      case 'select-analytics-month': {
        const monthKey = tryParseMonthKey(el.dataset.month);
        if (monthKey) {
          ctx.setSelectedMonthKey(monthKey);
          ctx.markViewsDirty([TabId.INGRESOS, TabId.GASTOS, TabId.ANALISIS]);
          ctx.renderActiveView();
        }
        return true;
      }
      default:
        return false;
    }
  }
}
