import { GoalService } from '../../domain/goals/goalService';
import { ExchangeRateService } from '../../domain/money/exchangeRate';
import { MoneyService } from '../../domain/money/money';
import {
  formatQuickDateChipLabel,
  fromDateTimeLocalInputValue,
  toDateTimeLocalInputValue,
} from '../../domain/shared/dateUtils';
import { CurrencyCode } from '../../domain/shared/enums';
import { renderAccountChipsHtml } from '../accountPicker';
import { byId, escapeHtml } from '../dom';
import { ModalId } from '../enums';
import { renderIcons } from '../icons';
import { renderFormModalShellHtml, renderQuickDateFieldHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext, ViewActionHandler } from '../types';

export interface ContributePresetVm {
  readonly label: string;
  readonly amountInputVal: string;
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

export class GoalContributeModal implements AppModal {
  readonly modalId = ModalId.CONTRIBUTE_GOAL;
  private selectedAccountId = '';

  renderTemplate(): string {
    return renderFormModalShellHtml({
      id: ModalId.CONTRIBUTE_GOAL,
      ariaLabel: 'Abonar a meta',
      title: 'Abonar a Meta',
      titleId: 'contribute-goal-title',
      subtitle: 'Ahorrado C$ 0 / C$ 0',
      subtitleId: 'contribute-goal-subtitle',
      formId: 'contribute-goal-form',
      hiddenInputHtml: '<input type="hidden" id="contribute-goal-id" value="">',
      submitLabel: 'Guardar Abono',
      bodyHtml: `
        <div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <label for="contribute-goal-amount" class="text-xs font-semibold text-slate-600 dark:text-slate-300">Monto a abonar</label>
            <span id="contribute-goal-remaining" class="text-xs text-slate-400 tabular-nums">Faltan C$ 0</span>
          </div>
          <div class="h-11 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
            <span id="contribute-goal-currency-symbol" class="h-full px-3 flex items-center text-sm font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
            <input type="number" id="contribute-goal-amount" data-autofocus required min="0.01" step="any" inputmode="decimal" autocomplete="off" placeholder="0.00"
              class="w-full h-full px-3 text-lg font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums placeholder:text-slate-300 dark:placeholder:text-slate-600">
          </div>
        </div>
        <div>
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">Desde cuenta</span>
            <span id="contribute-goal-account-available" class="text-xs text-slate-400 tabular-nums">Disp: C$ 0</span>
          </div>
          <div id="contribute-goal-account-grid" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div id="contribute-goal-presets" class="flex flex-wrap gap-1.5"></div>
        <div class="space-y-2">
          <input type="text" id="contribute-goal-note" placeholder="Nota opcional"
            class="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 outline-none transition-colors">
          ${renderQuickDateFieldHtml('contribute-goal', 'emerald')}
        </div>
        <div id="contribute-goal-preview" class="hidden bg-emerald-50 dark:bg-emerald-950/60 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 text-xs font-medium text-emerald-800 dark:text-emerald-300 tabular-nums">
          <span id="contribute-goal-preview-text"></span>
        </div>
      `,
    });
  }

  bindEvents(ctx: AppViewContext): void {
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
      this.updatePreview(ctx);
    });

