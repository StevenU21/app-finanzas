import type Decimal from 'decimal.js';
import type { LedgerData } from '../../domain/ledger/entities';
import { MoneyService } from '../../domain/money/money';
import {
  formatDateGroupLabel,
  formatMonthLabel,
  formatShortDateTime,
  toLocalMonthKey,
} from '../../domain/shared/dateUtils';
import { CurrencyCode } from '../../domain/shared/enums';
import type { DomainResult } from '../../domain/shared/result';
import type { DecimalAmountString, IsoTimestampString, MonthKey, NioDecimalString } from '../../domain/shared/types';
import type { CategoryCatalog } from '../../domain/transactions/categoryCatalog';
import type { CategoryVisualStyle } from '../categoryStyles';
import { byId, escapeHtml, setActiveAttr, updateReturnToCurrentMonthButton } from '../dom';
import type { ModalId, TabId } from '../enums';
import { renderIcons, type AppIconName } from '../icons';
import { renderCategoryFilterStripHtml, renderMonthNavigatorHtml } from '../templates/uiChrome';
import type { AppView, AppViewContext, ViewActionHandler } from '../types';

export type TransactionSubview = 'list' | 'analytics';

export interface TransactionRecord<C extends string> {
  readonly id: string;
  readonly accountId: string;
  readonly accountAmount: DecimalAmountString;
  readonly detail: string;
  readonly category: C;
  readonly occurredAt: IsoTimestampString;
}

export interface TransactionFilterPillVm<C extends string> {
  readonly code: C;
  readonly label: string;
  readonly icon: string;
  readonly count: number;
  readonly isActive: boolean;
}

export interface TransactionRowVm {
  readonly id: string;
  readonly detail: string;
  readonly categoryLabel: string;
  readonly accountName?: string;
  readonly categoryIcon: string;
  readonly badgeClass: string;
  readonly formattedAmount: string;
  readonly formattedDate: string;
  readonly dateGroup: string;
}

export interface TransactionListAccentTheme {
  readonly activePillClass: string;
  readonly activeSubviewClass: string;
  readonly totalTextClass: string;
  readonly addButtonClass: string;
  readonly rowAmountClass: string;
  readonly amountPrefix: string;
}

export const TRANSACTION_LIST_ACCENTS: Readonly<Record<'emerald' | 'rose', TransactionListAccentTheme>> = {
  emerald: {
    activePillClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    activeSubviewClass: 'data-[active=true]:text-emerald-600 dark:data-[active=true]:text-emerald-400',
    totalTextClass: 'text-emerald-600 dark:text-emerald-400',
    addButtonClass: 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-700',
    rowAmountClass: 'text-emerald-600 dark:text-emerald-400',
    amountPrefix: '+',
  },
  rose: {
    activePillClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    activeSubviewClass: 'data-[active=true]:text-rose-600 dark:data-[active=true]:text-rose-400',
    totalTextClass: 'text-rose-600 dark:text-rose-400',
    addButtonClass: 'bg-rose-600 hover:bg-rose-700 active:bg-rose-700',
    rowAmountClass: 'text-rose-600 dark:text-rose-400',
    amountPrefix: '',
  },
};

export interface TransactionListConfig<C extends string, TItem extends TransactionRecord<C>> {
  readonly tabId: TabId;
  readonly modalId: ModalId;
  readonly accent: 'emerald' | 'rose';
  readonly monthLabelId: string;
  readonly todayBtnId: string;
  readonly totalId: string;
  readonly filtersId: string;
  readonly listId: string;
  readonly monthTotalTitle: string;
  readonly emptyIcon: AppIconName;
  readonly emptyNounPlural: string;
  readonly emptyHint: string;
  readonly editAriaLabel: string;
  readonly deleteAriaLabel: string;
  readonly deletedToast: string;
  readonly filterAction: string;
  readonly editAction: string;
  readonly deleteAction: string;
  readonly subviewAction: string;
  readonly toggleZeroCategoriesAction: string;
  readonly catalog: CategoryCatalog<C>;
  readonly styles: Readonly<Record<C, CategoryVisualStyle>>;
  readonly getMonthItems: (ledger: LedgerData, monthKey: MonthKey, filter: C | 'ALL') => readonly TItem[];
  readonly getMonthTotalNio: (ledger: LedgerData, monthKey: MonthKey) => NioDecimalString;
  readonly findItemById: (ledger: LedgerData, id: string) => TItem | undefined;
  readonly deleteItem: (ledger: LedgerData, id: string) => DomainResult<LedgerData>;
  readonly restoreItem: (ledger: LedgerData, item: TItem) => DomainResult<LedgerData>;
  readonly renderAnalyticsHtml: (opts: {
    readonly ledger: LedgerData;
    readonly selectedMonthKey: MonthKey;
    readonly displayCurrency: CurrencyCode;
    readonly rate: Decimal;
    readonly showZeroCategories: boolean;
    readonly now: Date;
  }) => string;
}

