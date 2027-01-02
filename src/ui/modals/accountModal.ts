import { AccountService } from '../../domain/accounts/accountService';
import { MoneyService } from '../../domain/money/money';
import { AccountType, CurrencyCode } from '../../domain/shared/enums';
import { renderAccountTypeChipsHtml } from '../accountPicker';
import { byId, setActiveAttr } from '../dom';
import { ModalId } from '../enums';
import { renderIcons } from '../icons';
import { renderFormModalShellHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext, ViewActionHandler } from '../types';

export class AccountModal implements AppModal {
  readonly modalId = ModalId.ACCOUNT;
  private editingAccountId: string | null = null;
  private selectedAccountType: AccountType = AccountType.BANK;
  private selectedAccountCurrency: CurrencyCode = CurrencyCode.NIO;

  renderTemplate(): string {
    return renderFormModalShellHtml({
      id: ModalId.ACCOUNT,
      ariaLabel: 'Configurar cuenta',
      title: 'Nueva Cuenta',
      titleId: 'account-modal-title',
      formId: 'account-form',
      submitLabel: 'Crear Cuenta',
      submitId: 'account-submit-btn',
      footerLeftHtml: `
        <button type="button" id="btn-archive-account" data-action="archive-account"
          class="hidden px-3 h-10 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-xl transition-colors cursor-pointer">
          Archivar cuenta
        </button>
      `,
      bodyHtml: `
        <div>
          <label for="account-name" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Nombre</label>
          <input type="text" id="account-name" data-autofocus required placeholder="Ej. Banpro C$, Lafise $, Billetera..."
            class="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 outline-none transition-colors">
        </div>
        <div>
          <span class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Tipo</span>
          <div id="account-type-grid" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">Moneda</span>
            <span id="account-currency-lock-hint" class="hidden text-xs text-slate-400">Fija tras crear</span>
          </div>
          <div class="bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl grid grid-cols-2 gap-0.5 border border-slate-200/80 dark:border-slate-700">
            <button type="button" id="btn-account-curr-nio" data-action="pick-account-currency" data-currency="NIO" data-active="true" aria-pressed="true"
              class="min-h-9 rounded-lg text-xs font-bold text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs disabled:opacity-70 disabled:cursor-not-allowed transition-all cursor-pointer">
              Córdobas (C$)
            </button>
            <button type="button" id="btn-account-curr-usd" data-action="pick-account-currency" data-currency="USD" data-active="false" aria-pressed="false"
              class="min-h-9 rounded-lg text-xs font-bold text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs disabled:opacity-70 disabled:cursor-not-allowed transition-all cursor-pointer">
              Dólares ($)
            </button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="account-initial-balance" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Saldo inicial</label>
            <div class="h-10 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
              <span id="account-currency-symbol" class="h-full px-2.5 flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
              <input type="number" id="account-initial-balance" min="0" step="any" inputmode="decimal" placeholder="0.00"
                class="w-full h-full px-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
            </div>
          </div>
          <div>
            <label for="account-exchange-rate" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Tasa banco (Opc.)</label>
            <div class="h-10 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
              <span class="h-full px-2.5 flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
              <input type="number" id="account-exchange-rate" min="0.01" step="any" inputmode="decimal" placeholder="36.6243"
                class="w-full h-full px-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
            </div>
          </div>
        </div>
        <p class="text-xs text-slate-400 leading-relaxed">
          Si tu banco compra/vende el dólar distinto al BCN, configura su tasa aquí. Si lo dejas vacío, usa la tasa general.
        </p>
      `,
    });
  }

