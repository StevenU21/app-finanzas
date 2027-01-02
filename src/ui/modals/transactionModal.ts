import type { LedgerData } from '../../domain/ledger/entities';
import { MoneyService } from '../../domain/money/money';
import {
  formatQuickDateChipLabel,
  fromDateTimeLocalInputValue,
  isoToLocalMonthKey,
  toDateTimeLocalInputValue,
  toLocalMonthKey,
} from '../../domain/shared/dateUtils';
import type { DomainResult } from '../../domain/shared/result';
import type { IsoTimestampString } from '../../domain/shared/types';
import type { CategoryCatalog } from '../../domain/transactions/categoryCatalog';
import { renderAccountChipsHtml } from '../accountPicker';
import type { CategoryVisualStyle } from '../categoryStyles';
import { byId, escapeHtml, resolveOptionalDetail } from '../dom';
import type { ModalId, TabId } from '../enums';
import { renderIcons } from '../icons';
import { renderFormModalShellHtml, renderQuickDateFieldHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext, ViewActionHandler } from '../types';

export interface TransactionModalConfig<C extends string> {
  readonly modalId: ModalId;
  readonly targetTab: TabId;
  readonly prefix: string;
  readonly categoryGridId: string;
  readonly accent: 'emerald' | 'rose';
  readonly ariaLabel: string;
  readonly title: string;
  readonly amountLabel: string;
  readonly accountSectionLabel: string;
  readonly submitLabel: string;
  readonly showAvailableBalance: boolean;
  readonly defaultCategory: C;
  readonly pickCategoryAction: string;
  readonly pickAccountAction: 'pick-income-account' | 'pick-expense-account';
  readonly catalog: CategoryCatalog<C>;
  readonly styles: Readonly<Record<C, CategoryVisualStyle>>;
  readonly createTransaction: (
    ledger: LedgerData,
    dto: {
      readonly accountId: string;
      readonly detail: string;
      readonly amountDisplay: string;
      readonly category: C;
      readonly occurredAtIso: IsoTimestampString;
    },
    globalExchangeRate: string,
  ) => DomainResult<LedgerData>;
  readonly successToast: (detail: string) => string;
}

export function renderCategoryPickerGridHtml<C extends string>(
  catalog: CategoryCatalog<C>,
  styles: Readonly<Record<C, CategoryVisualStyle>>,
  selectedCategory: C,
  pickAction: string,
  accent: 'emerald' | 'rose',
): string {
  const activeClass =
    accent === 'rose'
      ? 'border-rose-600 bg-rose-600 text-white shadow-2xs'
      : 'border-emerald-600 bg-emerald-600 text-white shadow-2xs';

  return catalog.list
    .map((cat) => {
      const isSelected = cat.code === selectedCategory;
      const style = styles[cat.code];
      return `
        <button type="button" data-action="${pickAction}" data-category="${cat.code}"
          title="${escapeHtml(cat.label)}" aria-label="${escapeHtml(cat.label)}" aria-pressed="${isSelected}"
          class="min-h-9 px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isSelected
              ? activeClass
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800'
          }">
          <i data-lucide="${style.icon}" class="w-3.5 h-3.5 shrink-0"></i>
          <span>${escapeHtml(style.shortLabel)}</span>
        </button>
      `;
    })
    .join('');
}

export class TransactionModal<C extends string> implements AppModal {
  readonly modalId: ModalId;
  private selectedCategory: C;
  private selectedAccountId = '';

  constructor(private readonly config: TransactionModalConfig<C>) {
    this.modalId = config.modalId;
    this.selectedCategory = config.defaultCategory;
  }

  renderTemplate(): string {
    const cfg = this.config;
    const isRose = cfg.accent === 'rose';
    const focusWithin = isRose
      ? 'focus-within:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/15'
      : 'focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15';
    const focusInput = isRose
      ? 'focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
      : 'focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15';

    const amountHeaderHtml = cfg.showAvailableBalance
      ? `<div class="flex items-center justify-between gap-2 mb-1">
          <label for="${cfg.prefix}-amount" class="text-xs font-semibold text-slate-600 dark:text-slate-300">${escapeHtml(cfg.amountLabel)}</label>
          <span id="${cfg.prefix}-account-available" class="text-xs text-slate-400 tabular-nums">Disp: C$ 0</span>
        </div>`
      : `<label for="${cfg.prefix}-amount" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">${escapeHtml(cfg.amountLabel)}</label>`;

    return renderFormModalShellHtml({
      id: cfg.modalId,
      ariaLabel: cfg.ariaLabel,
      title: cfg.title,
      formId: `${cfg.prefix}-form`,
      submitLabel: cfg.submitLabel,
      submitColorClass: isRose ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700',
      bodyHtml: `
        <div>
          ${amountHeaderHtml}
          <div class="h-11 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden ${focusWithin} transition-colors">
            <span id="${cfg.prefix}-currency-symbol" class="h-full px-3 flex items-center text-sm font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
            <input type="number" id="${cfg.prefix}-amount" data-autofocus required min="0.01" step="any" inputmode="decimal" autocomplete="off" placeholder="0.00"
              class="w-full h-full px-3 text-lg font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums placeholder:text-slate-300 dark:placeholder:text-slate-600">
          </div>
        </div>
        <div>
          <span class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">${escapeHtml(cfg.accountSectionLabel)}</span>
          <div id="${cfg.prefix}-account-grid" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div>
          <span class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Categoría</span>
          <div id="${cfg.categoryGridId}" class="flex flex-wrap gap-1.5"></div>
        </div>
        <div class="space-y-2">
          <input type="text" id="${cfg.prefix}-detail" placeholder="Nota opcional"
            class="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 ${focusInput} outline-none transition-colors">
          ${renderQuickDateFieldHtml(cfg.prefix, cfg.accent)}
        </div>
      `,
    });
  }

