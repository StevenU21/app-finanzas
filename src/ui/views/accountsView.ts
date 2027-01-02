import Decimal from 'decimal.js';
import { AccountService } from '../../domain/accountService';
import {
  formatQuickDateChipLabel,
  formatShortDateTime,
  fromDateTimeLocalInputValue,
  toDateTimeLocalInputValue,
} from '../../domain/dateUtils';
import type { BudgetSummary } from '../../domain/dtos';
import { AccountType, CurrencyCode, ModalId, TabId } from '../../domain/enums';
import { MoneyService } from '../../domain/money';
import {
  ACCOUNT_TYPE_META_MAP,
  renderAccountChipsHtml,
  renderAccountsStripHtml,
  renderAccountTypeChipsHtml,
} from '../accountPicker';
import { byId, escapeHtml, setActiveAttr } from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

export interface TransferHistoryRowVm {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly formattedAmount: string;
  readonly formattedDate: string;
}

export function renderTransfersHistoryHtml(rows: readonly TransferHistoryRowVm[]): string {
  if (rows.length === 0) {
    return `
      <div class="py-6 px-4 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800/40">
        <i data-lucide="arrow-left-right" class="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600"></i>
        <div class="space-y-0.5">
          <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Sin traslados registrados</p>
          <p class="text-xs text-slate-400">Mueve dinero entre tus cuentas sin afectar ingresos ni gastos.</p>
        </div>
      </div>
    `;
  }

  return `
    <div class="divide-y divide-slate-100 dark:divide-slate-800">
      ${rows
        .map(
          (item) => `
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
          `,
        )
        .join('')}
    </div>
  `;
}

export class AccountsView implements AppView {
  readonly tabId = TabId.CUENTAS;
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
        const undone = AccountService.deleteTransfer(ctx.getState(), info.transfer.id);
        if (!undone.ok) {
          ctx.showToast(undone.error, true);
          return;
        }
        ctx.commitState(undone.value);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
      });
    });
  }

  render(ctx: AppViewContext, summary: BudgetSummary): void {
    const state = ctx.getState();
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const activeBalances = AccountService.calculateAccountBalances(state).filter((b) => !b.account.isArchived);

    byId('accounts-total-consolidated').textContent = MoneyService.formatDisplay(
      summary.availableTotalNio,
      state.displayCurrency,
      rate,
    );

    let hasNio = false;
    let hasUsd = false;
    let totalNioNative = new Decimal(0);
    let totalUsdNative = new Decimal(0);

    for (const entry of activeBalances) {
      const bal = MoneyService.parseDecimal(entry.balanceNative);
      if (entry.account.currency === CurrencyCode.USD) {
        hasUsd = true;
        totalUsdNative = totalUsdNative.plus(bal);
      } else {
        hasNio = true;
        totalNioNative = totalNioNative.plus(bal);
      }
    }

    const breakdownParts: string[] = [];
    if (hasNio) {
      breakdownParts.push(`Córdobas: ${MoneyService.formatNative(totalNioNative, CurrencyCode.NIO)}`);
    }
    if (hasUsd) {
      breakdownParts.push(`Dólares: ${MoneyService.formatNative(totalUsdNative, CurrencyCode.USD)}`);
    }
    byId('accounts-currency-breakdown').textContent =
      breakdownParts.length > 0 ? breakdownParts.join(' · ') : 'Sin cuentas activas';

    const transferBtn = document.getElementById('btn-open-transfer');
    if (transferBtn) {
      transferBtn.classList.toggle('hidden', activeBalances.length < 2);
    }

    byId('accounts-full-list').innerHTML = renderAccountsStripHtml(activeBalances);

    const sortedTransfers = [...state.transfers].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    byId('accounts-transfers-count').textContent = String(sortedTransfers.length);

    const transferRows: TransferHistoryRowVm[] = sortedTransfers.map((trf) => {
      const fromAcc = AccountService.getAccountById(state, trf.fromAccountId);
      const toAcc = AccountService.getAccountById(state, trf.toAccountId);
      const fromName = fromAcc?.name ?? 'Cuenta';
      const toName = toAcc?.name ?? 'Cuenta';
      const fromCurrency = fromAcc?.currency ?? CurrencyCode.NIO;
      const toCurrency = toAcc?.currency ?? CurrencyCode.NIO;
      const isCross = fromCurrency !== toCurrency;

      const fromLabel = MoneyService.formatNative(trf.fromAmountNative, fromCurrency);
      const toLabel = MoneyService.formatNative(trf.toAmountNative, toCurrency);

      const subtitleParts: string[] = [];
      if (trf.note) {
        subtitleParts.push(trf.note);
      }
      if (isCross) {
        subtitleParts.push(`Tasa C$ ${trf.exchangeRateUsed}`);
      }
      if (subtitleParts.length === 0) {
        subtitleParts.push('Traslado entre cuentas');
      }

      return {
        id: trf.id,
        title: `${fromName} → ${toName}`,
        subtitle: subtitleParts.join(' · '),
        formattedAmount: isCross ? `${fromLabel} → ${toLabel}` : fromLabel,
        formattedDate: formatShortDateTime(trf.occurredAt),
      };
    });

    byId('accounts-transfers-list').innerHTML = renderTransfersHistoryHtml(transferRows);

    const archivedSection = document.getElementById('accounts-archived-section');
    const archivedList = document.getElementById('accounts-archived-list');
    if (archivedSection && archivedList) {
      const archived = AccountService.getArchivedAccounts(state);
      archivedSection.classList.toggle('hidden', archived.length === 0);
      archivedList.innerHTML = archived
        .map((acc) => {
          const meta = ACCOUNT_TYPE_META_MAP[acc.type];
          return `
            <div class="flex items-center justify-between gap-2 py-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0">
              <div class="flex items-center gap-2.5 min-w-0">
                <i data-lucide="${meta.icon}" class="w-4 h-4 text-slate-400 shrink-0"></i>
                <div class="min-w-0">
                  <span class="block text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(acc.name)}</span>
                  <span class="block text-xs text-slate-400">${escapeHtml(meta.label)} · ${acc.currency}</span>
                </div>
              </div>
              <button type="button" data-action="unarchive-account" data-account-id="${escapeHtml(acc.id)}"
                class="min-h-9 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer shrink-0">
                Reactivar
              </button>
            </div>
          `;
        })
        .join('');
    }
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
      case 'unarchive-account': {
        const id = el.dataset.accountId;
        if (!id) {
          return true;
        }
        const result = AccountService.unarchiveAccount(ctx.getState(), id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return true;
        }
        ctx.commitState(result.value);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
        ctx.showToast('Cuenta reactivada');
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
        const state = ctx.getState();
        const deletedTransfer = state.transfers.find((tr) => tr.id === id);
        if (!deletedTransfer) {
          return true;
        }
        const result = AccountService.deleteTransfer(state, id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return true;
        }
        ctx.commitState(result.value);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
        ctx.showUndoToast('Traslado eliminado', () => {
          const restored = AccountService.restoreTransfer(ctx.getState(), deletedTransfer);
          if (!restored.ok) {
            ctx.showToast(restored.error, true);
            return;
          }
          ctx.commitState(restored.value);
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