  bindEvents(ctx: AppViewContext): void {
    byId<HTMLFormElement>('account-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = byId<HTMLInputElement>('account-name').value;
      const initialBalanceDisplay = byId<HTMLInputElement>('account-initial-balance').value;
      const exchangeRateNioPerUsd = byId<HTMLInputElement>('account-exchange-rate').value;

      const result = this.editingAccountId
        ? AccountService.updateAccount(ctx.getLedger(), {
            id: this.editingAccountId,
            name,
            type: this.selectedAccountType,
            initialBalanceDisplay,
            exchangeRateNioPerUsd,
          })
        : AccountService.addAccount(ctx.getLedger(), {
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
      ctx.dispatchLedger(result.value);
      ctx.showToast(wasEditing ? `Cuenta "${savedName}" actualizada` : `Cuenta "${savedName}" creada`);
    });
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'open-add-account': (_el, ctx) => this.open(null, ctx),
      'edit-account': (el, ctx) => {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.open(accountId, ctx);
        }
      },
      'pick-account-type': (el) => {
        const type = el.dataset.accountType;
        if (type && Object.values(AccountType).includes(type as AccountType)) {
          this.selectedAccountType = type as AccountType;
          const typeGrid = byId('account-type-grid');
          typeGrid.innerHTML = renderAccountTypeChipsHtml(this.selectedAccountType);
          renderIcons(typeGrid);
        }
      },
      'pick-account-currency': (el, ctx) => {
        if (this.editingAccountId) {
          return;
        }
        const curr = el.dataset.currency;
        if (curr === CurrencyCode.NIO || curr === CurrencyCode.USD) {
          this.selectedAccountCurrency = curr;
          this.syncCurrencyUI(ctx);
        }
      },
      'archive-account': (_el, ctx) => {
        if (!this.editingAccountId) {
          return;
        }
        const result = AccountService.archiveOrDeleteAccount(ctx.getLedger(), this.editingAccountId);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        ctx.closeModal(ModalId.ACCOUNT);
        ctx.dispatchLedger(result.value.ledger);
        ctx.showToast(
          result.value.deleted
            ? `Cuenta "${result.value.accountName}" eliminada`
            : `Cuenta "${result.value.accountName}" archivada (se conservó su historial)`,
        );
      },
    };
  }

  private open(accountId: string | null, ctx: AppViewContext): void {
    const ledger = ctx.getLedger();
    const existing = accountId ? AccountService.getAccountById(ledger, accountId) : null;
    this.editingAccountId = existing ? existing.id : null;
    this.selectedAccountType = existing ? existing.type : AccountType.BANK;
    this.selectedAccountCurrency = existing ? existing.currency : CurrencyCode.NIO;

    byId('account-modal-title').textContent = existing ? 'Editar Cuenta' : 'Nueva Cuenta';
    byId<HTMLInputElement>('account-name').value = existing ? existing.name : '';
    byId<HTMLInputElement>('account-initial-balance').value = existing
      ? MoneyService.formatNativeInputValue(existing.initialBalanceNative)
      : '';
    byId<HTMLInputElement>('account-exchange-rate').value = existing?.exchangeRateNioPerUsd ?? '';

    const typeGrid = byId('account-type-grid');
    typeGrid.innerHTML = renderAccountTypeChipsHtml(this.selectedAccountType);
    renderIcons(typeGrid);

    const currLockHint = byId('account-currency-lock-hint');
    currLockHint.classList.toggle('hidden', !existing);
    byId<HTMLButtonElement>('btn-account-curr-nio').disabled = Boolean(existing);
    byId<HTMLButtonElement>('btn-account-curr-usd').disabled = Boolean(existing);

    const archiveBtn = byId('btn-archive-account');
    archiveBtn.classList.toggle('hidden', !existing);
    if (existing) {
      const balanceEntry = ctx.getAccountBalances().find((b) => b.account.id === existing.id);
      archiveBtn.textContent = balanceEntry?.hasTransactions ? 'Archivar cuenta' : 'Eliminar cuenta';
    }

    byId('account-submit-btn').textContent = existing ? 'Guardar cambios' : 'Crear Cuenta';
    this.syncCurrencyUI(ctx);
    ctx.openModal(ModalId.ACCOUNT);
  }

  private syncCurrencyUI(ctx: AppViewContext): void {
    const isNio = this.selectedAccountCurrency === CurrencyCode.NIO;
    setActiveAttr(byId('btn-account-curr-nio'), isNio, 'aria-pressed');
    setActiveAttr(byId('btn-account-curr-usd'), !isNio, 'aria-pressed');
    byId('account-currency-symbol').textContent = MoneyService.getCurrencySymbol(this.selectedAccountCurrency);
    byId<HTMLInputElement>('account-exchange-rate').placeholder = `${ctx.getPreferences().exchangeRateNioPerUsd} (tasa general)`;
  }
}
