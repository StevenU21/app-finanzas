import { AnalyticsService } from '../../domain/analyticsService';
import { formatMonthLabel, formatShortDateTime, toLocalMonthKey } from '../../domain/dateUtils';
import type { BudgetSummary } from '../../domain/dtos';
import { TabId } from '../../domain/enums';
import { GoalService } from '../../domain/goalService';
import { MoneyService } from '../../domain/money';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from '../categoryStyles';
import { byId, escapeHtml } from '../dom';
import type { AppView, AppViewContext } from '../types';

export interface HomeRecentActivityRowVm {
  readonly kind: 'income' | 'expense';
  readonly title: string;
  readonly categoryLabel: string;
  readonly categoryIcon: string;
  readonly badgeClass: string;
  readonly formattedAmount: string;
  readonly formattedDate: string;
}

export interface HomeNextGoalVm {
  readonly name: string;
  readonly label: string;
  readonly dateLabel: string;
  readonly progressPct: number;
  readonly savedDisplay: string;
  readonly targetDisplay: string;
}

export function renderHomeRecentActivityHtml(
  rows: readonly HomeRecentActivityRowVm[],
  monthLabel: string,
): string {
  if (rows.length === 0) {
    return `
      <div class="py-6 text-center space-y-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800/40">
        <i data-lucide="calendar-days" class="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600"></i>
        <div class="space-y-0.5">
          <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin movimientos registrados en ${escapeHtml(monthLabel)}</p>
          <p class="text-xs text-slate-400">Registra un gasto o ingreso para ver tu actividad aquí.</p>
        </div>
        <div class="flex items-center justify-center gap-2 pt-1">
          <button type="button" data-action="open-modal" data-modal="modal-add-daily-expense"
            class="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Gasto</span>
          </button>
          <button type="button" data-action="open-modal" data-modal="modal-add-variable-income"
            class="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold transition-colors cursor-pointer">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Ingreso</span>
          </button>
        </div>
      </div>
    `;
  }

  return `
    <div class="divide-y divide-slate-100 dark:divide-slate-800">
      ${rows
        .map((item) => {
          const isIncome = item.kind === 'income';
          return `
            <div class="py-2.5 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.badgeClass}">
                  <i data-lucide="${item.categoryIcon}" class="w-4 h-4"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.title)}</p>
                  <p class="text-xs text-slate-400 truncate">${escapeHtml(item.categoryLabel)} · ${escapeHtml(item.formattedDate)}</p>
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
    <div class="lg:hidden grid grid-cols-2 gap-2 pt-3 mt-1 border-t border-slate-100 dark:border-slate-800">
      <button type="button" data-action="open-modal" data-modal="modal-add-daily-expense"
        class="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i>
        <span>Gasto</span>
      </button>
      <button type="button" data-action="open-modal" data-modal="modal-add-variable-income"
        class="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold transition-colors cursor-pointer">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i>
        <span>Ingreso</span>
      </button>
    </div>
  `;
}

export function renderHomeNextGoalHtml(vm: HomeNextGoalVm | null): string {
  if (!vm) {
    return `
      <div class="text-center py-2">
        <p class="text-xs text-slate-400">No tienes metas pendientes. ¡Crea una nueva!</p>
      </div>
    `;
  }

  return `
    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(vm.name)}</span>
        <span class="text-xs font-extrabold text-emerald-600 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-lg shrink-0">${escapeHtml(vm.label)}</span>
      </div>
      <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div class="bg-emerald-500 h-full rounded-full" style="width: ${vm.progressPct}%"></div>
      </div>
      <div class="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>${escapeHtml(vm.savedDisplay)} / ${escapeHtml(vm.targetDisplay)}</span>
        <span>Meta: ${escapeHtml(vm.dateLabel)}</span>
      </div>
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

    const recentActivityEl = document.getElementById('home-recent-activity');
    if (recentActivityEl) {
      const activityRows: HomeRecentActivityRowVm[] = AnalyticsService.getRecentMonthlyActivity(
        state,
        currentMonthKey,
        5,
      ).map((item) => {
        const style =
          item.kind === 'income'
            ? INCOME_CATEGORY_STYLES[item.category]
            : EXPENSE_CATEGORY_STYLES[item.category];
        return {
          kind: item.kind,
          title: item.title,
          categoryLabel: item.categoryLabel,
          categoryIcon: style.icon,
          badgeClass: style.badgeClass,
          formattedAmount: MoneyService.formatDisplay(item.amountNio, state.displayCurrency, rate),
          formattedDate: formatShortDateTime(item.occurredAt),
        };
      });
      recentActivityEl.innerHTML = renderHomeRecentActivityHtml(
        activityRows,
        formatMonthLabel(currentMonthKey, false),
      );
    }

    const nextGoal = GoalService.getNextClosestGoal(state, now);
    const nextGoalVm: HomeNextGoalVm | null = nextGoal
      ? (() => {
          const calc = GoalService.calculateGoalTime(nextGoal.targetNio, nextGoal.monthlyNio, nextGoal.savedNio, now);
          const savedDec = MoneyService.parseDecimal(nextGoal.savedNio);
          const targetDec = MoneyService.parseDecimal(nextGoal.targetNio);
          const progressPct = targetDec.greaterThan(0)
            ? Math.min(100, Math.round(savedDec.div(targetDec).times(100).toNumber()))
            : 0;
          return {
            name: nextGoal.name,
            label: calc.label,
            dateLabel: calc.dateLabel,
            progressPct,
            savedDisplay: MoneyService.formatDisplay(nextGoal.savedNio, state.displayCurrency, rate),
            targetDisplay: MoneyService.formatDisplay(nextGoal.targetNio, state.displayCurrency, rate),
          };
        })()
      : null;

    byId('home-next-goal').innerHTML = renderHomeNextGoalHtml(nextGoalVm);
  }
}
