import { AccountService } from '../../domain/accounts/accountService';
import { TransferService } from '../../domain/accounts/transferService';
import { LedgerBalanceEngine } from '../../domain/ledger/ledgerBalanceEngine';
import { MoneyService } from '../../domain/money/money';
import { formatShortDateTime } from '../../domain/shared/dateUtils';
import { CurrencyCode } from '../../domain/shared/enums';
import { ACCOUNT_TYPE_META_MAP, renderAccountsStripHtml } from '../accountPicker';
import { byId, escapeHtml } from '../dom';
import { TabId } from '../enums';
import type { AppView, AppViewContext, ViewActionHandler } from '../types';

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

  renderTemplate(): string {
    return `
      <section id="view-${TabId.CUENTAS}" class="hidden p-4 lg:p-8 space-y-4 lg:space-y-5">
        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="min-w-0 space-y-0.5">
            <span class="text-xs font-medium text-slate-500 dark:text-slate-400 block">Saldo Consolidado</span>
            <div id="accounts-total-consolidated" class="text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">C$ 0</div>
            <span id="accounts-currency-breakdown" class="text-xs text-slate-400 block tabular-nums">Sin cuentas activas</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" id="btn-open-transfer" data-action="open-transfer-modal"
              class="hidden min-h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
              <i data-lucide="arrow-left-right" class="w-4 h-4 shrink-0"></i>
              <span>Trasladar</span>
            </button>
            <button type="button" data-action="open-add-account"
              class="min-h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-700 text-white text-xs font-bold shadow-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
              <i data-lucide="plus" class="w-4 h-4 shrink-0"></i>
              <span>Cuenta</span>
            </button>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <i data-lucide="wallet" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"></i>
            <span>Cuentas activas</span>
          </h2>
          <div id="accounts-full-list" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"></div>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <i data-lucide="arrow-left-right" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
              <span>Traslados</span>
            </h2>
            <span id="accounts-transfers-count" class="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">0</span>
          </div>
          <div id="accounts-transfers-list"></div>
        </div>

        <div id="accounts-archived-section" class="hidden bg-white dark:bg-slate-900 p-4 lg:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
          <div class="space-y-0.5">
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <i data-lucide="archive" class="w-4 h-4 text-slate-500"></i>
              <span>Cuentas archivadas</span>
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Su historial se conserva intacto. Puedes reactivarlas cuando quieras.</p>
          </div>
          <div id="accounts-archived-list"></div>
        </div>
      </section>
    `;
  }

  render(ctx: AppViewContext): void {
    const ledger = ctx.getLedger();
    const prefs = ctx.getPreferences();
    const summary = ctx.getSummary();
    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    const activeBalances = ctx.getActiveAccountBalances();

    byId('accounts-total-consolidated').textContent = MoneyService.formatDisplay(
      summary.availableTotalNio,
      prefs.displayCurrency,
      rate,
    );

    const totals = LedgerBalanceEngine.summarizeBalancesByCurrency(activeBalances);
    const breakdownParts: string[] = [];
    if (totals.hasNio) {
      breakdownParts.push(`Córdobas: ${MoneyService.formatNative(totals.totalNioNative, CurrencyCode.NIO)}`);
    }
    if (totals.hasUsd) {
      breakdownParts.push(`Dólares: ${MoneyService.formatNative(totals.totalUsdNative, CurrencyCode.USD)}`);
    }
    byId('accounts-currency-breakdown').textContent =
      breakdownParts.length > 0 ? breakdownParts.join(' · ') : 'Sin cuentas activas';

    const transferBtn = document.getElementById('btn-open-transfer');
    if (transferBtn) {
      transferBtn.classList.toggle('hidden', activeBalances.length < 2);
    }

    byId('accounts-full-list').innerHTML = renderAccountsStripHtml(activeBalances);

    const sortedTransfers = [...ledger.transfers].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    byId('accounts-transfers-count').textContent = String(sortedTransfers.length);

    const accountMap = new Map(ledger.accounts.map((acc) => [acc.id, acc]));
    const transferRows: TransferHistoryRowVm[] = sortedTransfers.map((trf) => {
      const fromAcc = accountMap.get(trf.fromAccountId);
      const toAcc = accountMap.get(trf.toAccountId);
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
      const archived = AccountService.getArchivedAccounts(ledger);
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

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'unarchive-account': (el, ctx) => {
        const id = el.dataset.accountId;
        if (!id) {
          return;
        }
        const result = AccountService.unarchiveAccount(ctx.getLedger(), id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        ctx.dispatchLedger(result.value);
        ctx.showToast('Cuenta reactivada');
      },
      'delete-transfer': (el, ctx) => {
        const id = el.dataset.id;
        if (!id) {
          return;
        }
        const ledger = ctx.getLedger();
        const deletedTransfer = ledger.transfers.find((tr) => tr.id === id);
        if (!deletedTransfer) {
          return;
        }
        const result = TransferService.deleteTransfer(ledger, id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        ctx.dispatchLedger(result.value);
        ctx.showUndoToast('Traslado eliminado', () => {
          const restored = TransferService.restoreTransfer(ctx.getLedger(), deletedTransfer);
          if (!restored.ok) {
            ctx.showToast(restored.error, true);
            return;
          }
          ctx.dispatchLedger(restored.value);
        });
      },
    };
  }
}
