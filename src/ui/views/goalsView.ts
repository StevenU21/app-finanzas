import type { BudgetSummary } from '../../domain/analytics/readModels';
import { GoalService } from '../../domain/goals/goalService';
import { MoneyService } from '../../domain/money/money';
import { byId, escapeHtml } from '../dom';
import { ModalId, TabId } from '../enums';
import { renderIcons } from '../icons';
import { formatGoalTimeline } from '../presenters/goalPresenter';
import type { AppView, AppViewContext, ViewActionHandler } from '../types';

export {
  renderContributePresetsHtml,
  type ContributePresetVm,
} from '../modals/goalContributeModal';

export interface GoalCardVm {
  readonly id: string;
  readonly name: string;
  readonly isDone: boolean;
  readonly hasContributions?: boolean;
  readonly progressPct: number;
  readonly savedDisplay: string;
  readonly targetDisplay: string;
  readonly remainingDisplay: string;
  readonly monthlyInputVal: string;
  readonly monthlyDisplay?: string;
  readonly hasMonthlyPlan?: boolean;
  readonly isEditingMonthly?: boolean;
  readonly symbol: string;
  readonly timeLabel: string;
  readonly dateLabel: string;
}

export function renderGoalsListHtml(rows: readonly GoalCardVm[]): string {
  if (rows.length === 0) {
    return `
      <div class="lg:col-span-2 bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="target" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">No tienes metas aún</p>
        <p class="text-xs mt-1">Toca "+ Nueva Meta" para empezar a ahorrar a tu ritmo.</p>
      </div>
    `;
  }

  return rows
    .map((goal) => {
      const monthlyLabel = goal.monthlyDisplay ?? `${goal.symbol} ${goal.monthlyInputVal || '0'}`;
      const hasPlan = goal.hasMonthlyPlan ?? MoneyService.parseDecimal(goal.monthlyInputVal).greaterThan(0);
      const removeIcon = goal.hasContributions ? 'archive' : 'trash-2';
      const removeLabel = goal.hasContributions ? 'Archivar meta' : 'Eliminar meta';
      return `
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border ${goal.isDone ? 'border-emerald-300 dark:border-emerald-800/70' : 'border-slate-200/80 dark:border-slate-800'} shadow-xs space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h3 class="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">${escapeHtml(goal.name)}</h3>
                ${goal.isDone ? '<span class="px-2 py-0.5 text-xs font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 rounded-full shrink-0">Lograda</span>' : ''}
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Ahorrado: <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(goal.savedDisplay)}</strong> / ${escapeHtml(goal.targetDisplay)}
              </p>
            </div>
            <button type="button" data-action="delete-goal" data-id="${escapeHtml(goal.id)}"
              aria-label="${removeLabel}" title="${removeLabel}"
              class="w-11 h-11 -mt-1.5 -mr-1.5 flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 rounded-xl shrink-0 transition-colors cursor-pointer">
              <i data-lucide="${removeIcon}" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="space-y-1.5">
            <div class="flex justify-between text-xs font-semibold tabular-nums">
              <span class="text-emerald-700 dark:text-emerald-400">${goal.progressPct}%</span>
              <span class="text-slate-400">Faltan ${escapeHtml(goal.remainingDisplay)}</span>
            </div>
            <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div class="bg-emerald-600 dark:bg-emerald-500 h-full rounded-full transition-all duration-300" style="width: ${goal.progressPct}%"></div>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="text-xs text-slate-500 dark:text-slate-400 truncate">
                <span id="time-label-${escapeHtml(goal.id)}" class="font-bold text-slate-800 dark:text-slate-100">${escapeHtml(goal.timeLabel)}</span>
                <span class="mx-1 text-slate-300 dark:text-slate-600">·</span>
                <span id="date-label-${escapeHtml(goal.id)}">${escapeHtml(goal.dateLabel)}</span>
              </div>
              ${
                goal.isDone
                  ? ''
                  : goal.isEditingMonthly
                    ? `
                      <div class="flex items-center gap-1.5 pt-0.5">
                        <div class="relative w-32">
                          <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-bold text-slate-400">${goal.symbol}</span>
                          <input type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(goal.monthlyInputVal)}"
                            data-action="update-goal-monthly" data-id="${escapeHtml(goal.id)}"
                            aria-label="Editar referencia mensual de ${escapeHtml(goal.name)}"
                            class="w-full h-11 pl-7 pr-2 bg-white dark:bg-slate-800 border-2 border-emerald-500 rounded-xl text-base sm:text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums outline-none">
                        </div>
                        <button type="button" data-action="finish-edit-goal-monthly" data-id="${escapeHtml(goal.id)}"
                          aria-label="Guardar referencia mensual"
                          class="w-11 h-11 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors cursor-pointer">
                          <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                        </button>
                      </div>
                    `
                    : `
                      <button type="button" data-action="start-edit-goal-monthly" data-id="${escapeHtml(goal.id)}"
                        aria-label="Editar referencia mensual de ${escapeHtml(goal.name)}"
                        class="min-h-9 px-2.5 -ml-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums inline-flex items-center gap-1.5 transition-colors cursor-pointer">
                        <span>${hasPlan ? `Ref.: ${escapeHtml(monthlyLabel)}/mes` : 'Definir meta mensual'}</span>
                      </button>
                    `
              }
            </div>

            ${
              !goal.isDone
                ? `<button type="button" id="btn-goal-abonar-${escapeHtml(goal.id)}" data-action="open-contribute-goal" data-id="${escapeHtml(goal.id)}"
                    title="Registrar abono"
                    class="min-h-11 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="plus" class="w-4 h-4"></i>
                    <span>Abonar</span>
                  </button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function formatPlannedSummaryText(summary: BudgetSummary, ctx: AppViewContext): string {
  const plannedDec = MoneyService.parseDecimal(summary.plannedGoalsMonthlyNio);
  if (plannedDec.greaterThan(0)) {
    const prefs = ctx.getPreferences();
    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    return `Ref. mensual: ${MoneyService.formatDisplay(
      summary.plannedGoalsMonthlyNio,
      prefs.displayCurrency,
      rate,
    )} · Solo se descuenta al abonar`;
  }
  return 'Abonos libres · Solo se descuenta al abonar';
}

export class GoalsView implements AppView {
  readonly tabId = TabId.METAS;
  private editingGoalId: string | null = null;

  renderTemplate(): string {
    return `
      <section id="view-${TabId.METAS}" class="hidden p-4 lg:p-8 space-y-4 lg:space-y-5">
        <div class="flex items-center justify-between bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs gap-2">
          <div class="min-w-0">
            <span class="text-xs font-medium text-slate-500 dark:text-slate-400 block">Abonado a Metas (Este Mes)</span>
            <div id="tab-goals-total" class="text-xl lg:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">C$ 0</div>
            <span id="tab-goals-planned" class="text-xs text-slate-400 block">Abonos libres · Solo se descuenta al abonar</span>
          </div>
          <button type="button" data-action="open-modal" data-modal="${ModalId.ADD_GOAL}"
            class="min-h-11 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Nueva Meta</span>
          </button>
        </div>
        <div id="goals-list" class="grid grid-cols-1 lg:grid-cols-2 gap-3 lg:gap-4"></div>
        <div id="goals-archived-section" class="hidden bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
          <div class="space-y-0.5">
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <i data-lucide="archive" class="w-4 h-4 text-slate-500"></i>
              <span>Metas archivadas</span>
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Sus abonos se conservan intactos en tus cuentas e historial.</p>
          </div>
          <div id="goals-archived-list"></div>
        </div>
      </section>
    `;
  }

  render(ctx: AppViewContext): void {
    const ledger = ctx.getLedger();
    const prefs = ctx.getPreferences();
    const summary = ctx.getSummary();
    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    const symbol = MoneyService.getCurrencySymbol(prefs.displayCurrency);

    byId('tab-goals-total').textContent = MoneyService.formatDisplay(
      summary.totalGoalContributionsNio,
      prefs.displayCurrency,
      rate,
    );
    byId('tab-goals-planned').textContent = formatPlannedSummaryText(summary, ctx);

    const activeGoals = GoalService.getActiveGoals(ledger);
    const rows: GoalCardVm[] = activeGoals.map((goal) => {
      const totals = GoalService.getGoalNativeTotals(goal);
      const calc = formatGoalTimeline(
        GoalService.calculateGoalTime(
          totals.targetNative.toFixed(4),
          totals.monthlyNative.toFixed(4),
          totals.savedNative.toFixed(4),
        ),
      );
      const savedDisplayVal = GoalService.toDisplayCurrency(
        totals.savedNative,
        goal.currency,
        prefs.displayCurrency,
        rate,
      );
      const targetDisplayVal = GoalService.toDisplayCurrency(
        totals.targetNative,
        goal.currency,
        prefs.displayCurrency,
        rate,
      );
      const remainingDisplayVal = GoalService.toDisplayCurrency(
        totals.remainingNative,
        goal.currency,
        prefs.displayCurrency,
        rate,
      );
      const monthlyDisplayVal = GoalService.toDisplayCurrency(
        totals.monthlyNative,
        goal.currency,
        prefs.displayCurrency,
        rate,
      );

      return {
        id: goal.id,
        name: goal.name,
        isDone: totals.completed,
        hasContributions: goal.contributions.length > 0,
        progressPct: totals.progressPct,
        savedDisplay: MoneyService.formatNative(savedDisplayVal, prefs.displayCurrency),
        targetDisplay: MoneyService.formatNative(targetDisplayVal, prefs.displayCurrency),
        remainingDisplay: MoneyService.formatNative(remainingDisplayVal, prefs.displayCurrency),
        monthlyInputVal: MoneyService.formatNativeInputValue(monthlyDisplayVal),
        monthlyDisplay: MoneyService.formatNative(monthlyDisplayVal, prefs.displayCurrency),
        hasMonthlyPlan: totals.monthlyNative.greaterThan(0),
        isEditingMonthly: this.editingGoalId === goal.id,
        symbol,
        timeLabel: calc.label,
        dateLabel: calc.dateLabel,
      };
    });

    byId('goals-list').innerHTML = renderGoalsListHtml(rows);

    const archivedSection = document.getElementById('goals-archived-section');
    const archivedList = document.getElementById('goals-archived-list');
    if (archivedSection && archivedList) {
      const archived = GoalService.getArchivedGoals(ledger);
      archivedSection.classList.toggle('hidden', archived.length === 0);
      archivedList.innerHTML = archived
        .map((goal) => {
          const totals = GoalService.getGoalNativeTotals(goal);
          const savedLabel = MoneyService.formatNative(totals.savedNative, goal.currency);
          const targetLabel = MoneyService.formatNative(totals.targetNative, goal.currency);
          return `
            <div class="flex items-center justify-between gap-2 py-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(goal.name)}</span>
                  ${totals.completed ? '<span class="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 rounded-full shrink-0">Lograda</span>' : ''}
                </div>
                <span class="block text-xs text-slate-400 tabular-nums">${escapeHtml(savedLabel)} / ${escapeHtml(targetLabel)} · ${goal.contributions.length} abonos</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${
                  !totals.completed
                    ? `<button type="button" data-action="refund-goal" data-id="${escapeHtml(goal.id)}"
                        class="min-h-9 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer">
                        Reembolsar
                      </button>`
                    : ''
                }
                <button type="button" data-action="unarchive-goal" data-id="${escapeHtml(goal.id)}"
                  class="min-h-9 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer">
                  Reactivar
                </button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'start-edit-goal-monthly': (el, ctx) => {
        const id = el.dataset.id;
        if (id) {
          this.editingGoalId = id;
          this.render(ctx);
          renderIcons(byId('goals-list'));
          window.requestAnimationFrame(() => {
            const input = document.querySelector<HTMLInputElement>(
              `input[data-action="update-goal-monthly"][data-id="${id}"]`,
            );
            input?.focus();
            input?.select();
          });
        }
      },
      'finish-edit-goal-monthly': (_el, ctx) => {
        ctx.flushPendingSave();
        this.editingGoalId = null;
        this.render(ctx);
        renderIcons(byId('goals-list'));
      },
      'delete-goal': (el, ctx) => {
        const id = el.dataset.id;
        if (!id) {
          return;
        }
        const result = GoalService.archiveOrDeleteGoal(ctx.getLedger(), id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        const { ledger: nextLedger, deleted, goal } = result.value;
        this.editingGoalId = null;
        ctx.dispatchLedger(nextLedger);
        const toastMsg = deleted
          ? 'Meta eliminada'
          : `Meta "${goal.name}" archivada (abonos conservados en historial)`;
        ctx.showUndoToast(toastMsg, () => {
          const undone = deleted
            ? GoalService.restoreGoal(ctx.getLedger(), goal)
            : GoalService.unarchiveGoal(ctx.getLedger(), goal.id);
          if (!undone.ok) {
            ctx.showToast(undone.error, true);
            return;
          }
          ctx.dispatchLedger(undone.value);
        });
      },
      'unarchive-goal': (el, ctx) => {
        const id = el.dataset.id;
        if (!id) {
          return;
        }
        const result = GoalService.unarchiveGoal(ctx.getLedger(), id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        ctx.dispatchLedger(result.value);
        ctx.showToast('Meta reactivada');
      },
      'refund-goal': (el, ctx) => {
        const id = el.dataset.id;
        if (!id) {
          return;
        }
        const ledger = ctx.getLedger();
        const target = ledger.goals.find((g) => g.id === id);
        if (!target) {
          return;
        }
        const result = GoalService.refundAndDeleteGoal(ledger, id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        ctx.dispatchLedger(result.value);
        ctx.showUndoToast(`Meta "${target.name}" cancelada y abonos reembolsados`, () => {
          const restored = GoalService.restoreGoal(ctx.getLedger(), target);
          if (!restored.ok) {
            ctx.showToast(restored.error, true);
            return;
          }
          ctx.dispatchLedger(restored.value);
        });
      },
    };
  }

  handleInlineInput(action: string, id: string, value: string, ctx: AppViewContext): boolean {
    if (action !== 'update-goal-monthly') {
      return false;
    }
    const prefs = ctx.getPreferences();
    const result = GoalService.updateGoalMonthly(
      ctx.getLedger(),
      id,
      value,
      prefs.displayCurrency,
      prefs.exchangeRateNioPerUsd,
    );
    if (!result.ok) {
      return true;
    }

    const nextLedger = result.value;
    ctx.dispatchLedger(nextLedger, {
      inline: true,
      dirtyTabs: [TabId.RESUMEN],
      refreshShell: true,
      render: false,
    });

    byId('tab-goals-planned').textContent = formatPlannedSummaryText(ctx.getSummary(), ctx);

    const updated = nextLedger.goals.find((g) => g.id === id);
    if (updated) {
      const totals = GoalService.getGoalNativeTotals(updated);
      const calc = formatGoalTimeline(
        GoalService.calculateGoalTime(
          totals.targetNative.toFixed(4),
          totals.monthlyNative.toFixed(4),
          totals.savedNative.toFixed(4),
        ),
      );
      const timeEl = document.getElementById(`time-label-${id}`);
      const dateEl = document.getElementById(`date-label-${id}`);
      if (timeEl) timeEl.textContent = calc.label;
      if (dateEl) dateEl.textContent = calc.dateLabel;
    }
    return true;
  }

  handleInlineFocusOut(action: string, id: string, inputEl: HTMLInputElement, ctx: AppViewContext): boolean {
    if (action !== 'update-goal-monthly') {
      return false;
    }
    if (MoneyService.tryParseNonNegative(inputEl.value) !== null) {
      ctx.flushPendingSave();
    } else {
      ctx.showToast('Se mantuvo la referencia anterior (valor vacío o inválido)', true);
    }
    if (this.editingGoalId === id) {
      this.editingGoalId = null;
      this.render(ctx);
      renderIcons(byId('goals-list'));
    }
    return true;
  }

  resetFilters(): void {
    this.editingGoalId = null;
  }
}
