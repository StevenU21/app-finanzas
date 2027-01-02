import { AccountService } from '../../domain/accounts/accountService';
import { TransferService } from '../../domain/accounts/transferService';
import { ExchangeRateService } from '../../domain/money/exchangeRate';
import { MoneyService } from '../../domain/money/money';
import {
  formatQuickDateChipLabel,
  fromDateTimeLocalInputValue,
  toDateTimeLocalInputValue,
} from '../../domain/shared/dateUtils';
import { renderAccountChipsHtml } from '../accountPicker';
import { byId } from '../dom';
import { ModalId } from '../enums';
import { renderIcons } from '../icons';
import { renderFormModalShellHtml, renderQuickDateFieldHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext, ViewActionHandler } from '../types';

export class TransferModal implements AppModal {
  readonly modalId = ModalId.TRANSFER;
  private fromId = '';
  private toId = '';

  renderTemplate(): string {
    return renderFormModalShellHtml({
      id: ModalId.TRANSFER,
      ariaLabel: 'Trasladar entre cuentas',
      title: 'Trasladar Dinero',
      subtitle: 'No afecta ingresos ni gastos del mes.',
      formId: 'transfer-form',
      submitLabel: 'Guardar Traslado',
      bodyHtml: `
        <div>
          <span class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Desde</span>
          <div id="transfer-from-grid" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div>
          <span class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Hacia</span>
          <div id="transfer-to-grid" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <label for="transfer-amount" class="text-xs font-semibold text-slate-600 dark:text-slate-300">Monto a enviar</label>
            <span id="transfer-available" class="text-xs text-slate-400 tabular-nums">Disp: C$ 0</span>
          </div>
          <div class="h-11 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
            <span id="transfer-currency-symbol" class="h-full px-3 flex items-center text-sm font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
            <input type="number" id="transfer-amount" data-autofocus required min="0.01" step="any" inputmode="decimal" autocomplete="off" placeholder="0.00"
              class="w-full h-full px-3 text-lg font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums placeholder:text-slate-300 dark:placeholder:text-slate-600">
          </div>
        </div>
        <div id="transfer-rate-section" class="hidden space-y-2">
          <div>
            <label for="transfer-exchange-rate" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Tasa aplicada (1 $ en C$)</label>
            <div class="h-10 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
              <span class="h-full px-3 flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
              <input type="number" id="transfer-exchange-rate" min="0.01" step="any" inputmode="decimal" placeholder="36.6243"
                class="w-full h-full px-3 text-sm font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
            </div>
          </div>
          <div id="transfer-preview" class="hidden bg-emerald-50 dark:bg-emerald-950/60 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 text-xs font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
            <span id="transfer-preview-text"></span>
          </div>
        </div>
        <div class="space-y-2">
          <input type="text" id="transfer-note" placeholder="Nota opcional (ej. Depósito cajero)"
            class="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 outline-none transition-colors">
          ${renderQuickDateFieldHtml('transfer', 'emerald')}
        </div>
      `,
    });
  }

