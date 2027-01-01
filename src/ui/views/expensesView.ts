import { AnalyticsService } from '../../domain/analyticsService';
import { BudgetSummaryService } from '../../domain/budgetSummaryService';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES, isExpenseCategory } from '../../domain/categories';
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
import type { BudgetSummary } from '../../domain/dtos';
import { ExpenseCategory, ExpenseSubTab, ModalId, TabId } from '../../domain/enums';
import { ExpenseService } from '../../domain/expenseService';
import { MoneyService } from '../../domain/money';
import { EXPENSE_CATEGORY_STYLES } from '../categoryStyles';
import {
  byId,
  escapeHtml,
  resolveOptionalDetail,
  setActiveAttr,
  updateReturnToCurrentMonthButton,
} from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

export interface ExpenseFilterPillVm {
  readonly code: ExpenseCategory;
  readonly label: string;
  readonly icon: string;
  readonly count: number;
  readonly isActive: boolean;
}

export interface DailyExpenseRowVm {
  readonly id: string;
  readonly detail: string;
  readonly categoryLabel: string;
  readonly categoryIcon: string;
  readonly badgeClass: string;
  readonly formattedAmount: string;
  readonly formattedDate: string;
  readonly dateGroup: string;
}

export interface FixedExpenseRowVm {
  readonly id: string;
  readonly name: string;
  readonly pct: string;
  readonly inputVal: string;
  readonly formattedAmount?: string;
  readonly symbol: string;
  readonly isEditing?: boolean;
}