export function renderTransactionFilterPillsHtml<C extends string>(
  filterAction: string,
  accent: 'emerald' | 'rose',
  totalCount: number,
  allActive: boolean,
  pills: readonly TransactionFilterPillVm<C>[],
): string {
  const theme = TRANSACTION_LIST_ACCENTS[accent];
  const allBtn = `
    <button type="button" data-action="${filterAction}" data-category="ALL"
      class="shrink-0 whitespace-nowrap min-h-9 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
        allActive
          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-xs'
          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800'
      }">
      Todas (${totalCount})
    </button>
  `;

  const catButtons = pills
    .map(
      (cat) => `
        <button type="button" data-action="${filterAction}" data-category="${cat.code}"
          class="shrink-0 whitespace-nowrap min-h-9 px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
            cat.isActive
              ? theme.activePillClass
              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800'
          }">
          <i data-lucide="${cat.icon}" class="w-3.5 h-3.5"></i>
          <span>${escapeHtml(cat.label)}${cat.count > 0 ? ` (${cat.count})` : ''}</span>
        </button>
      `,
    )
    .join('');

  return allBtn + catButtons;
}

export function renderTransactionsListHtml(
  opts: {
    readonly accent: 'emerald' | 'rose';
    readonly emptyIcon: AppIconName;
    readonly emptyNounPlural: string;
    readonly emptyHint: string;
    readonly editAction: string;
    readonly editAriaLabel: string;
    readonly deleteAction: string;
    readonly deleteAriaLabel: string;
  },
  rows: readonly TransactionRowVm[],
  emptyLabel: string,
): string {
  if (rows.length === 0) {
    return `
      <div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="${opts.emptyIcon}" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Sin ${escapeHtml(opts.emptyNounPlural)} ${escapeHtml(emptyLabel)}</p>
        <p class="text-xs mt-1">${escapeHtml(opts.emptyHint)}</p>
      </div>
    `;
  }

  const theme = TRANSACTION_LIST_ACCENTS[opts.accent];
  const groups: { readonly label: string; readonly items: TransactionRowVm[] }[] = [];
  for (const row of rows) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.label === row.dateGroup) {
      lastGroup.items.push(row);
    } else {
      groups.push({ label: row.dateGroup, items: [row] });
    }
  }

  return groups
    .map(
      (group) => `
        <div class="space-y-1.5">
          <h3 class="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${escapeHtml(group.label)}</h3>
          <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            ${group.items
              .map(
                (item) => `
                  <div class="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                    <div class="flex items-center gap-3 min-w-0 flex-1">
                      <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.badgeClass}">
                        <i data-lucide="${item.categoryIcon}" class="w-4 h-4"></i>
                      </div>
                      <div class="min-w-0 flex-1">
                        <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.detail)}</p>
                        <p class="text-xs text-slate-400 truncate">${escapeHtml(item.categoryLabel)}${item.accountName ? ` · ${escapeHtml(item.accountName)}` : ''} · ${escapeHtml(item.formattedDate)}</p>
                      </div>
                    </div>
                    <div class="flex items-center gap-0.5 shrink-0">
                      <span class="text-sm font-bold ${theme.rowAmountClass} tabular-nums mr-1">${theme.amountPrefix}${escapeHtml(item.formattedAmount)}</span>
                      <button type="button" data-action="${opts.editAction}" data-id="${escapeHtml(item.id)}"
                        aria-label="${escapeHtml(opts.editAriaLabel)}"
                        class="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl transition-colors cursor-pointer">
                        <i data-lucide="pencil" class="w-4 h-4"></i>
                      </button>
                      <button type="button" data-action="${opts.deleteAction}" data-id="${escapeHtml(item.id)}"
                        aria-label="${escapeHtml(opts.deleteAriaLabel)}"
                        class="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl transition-colors cursor-pointer">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                      </button>
                    </div>
                  </div>
                `,
              )
              .join('')}
          </div>
        </div>
      `,
    )
    .join('');
}