  bindEvents(ctx: AppViewContext): void {
    const cfg = this.config;
    const occurredAtInput = byId<HTMLInputElement>(`${cfg.prefix}-occurred-at`);
    const syncDateChipLabel = () => {
      const chipLabel = document.getElementById(`${cfg.prefix}-date-chip-label`);
      if (chipLabel) {
        chipLabel.textContent = formatQuickDateChipLabel(occurredAtInput.value);
      }
    };
    occurredAtInput.addEventListener('input', syncDateChipLabel);
    occurredAtInput.addEventListener('change', syncDateChipLabel);

    ctx.registerModalBeforeOpen(cfg.modalId, () => {
      this.selectedAccountId = ctx.getPreferredAccountId();
      occurredAtInput.value = toDateTimeLocalInputValue(new Date());
      document.getElementById(`${cfg.prefix}-date-field`)?.classList.add('hidden');
      document.getElementById(`btn-${cfg.prefix}-date-chip`)?.setAttribute('aria-expanded', 'false');
      syncDateChipLabel();
      this.syncDetailPlaceholder();
      this.renderCategoryPicker();
      this.renderAccountPicker(ctx);
    });

    const form = byId<HTMLFormElement>(`${cfg.prefix}-form`);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const detailInput = byId<HTMLInputElement>(`${cfg.prefix}-detail`);
      const amountInput = byId<HTMLInputElement>(`${cfg.prefix}-amount`);

      const detail = resolveOptionalDetail(detailInput.value, cfg.catalog.map[this.selectedCategory].label);
      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const result = cfg.createTransaction(
        ctx.getLedger(),
        {
          accountId: this.selectedAccountId,
          detail,
          amountDisplay: amountInput.value,
          category: this.selectedCategory,
          occurredAtIso,
        },
        ctx.getPreferences().exchangeRateNioPerUsd,
      );

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      ctx.setPreferredAccountId(this.selectedAccountId);
      ctx.setSelectedMonthKey(isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date()));
      form.reset();

      ctx.closeModal(cfg.modalId);
      ctx.dispatchLedger(result.value, { switchToTab: cfg.targetTab });
      ctx.showToast(cfg.successToast(detail));
    });
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    const cfg = this.config;
    return {
      [cfg.pickCategoryAction]: (el) => {
        const cat = el.dataset.category;
        if (cfg.catalog.isValid(cat)) {
          this.selectedCategory = cat;
          this.syncDetailPlaceholder();
          this.renderCategoryPicker();
        }
      },
      [cfg.pickAccountAction]: (el, ctx) => {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.selectedAccountId = accountId;
          ctx.setPreferredAccountId(accountId);
          this.renderAccountPicker(ctx);
        }
      },
    };
  }

  private syncDetailPlaceholder(): void {
    const cfg = this.config;
    const detailInput = document.getElementById(`${cfg.prefix}-detail`) as HTMLInputElement | null;
    if (detailInput) {
      detailInput.placeholder = `Nota opcional (vacío: "${cfg.catalog.map[this.selectedCategory].label}")`;
    }
  }

  private renderCategoryPicker(): void {
    const cfg = this.config;
    const grid = byId(cfg.categoryGridId);
    grid.innerHTML = renderCategoryPickerGridHtml(
      cfg.catalog,
      cfg.styles,
      this.selectedCategory,
      cfg.pickCategoryAction,
      cfg.accent,
    );
    renderIcons(grid);
  }

  private renderAccountPicker(ctx: AppViewContext): void {
    const cfg = this.config;
    const activeBalances = ctx.getActiveAccountBalances();
    const chosen =
      activeBalances.find((b) => b.account.id === this.selectedAccountId) ?? activeBalances[0];
    if (!chosen) {
      return;
    }
    this.selectedAccountId = chosen.account.id;
    const grid = byId(`${cfg.prefix}-account-grid`);
    grid.innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.selectedAccountId,
      cfg.pickAccountAction,
      cfg.accent,
    );
    renderIcons(grid);
    byId(`${cfg.prefix}-currency-symbol`).textContent = MoneyService.getCurrencySymbol(
      chosen.account.currency,
    );
    if (cfg.showAvailableBalance) {
      byId(`${cfg.prefix}-account-available`).textContent = `Disp: ${MoneyService.formatNative(
        chosen.balanceNative,
        chosen.account.currency,
      )}`;
    }
  }
}
