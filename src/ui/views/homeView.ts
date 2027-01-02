import { AnalyticsService } from '../../domain/analytics/analyticsService';
import { MoneyService } from '../../domain/money/money';
import { formatMonthLabel, formatShortDateTime, toLocalMonthKey } from '../../domain/shared/dateUtils';
import { renderHomeAccountsPreviewHtml } from '../accountPicker';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from '../categoryStyles';
import { byId, escapeHtml } from '../dom';
import { TabId } from '../enums';
import { computeAllocationBarWidths } from '../presenters/allocationBar';
import type { AppView, AppViewContext } from '../types';

export type HomeRecentActivityRowVm =
  | {
      readonly kind: 'income' | 'expense';
      readonly title: string;
      readonly categoryLabel: string;
      readonly accountName: string;
      readonly categoryIcon: string;
      readonly badgeClass: string;
      readonly formattedAmount: string;
      readonly formattedDate: string;
    }
  | {
      readonly kind: 'transfer';
      readonly title: string;
      readonly subtitle: string;
      readonly formattedAmount: string;
      readonly formattedDate: string;
    };

export function renderHomeRecentActivityHtml(
  rows: readonly HomeRecentActivityRowVm[],
  monthLabel: string,
): string {
  if (rows.length === 0) {
    return `
      <div class="py-6 px-4 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800/40">
        <i data-lucide="calendar-days" class="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600"></i>
        <div class="space-y-0.5">
          <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin movimientos registrados en ${escapeHtml(monthLabel)}</p>
          <p class="text-xs text-slate-400">Usa los botones + Gasto o + Ingreso para registrar tu actividad.</p>
        </div>
      </div>
    `;
  }

  return `
    <div class="divide-y divide-slate-100 dark:divide-slate-800">
      ${rows
        .map((item) => {
          if (item.kind === 'transfer') {
            return `
              <div class="py-2.5 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0 flex-1">
                  <div class="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <i data-lucide="arrow-left-right" class="w-4 h-4"></i>
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.title)}</p>
                    <p class="text-xs text-slate-400 truncate">${escapeHtml(item.subtitle)} · ${escapeHtml(item.formattedDate)}</p>
                  </div>
                </div>
                <span class="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">${escapeHtml(item.formattedAmount)}</span>
              </div>
            `;
          }
          const isIncome = item.kind === 'income';
          return `
            <div class="py-2.5 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.badgeClass}">
                  <i data-lucide="${item.categoryIcon}" class="w-4 h-4"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.title)}</p>
                  <p class="text-xs text-slate-400 truncate">${escapeHtml(item.categoryLabel)} · ${escapeHtml(item.accountName)} · ${escapeHtml(item.formattedDate)}</p>
                </div>
              </div>
              <span class="text-sm font-bold shrink-0 tabular-nums ${isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">
                ${isIncome ? '+' : '-'}${escapeHtml(item.formattedAmount)}
              </span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export class HomeView implements AppView {
  readonly tabId = TabId.RESUMEN;

  renderTemplate(): string {
    return `
      <section id="view-${TabId.RESUMEN}" class="p-4 lg:p-8 space-y-4 lg:space-y-6">
        <div class="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs text-slate-900 dark:text-slate-100 p-4 sm:p-5 lg:p-6 rounded-2xl space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-8 lg:items-center">
          <div class="lg:col-span-5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span id="home-month-badge" class="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Disponible total</span>
              <button type="button" id="btn-exchange-rate" data-action="open-modal" data-modal="modal-exchange-rate" aria-label="Editar tasa de cambio"
                class="lg:hidden min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-all cursor-pointer">
                <i data-lucide="arrow-left-right" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"></i>
                <span id="exchange-rate-label" data-exchange-rate-label>1 $ = C$ 36.6243</span>
              </button>
            </div>
            <div>
              <div id="hero-balance" data-exceeded="false" class="text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 data-[exceeded=true]:text-rose-600 dark:data-[exceeded=true]:text-rose-400 tabular-nums">C$ 0</div>
              <p class="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap mt-1">
                <span id="hero-balance-status" data-exceeded="false" class="font-medium text-emerald-700 dark:text-emerald-400 data-[exceeded=true]:text-rose-600 dark:data-[exceeded=true]:text-rose-400 data-[exceeded=true]:font-semibold">Saldo en cero</span>
                <span class="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span id="percent-allocated" data-exceeded="false" class="font-semibold text-slate-700 dark:text-slate-300 data-[exceeded=true]:text-rose-600 dark:data-[exceeded=true]:text-rose-400 tabular-nums">0% usado</span>
              </p>
            </div>
          </div>

          <div class="lg:col-span-7 space-y-3.5">
            <div class="grid grid-cols-2 gap-2.5">
              <button type="button" data-action="switch-tab" data-tab="ingresos"
                class="text-left bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl px-3.5 py-2.5 transition-colors cursor-pointer min-w-0">
                <span class="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-semibold truncate">
                  <i data-lucide="arrow-down-left" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Ingresos</span>
                  <span data-home-month-short class="text-slate-400 font-medium truncate"></span>
                </span>
                <span id="hero-total-income" class="block text-base lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 truncate mt-1 tabular-nums">C$ 0</span>
              </button>
              <button type="button" data-action="switch-tab" data-tab="gastos"
                class="text-left bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl px-3.5 py-2.5 transition-colors cursor-pointer min-w-0">
                <span class="flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 font-semibold truncate">
                  <i data-lucide="arrow-up-right" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Salidas</span>
                  <span data-home-month-short class="text-slate-400 font-medium truncate"></span>
                </span>
                <span id="hero-total-outflow" class="block text-base lg:text-xl font-extrabold text-slate-900 dark:text-slate-100 truncate mt-1 tabular-nums">C$ 0</span>
              </button>
            </div>

            <div class="space-y-2">
              <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                <div id="bar-daily" class="bg-rose-500 dark:bg-rose-400 h-full transition-all duration-500" style="width: 0%"></div>
                <div id="bar-goals" class="bg-emerald-600 dark:bg-emerald-400 h-full transition-all duration-500" style="width: 0%"></div>
              </div>
              <div class="grid grid-cols-2 divide-x divide-slate-200/80 dark:divide-slate-800 pt-0.5">
                <button type="button" data-action="switch-tab" data-tab="gastos"
                  class="min-h-11 py-1.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-l-lg transition-colors text-left cursor-pointer min-w-0">
                  <span class="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span class="w-2 h-2 rounded-full bg-rose-500 dark:bg-rose-400 shrink-0"></span>
                    <span class="truncate">Gastos</span>
                  </span>
                  <span id="summary-daily" class="block text-xs lg:text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5 tabular-nums">C$ 0</span>
                  <span id="summary-daily-pct" class="block text-xs text-slate-400 tabular-nums">0%</span>
                </button>
                <button type="button" data-action="switch-tab" data-tab="metas"
                  class="min-h-11 py-1.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-r-lg transition-colors text-left cursor-pointer min-w-0">
                  <span class="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span class="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 shrink-0"></span>
                    <span class="truncate">Metas</span>
                  </span>
                  <span id="summary-goals" class="block text-xs lg:text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5 tabular-nums">C$ 0</span>
                  <span id="summary-goals-pct" class="block text-xs text-slate-400 tabular-nums">0%</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5 lg:hidden">
          <button type="button" data-action="open-modal" data-modal="modal-add-daily-expense"
            class="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white text-xs font-bold shadow-xs transition-all cursor-pointer">
            <i data-lucide="plus" class="w-4 h-4 shrink-0"></i>
            <span>Gasto</span>
          </button>
          <button type="button" data-action="open-modal" data-modal="modal-add-variable-income"
            class="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 active:scale-[0.99] text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold transition-all cursor-pointer">
            <i data-lucide="plus" class="w-4 h-4 shrink-0"></i>
            <span>Ingreso</span>
          </button>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
              <i data-lucide="wallet" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"></i>
              <span>Mis Cuentas</span>
            </h2>
            <button type="button" data-action="switch-tab" data-tab="cuentas"
              class="min-h-8 px-2 -mr-1 rounded-lg text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 inline-flex items-center gap-0.5 transition-colors cursor-pointer">
              <span>Gestionar</span>
              <i data-lucide="chevron-right" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
          </div>
          <div id="home-accounts-preview" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2"></div>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
              <i data-lucide="calendar-days" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
              <span>Recientes</span>
            </h2>
            <div class="flex items-center gap-3 text-xs font-semibold">
              <button type="button" data-action="switch-tab" data-tab="gastos" class="py-1.5 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer">Gastos</button>
              <button type="button" data-action="switch-tab" data-tab="ingresos" class="py-1.5 text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer">Ingresos</button>
            </div>
          </div>
          <div id="home-recent-activity"></div>
        </div>
      </section>
    `;
  }

  render(ctx: AppViewContext): void {
    const ledger = ctx.getLedger();
    const prefs = ctx.getPreferences();
    const summary = ctx.getSummary();
    const now = new Date();
    const currentMonthKey = toLocalMonthKey(now);
    const shortMonth = formatMonthLabel(currentMonthKey, true);
    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    const availableTotalDec = MoneyService.parseDecimal(summary.availableTotalNio);
    const monthlyIncomeDec = MoneyService.parseDecimal(summary.totalIncomeNio);
    const monthlyOutflowDec = MoneyService.parseDecimal(summary.totalOutflowNio);

    byId('home-month-badge').textContent = 'Disponible total';
    document.querySelectorAll<HTMLElement>('[data-home-month-short]').forEach((el) => {
      el.textContent = `· ${shortMonth}`;
    });

    const heroBalance = byId('hero-balance');
    const heroStatus = byId('hero-balance-status');
    const percentAllocatedEl = byId('percent-allocated');

    heroBalance.textContent = MoneyService.formatDisplay(summary.availableTotalNio, prefs.displayCurrency, rate);
    heroBalance.dataset.exceeded = String(summary.isTotalNegative);
    heroStatus.dataset.exceeded = String(summary.isTotalNegative);
    percentAllocatedEl.dataset.exceeded = String(summary.isMonthlyExceeded);

    if (summary.isTotalNegative) {
      heroStatus.textContent = 'Saldo general negativo';
    } else {
      heroStatus.textContent = availableTotalDec.greaterThan(0) ? 'Saldo general disponible' : 'Saldo en cero';
    }

    if (monthlyIncomeDec.isZero() && monthlyOutflowDec.greaterThan(0)) {
      percentAllocatedEl.textContent = `Sin ingresos en ${shortMonth}`;
    } else {
      percentAllocatedEl.textContent = `${summary.allocatedPct}% usado en ${shortMonth}`;
    }

    byId('hero-total-income').textContent = MoneyService.formatDisplay(summary.totalIncomeNio, prefs.displayCurrency, rate, true);
    byId('hero-total-outflow').textContent = MoneyService.formatDisplay(summary.totalOutflowNio, prefs.displayCurrency, rate, true);

    byId('summary-daily').textContent = MoneyService.formatDisplay(summary.totalDailyExpensesNio, prefs.displayCurrency, rate, true);
    byId('summary-goals').textContent = MoneyService.formatDisplay(summary.totalGoalContributionsNio, prefs.displayCurrency, rate, true);

    byId('summary-daily-pct').textContent = `${summary.dailyPct}%`;
    byId('summary-goals-pct').textContent = `${summary.goalsPct}%`;

    const { dailyWidth, goalsWidth } = computeAllocationBarWidths(
      summary.totalDailyExpensesNio,
      summary.totalGoalContributionsNio,
      summary.totalIncomeNio,
    );
    byId('bar-daily').style.width = `${dailyWidth}%`;
    byId('bar-goals').style.width = `${goalsWidth}%`;

    const activeBalances = ctx.getActiveAccountBalances();
    const accountsPreviewEl = document.getElementById('home-accounts-preview');
    if (accountsPreviewEl) {
      accountsPreviewEl.innerHTML = renderHomeAccountsPreviewHtml(activeBalances);
    }

    const recentActivityEl = document.getElementById('home-recent-activity');
    if (recentActivityEl) {
      const activityRows: HomeRecentActivityRowVm[] = AnalyticsService.getRecentMonthlyActivity(
        ledger,
        currentMonthKey,
        4,
      ).map((item) => {
        if (item.kind === 'transfer') {
          const fromLabel = MoneyService.formatNative(item.fromAmountNative, item.fromCurrency);
          const toLabel = MoneyService.formatNative(item.toAmountNative, item.toCurrency);
          const isCross = item.fromCurrency !== item.toCurrency;
          return {
            kind: 'transfer',
            title: `${item.fromAccountName} → ${item.toAccountName}`,
            subtitle: item.note ? `Traslado · ${item.note}` : 'Traslado entre cuentas',
            formattedAmount: isCross ? `${fromLabel} → ${toLabel}` : fromLabel,
            formattedDate: formatShortDateTime(item.occurredAt),
          };
        }

        const style =
          item.kind === 'income'
            ? INCOME_CATEGORY_STYLES[item.category]
            : EXPENSE_CATEGORY_STYLES[item.category];
        return {
          kind: item.kind,
          title: item.title,
          categoryLabel: item.categoryLabel,
          accountName: item.accountName,
          categoryIcon: style.icon,
          badgeClass: style.badgeClass,
          formattedAmount: MoneyService.formatNative(item.accountAmount, item.accountCurrency),
          formattedDate: formatShortDateTime(item.occurredAt),
        };
      });
      recentActivityEl.innerHTML = renderHomeRecentActivityHtml(
        activityRows,
        formatMonthLabel(currentMonthKey, false),
      );
    }
  }
}