    byId<HTMLFormElement>('contribute-goal-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const goalId = byId<HTMLInputElement>('contribute-goal-id').value;
      const amountInput = byId<HTMLInputElement>('contribute-goal-amount');
      const noteInput = byId<HTMLInputElement>('contribute-goal-note');
      const occurredAtInput = byId<HTMLInputElement>('contribute-goal-occurred-at');

      const result = GoalService.addContributionToGoal(
        ctx.getLedger(),
        {
          goalId,
          accountId: this.selectedAccountId,
          amountDisplay: amountInput.value,
          note: noteInput.value,
          occurredAtIso: fromDateTimeLocalInputValue(occurredAtInput.value),
        },
        ctx.getPreferences().exchangeRateNioPerUsd,
      );

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const contribution = result.value;
      ctx.setPreferredAccountId(this.selectedAccountId);
      ctx.closeModal(ModalId.CONTRIBUTE_GOAL);
      ctx.dispatchLedger(contribution.ledger);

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
        const undone = GoalService.removeContributionFromGoal(
          ctx.getLedger(),
          contribution.goalId,
          contribution.contributionId,
          ctx.getPreferences().exchangeRateNioPerUsd,
        );
        if (!undone.ok) {
          ctx.showToast(undone.error, true);
          return;
        }
        ctx.dispatchLedger(undone.value);
      });
    });
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'open-contribute-goal': (el, ctx) => {
        const id = el.dataset.id;
        if (id) {
          this.openForGoal(id, ctx);
        }
      },
      'pick-contribute-account': (el, ctx) => {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.selectedAccountId = accountId;
          ctx.setPreferredAccountId(accountId);
          this.syncAccountUI(ctx);
          this.updatePreview(ctx);
        }
      },
      'fill-contribute-preset': (el, ctx) => {
        const amount = el.dataset.amount ?? '';
        const amountInput = byId<HTMLInputElement>('contribute-goal-amount');
        if (amount) {
          amountInput.value = amount;
          this.updatePreview(ctx);
          amountInput.focus();
        }
      },
    };
  }

  private openForGoal(goalId: string, ctx: AppViewContext): void {
    const ledger = ctx.getLedger();
    const prefs = ctx.getPreferences();
    const goal = ledger.goals.find((g) => g.id === goalId);
    if (!goal) {
      ctx.showToast('No se encontró la meta seleccionada.', true);
      return;
    }
    const totals = GoalService.getGoalNativeTotals(goal);
    if (totals.completed) {
      ctx.showToast('Esta meta ya fue completada.', true);
      return;
    }

    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    const savedDisplay = GoalService.toDisplayCurrency(totals.savedNative, goal.currency, prefs.displayCurrency, rate);
    const targetDisplay = GoalService.toDisplayCurrency(totals.targetNative, goal.currency, prefs.displayCurrency, rate);

    this.selectedAccountId = ctx.getPreferredAccountId();
    byId<HTMLInputElement>('contribute-goal-id').value = goal.id;
    byId('contribute-goal-title').textContent = `Abonar · ${goal.name}`;
    byId('contribute-goal-subtitle').textContent = `Ahorrado ${MoneyService.formatNative(
      savedDisplay,
      prefs.displayCurrency,
    )} / ${MoneyService.formatNative(targetDisplay, prefs.displayCurrency)}`;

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

    this.syncAccountUI(ctx);
    ctx.openModal(ModalId.CONTRIBUTE_GOAL);
  }

  private syncAccountUI(ctx: AppViewContext): void {
    const ledger = ctx.getLedger();
    const goalId = byId<HTMLInputElement>('contribute-goal-id').value;
    const goal = ledger.goals.find((g) => g.id === goalId);
    const activeBalances = ctx.getActiveAccountBalances();
    const chosen =
      activeBalances.find((b) => b.account.id === this.selectedAccountId) ?? activeBalances[0];
    if (!chosen || !goal) {
      return;
    }
    this.selectedAccountId = chosen.account.id;
    const account = chosen.account;
    const effectiveRate = MoneyService.parseDecimal(chosen.effectiveRate);

    const gridEl = byId('contribute-goal-account-grid');
    gridEl.innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.selectedAccountId,
      'pick-contribute-account',
      'emerald',
    );
    renderIcons(gridEl);

    byId('contribute-goal-currency-symbol').textContent = MoneyService.getCurrencySymbol(account.currency);
    byId('contribute-goal-account-available').textContent = `Disp: ${MoneyService.formatNative(
      chosen.balanceNative,
      account.currency,
    )}`;

    const totals = GoalService.getGoalNativeTotals(goal);
    const remainingInAccount = ExchangeRateService.convertAmount(
      totals.remainingNative,
      goal.currency,
      account.currency,
      effectiveRate,
    );

    byId('contribute-goal-remaining').textContent = `Faltan ${MoneyService.formatNative(
      remainingInAccount,
      account.currency,
    )}`;

    const presets: ContributePresetVm[] = [];
    if (totals.monthlyNative.greaterThan(0) && totals.monthlyNative.lessThan(totals.remainingNative)) {
      const monthlyInAccount = ExchangeRateService.convertAmount(
        totals.monthlyNative,
        goal.currency,
        account.currency,
        effectiveRate,
      );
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

  private updatePreview(ctx: AppViewContext): void {
    const previewBox = byId('contribute-goal-preview');
    const previewText = byId('contribute-goal-preview-text');
    const goalId = byId<HTMLInputElement>('contribute-goal-id').value;
    const rawAmount = byId<HTMLInputElement>('contribute-goal-amount').value;
    const prefs = ctx.getPreferences();

    const previewRes = GoalService.previewContribution(
      ctx.getLedger(),
      goalId,
      this.selectedAccountId,
      rawAmount,
      prefs.exchangeRateNioPerUsd,
    );
    if (!previewRes.ok) {
      previewBox.classList.add('hidden');
      return;
    }

    const p = previewRes.value;
    const displayRate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    const nextSavedDisplay = MoneyService.formatNative(
      GoalService.toDisplayCurrency(p.nextSavedNative, p.goal.currency, prefs.displayCurrency, displayRate),
      prefs.displayCurrency,
    );
    const targetDisplay = MoneyService.formatNative(
      GoalService.toDisplayCurrency(p.targetNative, p.goal.currency, prefs.displayCurrency, displayRate),
      prefs.displayCurrency,
    );
    const rateNote =
      p.account.currency === CurrencyCode.USD || p.account.currency !== p.goal.currency
        ? ` (tasa ${p.effectiveRateStr})`
        : '';

    if (p.wasCapped) {
      const cappedDisplay = MoneyService.formatNative(p.deductedNative, p.account.currency);
      previewText.textContent = `Se aplicarán ${cappedDisplay}${rateNote} para completar la meta (${nextSavedDisplay} / ${targetDisplay} · 100%).`;
    } else if (p.completed) {
      previewText.textContent = `¡Completarás esta meta! (${nextSavedDisplay} / ${targetDisplay} · 100%).`;
    } else {
      previewText.textContent = `Nuevo avance: ${nextSavedDisplay} / ${targetDisplay} (${p.nextPct}%)${rateNote}.`;
    }
    previewBox.classList.remove('hidden');
  }
}
