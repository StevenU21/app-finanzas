import { AccountService } from '../../domain/accountService';
import { AnalyticsService } from '../../domain/analyticsService';
import {
  formatMonthLabel,
  formatQuickDateChipLabel,
  formatShortDateTime,
  fromDateTimeLocalInputValue,
  toDateTimeLocalInputValue,
  toLocalMonthKey,
} from '../../domain/dateUtils';
import type { BudgetSummary } from '../../domain/dtos';
import { AccountType, CurrencyCode, ModalId, TabId } from '../../domain/enums';
import { GoalService } from '../../domain/goalService';
import { MoneyService } from '../../domain/money';
import {
  renderAccountChipsHtml,
  renderAccountsStripHtml,
  renderAccountTypeChipsHtml,
} from '../accountPicker';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from '../categoryStyles';
import { byId, escapeHtml, setActiveAttr } from '../dom';
import { renderIcons } from '../icons';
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
      readonly id: string;
      readonly title: string;
      readonly subtitle: string;
      readonly formattedAmount: string;
      readonly formattedDate: string;
    };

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
          if (item.kind === 'transfer') {
            return `
              <div class="py-2.5 flex items-center justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0 flex-1">
                  <div class="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <i data-lucide="arrow-left-right" class="w-4 h-4"></i>
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.title)}</p>
                    <p class="text-xs text-slate-400 truncate">${escapeHtml(item.subtitle)} · ${escapeHtml(item.formattedDate)}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 tabular-nums">${escapeHtml(item.formattedAmount)}</span>
                  <button type="button" data-action="delete-transfer" data-id="${escapeHtml(item.id)}"
                    aria-label="Eliminar traslado"
                    class="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition-colors cursor-pointer">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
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
  private editingAccountId: string | null = null;
  private selectedAccountType: AccountType = AccountType.BANK;
  private selectedAccountCurrency: CurrencyCode = CurrencyCode.NIO;

  private transferFromId = '';
  private transferToId = '';

  bindEvents(ctx: AppViewContext): void {
    const accountForm = byId<HTMLFormElement>('account-form');
    accountForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = byId<HTMLInputElement>('account-name').value;
      const initialBalanceDisplay = byId<HTMLInputElement>('account-initial-balance').value;
      const exchangeRateNioPerUsd = byId<HTMLInputElement>('account-exchange-rate').value;

      const result = this.editingAccountId
        ? AccountService.updateAccount(ctx.getState(), {
            id: this.editingAccountId,
            name,
            type: this.selectedAccountType,
            initialBalanceDisplay,
            exchangeRateNioPerUsd,
          })
        : AccountService.addAccount(ctx.getState(), {
            name,
            type: this.selectedAccountType,
            currency: this.selectedAccountCurrency,
            initialBalanceDisplay,
            exchangeRateNioPerUsd,
          });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const wasEditing = Boolean(this.editingAccountId);
      const savedName = name.trim();
      ctx.closeModal(ModalId.ACCOUNT);
      ctx.commitState(result.value);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.renderActiveView();
      ctx.showToast(wasEditing ? `Cuenta "${savedName}" actualizada` : `Cuenta "${savedName}" creada`);
    });

    const transferDateInput = byId<HTMLInputElement>('transfer-occurred-at');
    const syncTransferDateLabel = () => {
      const chipLabel = document.getElementById('transfer-date-chip-label');
      if (chipLabel) {
        chipLabel.textContent = formatQuickDateChipLabel(transferDateInput.value);
      }
    };
    transferDateInput.addEventListener('input', syncTransferDateLabel);
    transferDateInput.addEventListener('change', syncTransferDateLabel);

    byId<HTMLInputElement>('transfer-amount').addEventListener('input', () => {
      this.syncTransferPreview(ctx);
    });
    byId<HTMLInputElement>('transfer-exchange-rate').addEventListener('input', () => {
      this.syncTransferPreview(ctx);
    });

    byId<HTMLFormElement>('transfer-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const amountInput = byId<HTMLInputElement>('transfer-amount');
      const rateInput = byId<HTMLInputElement>('transfer-exchange-rate');
      const noteInput = byId<HTMLInputElement>('transfer-note');
      const previousState = ctx.getState();

      const result = AccountService.addTransfer(previousState, {
        fromAccountId: this.transferFromId,
        toAccountId: this.transferToId,
        amountDisplay: amountInput.value,
        exchangeRateOverride: rateInput.value,
        note: noteInput.value,
        occurredAtIso: fromDateTimeLocalInputValue(transferDateInput.value),
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const info = result.value;
      ctx.closeModal(ModalId.TRANSFER);
      ctx.commitState(info.state);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.renderActiveView();
      const formatted = MoneyService.formatNative(info.transfer.fromAmountNative, info.fromCurrency);
      ctx.showUndoToast(`Trasladados ${formatted} (${info.fromAccountName} → ${info.toAccountName})`, () => {
        ctx.commitState(previousState);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
      });
    });
  }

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
    const accountsStripEl = document.getElementById('home-accounts-strip');
    if (accountsStripEl) {
      accountsStripEl.innerHTML = renderAccountsStripHtml(activeBalances);
    }
    const transferBtn = document.getElementById('btn-open-transfer');
    if (transferBtn) {
      transferBtn.classList.toggle('hidden', activeBalances.length < 2);
    }

    const recentActivityEl = document.getElementById('home-recent-activity');
    if (recentActivityEl) {
      const activityRows: HomeRecentActivityRowVm[] = AnalyticsService.getRecentMonthlyActivity(
        state,
        currentMonthKey,
        6,
      ).map((item) => {
        if (item.kind === 'transfer') {
          const fromLabel = MoneyService.formatNative(item.fromAmountNative, item.fromCurrency);
          const toLabel = MoneyService.formatNative(item.toAmountNative, item.toCurrency);
          const isCross = item.fromCurrency !== item.toCurrency;
          return {
            kind: 'transfer',
            id: item.id,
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

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'open-add-account':
        this.openAccountModal(null, ctx);
        return true;
      case 'edit-account': {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.openAccountModal(accountId, ctx);
        }
        return true;
      }
      case 'pick-account-type': {
        const type = el.dataset.accountType;
        if (type && Object.values(AccountType).includes(type as AccountType)) {
          this.selectedAccountType = type as AccountType;
          byId('account-type-grid').innerHTML = renderAccountTypeChipsHtml(this.selectedAccountType);
          renderIcons();
        }
        return true;
      }
      case 'pick-account-currency': {
        if (this.editingAccountId) {
          return true;
        }
        const curr = el.dataset.currency;
        if (curr === CurrencyCode.NIO || curr === CurrencyCode.USD) {
          this.selectedAccountCurrency = curr;
          this.syncAccountModalCurrencyUI(ctx);
        }
        return true;
      }
      case 'archive-account': {
        if (!this.editingAccountId) {
          return true;
        }
        const result = AccountService.archiveOrDeleteAccount(ctx.getState(), this.editingAccountId);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return true;
        }
        ctx.closeModal(ModalId.ACCOUNT);
        ctx.commitState(result.value.state);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
        ctx.showToast(
          result.value.deleted
            ? `Cuenta "${result.value.accountName}" eliminada`
            : `Cuenta "${result.value.accountName}" archivada (se conservó su historial)`,
        );
        return true;
      }
      case 'open-transfer-modal':
        this.openTransferModal(ctx);
        return true;
      case 'pick-transfer-from': {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.transferFromId = accountId;
          if (this.transferToId === accountId) {
            const alt = AccountService.getActiveAccounts(ctx.getState()).find((a) => a.id !== accountId);
            if (alt) {
              this.transferToId = alt.id;
            }
          }
          this.syncTransferModalUI(ctx, true);
        }
        return true;
      }
      case 'pick-transfer-to': {
        const accountId = el.dataset.accountId;
        if (accountId && accountId !== this.transferFromId) {
          this.transferToId = accountId;
          this.syncTransferModalUI(ctx, true);
        }
        return true;
      }
      case 'delete-transfer': {
        const id = el.dataset.id;
        if (!id) {
          return true;
        }
        const previousState = ctx.getState();
        const result = AccountService.deleteTransfer(previousState, id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return true;
        }
        ctx.commitState(result.value);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
        ctx.showUndoToast('Traslado eliminado', () => {
          ctx.commitState(previousState);
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
        });
        return true;
      }
      default:
        return false;
    }
  }

  private openAccountModal(accountId: string | null, ctx: AppViewContext): void {
    const state = ctx.getState();
    const existing = accountId ? AccountService.getAccountById(state, accountId) : null;
    this.editingAccountId = existing ? existing.id : null;
    this.selectedAccountType = existing ? existing.type : AccountType.BANK;
    this.selectedAccountCurrency = existing ? existing.currency : CurrencyCode.NIO;

    byId('account-modal-title').textContent = existing ? 'Editar Cuenta' : 'Nueva Cuenta';
    byId<HTMLInputElement>('account-name').value = existing ? existing.name : '';
    byId<HTMLInputElement>('account-initial-balance').value = existing
      ? MoneyService.formatNativeInputValue(existing.initialBalanceNative)
      : '';
    byId<HTMLInputElement>('account-exchange-rate').value = existing?.exchangeRateNioPerUsd ?? '';
    byId('account-type-grid').innerHTML = renderAccountTypeChipsHtml(this.selectedAccountType);

    const currLockHint = byId('account-currency-lock-hint');
    currLockHint.classList.toggle('hidden', !existing);
    byId<HTMLButtonElement>('btn-account-curr-nio').disabled = Boolean(existing);
    byId<HTMLButtonElement>('btn-account-curr-usd').disabled = Boolean(existing);

    const archiveBtn = byId('btn-archive-account');
    archiveBtn.classList.toggle('hidden', !existing);
    if (existing) {
      const balanceEntry = AccountService.calculateAccountBalances(state).find(
        (b) => b.account.id === existing.id,
      );
      archiveBtn.textContent = balanceEntry?.hasTransactions ? 'Archivar cuenta' : 'Eliminar cuenta';
    }

    byId('account-submit-btn').textContent = existing ? 'Guardar cambios' : 'Crear Cuenta';
    this.syncAccountModalCurrencyUI(ctx);
    ctx.openModal(ModalId.ACCOUNT);
    renderIcons();
  }

  private syncAccountModalCurrencyUI(ctx: AppViewContext): void {
    const isNio = this.selectedAccountCurrency === CurrencyCode.NIO;
    setActiveAttr(byId('btn-account-curr-nio'), isNio, 'aria-pressed');
    setActiveAttr(byId('btn-account-curr-usd'), !isNio, 'aria-pressed');
    byId('account-currency-symbol').textContent = MoneyService.getCurrencySymbol(this.selectedAccountCurrency);
    byId<HTMLInputElement>('account-exchange-rate').placeholder = `${ctx.getState().exchangeRateNioPerUsd} (tasa general)`;
  }

  private openTransferModal(ctx: AppViewContext): void {
    const state = ctx.getState();
    const active = AccountService.getActiveAccounts(state);
    if (active.length < 2) {
      ctx.showToast('Crea al menos dos cuentas para hacer traslados.', true);
      return;
    }

    const preferred = ctx.getPreferredAccountId();
    this.transferFromId = active.some((a) => a.id === preferred) ? preferred : active[0]!.id;
    this.transferToId = active.find((a) => a.id !== this.transferFromId)!.id;

    byId<HTMLInputElement>('transfer-amount').value = '';
    byId<HTMLInputElement>('transfer-note').value = '';
    const dateInput = byId<HTMLInputElement>('transfer-occurred-at');
    dateInput.value = toDateTimeLocalInputValue(new Date());
    document.getElementById('transfer-date-field')?.classList.add('hidden');
    document.getElementById('btn-transfer-date-chip')?.setAttribute('aria-expanded', 'false');
    const chipLabel = document.getElementById('transfer-date-chip-label');
    if (chipLabel) {
      chipLabel.textContent = formatQuickDateChipLabel(dateInput.value);
    }

    this.syncTransferModalUI(ctx, true);
    ctx.openModal(ModalId.TRANSFER);
    renderIcons();
  }

  private syncTransferModalUI(ctx: AppViewContext, refreshRate: boolean): void {
    const state = ctx.getState();
    const activeBalances = AccountService.calculateAccountBalances(state).filter((b) => !b.account.isArchived);
    const fromEntry = activeBalances.find((b) => b.account.id === this.transferFromId);
    const toEntry = activeBalances.find((b) => b.account.id === this.transferToId);

    byId('transfer-from-grid').innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.transferFromId,
      'pick-transfer-from',
      'slate',
    );
    byId('transfer-to-grid').innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.transferToId,
      'pick-transfer-to',
      'emerald',
      this.transferFromId,
    );

    if (fromEntry) {
      byId('transfer-currency-symbol').textContent = MoneyService.getCurrencySymbol(fromEntry.account.currency);
      byId('transfer-available').textContent = `Disp: ${MoneyService.formatNative(
        fromEntry.balanceNative,
        fromEntry.account.currency,
      )}`;
    }

    const isCross = Boolean(fromEntry && toEntry && fromEntry.account.currency !== toEntry.account.currency);
    byId('transfer-rate-section').classList.toggle('hidden', !isCross);
    if (isCross && fromEntry && toEntry && refreshRate) {
      byId<HTMLInputElement>('transfer-exchange-rate').value = AccountService.resolveTransferRate(
        fromEntry.account,
        toEntry.account,
        state,
      );
    }

    this.syncTransferPreview(ctx);
    renderIcons();
  }

  private syncTransferPreview(ctx: AppViewContext): void {
    const previewBox = byId('transfer-preview');
    const previewText = byId('transfer-preview-text');
    const state = ctx.getState();
    const fromAcc = AccountService.getAccountById(state, this.transferFromId);
    const toAcc = AccountService.getAccountById(state, this.transferToId);
    const amountDec = MoneyService.tryParseNonNegative(byId<HTMLInputElement>('transfer-amount').value);

    if (!fromAcc || !toAcc || fromAcc.currency === toAcc.currency || !amountDec || amountDec.lessThanOrEqualTo(0)) {
      previewBox.classList.add('hidden');
      return;
    }

    const rateInputVal = byId<HTMLInputElement>('transfer-exchange-rate').value.trim();
    const rateStr = rateInputVal || AccountService.resolveTransferRate(fromAcc, toAcc, state);
    const rateDec = MoneyService.tryParseNonNegative(rateStr);
    if (!rateDec || rateDec.lessThanOrEqualTo(0)) {
      previewBox.classList.add('hidden');
      return;
    }

    const toAmount = AccountService.convertTransferAmount(amountDec, fromAcc.currency, toAcc.currency, rateDec);
    previewText.textContent = `${toAcc.name} recibirá ${MoneyService.formatNative(
      toAmount,
      toAcc.currency,
    )} (tasa C$ ${rateStr}).`;
    previewBox.classList.remove('hidden');
  }
}
