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
import type { DecimalAmountString, IsoTimestampString } from '../../domain/shared/types';
import type { CategoryCatalog } from '../../domain/transactions/categoryCatalog';
import { ACCOUNT_TYPE_META_MAP, renderAccountChipsHtml } from '../accountPicker';
import type { CategoryVisualStyle } from '../categoryStyles';
import { byId, escapeHtml, resolveOptionalDetail } from '../dom';
import type { ModalId, TabId } from '../enums';
import { renderIcons } from '../icons';
import { renderFormModalShellHtml, renderQuickDateFieldHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext, ViewActionHandler } from '../types';

export interface EditableTransactionRecord<C extends string> {
  readonly id: string;
  readonly accountId: string;
  readonly accountAmount: DecimalAmountString;
  readonly detail: string;
  readonly category: C;
  readonly occurredAt: IsoTimestampString;
}

export interface TransactionModalConfig<C extends string, TItem extends EditableTransactionRecord<C>> {
  readonly modalId: ModalId;
  readonly targetTab: TabId;
  readonly prefix: string;
  readonly categoryGridId: string;
  readonly accent: 'emerald' | 'rose';
  readonly ariaLabel: string;
  readonly title: string;
  readonly editTitle: string;
  readonly amountLabel: string;
  readonly accountSectionLabel: string;
  readonly submitLabel: string;
  readonly editSubmitLabel: string;
  readonly showAvailableBalance: boolean;
  readonly defaultCategory: C;
  readonly pickCategoryAction: string;
  readonly pickAccountAction: 'pick-income-account' | 'pick-expense-account';
  readonly editAction: string;
  readonly catalog: CategoryCatalog<C>;
  readonly styles: Readonly<Record<C, CategoryVisualStyle>>;
  readonly findItemById: (ledger: LedgerData, id: string) => TItem | undefined;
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
  readonly updateTransaction: (
    ledger: LedgerData,
    dto: {
      readonly id: string;
      readonly accountId: string;
      readonly detail: string;
      readonly amountDisplay: string;
      readonly category: C;
      readonly occurredAtIso: IsoTimestampString;
    },
    globalExchangeRate: string,
  ) => DomainResult<LedgerData>;
  readonly successToast: (detail: string) => string;
  readonly updatedToast: (detail: string) => string;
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

export class TransactionModal<C extends string, TItem extends EditableTransactionRecord<C>> implements AppModal {
  readonly modalId: ModalId;
  private selectedCategory: C;
  private selectedAccountId = '';
  private editingItem: TItem | null = null;
  private openingForEdit = false;

