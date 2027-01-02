import { AccountService } from '../../domain/accountService';
import { AnalyticsService } from '../../domain/analyticsService';
import {
  formatDateGroupLabel,
  formatMonthLabel,
  formatQuickDateChipLabel,
  formatShortDateTime,
  fromDateTimeLocalInputValue,
  isoToLocalMonthKey,
  toDateTimeLocalInputValue,
  toLocalMonthKey,
} from '../../domain/dateUtils';
import { CurrencyCode, IncomeCategory, ModalId, TabId } from '../../domain/enums';
import {
  INCOME_CATEGORIES,
  INCOME_CATEGORY_META_MAP,
  isIncomeCategory,
} from '../../domain/incomeCategories';
import { IncomeService } from '../../domain/incomeService';
import { MoneyService } from '../../domain/money';
import { renderAccountChipsHtml } from '../accountPicker';
import { INCOME_CATEGORY_STYLES } from '../categoryStyles';
import {
  byId,
  escapeHtml,
  resolveOptionalDetail,
  updateReturnToCurrentMonthButton,
} from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

export interface IncomeFilterPillVm {
  readonly code: IncomeCategory;
  readonly label: string;
  readonly icon: string;
  readonly count: number;
  readonly isActive: boolean;
}

export interface VariableIncomeRowVm {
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

export function renderIncomeCategoryFilterPillsHtml(
  totalCount: number,
  allActive: boolean,
  pills: readonly IncomeFilterPillVm[],
): string {
  const allBtn = `
    <button type="button" data-action="filter-income-category" data-category="ALL"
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
        <button type="button" data-action="filter-income-category" data-category="${cat.code}"
          class="shrink-0 whitespace-nowrap min-h-9 px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
            cat.isActive
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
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

export function renderVariableIncomesListHtml(
  rows: readonly VariableIncomeRowVm[],
  emptyLabel: string,
): string {
  if (rows.length === 0) {
    return `
      <div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="banknote" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Sin ingresos ${escapeHtml(emptyLabel)}</p>
        <p class="text-xs mt-1">Toca "+ Registrar" para anotar tu salario, bonos, ventas o abonos.</p>
      </div>
    `;
  }

  const groups: { readonly label: string; readonly items: VariableIncomeRowVm[] }[] = [];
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
                    <div class="flex items-center gap-1 shrink-0">
                      <span class="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">+${escapeHtml(item.formattedAmount)}</span>
                      <button type="button" data-action="delete-variable-income" data-id="${escapeHtml(item.id)}"
                        aria-label="Eliminar ingreso"
                        class="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl transition-colors cursor-pointer">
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

export function renderIncomeCategoryPickerGridHtml(selectedCategory: IncomeCategory): string {
  return INCOME_CATEGORIES.map((cat) => {
    const isSelected = cat.code === selectedCategory;
    const style = INCOME_CATEGORY_STYLES[cat.code];
    return `
      <button type="button" data-action="pick-var-income-category" data-category="${cat.code}"
        title="${escapeHtml(cat.label)}" aria-label="${escapeHtml(cat.label)}" aria-pressed="${isSelected}"
        class="min-h-9 px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
          isSelected
            ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800'
        }">
        <i data-lucide="${style.icon}" class="w-3.5 h-3.5 shrink-0"></i>
        <span>${escapeHtml(style.shortLabel)}</span>
      </button>
    `;
  }).join('');
}

export class IncomesView implements AppView {
  readonly tabId = TabId.INGRESOS;
  private selectedCategoryFilter: IncomeCategory | 'ALL' = 'ALL';
  private selectedFormCategory: IncomeCategory = IncomeCategory.SALARIO;
  private selectedAccountId = '';

  bindEvents(ctx: AppViewContext): void {
    const occurredAtInput = byId<HTMLInputElement>('variable-income-occurred-at');
    const syncDateChipLabel = () => {
      const chipLabel = document.getElementById('variable-income-date-chip-label');
      if (chipLabel) {
        chipLabel.textContent = formatQuickDateChipLabel(occurredAtInput.value);
      }
    };
    occurredAtInput.addEventListener('input', syncDateChipLabel);
    occurredAtInput.addEventListener('change', syncDateChipLabel);

    ctx.registerModalBeforeOpen(ModalId.ADD_VARIABLE_INCOME, () => {
      this.selectedAccountId = ctx.getPreferredAccountId();
      occurredAtInput.value = toDateTimeLocalInputValue(new Date());
      document.getElementById('variable-income-date-field')?.classList.add('hidden');
      document.getElementById('btn-variable-income-date-chip')?.setAttribute('aria-expanded', 'false');
      syncDateChipLabel();
      this.syncDetailPlaceholder();
      this.renderCategoryPicker();
      this.renderAccountPicker(ctx);
      renderIcons();
    });

    const varIncomeForm = byId<HTMLFormElement>('variable-income-form');
    varIncomeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const detailInput = byId<HTMLInputElement>('variable-income-detail');
      const amountInput = byId<HTMLInputElement>('variable-income-amount');

      const detail = resolveOptionalDetail(
        detailInput.value,
        INCOME_CATEGORY_META_MAP[this.selectedFormCategory].label,
      );
      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const result = IncomeService.addVariableIncome(ctx.getState(), {
        accountId: this.selectedAccountId,
        detail,
        amountDisplay: amountInput.value,
        category: this.selectedFormCategory,
        occurredAtIso,
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      ctx.setPreferredAccountId(this.selectedAccountId);
      ctx.setSelectedMonthKey(isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date()));
      varIncomeForm.reset();

      ctx.closeModal(ModalId.ADD_VARIABLE_INCOME);
      ctx.commitState(result.value);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.switchTab(TabId.INGRESOS);
      ctx.renderActiveView();
      ctx.showToast(`Ingreso "${detail}" registrado`);
    });
  }

  render(ctx: AppViewContext): void {
    const state = ctx.getState();
    const selectedMonthKey = ctx.getSelectedMonthKey();
    const currentMonthKey = toLocalMonthKey(new Date());
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const accountMap = new Map(state.accounts.map((acc) => [acc.id, acc]));

    byId('income-month-label').textContent = formatMonthLabel(selectedMonthKey, false);
    updateReturnToCurrentMonthButton('btn-income-today', selectedMonthKey, currentMonthKey);

    const monthTotalNio = AnalyticsService.calculateMonthVariableIncomeTotalNio(
      state.variableIncomes,
      selectedMonthKey,
    );
    byId('tab-variable-incomes-total').textContent = MoneyService.formatDisplay(
      monthTotalNio,
      state.displayCurrency,
      rate,
    );

    const monthItems = AnalyticsService.getVariableIncomesForMonth(state.variableIncomes, selectedMonthKey);
    const countByCat = new Map<IncomeCategory, number>();
    for (const item of monthItems) {
      countByCat.set(item.category, (countByCat.get(item.category) ?? 0) + 1);
    }

    const pills: IncomeFilterPillVm[] = INCOME_CATEGORIES.map((cat) => ({
      code: cat.code,
      label: cat.label,
      icon: INCOME_CATEGORY_STYLES[cat.code].icon,
      count: countByCat.get(cat.code) ?? 0,
      isActive: this.selectedCategoryFilter === cat.code,
    }));

    byId('income-category-filters').innerHTML = renderIncomeCategoryFilterPillsHtml(
      monthItems.length,
      this.selectedCategoryFilter === 'ALL',
      pills,
    );

    const now = new Date();
    const filtered = AnalyticsService.getVariableIncomesForMonth(
      state.variableIncomes,
      selectedMonthKey,
      this.selectedCategoryFilter,
    );
    const rows: VariableIncomeRowVm[] = filtered.map((item) => {
      const meta = INCOME_CATEGORY_META_MAP[item.category];
      const style = INCOME_CATEGORY_STYLES[item.category];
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
        : `en ${INCOME_CATEGORY_META_MAP[this.selectedCategoryFilter].label}`;
    byId('variable-incomes-list').innerHTML = renderVariableIncomesListHtml(rows, emptyLabel);
  }

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'filter-income-category': {
        const cat = el.dataset.category;
        if (cat === 'ALL' || isIncomeCategory(cat)) {
          this.selectedCategoryFilter = cat;
          this.render(ctx);
          renderIcons();
        }
        return true;
      }
      case 'pick-var-income-category': {
        const cat = el.dataset.category;
        if (isIncomeCategory(cat)) {
          this.selectedFormCategory = cat;
          this.syncDetailPlaceholder();
          this.renderCategoryPicker();
          renderIcons();
        }
        return true;
      }
      case 'pick-income-account': {
        const accountId = el.dataset.accountId;
        if (accountId) {
          this.selectedAccountId = accountId;
          ctx.setPreferredAccountId(accountId);
          this.renderAccountPicker(ctx);
          renderIcons();
        }
        return true;
      }
      case 'delete-variable-income': {
        const id = el.dataset.id;
        if (id) {
          const state = ctx.getState();
          const deletedItem = state.variableIncomes.find((item) => item.id === id);
          if (!deletedItem) {
            return true;
          }
          const result = IncomeService.deleteVariableIncome(state, id);
          if (!result.ok) {
            ctx.showToast(result.error, true);
            return true;
          }
          ctx.commitState(result.value);
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
          ctx.showUndoToast('Ingreso eliminado', () => {
            const restored = IncomeService.restoreVariableIncome(ctx.getState(), deletedItem);
            if (!restored.ok) {
              ctx.showToast(restored.error, true);
              return;
            }
            ctx.commitState(restored.value);
            ctx.markViewsDirty();
            ctx.refreshShell();
            ctx.renderActiveView();
          });
        }
        return true;
      }
      default:
        return false;
    }
  }

  resetFilters(): void {
    this.selectedCategoryFilter = 'ALL';
  }

  private syncDetailPlaceholder(): void {
    const detailInput = document.getElementById('variable-income-detail') as HTMLInputElement | null;
    if (detailInput) {
      detailInput.placeholder = `Nota opcional (vacío: "${INCOME_CATEGORY_META_MAP[this.selectedFormCategory].label}")`;
    }
  }

  private renderCategoryPicker(): void {
    byId('variable-income-category-grid').innerHTML = renderIncomeCategoryPickerGridHtml(
      this.selectedFormCategory,
    );
  }

  private renderAccountPicker(ctx: AppViewContext): void {
    const state = ctx.getState();
    const activeBalances = AccountService.calculateAccountBalances(state).filter((b) => !b.account.isArchived);
    const chosen =
      activeBalances.find((b) => b.account.id === this.selectedAccountId) ?? activeBalances[0];
    if (!chosen) {
      return;
    }
    this.selectedAccountId = chosen.account.id;
    byId('variable-income-account-grid').innerHTML = renderAccountChipsHtml(
      activeBalances,
      this.selectedAccountId,
      'pick-income-account',
      'emerald',
    );
    byId('variable-income-currency-symbol').textContent = MoneyService.getCurrencySymbol(
      chosen.account.currency,
    );
  }
}