  bindEvents(ctx: AppViewContext): void {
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
      this.syncPreview(ctx);
    });
    byId<HTMLInputElement>('transfer-exchange-rate').addEventListener('input', () => {
      this.syncPreview(ctx);
    });

    byId<HTMLFormElement>('transfer-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const amountInput = byId<HTMLInputElement>('transfer-amount');
      const rateInput = byId<HTMLInputElement>('transfer-exchange-rate');
      const noteInput = byId<HTMLInputElement>('transfer-note');

      const result = TransferService.addTransfer(
        ctx.getLedger(),
        {
          fromAccountId: this.fromId,
          toAccountId: this.toId,
          amountDisplay: amountInput.value,
          exchangeRateOverride: rateInput.value,
          note: noteInput.value,
          occurredAtIso: fromDateTimeLocalInputValue(transferDateInput.value),
        },
        ctx.getPreferences().exchangeRateNioPerUsd,
      );

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const info = result.value;
      ctx.closeModal(ModalId.TRANSFER);
      ctx.dispatchLedger(info.ledger);

      const formatted = MoneyService.formatNative(info.transfer.fromAmountNative, info.fromCurrency);
      ctx.showUndoToast(`Trasladados ${formatted} (${info.fromAccountName} → ${info.toAccountName})`, () => {
        const undone = TransferService.deleteTransfer(ctx.getLedger(), info.transfer.id);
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
      'open-transfer-modal': (_el, ctx) => this.open(ctx),
      'pick-transfer-from': (el, ctx) => {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.fromId = accountId;
          if (this.toId === accountId) {
            const alt = AccountService.getActiveAccounts(ctx.getLedger()).find((a) => a.id !== accountId);
            if (alt) {
              this.toId = alt.id;
            }
          }
          this.syncUI(ctx, true);
        }
      },
      'pick-transfer-to': (el, ctx) => {
        const accountId = el.dataset.accountId;
        if (accountId && accountId !== this.fromId) {
          this.toId = accountId;
          this.syncUI(ctx, true);
        }
      },
    };
  }

  private open(ctx: AppViewContext): void {
    const active = AccountService.getActiveAccounts(ctx.getLedger());
    if (active.length < 2) {
      ctx.showToast('Crea al menos dos cuentas para hacer traslados.', true);
      return;
    }

    const preferred = ctx.getPreferredAccountId();
    this.fromId = active.some((a) => a.id === preferred) ? preferred : active[0]!.id;
    this.toId = active.find((a) => a.id !== this.fromId)!.id;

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

    this.syncUI(ctx, true);
    ctx.openModal(ModalId.TRANSFER);
  }

  private syncUI(ctx: AppViewContext, refreshRate: boolean): void {
    const globalRate = ctx.getPreferences().exchangeRateNioPerUsd;
    const activeBalances = ctx.getActiveAccountBalances();
    const fromEntry = activeBalances.find((b) => b.account.id === this.fromId);
    const toEntry = activeBalances.find((b) => b.account.id === this.toId);

    const fromGrid = byId('transfer-from-grid');
    fromGrid.innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.fromId,
      'pick-transfer-from',
      'slate',
    );
    const toGrid = byId('transfer-to-grid');
    toGrid.innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.toId,
      'pick-transfer-to',
      'emerald',
      this.fromId,
    );
    renderIcons(fromGrid);
    renderIcons(toGrid);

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
      byId<HTMLInputElement>('transfer-exchange-rate').value = ExchangeRateService.resolveTransferRate(
        fromEntry.account,
        toEntry.account,
        globalRate,
      );
    }

    this.syncPreview(ctx);
  }

  private syncPreview(ctx: AppViewContext): void {
    const previewBox = byId('transfer-preview');
    const previewText = byId('transfer-preview-text');
    const ledger = ctx.getLedger();
    const globalRate = ctx.getPreferences().exchangeRateNioPerUsd;
    const fromAcc = AccountService.getAccountById(ledger, this.fromId);
    const toAcc = AccountService.getAccountById(ledger, this.toId);
    const amountDec = MoneyService.tryParseNonNegative(byId<HTMLInputElement>('transfer-amount').value);

    if (!fromAcc || !toAcc || fromAcc.currency === toAcc.currency || !amountDec || amountDec.lessThanOrEqualTo(0)) {
      previewBox.classList.add('hidden');
      return;
    }

    const rateInputVal = byId<HTMLInputElement>('transfer-exchange-rate').value.trim();
    const rateStr = rateInputVal || ExchangeRateService.resolveTransferRate(fromAcc, toAcc, globalRate);
    const rateDec = MoneyService.tryParseNonNegative(rateStr);
    if (!rateDec || rateDec.lessThanOrEqualTo(0)) {
      previewBox.classList.add('hidden');
      return;
    }

    const toAmount = ExchangeRateService.convertAmount(amountDec, fromAcc.currency, toAcc.currency, rateDec);
    previewText.textContent = `${toAcc.name} recibirá ${MoneyService.formatNative(
      toAmount,
      toAcc.currency,
    )} (tasa C$ ${rateStr}).`;
    previewBox.classList.remove('hidden');
  }
}