export function renderExpenseCategoryFilterPillsHtml(
  totalCount: number,
  allActive: boolean,
  pills: readonly ExpenseFilterPillVm[],
): string {
  const allBtn = `
    <button type="button" data-action="filter-daily-category" data-category="ALL"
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
        <button type="button" data-action="filter-daily-category" data-category="${cat.code}"
          class="shrink-0 whitespace-nowrap min-h-9 px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
            cat.isActive
              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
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

export function renderDailyExpensesListHtml(
  rows: readonly DailyExpenseRowVm[],
  emptyLabel: string,
): string {
  if (rows.length === 0) {
    return `
      <div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="calendar-days" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Sin gastos diarios ${escapeHtml(emptyLabel)}</p>
        <p class="text-xs mt-1">Toca "+ Registrar" para anotar tu compra o gasto variable.</p>
      </div>
    `;
  }

  const groups: { readonly label: string; readonly items: DailyExpenseRowVm[] }[] = [];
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
                        <p class="text-xs text-slate-400 truncate">${escapeHtml(item.categoryLabel)} · ${escapeHtml(item.formattedDate)}</p>
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <span class="text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums">${escapeHtml(item.formattedAmount)}</span>
                      <button type="button" data-action="delete-daily-expense" data-id="${escapeHtml(item.id)}"
                        aria-label="Eliminar gasto diario"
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

export function renderFixedExpensesListHtml(rows: readonly FixedExpenseRowVm[]): string {
  if (rows.length === 0) {
    return `
      <div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="receipt" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Sin gastos fijos registrados</p>
        <p class="text-xs mt-1">Toca "+ Agregar" para crear tu presupuesto mensual fijo.</p>
      </div>
    `;
  }

  return `
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
      ${rows
        .map((exp) => {
          const amountLabel = exp.formattedAmount ?? `${exp.symbol} ${exp.inputVal || '0'}`;
          return `
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div class="min-w-0 flex-1">
                <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(exp.name)}</h3>
                <span id="exp-pct-${escapeHtml(exp.id)}" class="text-xs text-slate-400">${exp.pct}% del ingreso</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${
                  exp.isEditing
                    ? `
                      <div class="relative w-28">
                        <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-bold text-slate-400">${exp.symbol}</span>
                        <input type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(exp.inputVal)}"
                          data-action="update-expense" data-id="${escapeHtml(exp.id)}"
                          aria-label="Editar monto de ${escapeHtml(exp.name)}"
                          class="w-full h-11 pl-7 pr-2 bg-white dark:bg-slate-800 border-2 border-emerald-500 rounded-xl text-base sm:text-sm font-bold text-right text-slate-900 dark:text-slate-100 tabular-nums outline-none">
                      </div>
                      <button type="button" data-action="finish-edit-expense" data-id="${escapeHtml(exp.id)}"
                        aria-label="Guardar monto"
                        class="w-11 h-11 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer">
                        <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                      </button>
                    `
                    : `
                      <button type="button" data-action="start-edit-expense" data-id="${escapeHtml(exp.id)}"
                        aria-label="Editar monto de ${escapeHtml(exp.name)}"
                        class="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-600 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums transition-colors cursor-pointer">
                        ${escapeHtml(amountLabel)}
                      </button>
                      <button type="button" data-action="delete-expense" data-id="${escapeHtml(exp.id)}"
                        aria-label="Eliminar gasto"
                        class="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 active:text-rose-600 active:bg-rose-50 dark:active:bg-rose-950/60 rounded-xl transition-colors cursor-pointer">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                      </button>
                    `
                }
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderExpenseCategoryPickerGridHtml(selectedCategory: ExpenseCategory): string {
  return EXPENSE_CATEGORIES.map((cat) => {
    const isSelected = cat.code === selectedCategory;
    const style = EXPENSE_CATEGORY_STYLES[cat.code];
    return `
      <button type="button" data-action="pick-daily-category" data-category="${cat.code}"
        title="${escapeHtml(cat.label)}" aria-label="${escapeHtml(cat.label)}" aria-pressed="${isSelected}"
        class="flex flex-col items-center justify-center gap-1 p-2 rounded-xl border min-h-[64px] transition-all cursor-pointer ${
          isSelected
            ? 'border-rose-500 bg-rose-50/90 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200 ring-1 ring-rose-500/30'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-700'
        }">
        <span class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${style.badgeClass}">
          <i data-lucide="${style.icon}" class="w-4 h-4"></i>
        </span>
        <span class="text-xs font-semibold leading-tight text-center truncate w-full">${escapeHtml(style.shortLabel)}</span>
      </button>
    `;
  }).join('');
}

export class ExpensesView implements AppView {
  readonly tabId = TabId.GASTOS;
  private activeSubTab: ExpenseSubTab = ExpenseSubTab.DAILY;
  private selectedCategoryFilter: ExpenseCategory | 'ALL' = 'ALL';
  private selectedFormCategory: ExpenseCategory = ExpenseCategory.ALIMENTACION;
  private editingExpenseId: string | null = null;

  bindEvents(ctx: AppViewContext): void {
    const occurredAtInput = byId<HTMLInputElement>('daily-expense-occurred-at');
    const syncDateChipLabel = () => {
      const chipLabel = document.getElementById('daily-expense-date-chip-label');
      if (chipLabel) {
        chipLabel.textContent = formatQuickDateChipLabel(occurredAtInput.value);
      }
    };
    occurredAtInput.addEventListener('input', syncDateChipLabel);
    occurredAtInput.addEventListener('change', syncDateChipLabel);

    ctx.registerModalBeforeOpen(ModalId.ADD_DAILY_EXPENSE, () => {
      occurredAtInput.value = toDateTimeLocalInputValue(new Date());
      document.getElementById('daily-expense-date-field')?.classList.add('hidden');
      document.getElementById('btn-daily-expense-date-chip')?.setAttribute('aria-expanded', 'false');
      syncDateChipLabel();
      this.syncDetailPlaceholder();
      this.renderCategoryPicker();
      renderIcons();
    });

    const dailyExpenseForm = byId<HTMLFormElement>('daily-expense-form');
    dailyExpenseForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const detailInput = byId<HTMLInputElement>('daily-expense-detail');
      const amountInput = byId<HTMLInputElement>('daily-expense-amount');

      const detail = resolveOptionalDetail(detailInput.value, CATEGORY_META_MAP[this.selectedFormCategory].label);
      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const result = ExpenseService.addDailyExpense(ctx.getState(), {
        detail,
        amountDisplay: amountInput.value,
        category: this.selectedFormCategory,
        occurredAtIso,
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      ctx.setSelectedMonthKey(isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date()));
      dailyExpenseForm.reset();

      ctx.closeModal(ModalId.ADD_DAILY_EXPENSE);
      ctx.commitState(result.value);
      this.setSubTab(ExpenseSubTab.DAILY);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.switchTab(TabId.GASTOS);
      ctx.renderActiveView();
      ctx.showToast(`Gasto "${detail}" registrado`);
    });

    const expenseForm = byId<HTMLFormElement>('expense-form');
    expenseForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('expense-name');
      const amountInput = byId<HTMLInputElement>('expense-amount');

      const result = ExpenseService.addExpense(ctx.getState(), {
        name: nameInput.value,
        amountDisplay: amountInput.value,
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const addedName = nameInput.value.trim();
      expenseForm.reset();

      ctx.closeModal(ModalId.ADD_EXPENSE);
      ctx.commitState(result.value);
      this.setSubTab(ExpenseSubTab.FIXED);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.switchTab(TabId.GASTOS);
      ctx.renderActiveView();
      ctx.showToast(`Gasto fijo "${addedName}" agregado`);
    });
  }

  setSubTab(subtab: ExpenseSubTab): void {
    this.activeSubTab = subtab;
    const isDaily = subtab === ExpenseSubTab.DAILY;
    setActiveAttr(byId('subtab-btn-daily'), isDaily, 'aria-pressed');
    setActiveAttr(byId('subtab-btn-fixed'), !isDaily, 'aria-pressed');
    byId('expenses-subview-daily').classList.toggle('hidden', !isDaily);
    byId('expenses-subview-fixed').classList.toggle('hidden', isDaily);
  }

  render(ctx: AppViewContext, summary: BudgetSummary): void {
    this.setSubTab(this.activeSubTab);
    this.renderDailySection(ctx);
    this.renderFixedSection(ctx, summary);
  }

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'switch-expense-subtab': {
        const subtab = el.dataset.subtab;
        if (subtab === ExpenseSubTab.DAILY || subtab === ExpenseSubTab.FIXED) {
          this.setSubTab(subtab);
        }
        return true;
      }
      case 'filter-daily-category': {
        const cat = el.dataset.category;
        if (cat === 'ALL' || isExpenseCategory(cat)) {
          this.selectedCategoryFilter = cat;
          this.renderDailySection(ctx);
          renderIcons();
        }
        return true;
      }
      case 'pick-daily-category': {
        const cat = el.dataset.category;
        if (isExpenseCategory(cat)) {
          this.selectedFormCategory = cat;
          this.syncDetailPlaceholder();
          this.renderCategoryPicker();
          renderIcons();
        }
        return true;
      }
      case 'start-edit-expense': {
        const id = el.dataset.id;
        if (id) {
          this.editingExpenseId = id;
          this.renderFixedSection(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
          renderIcons();
          window.requestAnimationFrame(() => {
            const input = document.querySelector<HTMLInputElement>(
              `input[data-action="update-expense"][data-id="${id}"]`,
            );
            input?.focus();
            input?.select();
          });
        }
        return true;
      }
      case 'finish-edit-expense': {
        ctx.flushPendingSave();
        this.editingExpenseId = null;
        this.renderFixedSection(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
        renderIcons();
        return true;
      }
      case 'delete-daily-expense': {
        const id = el.dataset.id;
        if (id) {
          const previousState = ctx.getState();
          ctx.commitState(ExpenseService.deleteDailyExpense(previousState, id));
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
          ctx.showUndoToast('Gasto diario eliminado', () => {
            ctx.commitState(previousState);
            ctx.markViewsDirty();
            ctx.refreshShell();
            ctx.renderActiveView();
          });
        }
        return true;
      }
      case 'delete-expense': {
        const id = el.dataset.id;
        if (id) {
          const previousState = ctx.getState();
          this.editingExpenseId = null;
          ctx.commitState(ExpenseService.deleteExpense(previousState, id));
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
          ctx.showUndoToast('Gasto fijo eliminado', () => {
            ctx.commitState(previousState);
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

  handleInlineInput(action: string, id: string, value: string, ctx: AppViewContext): boolean {
    if (action !== 'update-expense') {
      return false;
    }
    const result = ExpenseService.updateExpenseAmount(ctx.getState(), id, value);
    if (!result.ok) {
      return true;
    }

    const nextState = result.value;
    ctx.commitInlineState(nextState);
    const summary = BudgetSummaryService.calculateSummary(nextState);
    ctx.markViewsDirty([TabId.RESUMEN, TabId.ANALISIS, TabId.CONFIGURACION]);
    ctx.refreshShell(summary);

    const rate = MoneyService.parseDecimal(nextState.exchangeRateNioPerUsd);
    byId('tab-expenses-total').textContent = MoneyService.formatDisplay(
      summary.totalExpensesNio,
      nextState.displayCurrency,
      rate,
    );

    const updated = nextState.expenses.find((e) => e.id === id);
    const pctEl = document.getElementById(`exp-pct-${id}`);
    if (updated && pctEl) {
      const pct = BudgetSummaryService.calculatePercentOfTotal(updated.amountNio, summary.totalIncomeNio);
      pctEl.textContent = `${pct}% del ingreso`;
    }
    return true;
  }

  handleInlineFocusOut(action: string, id: string, inputEl: HTMLInputElement, ctx: AppViewContext): boolean {
    if (action !== 'update-expense') {
      return false;
    }
    if (MoneyService.tryParseNonNegative(inputEl.value) !== null) {
      ctx.flushPendingSave();
    } else {
      ctx.showToast('Se mantuvo el monto anterior (valor vacío o inválido)', true);
    }
    if (this.editingExpenseId === id) {
      this.editingExpenseId = null;
      this.renderFixedSection(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
      renderIcons();
    }
    return true;
  }

  resetFilters(): void {
    this.selectedCategoryFilter = 'ALL';
    this.editingExpenseId = null;
  }

  private syncDetailPlaceholder(): void {
    const detailInput = document.getElementById('daily-expense-detail') as HTMLInputElement | null;
    if (detailInput) {
      detailInput.placeholder = `Nota opcional (vacío: "${CATEGORY_META_MAP[this.selectedFormCategory].label}")`;
    }
  }

  private renderCategoryPicker(): void {
    byId('daily-category-grid').innerHTML = renderExpenseCategoryPickerGridHtml(this.selectedFormCategory);
  }

  private renderDailySection(ctx: AppViewContext): void {
    const state = ctx.getState();
    const selectedMonthKey = ctx.getSelectedMonthKey();
    const currentMonthKey = toLocalMonthKey(new Date());
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);

    byId('daily-month-label').textContent = formatMonthLabel(selectedMonthKey, false);
    updateReturnToCurrentMonthButton('btn-daily-today', selectedMonthKey, currentMonthKey);

    const monthDailyTotalNio = AnalyticsService.calculateMonthDailyTotalNio(
      state.dailyExpenses,
      selectedMonthKey,
    );
    byId('tab-daily-total').textContent = MoneyService.formatDisplay(
      monthDailyTotalNio,
      state.displayCurrency,
      rate,
    );

    const breakdown = AnalyticsService.calculateCategoryBreakdown(state.dailyExpenses, selectedMonthKey);
    const countByCat = new Map<ExpenseCategory, number>();
    let totalCount = 0;
    for (const item of breakdown) {
      countByCat.set(item.category, item.count);
      totalCount += item.count;
    }

    const pills: ExpenseFilterPillVm[] = EXPENSE_CATEGORIES.map((cat) => ({
      code: cat.code,
      label: cat.label,
      icon: EXPENSE_CATEGORY_STYLES[cat.code].icon,
      count: countByCat.get(cat.code) ?? 0,
      isActive: this.selectedCategoryFilter === cat.code,
    }));

    byId('daily-category-filters').innerHTML = renderExpenseCategoryFilterPillsHtml(
      totalCount,
      this.selectedCategoryFilter === 'ALL',
      pills,
    );

    const now = new Date();
    const items = AnalyticsService.getDailyExpensesForMonth(
      state.dailyExpenses,
      selectedMonthKey,
      this.selectedCategoryFilter,
    );
    const rows: DailyExpenseRowVm[] = items.map((item) => {
      const meta = CATEGORY_META_MAP[item.category];
      const style = EXPENSE_CATEGORY_STYLES[item.category];
      return {
        id: item.id,
        detail: item.detail,
        categoryLabel: meta.label,
        categoryIcon: style.icon,
        badgeClass: style.badgeClass,
        formattedAmount: MoneyService.formatDisplay(item.amountNio, state.displayCurrency, rate),
        formattedDate: formatShortDateTime(item.occurredAt),
        dateGroup: formatDateGroupLabel(item.occurredAt, now),
      };
    });

    const emptyLabel =
      this.selectedCategoryFilter === 'ALL'
        ? 'en este mes'
        : `en ${CATEGORY_META_MAP[this.selectedCategoryFilter].label}`;
    byId('daily-expenses-list').innerHTML = renderDailyExpensesListHtml(rows, emptyLabel);
  }

  private renderFixedSection(ctx: AppViewContext, summary: BudgetSummary): void {
    const state = ctx.getState();
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const symbol = MoneyService.getCurrencySymbol(state.displayCurrency);

    byId('tab-expenses-total').textContent = MoneyService.formatDisplay(
      summary.totalExpensesNio,
      state.displayCurrency,
      rate,
    );

    const rows: FixedExpenseRowVm[] = state.expenses.map((exp) => ({
      id: exp.id,
      name: exp.name,
      pct: BudgetSummaryService.calculatePercentOfTotal(exp.amountNio, summary.totalIncomeNio),
      inputVal: MoneyService.formatInputValue(exp.amountNio, state.displayCurrency, rate),
      formattedAmount: MoneyService.formatDisplay(exp.amountNio, state.displayCurrency, rate),
      symbol,
      isEditing: this.editingExpenseId === exp.id,
    }));

    byId('expenses-list').innerHTML = renderFixedExpensesListHtml(rows);
  }
}
