import Decimal from 'decimal.js';
import { AnalyticsService } from '../domain/analyticsService';
import { BackupService, type BackupPreview } from '../domain/backupService';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from '../domain/categories';
import { formatMonthLabel, formatShortDateTime, toLocalMonthKey } from '../domain/dateUtils';
import type {
  BudgetState,
  CategoryBreakdownItem,
  IncomeDashboardData,
  MonthDashboardData,
} from '../domain/dtos';
import { ExpenseCategory, IncomeCategory } from '../domain/enums';
import { FinanceService } from '../domain/financeService';
import { INCOME_CATEGORIES, INCOME_CATEGORY_META_MAP } from '../domain/incomeCategories';
import { MoneyService } from '../domain/money';
import {
  buildCategoryDonutSvg,
  buildIncomeColumnChartSvg,
  buildIncomeDonutSvg,
  buildMonthlyColumnChartSvg,
} from './charts';

export function escapeHTML(str: string): string {
  return str.replace(/[&<>'"]/g, (tag) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    };
    return map[tag] ?? tag;
  });
}

export function buildBackupCurrentSummaryHtml(state: BudgetState): string {
  const counts = BackupService.buildStateSummaryCounts(state);
  const items = [
    { label: 'Ing. fijos', value: counts.fixedIncomes, cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70' },
    { label: 'Ing. variables', value: counts.variableIncomes, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70' },
    { label: 'Gastos fijos', value: counts.fixedExpenses, cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70' },
    { label: 'Gastos diarios', value: counts.dailyExpenses, cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70' },
    { label: 'Metas', value: counts.goals, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70' },
    { label: 'Abonos', value: counts.totalContributions, cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  ];

  return items
    .map(
      (item) => `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${item.cls}">
          <span>${escapeHTML(item.label)}:</span>
          <strong class="tabular-nums">${item.value}</strong>
        </span>
      `,
    )
    .join('');
}

export function buildBackupImportPreviewHtml(preview: BackupPreview, sourceName: string): string {
  const exportedLabel = preview.exportedAt ? formatShortDateTime(preview.exportedAt) : 'Sin fecha';
  const c = preview.counts;
  return `
    <div class="space-y-2.5">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <i data-lucide="shield-check" class="w-4 h-4 shrink-0"></i>
            <span>Respaldo válido listo para importar</span>
          </p>
          <p class="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">${escapeHTML(sourceName)} · Exportado: ${escapeHTML(exportedLabel)}</p>
        </div>
        <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 shrink-0">
          ${escapeHTML(preview.displayCurrency)} · C$ ${escapeHTML(preview.exchangeRateNioPerUsd)}
        </span>
      </div>
      <div class="grid grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-[10px]">Ing. fijos</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.fixedIncomes}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-[10px]">Ing. var.</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.variableIncomes}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-[10px]">Gastos fijos</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.fixedExpenses}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-[10px]">Gastos diarios</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.dailyExpenses}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-[10px]">Metas</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.goals}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-[10px]">Abonos</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.totalContributions}</strong>
        </div>
      </div>
    </div>
  `;
}

export function buildHomeRecentActivityHtml(state: BudgetState, now: Date = new Date()): string {
  const monthKey = toLocalMonthKey(now);
  const items = AnalyticsService.getRecentMonthlyActivity(state, monthKey, 5);
  const monthLabel = formatMonthLabel(monthKey, false);

  if (items.length === 0) {
    return `
      <div class="py-6 text-center space-y-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800/40">
        <i data-lucide="calendar-days" class="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600"></i>
        <div class="space-y-0.5">
          <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin movimientos registrados en ${escapeHTML(monthLabel)}</p>
          <p class="text-[11px] text-slate-400">Registra un ingreso variable o un gasto diario para ver tu actividad aquí.</p>
        </div>
        <div class="flex items-center justify-center gap-2 pt-1">
          <button type="button" data-action="open-modal" data-modal="modal-add-variable-income"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold transition-colors cursor-pointer">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Ingreso</span>
          </button>
          <button type="button" data-action="open-modal" data-modal="modal-add-daily-expense"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 text-xs font-bold transition-colors cursor-pointer">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Gasto</span>
          </button>
        </div>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  return `
    <div class="divide-y divide-slate-100 dark:divide-slate-800">
      ${items
        .map((item) => {
          const isIncome = item.kind === 'income';
          const formattedAmount = MoneyService.formatDisplay(item.amountNio, state.displayCurrency, rate);
          const formattedDate = formatShortDateTime(item.occurredAt);
          return `
            <div class="py-2.5 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${item.badgeClass}">
                  <i data-lucide="${item.categoryIcon}" class="w-4 h-4"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <p class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(item.title)}</p>
                  <p class="text-[11px] text-slate-400 truncate">${escapeHTML(item.categoryLabel)} · ${escapeHTML(formattedDate)}</p>
                </div>
              </div>
              <span class="text-xs sm:text-sm font-bold shrink-0 tabular-nums ${isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">
                ${isIncome ? '+' : '-'}${escapeHTML(formattedAmount)}
              </span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function buildHomeNextGoalHtml(state: BudgetState): string {
  const next = FinanceService.getNextClosestGoal(state);
  if (!next) {
    return `
      <div class="text-center py-2">
        <p class="text-xs text-slate-400">No tienes metas pendientes. ¡Crea una nueva!</p>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  const calc = FinanceService.calculateGoalTime(next.targetNio, next.monthlyNio, next.savedNio);
  const savedDec = MoneyService.parseDecimal(next.savedNio);
  const targetDec = MoneyService.parseDecimal(next.targetNio);
  const pct = targetDec.greaterThan(0)
    ? Math.min(100, Math.round(savedDec.div(targetDec).times(100).toNumber()))
    : 0;

  return `
    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(next.name)}</span>
        <span class="text-xs font-extrabold text-emerald-600 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-lg shrink-0">${escapeHTML(calc.label)}</span>
      </div>
      <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div class="bg-emerald-500 h-full rounded-full" style="width: ${pct}%"></div>
      </div>
      <div class="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>${escapeHTML(MoneyService.formatDisplay(next.savedNio, state.displayCurrency, rate))} / ${escapeHTML(MoneyService.formatDisplay(next.targetNio, state.displayCurrency, rate))}</span>
        <span>Meta: ${escapeHTML(calc.dateLabel)}</span>
      </div>
    </div>
  `;
}

// ==========================================
// INCOMES TEMPLATES
// ==========================================
export function buildIncomeCategoryFilterPillsHtml(
  selectedCategory: IncomeCategory | 'ALL',
  state: BudgetState,
  monthKey: string,
): string {
  const monthItems = AnalyticsService.getVariableIncomesForMonth(state.variableIncomes, monthKey);
  const countByCat = new Map<IncomeCategory, number>();
  for (const item of monthItems) {
    countByCat.set(item.category, (countByCat.get(item.category) ?? 0) + 1);
  }

  const allActive = selectedCategory === 'ALL';
  const allBtn = `
    <button type="button" data-action="filter-income-category" data-category="ALL"
      class="shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
        allActive
          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-xs'
          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800'
      }">
      Todas (${monthItems.length})
    </button>
  `;

  const catButtons = INCOME_CATEGORIES.map((cat) => {
    const count = countByCat.get(cat.code) ?? 0;
    const isActive = selectedCategory === cat.code;
    return `
      <button type="button" data-action="filter-income-category" data-category="${cat.code}"
        class="shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
          isActive
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800'
        }">
        <i data-lucide="${cat.icon}" class="w-3.5 h-3.5"></i>
        <span>${escapeHTML(cat.label)}${count > 0 ? ` (${count})` : ''}</span>
      </button>
    `;
  }).join('');

  return allBtn + catButtons;
}

export function buildVariableIncomesListHtml(
  state: BudgetState,
  monthKey: string,
  selectedCategory: IncomeCategory | 'ALL',
): string {
  const items = AnalyticsService.getVariableIncomesForMonth(state.variableIncomes, monthKey, selectedCategory);
  if (items.length === 0) {
    const label = selectedCategory === 'ALL' ? 'en este mes' : `en ${INCOME_CATEGORY_META_MAP[selectedCategory].label}`;
    return `
      <div class="lg:col-span-2 bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="banknote" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin ingresos variables ${escapeHTML(label)}</p>
        <p class="text-[11px] mt-0.5">Toca "+ Registrar" para anotar bonos, regalos, ventas o abonos.</p>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  return items
    .map((item) => {
      const meta = INCOME_CATEGORY_META_MAP[item.category];
      const formattedAmount = MoneyService.formatDisplay(item.amountNio, state.displayCurrency, rate);
      const formattedDate = formatShortDateTime(item.occurredAt);

      return `
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeClass}">
              <i data-lucide="${meta.icon}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(item.detail)}</h3>
              <p class="text-[11px] text-slate-400 truncate">${escapeHTML(meta.label)} · ${escapeHTML(formattedDate)}</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-xs sm:text-sm font-extrabold text-emerald-600 dark:text-emerald-400">+${escapeHTML(formattedAmount)}</span>
            <button type="button" data-action="delete-variable-income" data-id="${escapeHTML(item.id)}"
              aria-label="Eliminar ingreso variable"
              class="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

export function buildFixedIncomesListHtml(state: BudgetState, totalIncomeNio: string): string {
  if (state.fixedIncomes.length === 0) {
    return `
      <div class="lg:col-span-2 bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="briefcase" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin ingresos fijos registrados</p>
        <p class="text-[11px] mt-0.5">Toca "+ Agregar" para registrar tu salario o ingreso mensual fijo.</p>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  const symbol = MoneyService.getCurrencySymbol(state.displayCurrency);

  return state.fixedIncomes
    .map((inc) => {
      const meta = INCOME_CATEGORY_META_MAP[inc.category];
      const pct = FinanceService.calculatePercentOfTotal(inc.amountNio, totalIncomeNio);
      const inputVal = MoneyService.formatInputValue(inc.amountNio, state.displayCurrency, rate);

      return `
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <div class="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeClass}">
              <i data-lucide="${meta.icon}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(inc.name)}</h3>
              <span id="finc-pct-${escapeHTML(inc.id)}" class="text-[11px] text-slate-400">${escapeHTML(meta.label)} · ${pct}% del mes</span>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <div class="relative w-24 sm:w-28">
              <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-[11px] font-bold text-slate-400">${symbol}</span>
              <input type="number" min="0" step="any" inputmode="decimal" value="${escapeHTML(inputVal)}"
                data-action="update-fixed-income" data-id="${escapeHTML(inc.id)}"
                class="w-full pl-7 pr-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold text-right text-slate-900 dark:text-slate-100 tabular-nums focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-colors">
            </div>
            <button type="button" data-action="delete-fixed-income" data-id="${escapeHTML(inc.id)}"
              aria-label="Eliminar ingreso fijo"
              class="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

export function buildIncomeCategoryPickerGridHtml(
  selectedCategory: IncomeCategory,
  actionName: 'pick-var-income-category' | 'pick-fixed-income-category',
): string {
  return INCOME_CATEGORIES.map((cat) => {
    const isSelected = cat.code === selectedCategory;
    return `
      <button type="button" data-action="${actionName}" data-category="${cat.code}"
        class="px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors cursor-pointer ${
          isSelected
            ? 'border-emerald-500 bg-emerald-50/80 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700'
        }">
        <span class="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${cat.badgeClass}">
          <i data-lucide="${cat.icon}" class="w-3.5 h-3.5"></i>
        </span>
        <span class="text-xs font-semibold truncate">${escapeHTML(cat.label)}</span>
      </button>
    `;
  }).join('');
}

// ==========================================
// EXPENSES TEMPLATES
// ==========================================
export function buildCategoryFilterPillsHtml(
  selectedCategory: ExpenseCategory | 'ALL',
  breakdown: readonly CategoryBreakdownItem[],
): string {
  const countByCat = new Map<ExpenseCategory, number>();
  let totalCount = 0;
  for (const item of breakdown) {
    countByCat.set(item.category, item.count);
    totalCount += item.count;
  }

  const allActive = selectedCategory === 'ALL';
  const allBtn = `
    <button type="button" data-action="filter-daily-category" data-category="ALL"
      class="shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
        allActive
          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-xs'
          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800'
      }">
      Todas (${totalCount})
    </button>
  `;

  const catButtons = EXPENSE_CATEGORIES.map((cat) => {
    const count = countByCat.get(cat.code) ?? 0;
    const isActive = selectedCategory === cat.code;
    return `
      <button type="button" data-action="filter-daily-category" data-category="${cat.code}"
        class="shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
          isActive
            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800'
        }">
        <i data-lucide="${cat.icon}" class="w-3.5 h-3.5"></i>
        <span>${escapeHTML(cat.label)}${count > 0 ? ` (${count})` : ''}</span>
      </button>
    `;
  }).join('');

  return allBtn + catButtons;
}

export function buildDailyExpensesListHtml(
  state: BudgetState,
  monthKey: string,
  selectedCategory: ExpenseCategory | 'ALL',
): string {
  const items = AnalyticsService.getDailyExpensesForMonth(state.dailyExpenses, monthKey, selectedCategory);
  if (items.length === 0) {
    const label = selectedCategory === 'ALL' ? 'en este mes' : `en ${CATEGORY_META_MAP[selectedCategory].label}`;
    return `
      <div class="lg:col-span-2 bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="calendar-days" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin gastos diarios ${escapeHTML(label)}</p>
        <p class="text-[11px] mt-0.5">Toca "+ Registrar" para anotar tu compra o gasto variable.</p>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  return items
    .map((item) => {
      const meta = CATEGORY_META_MAP[item.category];
      const formattedAmount = MoneyService.formatDisplay(item.amountNio, state.displayCurrency, rate);
      const formattedDate = formatShortDateTime(item.occurredAt);

      return `
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeClass}">
              <i data-lucide="${meta.icon}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(item.detail)}</h3>
              <p class="text-[11px] text-slate-400 truncate">${escapeHTML(meta.label)} · ${escapeHTML(formattedDate)}</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-xs sm:text-sm font-extrabold text-rose-600 dark:text-rose-400">${escapeHTML(formattedAmount)}</span>
            <button type="button" data-action="delete-daily-expense" data-id="${escapeHTML(item.id)}"
              aria-label="Eliminar gasto diario"
              class="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

export function buildCategoryPickerGridHtml(selectedCategory: ExpenseCategory): string {
  return EXPENSE_CATEGORIES.map((cat) => {
    const isSelected = cat.code === selectedCategory;
    return `
      <button type="button" data-action="pick-daily-category" data-category="${cat.code}"
        class="px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors cursor-pointer ${
          isSelected
            ? 'border-rose-500 bg-rose-50/80 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700'
        }">
        <span class="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${cat.badgeClass}">
          <i data-lucide="${cat.icon}" class="w-3.5 h-3.5"></i>
        </span>
        <span class="text-xs font-semibold truncate">${escapeHTML(cat.label)}</span>
      </button>
    `;
  }).join('');
}

// ==========================================
// ANALYTICS DASHBOARD TEMPLATES
// ==========================================
export function buildAnalyticsDashboardHtml(
  state: BudgetState,
  dashboard: MonthDashboardData,
  chartMode: 'daily' | 'combined',
  showZeroCategories: boolean,
): string {
  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  const goalContribDec = MoneyService.parseDecimal(dashboard.goalContributionsNio);

  const deltaBadge = (() => {
    if (dashboard.vsPreviousMonthPct === null) {
      return '<span class="text-[10px] text-slate-400">Sin mes previo</span>';
    }
    const pct = dashboard.vsPreviousMonthPct;
    if (pct === 0) {
      return '<span class="text-[10px] font-bold text-slate-500">Igual al mes ant.</span>';
    }
    const isUp = pct > 0;
    const color = isUp ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400';
    const icon = isUp ? 'trending-up' : 'trending-down';
    const sign = isUp ? '+' : '';
    const comparisonLabel =
      dashboard.comparisonCutoffDay !== null
        ? `${sign}${pct}% (al día ${dashboard.comparisonCutoffDay})`
        : `${sign}${pct}% vs ant.`;
    const comparisonTitle =
      dashboard.comparisonCutoffDay !== null
        ? ` title="Comparado del día 1 al ${dashboard.comparisonCutoffDay} del mes anterior"`
        : '';
    return `
      <span${comparisonTitle} class="inline-flex items-center gap-0.5 text-[10px] font-bold ${color}">
        <i data-lucide="${icon}" class="w-3 h-3"></i>
        ${comparisonLabel}
      </span>
    `;
  })();

  const columnChartSvg = buildMonthlyColumnChartSvg(
    dashboard.monthlySeries,
    dashboard.selectedMonthKey,
    chartMode,
    state.displayCurrency,
    rate,
  );

  const donutSvg = buildCategoryDonutSvg(
    dashboard.categories,
    dashboard.dailyTotalNio,
    state.displayCurrency,
    rate,
  );

  const visibleCategories = showZeroCategories
    ? dashboard.categories
    : dashboard.categories.filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0));

  const topLegend = dashboard.categories
    .filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0))
    .slice(0, 4)
    .map((c) => {
      const meta = CATEGORY_META_MAP[c.category];
      return `
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span class="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium truncate">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${meta.colorHex}"></span>
            <span class="truncate">${escapeHTML(meta.label)}</span>
          </span>
          <span class="font-bold text-slate-900 dark:text-slate-100 shrink-0">${c.percent}%</span>
        </div>
      `;
    })
    .join('');

  const categoryBarsHtml =
    visibleCategories.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">Sin gastos diarios registrados en ${escapeHTML(dashboard.monthLabel)}.</p>`
      : visibleCategories
          .map((item) => {
            const meta = CATEGORY_META_MAP[item.category];
            const amountStr = MoneyService.formatDisplay(item.totalNio, state.displayCurrency, rate);
            return `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeClass}">
                      <i data-lucide="${meta.icon}" class="w-3.5 h-3.5"></i>
                    </span>
                    <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(meta.label)}</span>
                    ${item.count > 0 ? `<span class="text-[10px] text-slate-400 shrink-0">(${item.count})</span>` : ''}
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-xs font-extrabold text-slate-900 dark:text-slate-100">${escapeHTML(amountStr)}</span>
                    <span class="text-[10px] text-slate-400 ml-1">${item.percent}%</span>
                  </div>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-300" style="width: ${Math.min(100, item.percent)}%; background-color: ${meta.colorHex}"></div>
                </div>
              </div>
            `;
          })
          .join('');

  const historyRowsHtml = dashboard.monthlyHistoryTable
    .map((row) => {
      const isSelected = row.monthKey === dashboard.selectedMonthKey;
      return `
        <tr data-action="select-analytics-month" data-month="${escapeHTML(row.monthKey)}"
          class="cursor-pointer transition-colors ${isSelected ? 'bg-rose-50/70 dark:bg-rose-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'} border-t border-slate-100 dark:border-slate-800">
          <td class="py-2.5 px-2 text-xs font-bold ${isSelected ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'}">${escapeHTML(row.fullLabel)}</td>
          <td class="py-2.5 px-2 text-xs text-slate-500 dark:text-slate-400 text-center">${row.transactionCount}</td>
          <td class="py-2.5 px-2 text-xs font-bold text-rose-600 dark:text-rose-400 text-right">${escapeHTML(MoneyService.formatDisplay(row.dailyTotalNio, state.displayCurrency, rate, true))}</td>
          <td class="py-2.5 px-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 text-right">${escapeHTML(MoneyService.formatDisplay(row.combinedTotalNio, state.displayCurrency, rate, true))}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="grid grid-cols-3 gap-2.5 lg:gap-4">
      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Diarios</span>
        <span class="text-sm lg:text-xl font-extrabold text-rose-600 dark:text-rose-400 block truncate">${escapeHTML(MoneyService.formatDisplay(dashboard.dailyTotalNio, state.displayCurrency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block">${dashboard.transactionCount} mov.</span>
        ${deltaBadge}
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Total Salidas</span>
        <span class="text-sm lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 block truncate">${escapeHTML(MoneyService.formatDisplay(dashboard.combinedTotalNio, state.displayCurrency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">Fijos: ${escapeHTML(MoneyService.formatDisplay(dashboard.fixedTotalNio, state.displayCurrency, rate, true))}</span>
        ${
          goalContribDec.greaterThan(0)
            ? `<span class="text-[10px] lg:text-xs text-emerald-600 dark:text-emerald-400 font-semibold block truncate">Metas: ${escapeHTML(MoneyService.formatDisplay(dashboard.goalContributionsNio, state.displayCurrency, rate, true))}</span>`
            : ''
        }
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Prom / Día</span>
        <span class="text-sm lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 block truncate">${
          dashboard.dailyAverageNio !== null
            ? escapeHTML(MoneyService.formatDisplay(dashboard.dailyAverageNio, state.displayCurrency, rate, true))
            : '—'
        }</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">${
          dashboard.dailyAverageNio === null
            ? 'Mes futuro'
            : dashboard.topCategory
              ? `Top: ${escapeHTML(CATEGORY_META_MAP[dashboard.topCategory.category].label)}`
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

export function buildIncomeAnalyticsDashboardHtml(
  state: BudgetState,
  dashboard: IncomeDashboardData,
  chartMode: 'variable' | 'combined',
  showZeroCategories: boolean,
): string {
  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);

  const deltaBadge = (() => {
    if (dashboard.vsPreviousMonthPct === null) {
      return '<span class="text-[10px] text-slate-400">Sin mes previo</span>';
    }
    const pct = dashboard.vsPreviousMonthPct;
    if (pct === 0) {
      return '<span class="text-[10px] font-bold text-slate-500">Igual al mes ant.</span>';
    }
    const isUp = pct > 0;
    const color = isUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400';
    const icon = isUp ? 'trending-up' : 'trending-down';
    const sign = isUp ? '+' : '';
    const comparisonLabel =
      dashboard.comparisonCutoffDay !== null
        ? `${sign}${pct}% (al día ${dashboard.comparisonCutoffDay})`
        : `${sign}${pct}% vs ant.`;
    const comparisonTitle =
      dashboard.comparisonCutoffDay !== null
        ? ` title="Comparado del día 1 al ${dashboard.comparisonCutoffDay} del mes anterior"`
        : '';
    return `
      <span${comparisonTitle} class="inline-flex items-center gap-0.5 text-[10px] font-bold ${color}">
        <i data-lucide="${icon}" class="w-3 h-3"></i>
        ${comparisonLabel}
      </span>
    `;
  })();

  const columnChartSvg = buildIncomeColumnChartSvg(
    dashboard.monthlySeries,
    dashboard.selectedMonthKey,
    chartMode,
    state.displayCurrency,
    rate,
  );

  const donutSvg = buildIncomeDonutSvg(
    dashboard.categories,
    dashboard.combinedTotalNio,
    state.displayCurrency,
    rate,
  );

  const visibleCategories = showZeroCategories
    ? dashboard.categories
    : dashboard.categories.filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0));

  const topLegend = dashboard.categories
    .filter((c) => MoneyService.parseDecimal(c.totalNio).greaterThan(0))
    .slice(0, 4)
    .map((c) => {
      const meta = INCOME_CATEGORY_META_MAP[c.category];
      return `
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span class="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium truncate">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${meta.colorHex}"></span>
            <span class="truncate">${escapeHTML(meta.label)}</span>
          </span>
          <span class="font-bold text-slate-900 dark:text-slate-100 shrink-0">${c.percent}%</span>
        </div>
      `;
    })
    .join('');

  const categoryBarsHtml =
    visibleCategories.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">Sin ingresos registrados en ${escapeHTML(dashboard.monthLabel)}.</p>`
      : visibleCategories
          .map((item) => {
            const meta = INCOME_CATEGORY_META_MAP[item.category];
            const amountStr = MoneyService.formatDisplay(item.totalNio, state.displayCurrency, rate);
            return `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeClass}">
                      <i data-lucide="${meta.icon}" class="w-3.5 h-3.5"></i>
                    </span>
                    <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(meta.label)}</span>
                    ${item.count > 0 ? `<span class="text-[10px] text-slate-400 shrink-0">(${item.count})</span>` : ''}
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-xs font-extrabold text-slate-900 dark:text-slate-100">${escapeHTML(amountStr)}</span>
                    <span class="text-[10px] text-slate-400 ml-1">${item.percent}%</span>
                  </div>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-300" style="width: ${Math.min(100, item.percent)}%; background-color: ${meta.colorHex}"></div>
                </div>
              </div>
            `;
          })
          .join('');

  const historyRowsHtml = dashboard.monthlyHistoryTable
    .map((row) => {
      const isSelected = row.monthKey === dashboard.selectedMonthKey;
      return `
        <tr data-action="select-analytics-month" data-month="${escapeHTML(row.monthKey)}"
          class="cursor-pointer transition-colors ${isSelected ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'} border-t border-slate-100 dark:border-slate-800">
          <td class="py-2.5 px-2 text-xs font-bold ${isSelected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}">${escapeHTML(row.fullLabel)}</td>
          <td class="py-2.5 px-2 text-xs text-slate-500 dark:text-slate-400 text-center">${row.transactionCount}</td>
          <td class="py-2.5 px-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 text-right">${escapeHTML(MoneyService.formatDisplay(row.variableTotalNio, state.displayCurrency, rate, true))}</td>
          <td class="py-2.5 px-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 text-right">${escapeHTML(MoneyService.formatDisplay(row.combinedTotalNio, state.displayCurrency, rate, true))}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="grid grid-cols-3 gap-2.5 lg:gap-4">
      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Variables</span>
        <span class="text-sm lg:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 block truncate">${escapeHTML(MoneyService.formatDisplay(dashboard.variableTotalNio, state.displayCurrency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block">${dashboard.transactionCount} mov.</span>
        ${deltaBadge}
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Total Mes</span>
        <span class="text-sm lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 block truncate">${escapeHTML(MoneyService.formatDisplay(dashboard.combinedTotalNio, state.displayCurrency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">Fijos + Var.</span>
      </div>

      <div class="bg-white dark:bg-slate-900 p-3 lg:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
        <span class="text-[10px] lg:text-xs font-semibold text-slate-400 uppercase block">Fijos</span>
        <span class="text-sm lg:text-xl font-extrabold text-sky-600 dark:text-sky-400 block truncate">${escapeHTML(MoneyService.formatDisplay(dashboard.fixedTotalNio, state.displayCurrency, rate, true))}</span>
        <span class="text-[10px] lg:text-xs text-slate-400 block truncate">${
          dashboard.topCategory
            ? `Top: ${escapeHTML(INCOME_CATEGORY_META_MAP[dashboard.topCategory.category].label)}`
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

// ==========================================
// FIXED EXPENSES & GOALS TEMPLATES
// ==========================================
export function buildExpensesListHtml(state: BudgetState, totalIncomeNio: string): string {
  if (state.expenses.length === 0) {
    return `
      <div class="lg:col-span-2 bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="receipt" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin gastos fijos registrados</p>
        <p class="text-[11px] mt-0.5">Toca "+ Agregar" para crear tu presupuesto mensual fijo.</p>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  const symbol = MoneyService.getCurrencySymbol(state.displayCurrency);

  return state.expenses
    .map((exp) => {
      const pct = FinanceService.calculatePercentOfTotal(exp.amountNio, totalIncomeNio);
      const inputVal = MoneyService.formatInputValue(exp.amountNio, state.displayCurrency, rate);

      return `
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2.5">
          <div class="min-w-0 flex-1">
            <h3 class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHTML(exp.name)}</h3>
            <span id="exp-pct-${escapeHTML(exp.id)}" class="text-[11px] text-slate-400">${pct}% del ingreso</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <div class="relative w-24 sm:w-28">
              <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-[11px] font-bold text-slate-400">${symbol}</span>
              <input type="number" min="0" step="any" inputmode="decimal" value="${escapeHTML(inputVal)}"
                data-action="update-expense" data-id="${escapeHTML(exp.id)}"
                class="w-full pl-7 pr-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold text-right text-slate-900 dark:text-slate-100 tabular-nums focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none transition-colors">
            </div>
            <button type="button" data-action="delete-expense" data-id="${escapeHTML(exp.id)}"
              aria-label="Eliminar gasto"
              class="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

export function buildGoalsListHtml(state: BudgetState): string {
  if (state.goals.length === 0) {
    return `
      <div class="lg:col-span-2 bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="target" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">No tienes metas aún</p>
        <p class="text-[11px] mt-0.5">Toca "+ Nueva Meta" para calcular en cuánto tiempo comprarás lo que deseas.</p>
      </div>
    `;
  }

  const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
  const symbol = MoneyService.getCurrencySymbol(state.displayCurrency);

  return state.goals
    .map((goal) => {
      const savedDec = MoneyService.parseDecimal(goal.savedNio);
      const targetDec = MoneyService.parseDecimal(goal.targetNio);
      const progressPct = targetDec.greaterThan(0)
        ? Math.min(100, Math.round(savedDec.div(targetDec).times(100).toNumber()))
        : 0;
      const calc = FinanceService.calculateGoalTime(goal.targetNio, goal.monthlyNio, goal.savedNio);
      const isDone = calc.completed;
      const canContribute = MoneyService.parseDecimal(goal.monthlyNio).greaterThan(0);
      const remainingNio = Decimal.max(0, targetDec.minus(savedDec));
      const monthlyInputVal = MoneyService.formatInputValue(goal.monthlyNio, state.displayCurrency, rate);

      return `
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border ${isDone ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/20 dark:bg-emerald-950/30' : 'border-slate-200/80 dark:border-slate-800'} shadow-xs space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <h3 class="font-extrabold text-slate-900 dark:text-slate-100 text-sm truncate">${escapeHTML(goal.name)}</h3>
                ${isDone ? '<span class="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 rounded-full shrink-0">¡Lograda!</span>' : ''}
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Ahorrado: <strong class="text-slate-700 dark:text-slate-200">${escapeHTML(MoneyService.formatDisplay(goal.savedNio, state.displayCurrency, rate))}</strong> / ${escapeHTML(MoneyService.formatDisplay(goal.targetNio, state.displayCurrency, rate))}
              </p>
            </div>
            <button type="button" data-action="delete-goal" data-id="${escapeHTML(goal.id)}"
              aria-label="Eliminar meta"
              class="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 rounded-lg shrink-0">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>

          <div>
            <div class="flex justify-between text-[11px] font-bold mb-1">
              <span class="text-emerald-600 dark:text-emerald-400">${progressPct}%</span>
              <span class="text-slate-400">Faltan ${escapeHTML(MoneyService.formatDisplay(remainingNio, state.displayCurrency, rate))}</span>
            </div>
            <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div class="bg-emerald-500 h-full rounded-full transition-all duration-300" style="width: ${progressPct}%"></div>
            </div>
          </div>

          <div class="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div class="w-28 shrink-0">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Cuota/Mes</label>
              <div class="relative">
                <span class="absolute inset-y-0 left-0 pl-2 flex items-center text-[11px] font-bold text-slate-400">${symbol}</span>
                <input type="number" min="0" step="any" inputmode="decimal" value="${escapeHTML(monthlyInputVal)}"
                  ${isDone ? 'disabled' : ''}
                  data-action="update-goal-monthly" data-id="${escapeHTML(goal.id)}"
                  class="w-full pl-6 pr-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-colors disabled:opacity-60">
              </div>
            </div>

            <div class="flex-1 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl flex items-center justify-between gap-2 min-w-0">
              <div class="min-w-0">
                <span id="time-label-${escapeHTML(goal.id)}" class="block text-xs font-extrabold text-emerald-700 dark:text-emerald-400 truncate">${escapeHTML(calc.label)}</span>
                <span id="date-label-${escapeHTML(goal.id)}" class="block text-[10px] text-slate-400 truncate">${escapeHTML(calc.dateLabel)}</span>
              </div>
              ${
                !isDone
                  ? `<button type="button" id="btn-goal-abonar-${escapeHTML(goal.id)}" data-action="add-goal-month" data-id="${escapeHTML(goal.id)}"
                      ${canContribute ? '' : 'disabled'}
                      title="${canContribute ? 'Abonar cuota mensual' : 'Define una cuota mensual mayor a 0'}"
                      class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-bold rounded-xl shadow-xs shrink-0 flex items-center gap-1 cursor-pointer">
                      <i data-lucide="plus" class="w-3 h-3"></i>
                      Abonar
                    </button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}