export class TransactionListView<C extends string, TItem extends TransactionRecord<C>> implements AppView {
  readonly tabId: TabId;
  private selectedCategoryFilter: C | 'ALL' = 'ALL';
  private activeSubview: TransactionSubview = 'list';
  private showZeroCategories = false;

  constructor(private readonly config: TransactionListConfig<C, TItem>) {
    this.tabId = config.tabId;
  }

  renderTemplate(): string {
    const cfg = this.config;
    const theme = TRANSACTION_LIST_ACCENTS[cfg.accent];
    return `
      <section id="view-${cfg.tabId}" class="hidden p-4 lg:p-8 space-y-3.5 lg:space-y-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <div class="lg:col-span-5 px-2 py-2 flex items-center justify-between gap-2">
            ${renderMonthNavigatorHtml(cfg.monthLabelId, cfg.todayBtnId)}
          </div>
          <div class="lg:col-span-7 flex items-center justify-between px-4 py-3.5 gap-3">
            <div>
              <span class="text-xs font-medium text-slate-500 dark:text-slate-400">${escapeHtml(cfg.monthTotalTitle)}</span>
              <div id="${cfg.totalId}" class="text-xl font-extrabold ${theme.totalTextClass} tabular-nums">C$ 0</div>
            </div>
            <button type="button" data-action="open-modal" data-modal="${cfg.modalId}"
              class="min-h-11 px-4 ${theme.addButtonClass} text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Registrar</span>
            </button>
          </div>
        </div>

        <div class="bg-slate-200/70 dark:bg-slate-800/80 p-1 rounded-2xl grid grid-cols-2 gap-1 lg:max-w-sm">
          <button type="button" id="${cfg.tabId}-subview-list" data-action="${cfg.subviewAction}" data-subview="list" data-active="true" aria-pressed="true"
            class="min-h-9 py-1.5 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 ${theme.activeSubviewClass} data-[active=true]:shadow-xs inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer">
            <i data-lucide="${cfg.emptyIcon}" class="w-3.5 h-3.5"></i>
            <span>Movimientos</span>
          </button>
          <button type="button" id="${cfg.tabId}-subview-analytics" data-action="${cfg.subviewAction}" data-subview="analytics" data-active="false" aria-pressed="false"
            class="min-h-9 py-1.5 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 ${theme.activeSubviewClass} data-[active=true]:shadow-xs inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer">
            <i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>
            <span>Análisis</span>
          </button>
        </div>

        <div id="${cfg.tabId}-panel-list" class="space-y-3.5 lg:space-y-4">
          ${renderCategoryFilterStripHtml(cfg.filtersId)}
          <div id="${cfg.listId}" class="space-y-4"></div>
        </div>

        <div id="${cfg.tabId}-panel-analytics" class="hidden space-y-4 lg:space-y-5"></div>
      </section>
    `;
  }

  render(ctx: AppViewContext): void {
    const cfg = this.config;
    const ledger = ctx.getLedger();
    const prefs = ctx.getPreferences();
    const selectedMonthKey = ctx.getSelectedMonthKey();
    const now = new Date();
    const currentMonthKey = toLocalMonthKey(now);
    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);

    byId(cfg.monthLabelId).textContent = formatMonthLabel(selectedMonthKey, false);
    updateReturnToCurrentMonthButton(cfg.todayBtnId, selectedMonthKey, currentMonthKey);

    const monthTotalNio = cfg.getMonthTotalNio(ledger, selectedMonthKey);
    byId(cfg.totalId).textContent = MoneyService.formatDisplay(monthTotalNio, prefs.displayCurrency, rate);

    const isList = this.activeSubview === 'list';
    setActiveAttr(byId(`${cfg.tabId}-subview-list`), isList, 'aria-pressed');
    setActiveAttr(byId(`${cfg.tabId}-subview-analytics`), !isList, 'aria-pressed');
    byId(`${cfg.tabId}-panel-list`).classList.toggle('hidden', !isList);
    byId(`${cfg.tabId}-panel-analytics`).classList.toggle('hidden', isList);

    if (!isList) {
      // Lazy analytics rendering: only compute dashboard when user opens the Análisis subview
      byId(`${cfg.tabId}-panel-analytics`).innerHTML = cfg.renderAnalyticsHtml({
        ledger,
        selectedMonthKey,
        displayCurrency: prefs.displayCurrency,
        rate,
        showZeroCategories: this.showZeroCategories,
        now,
      });
      return;
    }