  constructor(private readonly config: TransactionModalConfig<C, TItem>) {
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
      titleId: `${cfg.prefix}-modal-title`,
      formId: `${cfg.prefix}-form`,
      submitLabel: cfg.submitLabel,
      submitId: `${cfg.prefix}-submit-btn`,
      submitColorClass: isRose ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700',
      bodyHtml: `
        <div>
          ${amountHeaderHtml}
          <div class="h-11 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden ${focusWithin} transition-colors">
            <span id="${cfg.prefix}-currency-symbol" class="h-full px-3 flex items-center text-sm font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
            <input type="number" id="${cfg.prefix}-amount" data-autofocus required min="0.01" step="any" inputmode="decimal" autocomplete="off" placeholder="0.00"
              class="w-full h-full px-3 text-lg font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums placeholder:text-slate-300 dark:placeholder:text-slate-600 disabled:opacity-60">
          </div>
        </div>
        <div>
          <span class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">${escapeHtml(cfg.accountSectionLabel)}</span>
          <div id="${cfg.prefix}-account-grid" class="flex flex-wrap gap-1.5"></div>
          <p id="${cfg.prefix}-archived-note" class="hidden mt-1.5 text-xs text-amber-600 dark:text-amber-400">
            Cuenta archivada: solo puedes editar categoría, nota y fecha.
          </p>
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

  openForEdit(id: string, ctx: AppViewContext): void {
    const item = this.config.findItemById(ctx.getLedger(), id);
    if (!item) {
      return;
    }
    this.editingItem = item;
    this.openingForEdit = true;
    ctx.openModal(this.config.modalId);
  }

  bindEvents(ctx: AppViewContext): void {
    const cfg = this.config;
    const occurredAtInput = byId<HTMLInputElement>(`${cfg.prefix}-occurred-at`);
    const amountInput = byId<HTMLInputElement>(`${cfg.prefix}-amount`);
    const detailInput = byId<HTMLInputElement>(`${cfg.prefix}-detail`);
    const titleEl = byId(`${cfg.prefix}-modal-title`);
    const submitBtn = byId(`${cfg.prefix}-submit-btn`);

    const syncDateChipLabel = () => {
      const chipLabel = document.getElementById(`${cfg.prefix}-date-chip-label`);
      if (chipLabel) {
        chipLabel.textContent = formatQuickDateChipLabel(occurredAtInput.value);
      }
    };
    occurredAtInput.addEventListener('input', syncDateChipLabel);
    occurredAtInput.addEventListener('change', syncDateChipLabel);

    ctx.registerModalBeforeOpen(cfg.modalId, () => {
      if (this.openingForEdit && this.editingItem) {
        this.openingForEdit = false;
        const item = this.editingItem;
        this.selectedCategory = item.category;
        this.selectedAccountId = item.accountId;
        amountInput.value = MoneyService.formatNativeInputValue(item.accountAmount);
        detailInput.value = item.detail;
        occurredAtInput.value = toDateTimeLocalInputValue(new Date(item.occurredAt));
        titleEl.textContent = cfg.editTitle;
        submitBtn.textContent = cfg.editSubmitLabel;
      } else {
        this.editingItem = null;
        this.openingForEdit = false;
        this.selectedAccountId = ctx.getPreferredAccountId();
        amountInput.value = '';
        detailInput.value = '';
        occurredAtInput.value = toDateTimeLocalInputValue(new Date());
        titleEl.textContent = cfg.title;
        submitBtn.textContent = cfg.submitLabel;
      }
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
      const detail = resolveOptionalDetail(detailInput.value, cfg.catalog.map[this.selectedCategory].label);
      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const exchangeRate = ctx.getPreferences().exchangeRateNioPerUsd;

      if (this.editingItem) {
        const previousItem = this.editingItem;
        const result = cfg.updateTransaction(
          ctx.getLedger(),
          {
            id: previousItem.id,
            accountId: this.selectedAccountId,
            detail,
            amountDisplay: amountInput.value,
            category: this.selectedCategory,
            occurredAtIso,
          },
          exchangeRate,
        );

        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }

        const editedMonthKey = isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date());
        this.editingItem = null;
        amountInput.disabled = false;
        form.reset();
        ctx.closeModal(cfg.modalId);
        ctx.setSelectedMonthKey(editedMonthKey);
        ctx.dispatchLedger(result.value, { switchToTab: cfg.targetTab });
        ctx.showUndoToast(cfg.updatedToast(detail), () => {
          const reverted = cfg.updateTransaction(
            ctx.getLedger(),
            {
              id: previousItem.id,
              accountId: previousItem.accountId,
              detail: previousItem.detail,
              amountDisplay: MoneyService.formatTrimmedDecimal(
                MoneyService.parseDecimal(previousItem.accountAmount),
              ),
              category: previousItem.category,
              occurredAtIso: previousItem.occurredAt,
            },
            ctx.getPreferences().exchangeRateNioPerUsd,
          );
          if (!reverted.ok) {
            ctx.showToast(reverted.error, true);
            return;
          }
          ctx.dispatchLedger(reverted.value);
        });
        return;
      }

      const result = cfg.createTransaction(
        ctx.getLedger(),
        {
          accountId: this.selectedAccountId,
          detail,
          amountDisplay: amountInput.value,
          category: this.selectedCategory,
          occurredAtIso,
        },
        exchangeRate,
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
      [cfg.editAction]: (el, ctx) => {
        const id = el.dataset.id;
        if (id) {
          this.openForEdit(id, ctx);
        }
      },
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
          if (!this.editingItem) {
            ctx.setPreferredAccountId(accountId);
          }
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
    const grid = byId(`${cfg.prefix}-account-grid`);
    const archivedNote = document.getElementById(`${cfg.prefix}-archived-note`);
    const amountInput = document.getElementById(`${cfg.prefix}-amount`) as HTMLInputElement | null;

    if (this.editingItem) {
      const originalBalance = ctx
        .getAccountBalances()
        .find((b) => b.account.id === this.editingItem!.accountId);
      if (originalBalance?.account.isArchived) {
        const acc = originalBalance.account;
        const meta = ACCOUNT_TYPE_META_MAP[acc.type];
        this.selectedAccountId = acc.id;
        grid.innerHTML = `
          <span class="min-h-9 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 text-xs font-semibold">
            <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 shrink-0"></i>
            <span>${escapeHtml(acc.name)} (archivada)</span>
          </span>
        `;
        renderIcons(grid);
        archivedNote?.classList.remove('hidden');
        if (amountInput) {
          amountInput.disabled = true;
        }
        byId(`${cfg.prefix}-currency-symbol`).textContent = MoneyService.getCurrencySymbol(acc.currency);
        if (cfg.showAvailableBalance) {
          byId(`${cfg.prefix}-account-available`).textContent = 'Archivada';
        }
        return;
      }
    }

    archivedNote?.classList.add('hidden');
    if (amountInput) {
      amountInput.disabled = false;
    }

    const baseBalances = ctx.getActiveAccountBalances();
    const editingItem = this.editingItem;
    const adjustedBalances =
      cfg.showAvailableBalance && editingItem
        ? baseBalances.map((entry) => {
            if (entry.account.id !== editingItem.accountId) {
              return entry;
            }
            const nextNative = MoneyService.toNativeDecimalString(
              MoneyService.parseDecimal(entry.balanceNative).plus(
                MoneyService.parseDecimal(editingItem.accountAmount),
              ),
            );
            return { ...entry, balanceNative: nextNative };
          })
        : baseBalances;

    const chosen =
      adjustedBalances.find((b) => b.account.id === this.selectedAccountId) ?? adjustedBalances[0];
    if (!chosen) {
      return;
    }
    this.selectedAccountId = chosen.account.id;
    grid.innerHTML = renderAccountChipsHtml(
      adjustedBalances,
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
