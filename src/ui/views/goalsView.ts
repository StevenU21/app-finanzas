import Decimal from 'decimal.js';
import { AccountService } from '../../domain/accountService';
import { BudgetSummaryService } from '../../domain/budgetSummaryService';
import {
  formatQuickDateChipLabel,
  fromDateTimeLocalInputValue,
  toDateTimeLocalInputValue,
} from '../../domain/dateUtils';
import type { BudgetSummary } from '../../domain/dtos';
import { CurrencyCode, ModalId, TabId } from '../../domain/enums';
import { GoalService } from '../../domain/goalService';
import { MoneyService } from '../../domain/money';
import { renderAccountChipsHtml } from '../accountPicker';
import { byId, escapeHtml } from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

export interface ContributePresetVm {
  readonly label: string;
  readonly amountInputVal: string;
}

export interface GoalCardVm {
  readonly id: string;
  readonly name: string;
  readonly isDone: boolean;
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

export function renderContributePresetsHtml(presets: readonly ContributePresetVm[]): string {
  return presets
    .map(
      (preset) => `
        <button type="button" data-action="fill-contribute-preset" data-amount="${escapeHtml(preset.amountInputVal)}"
          class="min-h-8 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums transition-colors cursor-pointer">
          ${escapeHtml(preset.label)}
        </button>
      `,
    )
    .join('');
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
    const state = ctx.getState();
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    return `Ref. mensual: ${MoneyService.formatDisplay(
      summary.plannedGoalsMonthlyNio,
      state.displayCurrency,
      rate,
    )} · Solo se descuenta al abonar`;
  }
  return 'Abonos libres · Solo se descuenta al abonar';
}

export class GoalsView implements AppView {
  readonly tabId = TabId.METAS;
  private editingGoalId: string | null = null;
  private selectedContributeAccountId = '';

