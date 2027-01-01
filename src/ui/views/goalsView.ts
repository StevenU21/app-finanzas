import Decimal from 'decimal.js';
import { BudgetSummaryService } from '../../domain/budgetSummaryService';
import type { BudgetSummary } from '../../domain/dtos';
import { ModalId, TabId } from '../../domain/enums';
import { GoalService } from '../../domain/goalService';
import { MoneyService } from '../../domain/money';
import { byId, escapeHtml } from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

export interface GoalCardVm {
  readonly id: string;
  readonly name: string;
  readonly isDone: boolean;
  readonly canContribute: boolean;
  readonly progressPct: number;
  readonly savedDisplay: string;
  readonly targetDisplay: string;
  readonly remainingDisplay: string;
  readonly monthlyInputVal: string;
  readonly monthlyDisplay?: string;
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
        <p class="text-xs mt-1">Toca "+ Nueva Meta" para calcular en cuánto tiempo comprarás lo que deseas.</p>
      </div>
    `;
  }

  return rows
    .map((goal) => {
      const monthlyLabel = goal.monthlyDisplay ?? `${goal.symbol} ${goal.monthlyInputVal || '0'}`;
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
              aria-label="Eliminar meta"
              class="w-11 h-11 -mt-1.5 -mr-1.5 flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 rounded-xl shrink-0 transition-colors cursor-pointer">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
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
                            aria-label="Editar cuota mensual de ${escapeHtml(goal.name)}"
                            class="w-full h-11 pl-7 pr-2 bg-white dark:bg-slate-800 border-2 border-emerald-500 rounded-xl text-base sm:text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums outline-none">
                        </div>
                        <button type="button" data-action="finish-edit-goal-monthly" data-id="${escapeHtml(goal.id)}"
                          aria-label="Guardar cuota"
                          class="w-11 h-11 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors cursor-pointer">
                          <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                        </button>
                      </div>
                    `
                    : `
                      <button type="button" data-action="start-edit-goal-monthly" data-id="${escapeHtml(goal.id)}"
                        aria-label="Editar cuota mensual de ${escapeHtml(goal.name)}"
                        class="min-h-10 px-2.5 -ml-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums inline-flex items-center gap-1.5 transition-colors cursor-pointer">
                        <span>Cuota: ${escapeHtml(monthlyLabel)}/mes</span>
                      </button>
                    `
              }
            </div>

            ${
              !goal.isDone
                ? `<button type="button" id="btn-goal-abonar-${escapeHtml(goal.id)}" data-action="add-goal-month" data-id="${escapeHtml(goal.id)}"
                    ${goal.canContribute ? '' : 'disabled'}
                    title="${goal.canContribute ? 'Abonar cuota mensual' : 'Define una cuota mensual mayor a 0'}"
                    class="min-h-11 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl shadow-xs shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer">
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

export class GoalsView implements AppView {
  readonly tabId = TabId.METAS;
  private editingGoalId: string | null = null;

  bindEvents(ctx: AppViewContext): void {
    ['goal-target', 'goal-monthly', 'goal-saved'].forEach((fieldId) => {
      byId<HTMLInputElement>(fieldId).addEventListener('input', () => {
        this.updateModalPreview(ctx);
      });
    });

    byId<HTMLFormElement>('goal-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('goal-name');
      const targetInput = byId<HTMLInputElement>('goal-target');
      const monthlyInput = byId<HTMLInputElement>('goal-monthly');
      const savedInput = byId<HTMLInputElement>('goal-saved');

      const result = GoalService.addGoal(ctx.getState(), {
        name: nameInput.value,
        targetDisplay: targetInput.value,
        monthlyDisplay: monthlyInput.value,
        savedDisplay: savedInput.value,
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const createdName = nameInput.value.trim();
      nameInput.value = '';
      targetInput.value = '';
      monthlyInput.value = '';
      savedInput.value = '';
      byId('goal-preview').classList.add('hidden');

      ctx.closeModal(ModalId.ADD_GOAL);
      ctx.commitState(result.value);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.switchTab(TabId.METAS);
      ctx.renderActiveView();
      ctx.showToast(`Meta "${createdName}" creada`);
    });
  }

  render(ctx: AppViewContext, summary: BudgetSummary): void {
    const state = ctx.getState();
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const symbol = MoneyService.getCurrencySymbol(state.displayCurrency);

    byId('tab-goals-total').textContent = MoneyService.formatDisplay(
      summary.totalGoalContributionsNio,
      state.displayCurrency,
      rate,
    );
    byId('tab-goals-planned').textContent = `Cuota planeada: ${MoneyService.formatDisplay(
      summary.plannedGoalsMonthlyNio,
      state.displayCurrency,
      rate,
    )} · Solo se descuenta al abonar`;

    const rows: GoalCardVm[] = state.goals.map((goal) => {
      const savedDec = MoneyService.parseDecimal(goal.savedNio);
      const targetDec = MoneyService.parseDecimal(goal.targetNio);
      const progressPct = targetDec.greaterThan(0)
        ? Math.min(100, Math.round(savedDec.div(targetDec).times(100).toNumber()))
        : 0;
      const calc = GoalService.calculateGoalTime(goal.targetNio, goal.monthlyNio, goal.savedNio);
      const remainingNio = Decimal.max(0, targetDec.minus(savedDec));
      return {
        id: goal.id,
        name: goal.name,
        isDone: calc.completed,
        canContribute: MoneyService.parseDecimal(goal.monthlyNio).greaterThan(0),
        progressPct,
        savedDisplay: MoneyService.formatDisplay(goal.savedNio, state.displayCurrency, rate),
        targetDisplay: MoneyService.formatDisplay(goal.targetNio, state.displayCurrency, rate),
        remainingDisplay: MoneyService.formatDisplay(remainingNio, state.displayCurrency, rate),
        monthlyInputVal: MoneyService.formatInputValue(goal.monthlyNio, state.displayCurrency, rate),
        monthlyDisplay: MoneyService.formatDisplay(goal.monthlyNio, state.displayCurrency, rate),
        isEditingMonthly: this.editingGoalId === goal.id,
        symbol,
        timeLabel: calc.label,
        dateLabel: calc.dateLabel,
      };
    });

    byId('goals-list').innerHTML = renderGoalsListHtml(rows);
  }

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'start-edit-goal-monthly': {
        const id = el.dataset.id;
        if (id) {
          this.editingGoalId = id;
          this.render(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
          renderIcons();
          window.requestAnimationFrame(() => {
            const input = document.querySelector<HTMLInputElement>(
              `input[data-action="update-goal-monthly"][data-id="${id}"]`,
            );
            input?.focus();
            input?.select();
          });
        }
        return true;
      }
      case 'finish-edit-goal-monthly': {
        ctx.flushPendingSave();
        this.editingGoalId = null;
        this.render(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
        renderIcons();
        return true;
      }
      case 'add-goal-month': {
        const id = el.dataset.id;
        if (!id) {
          return true;
        }
        const result = GoalService.addMonthSavingToGoal(ctx.getState(), id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return true;
        }
        const contribution = result.value;
        ctx.commitState(contribution.state);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();

        const rate = MoneyService.parseDecimal(contribution.state.exchangeRateNioPerUsd);
        const formattedAdded = MoneyService.formatDisplay(
          contribution.addedNio,
          contribution.state.displayCurrency,
          rate,
        );
        ctx.showToast(
          contribution.completed
            ? `¡Meta "${contribution.goalName}" completada!`
            : `+${formattedAdded} abonados al mes`,
        );
        return true;
      }
      case 'delete-goal': {
        const id = el.dataset.id;
        if (id) {
          const previousState = ctx.getState();
          this.editingGoalId = null;
          ctx.commitState(GoalService.deleteGoal(previousState, id));
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
          ctx.showUndoToast('Meta eliminada', () => {
            ctx.commitState(previousState);
            ctx.markViewsDirty();
            ctx.refreshShell();
            ctx.renderActiveView();
          });
        }
        return true;
      }
      default:
        return false;
    }
  }

  handleInlineInput(action: string, id: string, value: string, ctx: AppViewContext): boolean {
    if (action !== 'update-goal-monthly') {
      return false;
    }
    const result = GoalService.updateGoalMonthly(ctx.getState(), id, value);
    if (!result.ok) {
      return true;
    }

    const nextState = result.value;
    ctx.commitInlineState(nextState);
    const summary = BudgetSummaryService.calculateSummary(nextState);
    ctx.markViewsDirty([TabId.RESUMEN]);
    ctx.refreshShell(summary);

    const rate = MoneyService.parseDecimal(nextState.exchangeRateNioPerUsd);
    byId('tab-goals-planned').textContent = `Cuota planeada: ${MoneyService.formatDisplay(
      summary.plannedGoalsMonthlyNio,
      nextState.displayCurrency,
      rate,
    )} · Solo se descuenta al abonar`;

    const updated = nextState.goals.find((g) => g.id === id);
    if (updated) {
      const calc = GoalService.calculateGoalTime(updated.targetNio, updated.monthlyNio, updated.savedNio);
      const timeEl = document.getElementById(`time-label-${id}`);
      const dateEl = document.getElementById(`date-label-${id}`);
      const abonarBtn = document.getElementById(`btn-goal-abonar-${id}`) as HTMLButtonElement | null;
      if (timeEl) timeEl.textContent = calc.label;
      if (dateEl) dateEl.textContent = calc.dateLabel;
      if (abonarBtn) {
        const canContribute = MoneyService.parseDecimal(updated.monthlyNio).greaterThan(0);
        abonarBtn.disabled = !canContribute;
        abonarBtn.title = canContribute
          ? 'Abonar cuota mensual'
          : 'Define una cuota mensual mayor a 0';
      }
    }
    return true;
  }

  handleInlineFocusOut(action: string, id: string, _inputEl: HTMLInputElement, ctx: AppViewContext): boolean {
    if (action !== 'update-goal-monthly') {
      return false;
    }
    if (MoneyService.tryParseNonNegative(_inputEl.value) !== null) {
      ctx.flushPendingSave();
    } else {
      ctx.showToast('Se mantuvo la cuota anterior (valor vacío o inválido)', true);
    }
    if (this.editingGoalId === id) {
      this.editingGoalId = null;
      this.render(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
      renderIcons();
    }
    return true;
  }

  resetFilters(): void {
    this.editingGoalId = null;
  }

  private updateModalPreview(ctx: AppViewContext): void {
    const state = ctx.getState();
    const targetRaw = byId<HTMLInputElement>('goal-target').value;
    const monthlyRaw = byId<HTMLInputElement>('goal-monthly').value;
    const savedRaw = byId<HTMLInputElement>('goal-saved').value;
    const previewBox = byId('goal-preview');

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const targetDec = MoneyService.parseDecimal(targetRaw);
    const monthlyDec = MoneyService.parseDecimal(monthlyRaw);
    const savedDec = MoneyService.parseDecimal(savedRaw);

    if (targetDec.greaterThan(0) && monthlyDec.greaterThan(0)) {
      const targetNio = MoneyService.toBaseNio(targetDec, state.displayCurrency, rate);
      const monthlyNio = MoneyService.toBaseNio(monthlyDec, state.displayCurrency, rate);
      const savedNio = MoneyService.toBaseNio(savedDec, state.displayCurrency, rate);

      const calc = GoalService.calculateGoalTime(targetNio, monthlyNio, savedNio);
      previewBox.classList.remove('hidden');
      byId('goal-preview-time').textContent = calc.completed ? calc.label : `${calc.label} (${calc.dateLabel})`;
    } else {
      previewBox.classList.add('hidden');
    }
  }
}
