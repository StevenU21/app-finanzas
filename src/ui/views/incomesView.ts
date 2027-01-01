import { AnalyticsService } from '../../domain/analyticsService';
import { BudgetSummaryService } from '../../domain/budgetSummaryService';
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
import { IncomeCategory, IncomeSubTab, ModalId, TabId } from '../../domain/enums';
import {
  INCOME_CATEGORIES,
  INCOME_CATEGORY_META_MAP,
  isIncomeCategory,
} from '../../domain/incomeCategories';
import { IncomeService } from '../../domain/incomeService';
import { MoneyService } from '../../domain/money';
import { INCOME_CATEGORY_STYLES } from '../categoryStyles';
import {
  byId,
  escapeHtml,
  resolveOptionalDetail,
  setActiveAttr,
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
  readonly categoryIcon: string;
  readonly badgeClass: string;
  readonly formattedAmount: string;
  readonly formattedDate: string;
  readonly dateGroup: string;
}

export interface FixedIncomeRowVm {
  readonly id: string;
  readonly name: string;
  readonly categoryLabel: string;
  readonly categoryIcon: string;
  readonly badgeClass: string;
  readonly pct: string;
  readonly inputVal: string;
  readonly formattedAmount?: string;
  readonly symbol: string;
  readonly isEditing?: boolean;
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
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Sin ingresos variables ${escapeHtml(emptyLabel)}</p>
        <p class="text-xs mt-1">Toca "+ Registrar" para anotar bonos, regalos, ventas o abonos.</p>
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
                        <p class="text-xs text-slate-400 truncate">${escapeHtml(item.categoryLabel)} · ${escapeHtml(item.formattedDate)}</p>
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <span class="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">+${escapeHtml(item.formattedAmount)}</span>
                      <button type="button" data-action="delete-variable-income" data-id="${escapeHtml(item.id)}"
                        aria-label="Eliminar ingreso variable"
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

export function renderFixedIncomesListHtml(rows: readonly FixedIncomeRowVm[]): string {
  if (rows.length === 0) {
    return `
      <div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
        <i data-lucide="briefcase" class="w-8 h-8 mx-auto mb-2 opacity-40"></i>
        <p class="text-sm font-semibold text-slate-600 dark:text-slate-300">Sin ingresos fijos registrados</p>
        <p class="text-xs mt-1">Toca "+ Agregar" para registrar tu salario o ingreso mensual fijo.</p>
      </div>
    `;
  }

  return `
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
      ${rows
        .map((inc) => {
          const amountLabel = inc.formattedAmount ?? `${inc.symbol} ${inc.inputVal || '0'}`;
          return `
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${inc.badgeClass}">
                  <i data-lucide="${inc.categoryIcon}" class="w-4 h-4"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(inc.name)}</h3>
                  <span id="finc-pct-${escapeHtml(inc.id)}" class="text-xs text-slate-400">${escapeHtml(inc.categoryLabel)} · ${inc.pct}% del mes</span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${
                  inc.isEditing
                    ? `
                      <div class="relative w-28">
                        <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center text-xs font-bold text-slate-400">${inc.symbol}</span>
                        <input type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(inc.inputVal)}"
                          data-action="update-fixed-income" data-id="${escapeHtml(inc.id)}"
                          aria-label="Editar monto de ${escapeHtml(inc.name)}"
                          class="w-full h-11 pl-7 pr-2 bg-white dark:bg-slate-800 border-2 border-emerald-500 rounded-xl text-base sm:text-sm font-bold text-right text-slate-900 dark:text-slate-100 tabular-nums outline-none">
                      </div>
                      <button type="button" data-action="finish-edit-fixed-income" data-id="${escapeHtml(inc.id)}"
                        aria-label="Guardar monto"
                        class="w-11 h-11 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer">
                        <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                      </button>
                    `
                    : `
                      <button type="button" data-action="start-edit-fixed-income" data-id="${escapeHtml(inc.id)}"
                        aria-label="Editar monto de ${escapeHtml(inc.name)}"
                        class="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-600 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums transition-colors cursor-pointer">
                        ${escapeHtml(amountLabel)}
                      </button>
                      <button type="button" data-action="delete-fixed-income" data-id="${escapeHtml(inc.id)}"
                        aria-label="Eliminar ingreso fijo"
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

export function renderIncomeCategoryPickerGridHtml(
  selectedCategory: IncomeCategory,
  actionName: 'pick-var-income-category' | 'pick-fixed-income-category',
): string {
  return INCOME_CATEGORIES.map((cat) => {
    const isSelected = cat.code === selectedCategory;
    const style = INCOME_CATEGORY_STYLES[cat.code];
    return `
      <button type="button" data-action="${actionName}" data-category="${cat.code}"
        title="${escapeHtml(cat.label)}" aria-label="${escapeHtml(cat.label)}" aria-pressed="${isSelected}"
        class="flex flex-col items-center justify-center gap-1 p-2 rounded-xl border min-h-[64px] transition-all cursor-pointer ${
          isSelected
            ? 'border-emerald-500 bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200 ring-1 ring-emerald-500/30'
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

export class IncomesView implements AppView {
  readonly tabId = TabId.INGRESOS;
  private activeSubTab: IncomeSubTab = IncomeSubTab.VARIABLE;
  private selectedCategoryFilter: IncomeCategory | 'ALL' = 'ALL';
  private selectedVarFormCategory: IncomeCategory = IncomeCategory.SALARIO;
  private selectedFixedFormCategory: IncomeCategory = IncomeCategory.SALARIO;
  private editingFixedIncomeId: string | null = null;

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
      occurredAtInput.value = toDateTimeLocalInputValue(new Date());
      document.getElementById('variable-income-date-field')?.classList.add('hidden');
      document.getElementById('btn-variable-income-date-chip')?.setAttribute('aria-expanded', 'false');
      syncDateChipLabel();
      this.syncVarDetailPlaceholder();
      this.renderVarCategoryPicker();
      renderIcons();
    });

