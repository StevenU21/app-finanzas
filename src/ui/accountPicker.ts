import type { AccountBalanceSummary } from '../domain/ledger/ledgerBalanceEngine';
import { MoneyService } from '../domain/money/money';
import { AccountType, CurrencyCode } from '../domain/shared/enums';
import { escapeHtml } from './dom';
import type { AppIconName } from './icons';

export interface AccountTypeMeta {
  readonly code: AccountType;
  readonly label: string;
  readonly icon: AppIconName;
}

export const ACCOUNT_TYPES: readonly AccountTypeMeta[] = [
  { code: AccountType.CASH, label: 'Efectivo', icon: 'wallet' },
  { code: AccountType.BANK, label: 'Banco', icon: 'landmark' },
  { code: AccountType.SAVINGS, label: 'Ahorro', icon: 'piggy-bank' },
  { code: AccountType.OTHER, label: 'Otra', icon: 'credit-card' },
];

export const ACCOUNT_TYPE_META_MAP: Readonly<Record<AccountType, AccountTypeMeta>> = Object.fromEntries(
  ACCOUNT_TYPES.map((item) => [item.code, item]),
) as Record<AccountType, AccountTypeMeta>;

export function renderAccountChipsHtml(
  balances: readonly AccountBalanceSummary[],
  selectedAccountId: string,
  actionName:
    | 'pick-income-account'
    | 'pick-expense-account'
    | 'pick-contribute-account'
    | 'pick-transfer-from'
    | 'pick-transfer-to',
  accent: 'emerald' | 'rose' | 'slate' = 'emerald',
  disabledAccountId?: string,
): string {
  const activeClass =
    accent === 'rose'
      ? 'border-rose-600 bg-rose-600 text-white shadow-2xs'
      : accent === 'slate'
        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
        : 'border-emerald-600 bg-emerald-600 text-white shadow-2xs';

  return balances
    .map((entry) => {
      const acc = entry.account;
      const isSelected = acc.id === selectedAccountId;
      const isDisabled = disabledAccountId === acc.id;
      const meta = ACCOUNT_TYPE_META_MAP[acc.type];
      const balanceLabel = MoneyService.formatNative(entry.balanceNative, acc.currency, true);
      return `
        <button type="button" data-action="${actionName}" data-account-id="${escapeHtml(acc.id)}"
          ${isDisabled ? 'disabled' : ''}
          aria-pressed="${isSelected}"
          class="min-h-9 px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            isSelected
              ? activeClass
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800'
          }">
          <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 shrink-0"></i>
          <span class="truncate max-w-[110px]">${escapeHtml(acc.name)}</span>
          <span class="tabular-nums opacity-85">${escapeHtml(balanceLabel)}</span>
        </button>
      `;
    })
    .join('');
}

export function renderAccountTypeChipsHtml(selectedType: AccountType): string {
  return ACCOUNT_TYPES.map((item) => {
    const isSelected = item.code === selectedType;
    return `
      <button type="button" data-action="pick-account-type" data-account-type="${item.code}"
        aria-pressed="${isSelected}"
        class="min-h-9 px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
          isSelected
            ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800'
        }">
        <i data-lucide="${item.icon}" class="w-3.5 h-3.5 shrink-0"></i>
        <span>${escapeHtml(item.label)}</span>
      </button>
    `;
  }).join('');
}

export function renderAccountsStripHtml(activeBalances: readonly AccountBalanceSummary[]): string {
  return activeBalances
    .map((entry) => {
      const acc = entry.account;
      const meta = ACCOUNT_TYPE_META_MAP[acc.type];
      const nativeLabel = MoneyService.formatNative(entry.balanceNative, acc.currency);
      const isUsd = acc.currency === CurrencyCode.USD;
      const hasCustomRate = Boolean(acc.exchangeRateNioPerUsd);
      const subLabel = isUsd
        ? `≈ ${MoneyService.formatNative(entry.balanceNio, CurrencyCode.NIO)} · Tasa ${entry.effectiveRate}`
        : hasCustomRate
          ? `${meta.label} · Tasa ${entry.effectiveRate}`
          : meta.label;

      return `
        <div class="bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 rounded-xl px-3 py-2.5 flex items-start justify-between gap-2 min-w-0">
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-semibold min-w-0">
              <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"></i>
              <span class="truncate">${escapeHtml(acc.name)}</span>
            </div>
            <div class="text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums truncate">${escapeHtml(nativeLabel)}</div>
            <div class="text-xs text-slate-400 truncate tabular-nums">${escapeHtml(subLabel)}</div>
          </div>
          <button type="button" data-action="edit-account" data-account-id="${escapeHtml(acc.id)}"
            aria-label="Editar cuenta ${escapeHtml(acc.name)}"
            class="w-8 h-8 -mr-1 -mt-0.5 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-lg transition-colors shrink-0 cursor-pointer">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `;
    })
    .join('');
}

export function renderHomeAccountsPreviewHtml(activeBalances: readonly AccountBalanceSummary[]): string {
  return activeBalances
    .map((entry) => {
      const acc = entry.account;
      const meta = ACCOUNT_TYPE_META_MAP[acc.type];
      const nativeLabel = MoneyService.formatNative(entry.balanceNative, acc.currency);
      return `
        <button type="button" data-action="switch-tab" data-tab="cuentas"
          class="bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer min-w-0">
          <span class="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-semibold min-w-0">
            <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"></i>
            <span class="truncate">${escapeHtml(acc.name)}</span>
          </span>
          <span class="block text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums truncate mt-0.5">${escapeHtml(nativeLabel)}</span>
        </button>
      `;
    })
    .join('');
}