    const accountMap = new Map(ledger.accounts.map((acc) => [acc.id, acc]));
    const monthItems = cfg.getMonthItems(ledger, selectedMonthKey, 'ALL');
    const countByCat = new Map<C, number>();
    for (const item of monthItems) {
      countByCat.set(item.category, (countByCat.get(item.category) ?? 0) + 1);
    }

    const pills: TransactionFilterPillVm<C>[] = cfg.catalog.list.map((cat) => ({
      code: cat.code,
      label: cat.label,
      icon: cfg.styles[cat.code].icon,
      count: countByCat.get(cat.code) ?? 0,
      isActive: this.selectedCategoryFilter === cat.code,
    }));

    byId(cfg.filtersId).innerHTML = renderTransactionFilterPillsHtml(
      cfg.filterAction,
      cfg.accent,
      monthItems.length,
      this.selectedCategoryFilter === 'ALL',
      pills,
    );

    const filtered =
      this.selectedCategoryFilter === 'ALL'
        ? monthItems
        : monthItems.filter((item) => item.category === this.selectedCategoryFilter);

    const rows: TransactionRowVm[] = filtered.map((item) => {
      const meta = cfg.catalog.map[item.category];
      const style = cfg.styles[item.category];
      const acc = accountMap.get(item.accountId);
      return {
        id: item.id,
        detail: item.detail,
        categoryLabel: meta.label,
        accountName: acc?.name ?? 'Cuenta',
        categoryIcon: style.icon,
        badgeClass: style.badgeClass,
        formattedAmount: MoneyService.formatNative(item.accountAmount, acc?.currency ?? CurrencyCode.NIO),
        formattedDate: formatShortDateTime(item.occurredAt),
        dateGroup: formatDateGroupLabel(item.occurredAt, now),
      };
    });

    const emptyLabel =
      this.selectedCategoryFilter === 'ALL'
        ? 'en este mes'
        : `en ${cfg.catalog.map[this.selectedCategoryFilter].label}`;

    byId(cfg.listId).innerHTML = renderTransactionsListHtml(
      {
        accent: cfg.accent,
        emptyIcon: cfg.emptyIcon,
        emptyNounPlural: cfg.emptyNounPlural,
        emptyHint: cfg.emptyHint,
        editAction: cfg.editAction,
        editAriaLabel: cfg.editAriaLabel,
        deleteAction: cfg.deleteAction,
        deleteAriaLabel: cfg.deleteAriaLabel,
      },
      rows,
      emptyLabel,
    );
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    const cfg = this.config;
    return {
      [cfg.subviewAction]: (el, ctx) => {
        const nextSubview = el.dataset.subview;
        if ((nextSubview === 'list' || nextSubview === 'analytics') && this.activeSubview !== nextSubview) {
          this.activeSubview = nextSubview;
          this.render(ctx);
          renderIcons(byId(`view-${cfg.tabId}`));
        }
      },
      [cfg.toggleZeroCategoriesAction]: (_el, ctx) => {
        this.showZeroCategories = !this.showZeroCategories;
        this.render(ctx);
        renderIcons(byId(`${cfg.tabId}-panel-analytics`));
      },
      [cfg.filterAction]: (el, ctx) => {
        const cat = el.dataset.category;
        if (cat === 'ALL' || cfg.catalog.isValid(cat)) {
          this.selectedCategoryFilter = cat;
          this.render(ctx);
          renderIcons(byId(`view-${cfg.tabId}`));
        }
      },
      [cfg.deleteAction]: (el, ctx) => {
        const id = el.dataset.id;
        if (!id) {
          return;
        }
        const ledger = ctx.getLedger();
        const deletedItem = cfg.findItemById(ledger, id);
        if (!deletedItem) {
          return;
        }
        const result = cfg.deleteItem(ledger, id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return;
        }
        ctx.dispatchLedger(result.value);
        ctx.showUndoToast(cfg.deletedToast, () => {
          const restored = cfg.restoreItem(ctx.getLedger(), deletedItem);
          if (!restored.ok) {
            ctx.showToast(restored.error, true);
            return;
          }
          ctx.dispatchLedger(restored.value);
        });
      },
    };
  }

  resetFilters(): void {
    this.selectedCategoryFilter = 'ALL';
    this.activeSubview = 'list';
    this.showZeroCategories = false;
  }
}