  bindEvents(ctx: AppViewContext): void {
    ['goal-target', 'goal-monthly', 'goal-saved'].forEach((fieldId) => {
      byId<HTMLInputElement>(fieldId).addEventListener('input', () => {
        this.updateModalPreview(ctx);
      });
    });

    const contributeDateInput = byId<HTMLInputElement>('contribute-goal-occurred-at');
    const syncContributeDateLabel = () => {
      const chipLabel = document.getElementById('contribute-goal-date-chip-label');
      if (chipLabel) {
        chipLabel.textContent = formatQuickDateChipLabel(contributeDateInput.value);
      }
    };
    contributeDateInput.addEventListener('input', syncContributeDateLabel);
    contributeDateInput.addEventListener('change', syncContributeDateLabel);

    byId<HTMLInputElement>('contribute-goal-amount').addEventListener('input', () => {
      this.updateContributePreview(ctx);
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

    byId<HTMLFormElement>('contribute-goal-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const goalId = byId<HTMLInputElement>('contribute-goal-id').value;
      const amountInput = byId<HTMLInputElement>('contribute-goal-amount');
      const noteInput = byId<HTMLInputElement>('contribute-goal-note');
      const occurredAtInput = byId<HTMLInputElement>('contribute-goal-occurred-at');

      const previousState = ctx.getState();
      const result = GoalService.addContributionToGoal(previousState, {
        goalId,
        accountId: this.selectedContributeAccountId,
        amountDisplay: amountInput.value,
        note: noteInput.value,
        occurredAtIso: fromDateTimeLocalInputValue(occurredAtInput.value),
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const contribution = result.value;
      ctx.setPreferredAccountId(this.selectedContributeAccountId);
      ctx.closeModal(ModalId.CONTRIBUTE_GOAL);
      ctx.commitState(contribution.state);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.renderActiveView();

      const formattedDeducted = MoneyService.formatNative(
        contribution.deductedNative,
        contribution.accountCurrency,
      );
      const message = contribution.completed
        ? contribution.wasCapped
          ? `¡Meta "${contribution.goalName}" completada! (ajustado a ${formattedDeducted})`
          : `¡Meta "${contribution.goalName}" completada!`
        : `+${formattedDeducted} abonados desde ${contribution.accountName}`;

      ctx.showUndoToast(message, () => {
        ctx.commitState(previousState);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
      });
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
    byId('tab-goals-planned').textContent = formatPlannedSummaryText(summary, ctx);

    const rows: GoalCardVm[] = state.goals.map((goal) => {
      const savedDec = MoneyService.parseDecimal(goal.savedNio);
      const targetDec = MoneyService.parseDecimal(goal.targetNio);
      const progressPct = targetDec.greaterThan(0)
        ? Math.min(100, Math.round(savedDec.div(targetDec).times(100).toNumber()))
        : 0;
      const calc = GoalService.calculateGoalTime(goal.targetNio, goal.monthlyNio, goal.savedNio);
      const remainingNio = Decimal.max(0, targetDec.minus(savedDec));
      const hasMonthlyPlan = MoneyService.parseDecimal(goal.monthlyNio).greaterThan(0);
      return {
        id: goal.id,
        name: goal.name,
        isDone: calc.completed,
        progressPct,
        savedDisplay: MoneyService.formatDisplay(goal.savedNio, state.displayCurrency, rate),
        targetDisplay: MoneyService.formatDisplay(goal.targetNio, state.displayCurrency, rate),
        remainingDisplay: MoneyService.formatDisplay(remainingNio, state.displayCurrency, rate),
        monthlyInputVal: MoneyService.formatInputValue(goal.monthlyNio, state.displayCurrency, rate),
        monthlyDisplay: MoneyService.formatDisplay(goal.monthlyNio, state.displayCurrency, rate),
        hasMonthlyPlan,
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
      case 'open-contribute-goal': {
        const id = el.dataset.id;
        if (!id) {
          return true;
        }
        const state = ctx.getState();
        const goal = state.goals.find((g) => g.id === id);
        if (!goal) {
          ctx.showToast('No se encontró la meta seleccionada.', true);
          return true;
        }
        const savedDec = MoneyService.toNonNegativeDecimal(goal.savedNio);
        const targetDec = MoneyService.toNonNegativeDecimal(goal.targetNio);
        const remainingDec = Decimal.max(0, targetDec.minus(savedDec));
        if (remainingDec.isZero()) {
          ctx.showToast('Esta meta ya fue completada.', true);
          return true;
        }

        const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
        this.selectedContributeAccountId = ctx.getPreferredAccountId();
        byId<HTMLInputElement>('contribute-goal-id').value = goal.id;
        byId('contribute-goal-title').textContent = `Abonar · ${goal.name}`;
        byId('contribute-goal-subtitle').textContent = `Ahorrado ${MoneyService.formatDisplay(
          goal.savedNio,
          state.displayCurrency,
          rate,
        )} / ${MoneyService.formatDisplay(goal.targetNio, state.displayCurrency, rate)}`;

        const amountInput = byId<HTMLInputElement>('contribute-goal-amount');
        const noteInput = byId<HTMLInputElement>('contribute-goal-note');
        const occurredAtInput = byId<HTMLInputElement>('contribute-goal-occurred-at');
        amountInput.value = '';
        noteInput.value = '';
        occurredAtInput.value = toDateTimeLocalInputValue(new Date());
        document.getElementById('contribute-goal-date-field')?.classList.add('hidden');
        document.getElementById('btn-contribute-goal-date-chip')?.setAttribute('aria-expanded', 'false');
        const chipLabel = document.getElementById('contribute-goal-date-chip-label');
        if (chipLabel) {
          chipLabel.textContent = formatQuickDateChipLabel(occurredAtInput.value);
        }
        byId('contribute-goal-preview').classList.add('hidden');

        this.syncContributeAccountUI(ctx);
        ctx.openModal(ModalId.CONTRIBUTE_GOAL);
        renderIcons();
        return true;
      }
      case 'pick-contribute-account': {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.selectedContributeAccountId = accountId;
          ctx.setPreferredAccountId(accountId);
          this.syncContributeAccountUI(ctx);
          this.updateContributePreview(ctx);
          renderIcons();
        }
        return true;
      }
      case 'fill-contribute-preset': {
        const amount = el.dataset.amount ?? '';
        const amountInput = byId<HTMLInputElement>('contribute-goal-amount');
        if (amount) {
          amountInput.value = amount;
          this.updateContributePreview(ctx);
          amountInput.focus();
        }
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

    byId('tab-goals-planned').textContent = formatPlannedSummaryText(summary, ctx);

    const updated = nextState.goals.find((g) => g.id === id);
    if (updated) {
      const calc = GoalService.calculateGoalTime(updated.targetNio, updated.monthlyNio, updated.savedNio);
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
      this.render(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
      renderIcons();
    }
    return true;
  }

  resetFilters(): void {
    this.editingGoalId = null;
  }

  private syncContributeAccountUI(ctx: AppViewContext): void {
    const state = ctx.getState();
    const goalId = byId<HTMLInputElement>('contribute-goal-id').value;
    const goal = state.goals.find((g) => g.id === goalId);
    const activeBalances = AccountService.calculateAccountBalances(state).filter((b) => !b.account.isArchived);
    const chosen =
      activeBalances.find((b) => b.account.id === this.selectedContributeAccountId) ?? activeBalances[0];
    if (!chosen || !goal) {
      return;
    }
    this.selectedContributeAccountId = chosen.account.id;
    const account = chosen.account;
    const effectiveRate = MoneyService.parseDecimal(chosen.effectiveRate);

    byId('contribute-goal-account-grid').innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.selectedContributeAccountId,
      'pick-contribute-account',
      'emerald',
    );
    byId('contribute-goal-currency-symbol').textContent = MoneyService.getCurrencySymbol(account.currency);
    byId('contribute-goal-account-available').textContent = `Disp: ${MoneyService.formatNative(
      chosen.balanceNative,
      account.currency,
    )}`;

    const savedDec = MoneyService.toNonNegativeDecimal(goal.savedNio);
    const targetDec = MoneyService.toNonNegativeDecimal(goal.targetNio);
    const remainingNio = Decimal.max(0, targetDec.minus(savedDec));
    const remainingInAccount = MoneyService.fromBaseNio(remainingNio, account.currency, effectiveRate);

    byId('contribute-goal-remaining').textContent = `Faltan ${MoneyService.formatNative(
      remainingInAccount,
      account.currency,
    )}`;

    const presets: ContributePresetVm[] = [];
    const monthlyDec = MoneyService.toNonNegativeDecimal(goal.monthlyNio);
    if (monthlyDec.greaterThan(0) && monthlyDec.lessThan(remainingNio)) {
      const monthlyInAccount = MoneyService.fromBaseNio(monthlyDec, account.currency, effectiveRate);
      presets.push({
        label: `Sugerido: ${MoneyService.formatNative(monthlyInAccount, account.currency)}`,
        amountInputVal: MoneyService.formatNativeInputValue(monthlyInAccount),
      });
    }
    presets.push({
      label: `Completar: ${MoneyService.formatNative(remainingInAccount, account.currency)}`,
      amountInputVal: MoneyService.formatNativeInputValue(remainingInAccount),
    });
    byId('contribute-goal-presets').innerHTML = renderContributePresetsHtml(presets);
  }

  private updateContributePreview(ctx: AppViewContext): void {
    const previewBox = byId('contribute-goal-preview');
    const previewText = byId('contribute-goal-preview-text');
    const goalId = byId<HTMLInputElement>('contribute-goal-id').value;
    const rawAmount = byId<HTMLInputElement>('contribute-goal-amount').value;
    const state = ctx.getState();
    const goal = state.goals.find((g) => g.id === goalId);
    const account = AccountService.getAccountById(state, this.selectedContributeAccountId);

    const parsedNative = MoneyService.tryParseNonNegative(rawAmount);
    if (!goal || !account || !parsedNative || parsedNative.lessThanOrEqualTo(0)) {
      previewBox.classList.add('hidden');
      return;
    }

    const displayRate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const effectiveRate = AccountService.getEffectiveRate(account, state);
    const savedDec = MoneyService.toNonNegativeDecimal(goal.savedNio);
    const targetDec = MoneyService.toNonNegativeDecimal(goal.targetNio);
    const remainingNio = Decimal.max(0, targetDec.minus(savedDec));
    const requestedNioDec = MoneyService.parseDecimal(
      MoneyService.toBaseNio(parsedNative, account.currency, effectiveRate),
    );
    const wasCapped = requestedNioDec.greaterThan(remainingNio);
    const addedNio = Decimal.min(remainingNio, requestedNioDec);
    const deductedNative = wasCapped
      ? MoneyService.fromBaseNio(addedNio, account.currency, effectiveRate)
      : parsedNative;
    const nextSavedDec = savedDec.plus(addedNio);
    const nextPct = targetDec.greaterThan(0)
      ? Decimal.min(100, nextSavedDec.div(targetDec).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)).toNumber()
      : 0;

    const nextSavedDisplay = MoneyService.formatDisplay(nextSavedDec, state.displayCurrency, displayRate);
    const targetDisplay = MoneyService.formatDisplay(targetDec, state.displayCurrency, displayRate);
    const rateNote =
      account.currency === CurrencyCode.USD ? ` (tasa ${AccountService.getEffectiveRateString(account, state)})` : '';

    if (wasCapped) {
      const cappedDisplay = MoneyService.formatNative(deductedNative, account.currency);
      previewText.textContent = `Se aplicarán ${cappedDisplay}${rateNote} para completar la meta (${nextSavedDisplay} / ${targetDisplay} · 100%).`;
    } else if (nextSavedDec.greaterThanOrEqualTo(targetDec)) {
      previewText.textContent = `¡Completarás esta meta! (${nextSavedDisplay} / ${targetDisplay} · 100%).`;
    } else {
      previewText.textContent = `Nuevo avance: ${nextSavedDisplay} / ${targetDisplay} (${nextPct}%)${rateNote}.`;
    }
    previewBox.classList.remove('hidden');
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