    ctx.registerModalBeforeOpen(ModalId.ADD_FIXED_INCOME, () => {
      this.renderFixedCategoryPicker();
      renderIcons();
    });

    const varIncomeForm = byId<HTMLFormElement>('variable-income-form');
    varIncomeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const detailInput = byId<HTMLInputElement>('variable-income-detail');
      const amountInput = byId<HTMLInputElement>('variable-income-amount');

      const detail = resolveOptionalDetail(
        detailInput.value,
        INCOME_CATEGORY_META_MAP[this.selectedVarFormCategory].label,
      );
      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const result = IncomeService.addVariableIncome(ctx.getState(), {
        detail,
        amountDisplay: amountInput.value,
        category: this.selectedVarFormCategory,
        occurredAtIso,
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      ctx.setSelectedMonthKey(isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date()));
      varIncomeForm.reset();

      ctx.closeModal(ModalId.ADD_VARIABLE_INCOME);
      ctx.commitState(result.value);
      this.setSubTab(IncomeSubTab.VARIABLE);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.switchTab(TabId.INGRESOS);
      ctx.renderActiveView();
      ctx.showToast(`Ingreso "${detail}" registrado`);
    });

    const fixedIncomeForm = byId<HTMLFormElement>('fixed-income-form');
    fixedIncomeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('fixed-income-name');
      const amountInput = byId<HTMLInputElement>('fixed-income-amount');

      const result = IncomeService.addFixedIncome(ctx.getState(), {
        name: nameInput.value,
        amountDisplay: amountInput.value,
        category: this.selectedFixedFormCategory,
      });

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const addedName = nameInput.value.trim();
      fixedIncomeForm.reset();

      ctx.closeModal(ModalId.ADD_FIXED_INCOME);
      ctx.commitState(result.value);
      this.setSubTab(IncomeSubTab.FIXED);
      ctx.markViewsDirty();
      ctx.refreshShell();
      ctx.switchTab(TabId.INGRESOS);
      ctx.renderActiveView();
      ctx.showToast(`Ingreso fijo "${addedName}" agregado`);
    });
  }

  setSubTab(subtab: IncomeSubTab): void {
    this.activeSubTab = subtab;
    const isVariable = subtab === IncomeSubTab.VARIABLE;
    setActiveAttr(byId('income-subtab-btn-variable'), isVariable, 'aria-pressed');
    setActiveAttr(byId('income-subtab-btn-fixed'), !isVariable, 'aria-pressed');
    byId('incomes-subview-variable').classList.toggle('hidden', !isVariable);
    byId('incomes-subview-fixed').classList.toggle('hidden', isVariable);
  }

  render(ctx: AppViewContext, summary: BudgetSummary): void {
    this.setSubTab(this.activeSubTab);
    this.renderVariableSection(ctx);
    this.renderFixedSection(ctx, summary);
  }

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'switch-income-subtab': {
        const subtab = el.dataset.subtab;
        if (subtab === IncomeSubTab.VARIABLE || subtab === IncomeSubTab.FIXED) {
          this.setSubTab(subtab);
        }
        return true;
      }
      case 'filter-income-category': {
        const cat = el.dataset.category;
        if (cat === 'ALL' || isIncomeCategory(cat)) {
          this.selectedCategoryFilter = cat;
          this.renderVariableSection(ctx);
          renderIcons();
        }
        return true;
      }
      case 'pick-var-income-category': {
        const cat = el.dataset.category;
        if (isIncomeCategory(cat)) {
          this.selectedVarFormCategory = cat;
          this.syncVarDetailPlaceholder();
          this.renderVarCategoryPicker();
          renderIcons();
        }
        return true;
      }
      case 'pick-fixed-income-category': {
        const cat = el.dataset.category;
        if (isIncomeCategory(cat)) {
          this.selectedFixedFormCategory = cat;
          this.renderFixedCategoryPicker();
          renderIcons();
        }
        return true;
      }
      case 'start-edit-fixed-income': {
        const id = el.dataset.id;
        if (id) {
          this.editingFixedIncomeId = id;
          this.renderFixedSection(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
          renderIcons();
          window.requestAnimationFrame(() => {
            const input = document.querySelector<HTMLInputElement>(
              `input[data-action="update-fixed-income"][data-id="${id}"]`,
            );
            input?.focus();
            input?.select();
          });
        }
        return true;
      }
      case 'finish-edit-fixed-income': {
        ctx.flushPendingSave();
        this.editingFixedIncomeId = null;
        this.renderFixedSection(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
        renderIcons();
        return true;
      }
      case 'delete-variable-income': {
        const id = el.dataset.id;
        if (id) {
          const previousState = ctx.getState();
          ctx.commitState(IncomeService.deleteVariableIncome(previousState, id));
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
          ctx.showUndoToast('Ingreso variable eliminado', () => {
            ctx.commitState(previousState);
            ctx.markViewsDirty();
            ctx.refreshShell();
            ctx.renderActiveView();
          });
        }
        return true;
      }
      case 'delete-fixed-income': {
        const id = el.dataset.id;
        if (id) {
          const previousState = ctx.getState();
          this.editingFixedIncomeId = null;
          ctx.commitState(IncomeService.deleteFixedIncome(previousState, id));
          ctx.markViewsDirty();
          ctx.refreshShell();
          ctx.renderActiveView();
          ctx.showUndoToast('Ingreso fijo eliminado', () => {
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
    if (action !== 'update-fixed-income') {
      return false;
    }
    const result = IncomeService.updateFixedIncomeAmount(ctx.getState(), id, value);
    if (!result.ok) {
      return true;
    }

    const nextState = result.value;
    ctx.commitInlineState(nextState);
    const summary = BudgetSummaryService.calculateSummary(nextState);
    ctx.markViewsDirty([TabId.RESUMEN, TabId.ANALISIS, TabId.CONFIGURACION]);
    ctx.refreshShell(summary);

    const rate = MoneyService.parseDecimal(nextState.exchangeRateNioPerUsd);
    byId('tab-fixed-incomes-total').textContent = MoneyService.formatDisplay(
      summary.totalFixedIncomeNio,
      nextState.displayCurrency,
      rate,
    );

    const updated = nextState.fixedIncomes.find((i) => i.id === id);
    const pctEl = document.getElementById(`finc-pct-${id}`);
    if (updated && pctEl) {
      const pct = BudgetSummaryService.calculatePercentOfTotal(updated.amountNio, summary.totalIncomeNio);
      const labelPrefix = pctEl.textContent?.split('·')[0]?.trim() ?? '';
      pctEl.textContent = labelPrefix ? `${labelPrefix} · ${pct}% del mes` : `${pct}% del mes`;
    }
    return true;
  }

  handleInlineFocusOut(action: string, id: string, inputEl: HTMLInputElement, ctx: AppViewContext): boolean {
    if (action !== 'update-fixed-income') {
      return false;
    }
    if (MoneyService.tryParseNonNegative(inputEl.value) !== null) {
      ctx.flushPendingSave();
    } else {
      ctx.showToast('Se mantuvo el monto anterior (valor vacío o inválido)', true);
    }
    if (this.editingFixedIncomeId === id) {
      this.editingFixedIncomeId = null;
      this.renderFixedSection(ctx, BudgetSummaryService.calculateSummary(ctx.getState()));
      renderIcons();
    }
    return true;
  }

  resetFilters(): void {
    this.selectedCategoryFilter = 'ALL';
    this.editingFixedIncomeId = null;
  }

  private syncVarDetailPlaceholder(): void {
    const detailInput = document.getElementById('variable-income-detail') as HTMLInputElement | null;
    if (detailInput) {
      detailInput.placeholder = `Nota opcional (vacío: "${INCOME_CATEGORY_META_MAP[this.selectedVarFormCategory].label}")`;
    }
  }

  private renderVarCategoryPicker(): void {
    byId('variable-income-category-grid').innerHTML = renderIncomeCategoryPickerGridHtml(
      this.selectedVarFormCategory,
      'pick-var-income-category',
    );
  }

  private renderFixedCategoryPicker(): void {
    byId('fixed-income-category-grid').innerHTML = renderIncomeCategoryPickerGridHtml(
      this.selectedFixedFormCategory,
      'pick-fixed-income-category',
    );
  }

  private renderVariableSection(ctx: AppViewContext): void {
    const state = ctx.getState();
    const selectedMonthKey = ctx.getSelectedMonthKey();
    const currentMonthKey = toLocalMonthKey(new Date());
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);

    byId('income-month-label').textContent = formatMonthLabel(selectedMonthKey, false);
    updateReturnToCurrentMonthButton('btn-income-today', selectedMonthKey, currentMonthKey);

    const varTotalNio = AnalyticsService.calculateMonthVariableIncomeTotalNio(
      state.variableIncomes,
      selectedMonthKey,
    );
    byId('tab-variable-incomes-total').textContent = MoneyService.formatDisplay(
      varTotalNio,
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
        : `en ${INCOME_CATEGORY_META_MAP[this.selectedCategoryFilter].label}`;
    byId('variable-incomes-list').innerHTML = renderVariableIncomesListHtml(rows, emptyLabel);
  }

  private renderFixedSection(ctx: AppViewContext, summary: BudgetSummary): void {
    const state = ctx.getState();
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const symbol = MoneyService.getCurrencySymbol(state.displayCurrency);

    byId('tab-fixed-incomes-total').textContent = MoneyService.formatDisplay(
      summary.totalFixedIncomeNio,
      state.displayCurrency,
      rate,
    );

    const rows: FixedIncomeRowVm[] = state.fixedIncomes.map((inc) => {
      const meta = INCOME_CATEGORY_META_MAP[inc.category];
      const style = INCOME_CATEGORY_STYLES[inc.category];
      return {
        id: inc.id,
        name: inc.name,
        categoryLabel: meta.label,
        categoryIcon: style.icon,
        badgeClass: style.badgeClass,
        pct: BudgetSummaryService.calculatePercentOfTotal(inc.amountNio, summary.totalIncomeNio),
        inputVal: MoneyService.formatInputValue(inc.amountNio, state.displayCurrency, rate),
        formattedAmount: MoneyService.formatDisplay(inc.amountNio, state.displayCurrency, rate),
        symbol,
        isEditing: this.editingFixedIncomeId === inc.id,
      };
    });

    byId('fixed-incomes-list').innerHTML = renderFixedIncomesListHtml(rows);
  }
}
