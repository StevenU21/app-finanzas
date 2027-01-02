import { AccountService } from '../../domain/accountService';
import { AnalyticsService } from '../../domain/analyticsService';
import { formatMonthLabel, formatShortDateTime, toLocalMonthKey } from '../../domain/dateUtils';
import type { BudgetSummary } from '../../domain/dtos';
import { TabId } from '../../domain/enums';
import { MoneyService } from '../../domain/money';
import { renderHomeAccountsPreviewHtml } from '../accountPicker';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from '../categoryStyles';
import { byId, escapeHtml } from '../dom';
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

  render(ctx: AppViewContext, summary: BudgetSummary): void {
    const state = ctx.getState();
    const now = new Date();
    const currentMonthKey = toLocalMonthKey(now);
    const shortMonth = formatMonthLabel(currentMonthKey, true);
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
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

    heroBalance.textContent = MoneyService.formatDisplay(summary.availableTotalNio, state.displayCurrency, rate);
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

    byId('hero-total-income').textContent = MoneyService.formatDisplay(summary.totalIncomeNio, state.displayCurrency, rate, true);
    byId('hero-total-outflow').textContent = MoneyService.formatDisplay(summary.totalOutflowNio, state.displayCurrency, rate, true);

    byId('summary-daily').textContent = MoneyService.formatDisplay(summary.totalDailyExpensesNio, state.displayCurrency, rate, true);
    byId('summary-goals').textContent = MoneyService.formatDisplay(summary.totalGoalContributionsNio, state.displayCurrency, rate, true);

    byId('summary-daily-pct').textContent = `${summary.dailyPct}%`;
    byId('summary-goals-pct').textContent = `${summary.goalsPct}%`;

    byId('bar-daily').style.width = `${summary.barDailyWidth}%`;
    byId('bar-goals').style.width = `${summary.barGoalsWidth}%`;

    const activeBalances = AccountService.calculateAccountBalances(state).filter((b) => !b.account.isArchived);
    const accountsPreviewEl = document.getElementById('home-accounts-preview');
    if (accountsPreviewEl) {
      accountsPreviewEl.innerHTML = renderHomeAccountsPreviewHtml(activeBalances);
    }

    const recentActivityEl = document.getElementById('home-recent-activity');
    if (recentActivityEl) {
      const activityRows: HomeRecentActivityRowVm[] = AnalyticsService.getRecentMonthlyActivity(
        state,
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
