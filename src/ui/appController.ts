import { AnalyticsService } from '../domain/analyticsService';
import { BackupService } from '../domain/backupService';
import { isExpenseCategory } from '../domain/categories';
import {
  formatMonthLabel,
  fromDateTimeLocalInputValue,
  isoToLocalMonthKey,
  shiftMonthKey,
  toDateTimeLocalInputValue,
  toLocalMonthKey,
} from '../domain/dateUtils';
import type { BudgetState } from '../domain/dtos';
import {
  AnalyticsMode,
  CurrencyCode,
  ExpenseCategory,
  ExpenseSubTab,
  IncomeCategory,
  IncomeSubTab,
  ModalId,
  TabId,
  ThemeMode,
} from '../domain/enums';
import { FinanceService } from '../domain/financeService';
import { isIncomeCategory } from '../domain/incomeCategories';
import { MoneyService } from '../domain/money';
import { syncAndroidStatusBarTheme } from '../native/androidBridge';
import { copyTextToClipboard, exportBackupFile } from '../native/backupBridge';
import type { BudgetRepository } from '../storage/budgetRepository';
import { renderIcons } from './icons';
import {
  buildAnalyticsDashboardHtml,
  buildBackupCurrentSummaryHtml,
  buildBackupImportPreviewHtml,
  buildCategoryFilterPillsHtml,
  buildCategoryPickerGridHtml,
  buildDailyExpensesListHtml,
  buildExpensesListHtml,
  buildFixedIncomesListHtml,
  buildGoalsListHtml,
  buildHomeNextGoalHtml,
  buildHomeRecentActivityHtml,
  buildIncomeAnalyticsDashboardHtml,
  buildIncomeCategoryFilterPillsHtml,
  buildIncomeCategoryPickerGridHtml,
  buildVariableIncomesListHtml,
} from './templates';

const THEME_CACHE_KEY = 'finanzameta_theme';

const TAB_ORDER: readonly TabId[] = [
  TabId.RESUMEN,
  TabId.INGRESOS,
  TabId.GASTOS,
  TabId.ANALISIS,
  TabId.METAS,
  TabId.CONFIGURACION,
];

const TAB_TITLES: Record<TabId, string> = {
  [TabId.RESUMEN]: 'FinanzaMeta',
  [TabId.INGRESOS]: 'Mis Ingresos',
  [TabId.GASTOS]: 'Mis Gastos',
  [TabId.ANALISIS]: 'Análisis Financiero',
  [TabId.METAS]: 'Metas de Ahorro',
  [TabId.CONFIGURACION]: 'Configuración',
};

const ALL_MODALS: readonly ModalId[] = [
  ModalId.ADD_FIXED_INCOME,
  ModalId.ADD_VARIABLE_INCOME,
  ModalId.ADD_EXPENSE,
  ModalId.ADD_DAILY_EXPENSE,
  ModalId.ADD_GOAL,
  ModalId.EXCHANGE_RATE,
  ModalId.RESET,
];

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

export class AppController {
  private state: BudgetState;
  private activeTab: TabId = TabId.RESUMEN;
  private activeIncomeSubTab: IncomeSubTab = IncomeSubTab.VARIABLE;
  private activeExpenseSubTab: ExpenseSubTab = ExpenseSubTab.DAILY;
  private selectedMonthKey: string = toLocalMonthKey(new Date());
  private lastKnownCurrentMonthKey: string = toLocalMonthKey(new Date());
  private selectedIncomeCategoryFilter: IncomeCategory | 'ALL' = 'ALL';
  private selectedCategoryFilter: ExpenseCategory | 'ALL' = 'ALL';
  private selectedVarIncomeFormCategory: IncomeCategory = IncomeCategory.SALARIO;
  private selectedFixedIncomeFormCategory: IncomeCategory = IncomeCategory.SALARIO;
  private selectedFormCategory: ExpenseCategory = ExpenseCategory.ALIMENTACION;
  private analyticsMode: AnalyticsMode = AnalyticsMode.EXPENSES;
  private analyticsChartMode: 'daily' | 'combined' = 'daily';
  private incomeChartMode: 'variable' | 'combined' = 'variable';
  private showZeroCategories = false;
  private tabHistory: TabId[] = [TabId.RESUMEN];
  private openModals = new Set<ModalId>();
  private pendingImportState: BudgetState | null = null;
  private toastTimer: number | undefined;
  private debouncedSaveTimer: number | undefined;
  private pendingDebouncedState: BudgetState | null = null;

  constructor(
    initialState: BudgetState,
    private readonly repository: BudgetRepository,
  ) {
    this.state = initialState;
  }

  init(): void {
    const snapshotted = FinanceService.captureMonthFixedSnapshot(this.state);
    if (snapshotted !== this.state) {
      this.persistAndSetState(snapshotted);
    }
    this.bindEvents();
    this.renderAll();
    renderIcons();
  }

  handleHardwareBack(): boolean {
    if (this.openModals.size > 0) {
      const lastOpen = Array.from(this.openModals).pop();
      if (lastOpen) {
        this.closeModal(lastOpen);
      }
      return true;
    }

    if (this.activeTab !== TabId.RESUMEN) {
      this.goBack();
      return true;
    }

    return false;
  }

  private reportSaveOutcome(savePromise: Promise<{ readonly ok: true } | { readonly ok: false; readonly error: string }>): void {
    void savePromise.then((result) => {
      if (!result.ok) {
        this.showToast('No se pudieron guardar los cambios. Revisa tu almacenamiento o exporta un respaldo.', true);
      }
    });
  }

  private persistAndSetState(nextState: BudgetState): void {
    if (this.debouncedSaveTimer !== undefined) {
      window.clearTimeout(this.debouncedSaveTimer);
      this.debouncedSaveTimer = undefined;
    }
    this.pendingDebouncedState = null;
    this.state = nextState;
    this.reportSaveOutcome(this.repository.save(nextState));
  }

  private scheduleDebouncedSave(nextState: BudgetState): void {
    this.state = nextState;
    this.pendingDebouncedState = nextState;
    if (this.debouncedSaveTimer !== undefined) {
      window.clearTimeout(this.debouncedSaveTimer);
    }
    this.debouncedSaveTimer = window.setTimeout(() => {
      this.flushPendingSave();
    }, 250);
  }

  private flushPendingSave(): void {
    if (this.debouncedSaveTimer !== undefined) {
      window.clearTimeout(this.debouncedSaveTimer);
      this.debouncedSaveTimer = undefined;
    }
    if (this.pendingDebouncedState) {
      const toSave = this.pendingDebouncedState;
      this.pendingDebouncedState = null;
      this.reportSaveOutcome(this.repository.save(toSave));
    }
  }

  private bindEvents(): void {
    const syncCurrentMonthIfRolledOver = () => {
      const now = new Date();
      const latestKey = toLocalMonthKey(now);
      if (latestKey !== this.lastKnownCurrentMonthKey) {
        if (this.selectedMonthKey === this.lastKnownCurrentMonthKey) {
          this.selectedMonthKey = latestKey;
        }
        this.lastKnownCurrentMonthKey = latestKey;
        const snapshotted = FinanceService.captureMonthFixedSnapshot(this.state, now);
        if (snapshotted !== this.state) {
          this.persistAndSetState(snapshotted);
        }
        this.renderAll();
      }
    };

    window.addEventListener('focus', syncCurrentMonthIfRolledOver);
    window.addEventListener('pagehide', () => this.flushPendingSave());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.flushPendingSave();
      } else if (document.visibilityState === 'visible') {
        syncCurrentMonthIfRolledOver();
      }
    });

    window.addEventListener('resize', () => {
      this.updateHeaderTitle(this.activeTab);
    });

    document.addEventListener(
      'wheel',
      (event) => {
        const target = event.target as HTMLElement | null;
        const scrollEl = target?.closest<HTMLElement>('[data-horizontal-scroll]');
        if (!scrollEl || scrollEl.scrollWidth <= scrollEl.clientWidth) {
          return;
        }
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.deltaY !== 0) {
          scrollEl.scrollLeft += event.deltaY;
          event.preventDefault();
        }
      },
      { passive: false },
    );

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.openModals.size > 0) {
        this.handleHardwareBack();
      }
    });

    document.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return;
      }

      const backdropModal = target.dataset.modalBackdrop as ModalId | undefined;
      if (backdropModal && ALL_MODALS.includes(backdropModal)) {
        this.closeModal(backdropModal);
        return;
      }

      const actionEl = target.closest<HTMLElement>('[data-action]');
      if (!actionEl) {
        return;
      }

      const action = actionEl.dataset.action;
      switch (action) {
        case 'go-back':
          this.goBack();
          break;
        case 'switch-tab': {
          const tab = actionEl.dataset.tab as TabId | undefined;
          if (tab && TAB_ORDER.includes(tab)) {
            this.switchTab(tab);
          }
          break;
        }
        case 'switch-income-subtab': {
          const subtab = actionEl.dataset.subtab as IncomeSubTab | undefined;
          if (subtab === IncomeSubTab.VARIABLE || subtab === IncomeSubTab.FIXED) {
            this.setIncomeSubTab(subtab);
          }
          break;
        }
        case 'open-expenses-subtab': {
          const subtab = actionEl.dataset.subtab as ExpenseSubTab | undefined;
          if (subtab === ExpenseSubTab.DAILY || subtab === ExpenseSubTab.FIXED) {
            this.setExpenseSubTab(subtab);
          }
          this.switchTab(TabId.GASTOS);
          break;
        }
        case 'switch-expense-subtab': {
          const subtab = actionEl.dataset.subtab as ExpenseSubTab | undefined;
          if (subtab === ExpenseSubTab.DAILY || subtab === ExpenseSubTab.FIXED) {
            this.setExpenseSubTab(subtab);
          }
          break;
        }
        case 'shift-month': {
          const delta = Number(actionEl.dataset.delta ?? '0');
          if (Number.isFinite(delta) && delta !== 0) {
            this.selectedMonthKey = shiftMonthKey(this.selectedMonthKey, delta);
            this.renderVariableIncomesSection();
            this.renderDailyExpensesSection();
            this.renderAnalyticsSection();
            renderIcons();
          }
          break;
        }
        case 'scroll-strip': {
          const direction = Number(actionEl.dataset.direction ?? '0');
          const container = actionEl.closest<HTMLElement>('[data-scroll-container]');
          const scrollEl = container?.querySelector<HTMLElement>('[data-horizontal-scroll]');
          if (scrollEl && Number.isFinite(direction) && direction !== 0) {
            scrollEl.scrollBy({ left: direction * 240, behavior: 'smooth' });
          }
          break;
        }
        case 'reset-month-today':
          this.selectedMonthKey = toLocalMonthKey(new Date());
          this.renderVariableIncomesSection();
          this.renderDailyExpensesSection();
          this.renderAnalyticsSection();
          renderIcons();
          break;
        case 'filter-income-category': {
          const cat = actionEl.dataset.category;
          if (cat === 'ALL' || isIncomeCategory(cat)) {
            this.selectedIncomeCategoryFilter = cat;
            this.renderVariableIncomesSection();
            renderIcons();
          }
          break;
        }
        case 'filter-daily-category': {
          const cat = actionEl.dataset.category;
          if (cat === 'ALL' || isExpenseCategory(cat)) {
            this.selectedCategoryFilter = cat;
            this.renderDailyExpensesSection();
            renderIcons();
          }
          break;
        }
        case 'pick-var-income-category': {
          const cat = actionEl.dataset.category;
          if (isIncomeCategory(cat)) {
            this.selectedVarIncomeFormCategory = cat;
            this.renderVarIncomeCategoryPicker();
            renderIcons();
          }
          break;
        }
        case 'pick-fixed-income-category': {
          const cat = actionEl.dataset.category;
          if (isIncomeCategory(cat)) {
            this.selectedFixedIncomeFormCategory = cat;
            this.renderFixedIncomeCategoryPicker();
            renderIcons();
          }
          break;
        }
        case 'pick-daily-category': {
          const cat = actionEl.dataset.category;
          if (isExpenseCategory(cat)) {
            this.selectedFormCategory = cat;
            this.renderCategoryPicker();
            renderIcons();
          }
          break;
        }
        case 'delete-variable-income': {
          const id = actionEl.dataset.id;
          if (id) {
            this.handleDeleteVariableIncome(id);
          }
          break;
        }
        case 'delete-fixed-income': {
          const id = actionEl.dataset.id;
          if (id) {
            this.handleDeleteFixedIncome(id);
          }
          break;
        }
        case 'delete-daily-expense': {
          const id = actionEl.dataset.id;
          if (id) {
            this.handleDeleteDailyExpense(id);
          }
          break;
        }
        case 'select-analytics-month': {
          const monthKey = actionEl.dataset.month;
          if (monthKey) {
            this.selectedMonthKey = monthKey;
            this.renderVariableIncomesSection();
            this.renderDailyExpensesSection();
            this.renderAnalyticsSection();
            renderIcons();
          }
          break;
        }
        case 'set-analytics-mode': {
          const mode = actionEl.dataset.mode as AnalyticsMode | undefined;
          if (mode === AnalyticsMode.EXPENSES || mode === AnalyticsMode.INCOMES) {
            this.analyticsMode = mode;
            this.renderAnalyticsSection();
            renderIcons();
          }
          break;
        }
        case 'set-analytics-chart-mode': {
          const mode = actionEl.dataset.mode;
          if (mode === 'daily' || mode === 'combined') {
            this.analyticsChartMode = mode;
            this.renderAnalyticsSection();
            renderIcons();
          }
          break;
        }
        case 'set-income-chart-mode': {
          const mode = actionEl.dataset.mode;
          if (mode === 'variable' || mode === 'combined') {
            this.incomeChartMode = mode;
            this.renderAnalyticsSection();
            renderIcons();
          }
          break;
        }
        case 'toggle-zero-categories':
          this.showZeroCategories = !this.showZeroCategories;
          this.renderAnalyticsSection();
          renderIcons();
          break;
        case 'set-currency': {
          const currency = actionEl.dataset.currency as CurrencyCode | undefined;
          if (currency === CurrencyCode.NIO || currency === CurrencyCode.USD) {
            this.handleSetCurrency(currency);
          }
          break;
        }
        case 'set-theme': {
          const theme = actionEl.dataset.theme as ThemeMode | undefined;
          if (theme === ThemeMode.LIGHT || theme === ThemeMode.DARK) {
            this.handleSetTheme(theme);
          }
          break;
        }
        case 'open-modal': {
          const modalId = actionEl.dataset.modal as ModalId | undefined;
          if (modalId && ALL_MODALS.includes(modalId)) {
            this.openModal(modalId);
          }
          break;
        }
        case 'close-modal': {
          const modalId = actionEl.dataset.modal as ModalId | undefined;
          if (modalId && ALL_MODALS.includes(modalId)) {
            this.closeModal(modalId);
          }
          break;
        }
        case 'delete-expense': {
          const id = actionEl.dataset.id;
          if (id) {
            this.handleDeleteExpense(id);
          }
          break;
        }
        case 'delete-goal': {
          const id = actionEl.dataset.id;
          if (id) {
            this.handleDeleteGoal(id);
          }
          break;
        }
        case 'add-goal-month': {
          const id = actionEl.dataset.id;
          if (id) {
            this.handleAddGoalMonth(id);
          }
          break;
        }
        case 'confirm-reset':
          this.handleConfirmReset();
          break;
        case 'export-backup':
          void this.handleExportBackup();
          break;
        case 'copy-backup':
          void this.handleCopyBackup();
          break;
        case 'validate-pasted-backup':
          this.handleValidatePastedBackup();
          break;
        case 'cancel-import-backup':
          this.clearPendingImport();
          break;
        case 'confirm-import-backup':
          this.handleConfirmImportBackup();
          break;
      }
    });

    const backupFileInput = document.getElementById('backup-file-input') as HTMLInputElement | null;
    backupFileInput?.addEventListener('change', async () => {
      const file = backupFileInput.files?.[0];
      if (!file) {
        return;
      }
      try {
        const text = await file.text();
        this.processImportCandidate(text, file.name);
      } catch {
        this.showImportError('No se pudo leer el archivo seleccionado.');
      } finally {
        backupFileInput.value = '';
      }
    });

    document.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement | null;
      if (!target) {
        return;
      }

      const action = target.dataset.action;
      const id = target.dataset.id;

      if (action === 'update-fixed-income' && id) {
        this.handleUpdateFixedIncomeAmount(id, target.value);
      } else if (action === 'update-expense' && id) {
        this.handleUpdateExpenseAmount(id, target.value);
      } else if (action === 'update-goal-monthly' && id) {
        this.handleUpdateGoalMonthly(id, target.value);
      }
    });

    document.addEventListener('focusout', (event) => {
      const target = event.target as HTMLInputElement | null;
      if (!target) {
        return;
      }
      const action = target.dataset.action;
      const id = target.dataset.id;
      if (!id || (action !== 'update-fixed-income' && action !== 'update-expense' && action !== 'update-goal-monthly')) {
        return;
      }

      if (MoneyService.tryParseNonNegative(target.value) !== null) {
        this.flushPendingSave();
        return;
      }

      const rate = MoneyService.parseDecimal(this.state.exchangeRateNioPerUsd);
      if (action === 'update-fixed-income') {
        const item = this.state.fixedIncomes.find((i) => i.id === id);
        if (item) {
          target.value = MoneyService.formatInputValue(item.amountNio, this.state.displayCurrency, rate);
          this.showToast('Se mantuvo el monto anterior (valor vacío o inválido)', true);
        }
      } else if (action === 'update-expense') {
        const item = this.state.expenses.find((e) => e.id === id);
        if (item) {
          target.value = MoneyService.formatInputValue(item.amountNio, this.state.displayCurrency, rate);
          this.showToast('Se mantuvo el monto anterior (valor vacío o inválido)', true);
        }
      } else if (action === 'update-goal-monthly') {
        const goal = this.state.goals.find((g) => g.id === id);
        if (goal) {
          target.value = MoneyService.formatInputValue(goal.monthlyNio, this.state.displayCurrency, rate);
          this.showToast('Se mantuvo la cuota anterior (valor vacío o inválido)', true);
        }
      }
    });

    const varIncomeForm = byId<HTMLFormElement>('variable-income-form');
    varIncomeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const detailInput = byId<HTMLInputElement>('variable-income-detail');
      const amountInput = byId<HTMLInputElement>('variable-income-amount');
      const occurredAtInput = byId<HTMLInputElement>('variable-income-occurred-at');

      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const nextState = FinanceService.addVariableIncome(this.state, {
        detail: detailInput.value,
        amountDisplay: amountInput.value,
        category: this.selectedVarIncomeFormCategory,
        occurredAtIso,
      });

      if (!nextState) {
        this.showToast('Ingresa un detalle y monto válido');
        return;
      }

      const addedDetail = detailInput.value.trim();
      this.selectedMonthKey = isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date());
      varIncomeForm.reset();

      this.closeModal(ModalId.ADD_VARIABLE_INCOME);
      this.persistAndSetState(nextState);
      this.setIncomeSubTab(IncomeSubTab.VARIABLE);
      this.renderAll();
      this.switchTab(TabId.INGRESOS);
      this.showToast(`Ingreso "${addedDetail}" registrado`);
    });

    const fixedIncomeForm = byId<HTMLFormElement>('fixed-income-form');
    fixedIncomeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('fixed-income-name');
      const amountInput = byId<HTMLInputElement>('fixed-income-amount');

      const nextState = FinanceService.addFixedIncome(this.state, {
        name: nameInput.value,
        amountDisplay: amountInput.value,
        category: this.selectedFixedIncomeFormCategory,
      });

      if (!nextState) {
        this.showToast('Ingresa un nombre y monto válido');
        return;
      }

      const addedName = nameInput.value.trim();
      fixedIncomeForm.reset();

      this.closeModal(ModalId.ADD_FIXED_INCOME);
      this.persistAndSetState(nextState);
      this.setIncomeSubTab(IncomeSubTab.FIXED);
      this.renderAll();
      this.switchTab(TabId.INGRESOS);
      this.showToast(`Ingreso fijo "${addedName}" agregado`);
    });

    const dailyExpenseForm = byId<HTMLFormElement>('daily-expense-form');
    dailyExpenseForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const detailInput = byId<HTMLInputElement>('daily-expense-detail');
      const amountInput = byId<HTMLInputElement>('daily-expense-amount');
      const occurredAtInput = byId<HTMLInputElement>('daily-expense-occurred-at');

      const occurredAtIso = fromDateTimeLocalInputValue(occurredAtInput.value);
      const nextState = FinanceService.addDailyExpense(this.state, {
        detail: detailInput.value,
        amountDisplay: amountInput.value,
        category: this.selectedFormCategory,
        occurredAtIso,
      });

      if (!nextState) {
        this.showToast('Ingresa un detalle y monto válido');
        return;
      }

      const addedDetail = detailInput.value.trim();
      this.selectedMonthKey = isoToLocalMonthKey(occurredAtIso) ?? toLocalMonthKey(new Date());
      dailyExpenseForm.reset();

      this.closeModal(ModalId.ADD_DAILY_EXPENSE);
      this.persistAndSetState(nextState);
      this.setExpenseSubTab(ExpenseSubTab.DAILY);
      this.renderAll();
      this.switchTab(TabId.GASTOS);
      this.showToast(`Gasto "${addedDetail}" registrado`);
    });

    const expenseForm = byId<HTMLFormElement>('expense-form');
    expenseForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('expense-name');
      const amountInput = byId<HTMLInputElement>('expense-amount');

      const nextState = FinanceService.addExpense(this.state, {
        name: nameInput.value,
        amountDisplay: amountInput.value,
      });

      if (!nextState) {
        this.showToast('Ingresa un nombre y monto válido');
        return;
      }

      const addedName = nameInput.value.trim();
      expenseForm.reset();

      this.closeModal(ModalId.ADD_EXPENSE);
      this.persistAndSetState(nextState);
      this.setExpenseSubTab(ExpenseSubTab.FIXED);
      this.renderAll();
      this.switchTab(TabId.GASTOS);
      this.showToast(`Gasto fijo "${addedName}" agregado`);
    });

    ['goal-target', 'goal-monthly', 'goal-saved'].forEach((fieldId) => {
      byId<HTMLInputElement>(fieldId).addEventListener('input', () => {
        this.updateGoalModalPreview();
      });
    });

    byId<HTMLFormElement>('goal-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('goal-name');
      const targetInput = byId<HTMLInputElement>('goal-target');
      const monthlyInput = byId<HTMLInputElement>('goal-monthly');
      const savedInput = byId<HTMLInputElement>('goal-saved');

      const nextState = FinanceService.addGoal(this.state, {
        name: nameInput.value,
        targetDisplay: targetInput.value,
        monthlyDisplay: monthlyInput.value,
        savedDisplay: savedInput.value,
      });

      if (!nextState) {
        this.showToast('Verifica los montos de tu meta');
        return;
      }

      const createdName = nameInput.value.trim();
      nameInput.value = '';
      targetInput.value = '';
      monthlyInput.value = '';
      savedInput.value = '';
      byId('goal-preview').classList.add('hidden');

      this.closeModal(ModalId.ADD_GOAL);
      this.persistAndSetState(nextState);
      this.renderAll();
      this.switchTab(TabId.METAS);
      this.showToast(`Meta "${createdName}" creada`);
    });

    byId<HTMLFormElement>('exchange-rate-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const rateInput = byId<HTMLInputElement>('exchange-rate-input');
      const result = FinanceService.setExchangeRate(this.state, rateInput.value);
      if (!result.ok) {
        this.showToast(result.error);
        return;
      }

      this.persistAndSetState(result.state);
      this.closeModal(ModalId.EXCHANGE_RATE);
      this.renderAll();
      this.showToast(`Tasa: 1 $ = C$ ${this.state.exchangeRateNioPerUsd}`);
    });
  }

  private setIncomeSubTab(subtab: IncomeSubTab): void {
    this.activeIncomeSubTab = subtab;
    const varBtn = byId('income-subtab-btn-variable');
    const fixedBtn = byId('income-subtab-btn-fixed');
    const varView = byId('incomes-subview-variable');
    const fixedView = byId('incomes-subview-fixed');

    if (subtab === IncomeSubTab.VARIABLE) {
      varBtn.className = 'py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs transition-all cursor-pointer';
      fixedBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 transition-all cursor-pointer';
      varView.classList.remove('hidden');
      fixedView.classList.add('hidden');
    } else {
      fixedBtn.className = 'py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs transition-all cursor-pointer';
      varBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 transition-all cursor-pointer';
      fixedView.classList.remove('hidden');
      varView.classList.add('hidden');
    }
  }

  private setExpenseSubTab(subtab: ExpenseSubTab): void {
    this.activeExpenseSubTab = subtab;
    const dailyBtn = byId('subtab-btn-daily');
    const fixedBtn = byId('subtab-btn-fixed');
    const dailyView = byId('expenses-subview-daily');
    const fixedView = byId('expenses-subview-fixed');

    if (subtab === ExpenseSubTab.DAILY) {
      dailyBtn.className = 'py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs transition-all cursor-pointer';
      fixedBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 transition-all cursor-pointer';
      dailyView.classList.remove('hidden');
      fixedView.classList.add('hidden');
    } else {
      fixedBtn.className = 'py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs transition-all cursor-pointer';
      dailyBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 transition-all cursor-pointer';
      fixedView.classList.remove('hidden');
      dailyView.classList.add('hidden');
    }
  }

  private updateHeaderTitle(tabName: TabId): void {
    const title = byId('header-title');
    const subtitle = document.getElementById('header-subtitle');
    const isDesktop = window.innerWidth >= 1024;
    const currentMonthLabel = formatMonthLabel(toLocalMonthKey(new Date()), false);

    if (tabName === TabId.RESUMEN && isDesktop) {
      title.textContent = 'Panel Principal';
    } else {
      title.textContent = TAB_TITLES[tabName];
    }

    if (subtitle) {
      subtitle.textContent = `Resumen de ${currentMonthLabel}`;
    }

    document.querySelectorAll<HTMLElement>('[data-current-month-label]').forEach((el) => {
      el.textContent = currentMonthLabel;
    });
  }

  private updateNavigationUI(tabName: TabId, animClass?: string): void {
    const backBtn = byId('btn-back');
    const logo = byId('app-logo');

    this.updateHeaderTitle(tabName);
    if (tabName === TabId.RESUMEN) {
      backBtn.classList.add('hidden');
      logo.classList.remove('hidden');
      this.tabHistory = [TabId.RESUMEN];
    } else {
      backBtn.classList.remove('hidden');
      logo.classList.add('hidden');
    }

    const headerSettingsBtn = document.getElementById('btn-header-settings');
    if (headerSettingsBtn) {
      headerSettingsBtn.className =
        tabName === TabId.CONFIGURACION
          ? 'p-2 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 rounded-xl transition-colors cursor-pointer'
          : 'p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl transition-colors cursor-pointer';
    }

    TAB_ORDER.forEach((v) => {
      const section = byId(`view-${v}`);
      const navBtn = document.getElementById(`nav-${v}`);
      const desktopNavBtn = document.getElementById(`desktop-nav-${v}`);

      section.classList.remove('animate-slide-right', 'animate-slide-left');

      if (v === tabName) {
        section.classList.remove('hidden');
        if (animClass) {
          void section.offsetWidth;
          section.classList.add(animClass);
        }
        if (navBtn) {
          navBtn.className =
            'flex flex-col items-center justify-center py-1.5 rounded-2xl text-emerald-600 dark:text-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/60 transition-all duration-200 active:scale-95 relative';
        }
        if (desktopNavBtn) {
          desktopNavBtn.className =
            'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 transition-all cursor-pointer';
        }
      } else {
        section.classList.add('hidden');
        if (navBtn) {
          navBtn.className =
            'flex flex-col items-center justify-center py-1.5 rounded-2xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-all duration-200 active:scale-95 relative';
        }
        if (desktopNavBtn) {
          desktopNavBtn.className =
            'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-all cursor-pointer';
        }
      }
    });
  }

  private switchTab(tabName: TabId, isGoingBack = false): void {
    if (this.activeTab === tabName) {
      return;
    }

    const prevIndex = TAB_ORDER.indexOf(this.activeTab);
    const nextIndex = TAB_ORDER.indexOf(tabName);
    const animClass = nextIndex >= prevIndex ? 'animate-slide-right' : 'animate-slide-left';

    if (!isGoingBack) {
      this.tabHistory.push(tabName);
    }

    this.activeTab = tabName;
    if (tabName === TabId.ANALISIS) {
      this.renderAnalyticsSection();
      renderIcons();
    }
    this.updateNavigationUI(tabName, animClass);

    const mainEl = document.querySelector('main');
    mainEl?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private goBack(): void {
    if (this.tabHistory.length > 1) {
      this.tabHistory.pop();
      const previousTab = this.tabHistory[this.tabHistory.length - 1] ?? TabId.RESUMEN;
      this.switchTab(previousTab, true);
    } else {
      this.switchTab(TabId.RESUMEN, true);
    }
  }

  private openModal(id: ModalId): void {
    if (id === ModalId.EXCHANGE_RATE) {
      byId<HTMLInputElement>('exchange-rate-input').value = this.state.exchangeRateNioPerUsd;
    } else if (id === ModalId.ADD_DAILY_EXPENSE) {
      byId<HTMLInputElement>('daily-expense-occurred-at').value = toDateTimeLocalInputValue(new Date());
      this.renderCategoryPicker();
      renderIcons();
    } else if (id === ModalId.ADD_VARIABLE_INCOME) {
      byId<HTMLInputElement>('variable-income-occurred-at').value = toDateTimeLocalInputValue(new Date());
      this.renderVarIncomeCategoryPicker();
      renderIcons();
    } else if (id === ModalId.ADD_FIXED_INCOME) {
      this.renderFixedIncomeCategoryPicker();
      renderIcons();
    }

    const modal = byId(id);
    const panel = modal.querySelector<HTMLElement>('.modal-panel');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    this.openModals.add(id);

    if (panel) {
      panel.classList.remove('animate-sheet', 'animate-modal-pop');
      void panel.offsetWidth;
      panel.classList.add(id === ModalId.RESET || window.innerWidth >= 640 ? 'animate-modal-pop' : 'animate-sheet');
    }
  }

  private closeModal(id: ModalId): void {
    const modal = byId(id);
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    this.openModals.delete(id);
  }

  private showToast(message: string, isError = false): void {
    const toast = byId('toast');
    const pill = document.getElementById('toast-pill');
    const okIcon = document.getElementById('toast-icon-ok');
    const errIcon = document.getElementById('toast-icon-err');
    byId('toast-msg').textContent = message;

    if (okIcon) {
      okIcon.classList.toggle('hidden', isError);
      okIcon.classList.toggle('flex', !isError);
    }
    if (errIcon) {
      errIcon.classList.toggle('hidden', !isError);
      errIcon.classList.toggle('flex', isError);
    }
    if (pill) {
      pill.classList.toggle('border-rose-500/50', isError);
      pill.classList.toggle('border-transparent', !isError);
      pill.classList.toggle('dark:border-slate-700', !isError);
    }

    toast.classList.remove('-translate-y-10', 'opacity-0');

    if (this.toastTimer !== undefined) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      toast.classList.add('-translate-y-10', 'opacity-0');
    }, isError ? 3600 : 2500);
  }

  private handleSetCurrency(currency: CurrencyCode): void {
    this.persistAndSetState(FinanceService.setCurrency(this.state, currency));
    this.renderAll();
    this.showToast(
      `Moneda: ${currency === CurrencyCode.NIO ? 'Córdobas (C$)' : 'Dólares ($)'} · Tasa C$ ${this.state.exchangeRateNioPerUsd}`,
    );
  }

  private handleSetTheme(theme: ThemeMode): void {
    if (this.state.theme === theme) {
      return;
    }
    this.persistAndSetState(FinanceService.setTheme(this.state, theme));
    this.updateThemeUI();
    this.showToast(theme === ThemeMode.DARK ? 'Modo oscuro activado' : 'Modo claro activado');
  }

  private handleUpdateFixedIncomeAmount(id: string, val: string): void {
    if (MoneyService.tryParseNonNegative(val) === null) {
      return;
    }
    const nextState = FinanceService.updateFixedIncomeAmount(this.state, id, val);
    this.scheduleDebouncedSave(nextState);
    const summary = FinanceService.calculateSummary(nextState);
    this.updateSummaryUI(summary);

    const updated = nextState.fixedIncomes.find((i) => i.id === id);
    const pctEl = document.getElementById(`finc-pct-${id}`);
    if (updated && pctEl) {
      const pct = FinanceService.calculatePercentOfTotal(updated.amountNio, summary.totalIncomeNio);
      const labelPrefix = pctEl.textContent?.split('·')[0]?.trim() ?? '';
      pctEl.textContent = labelPrefix ? `${labelPrefix} · ${pct}% del mes` : `${pct}% del mes`;
    }
  }

  private handleDeleteFixedIncome(id: string): void {
    this.persistAndSetState(FinanceService.deleteFixedIncome(this.state, id));
    this.renderAll();
    this.showToast('Ingreso fijo eliminado');
  }

  private handleDeleteVariableIncome(id: string): void {
    this.persistAndSetState(FinanceService.deleteVariableIncome(this.state, id));
    this.renderAll();
    this.showToast('Ingreso variable eliminado');
  }

  private handleUpdateExpenseAmount(id: string, val: string): void {
    if (MoneyService.tryParseNonNegative(val) === null) {
      return;
    }
    const nextState = FinanceService.updateExpenseAmount(this.state, id, val);
    this.scheduleDebouncedSave(nextState);
    const summary = FinanceService.calculateSummary(nextState);
    this.updateSummaryUI(summary);

    const updated = nextState.expenses.find((e) => e.id === id);
    const pctEl = document.getElementById(`exp-pct-${id}`);
    if (updated && pctEl) {
      const pct = FinanceService.calculatePercentOfTotal(updated.amountNio, summary.totalIncomeNio);
      pctEl.textContent = `${pct}% del ingreso`;
    }
  }

  private handleDeleteExpense(id: string): void {
    this.persistAndSetState(FinanceService.deleteExpense(this.state, id));
    this.renderAll();
    this.showToast('Gasto fijo eliminado');
  }

  private handleDeleteDailyExpense(id: string): void {
    this.persistAndSetState(FinanceService.deleteDailyExpense(this.state, id));
    this.renderAll();
    this.showToast('Gasto diario eliminado');
  }

  private handleUpdateGoalMonthly(id: string, val: string): void {
    if (MoneyService.tryParseNonNegative(val) === null) {
      return;
    }
    const nextState = FinanceService.updateGoalMonthly(this.state, id, val);
    this.scheduleDebouncedSave(nextState);
    this.updateSummaryUI();

    const updated = nextState.goals.find((g) => g.id === id);
    if (updated) {
      const calc = FinanceService.calculateGoalTime(updated.targetNio, updated.monthlyNio, updated.savedNio);
      const timeEl = document.getElementById(`time-label-${id}`);
      const dateEl = document.getElementById(`date-label-${id}`);
      const abonarBtn = document.getElementById(`btn-goal-abonar-${id}`) as HTMLButtonElement | null;
      if (timeEl) timeEl.textContent = calc.label;
      if (dateEl) dateEl.textContent = calc.dateLabel;
      if (abonarBtn) {
        const canContribute = MoneyService.parseDecimal(updated.monthlyNio).greaterThan(0);
        abonarBtn.disabled = !canContribute;
        abonarBtn.title = canContribute
          ? 'Abonar cuota mensual'
          : 'Define una cuota mensual mayor a 0';
      }
    }
  }

  private handleAddGoalMonth(id: string): void {
    const result = FinanceService.addMonthSavingToGoal(this.state, id);
    if (!result) {
      this.showToast('Define una cuota mensual mayor a 0 para abonar', true);
      return;
    }

    this.persistAndSetState(result.state);
    this.renderAll();

    const rate = MoneyService.parseDecimal(this.state.exchangeRateNioPerUsd);
    const formattedAdded = MoneyService.formatDisplay(result.addedNio, this.state.displayCurrency, rate);
    this.showToast(
      result.completed ? `¡Meta "${result.goalName}" completada!` : `+${formattedAdded} abonados al mes`,
    );
  }

  private handleDeleteGoal(id: string): void {
    this.persistAndSetState(FinanceService.deleteGoal(this.state, id));
    this.renderAll();
    this.showToast('Meta eliminada');
  }

  private handleConfirmReset(): void {
    const currentMonthKey = toLocalMonthKey(new Date());
    this.lastKnownCurrentMonthKey = currentMonthKey;
    this.selectedMonthKey = currentMonthKey;
    this.selectedCategoryFilter = 'ALL';
    this.selectedIncomeCategoryFilter = 'ALL';
    this.persistAndSetState(FinanceService.resetBudget(this.state));
    this.closeModal(ModalId.RESET);
    this.renderAll();
    this.showToast('Presupuesto reiniciado');
  }

  private updateGoalModalPreview(): void {
    const targetRaw = byId<HTMLInputElement>('goal-target').value;
    const monthlyRaw = byId<HTMLInputElement>('goal-monthly').value;
    const savedRaw = byId<HTMLInputElement>('goal-saved').value;
    const previewBox = byId('goal-preview');

    const rate = MoneyService.parseDecimal(this.state.exchangeRateNioPerUsd);
    const targetDec = MoneyService.parseDecimal(targetRaw);
    const monthlyDec = MoneyService.parseDecimal(monthlyRaw);
    const savedDec = MoneyService.parseDecimal(savedRaw);

    if (targetDec.greaterThan(0) && monthlyDec.greaterThan(0)) {
      const targetNio = MoneyService.toBaseNio(targetDec, this.state.displayCurrency, rate);
      const monthlyNio = MoneyService.toBaseNio(monthlyDec, this.state.displayCurrency, rate);
      const savedNio = MoneyService.toBaseNio(savedDec, this.state.displayCurrency, rate);

      const calc = FinanceService.calculateGoalTime(targetNio, monthlyNio, savedNio);
      previewBox.classList.remove('hidden');
      byId('goal-preview-time').textContent = calc.completed ? calc.label : `${calc.label} (${calc.dateLabel})`;
    } else {
      previewBox.classList.add('hidden');
    }
  }

  private renderVarIncomeCategoryPicker(): void {
    byId('variable-income-category-grid').innerHTML = buildIncomeCategoryPickerGridHtml(
      this.selectedVarIncomeFormCategory,
      'pick-var-income-category',
    );
  }

  private renderFixedIncomeCategoryPicker(): void {
    byId('fixed-income-category-grid').innerHTML = buildIncomeCategoryPickerGridHtml(
      this.selectedFixedIncomeFormCategory,
      'pick-fixed-income-category',
    );
  }

  private renderCategoryPicker(): void {
    byId('daily-category-grid').innerHTML = buildCategoryPickerGridHtml(this.selectedFormCategory);
  }

  private updateReturnToCurrentMonthButton(buttonId: string, currentMonthKey: string): void {
    const btn = byId(buttonId);
    if (this.selectedMonthKey === currentMonthKey) {
      btn.classList.add('hidden');
    } else {
      btn.textContent = `Ir a ${formatMonthLabel(currentMonthKey, true)}`;
      btn.classList.remove('hidden');
    }
  }

  private renderVariableIncomesSection(): void {
    const currentMonthKey = toLocalMonthKey(new Date());
    byId('income-month-label').textContent = formatMonthLabel(this.selectedMonthKey, false);
    this.updateReturnToCurrentMonthButton('btn-income-today', currentMonthKey);

    const rate = MoneyService.parseDecimal(this.state.exchangeRateNioPerUsd);
    const varTotalNio = AnalyticsService.calculateMonthVariableIncomeTotalNio(
      this.state.variableIncomes,
      this.selectedMonthKey,
    );
    byId('tab-variable-incomes-total').textContent = MoneyService.formatDisplay(
      varTotalNio,
      this.state.displayCurrency,
      rate,
    );

    byId('income-category-filters').innerHTML = buildIncomeCategoryFilterPillsHtml(
      this.selectedIncomeCategoryFilter,
      this.state,
      this.selectedMonthKey,
    );
    byId('variable-incomes-list').innerHTML = buildVariableIncomesListHtml(
      this.state,
      this.selectedMonthKey,
      this.selectedIncomeCategoryFilter,
    );
  }

  private renderDailyExpensesSection(): void {
    const currentMonthKey = toLocalMonthKey(new Date());
    byId('daily-month-label').textContent = formatMonthLabel(this.selectedMonthKey, false);
    this.updateReturnToCurrentMonthButton('btn-daily-today', currentMonthKey);

    const rate = MoneyService.parseDecimal(this.state.exchangeRateNioPerUsd);
    const monthDailyTotalNio = AnalyticsService.calculateMonthDailyTotalNio(
      this.state.dailyExpenses,
      this.selectedMonthKey,
    );
    byId('tab-daily-total').textContent = MoneyService.formatDisplay(
      monthDailyTotalNio,
      this.state.displayCurrency,
      rate,
    );

    const breakdown = AnalyticsService.calculateCategoryBreakdown(
      this.state.dailyExpenses,
      this.selectedMonthKey,
    );
    byId('daily-category-filters').innerHTML = buildCategoryFilterPillsHtml(
      this.selectedCategoryFilter,
      breakdown,
    );
    byId('daily-expenses-list').innerHTML = buildDailyExpensesListHtml(
      this.state,
      this.selectedMonthKey,
      this.selectedCategoryFilter,
    );
  }

  private renderAnalyticsSection(): void {
    const now = new Date();
    const currentMonthKey = toLocalMonthKey(now);
    byId('analytics-month-label').textContent = formatMonthLabel(this.selectedMonthKey, false);
    this.updateReturnToCurrentMonthButton('btn-analytics-today', currentMonthKey);

    const expBtn = byId('analytics-mode-expenses');
    const incBtn = byId('analytics-mode-incomes');
    if (this.analyticsMode === AnalyticsMode.EXPENSES) {
      expBtn.className = 'py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 text-rose-600 dark:text-rose-400 shadow-xs transition-all cursor-pointer';
      incBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 transition-all cursor-pointer';

      const dashboard = AnalyticsService.calculateMonthDashboard(this.state, this.selectedMonthKey, now);
      byId('analytics-dashboard-content').innerHTML = buildAnalyticsDashboardHtml(
        this.state,
        dashboard,
        this.analyticsChartMode,
        this.showZeroCategories,
      );
    } else {
      incBtn.className = 'py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs transition-all cursor-pointer';
      expBtn.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 transition-all cursor-pointer';

      const dashboard = AnalyticsService.calculateIncomeDashboard(this.state, this.selectedMonthKey, now);
      byId('analytics-dashboard-content').innerHTML = buildIncomeAnalyticsDashboardHtml(
        this.state,
        dashboard,
        this.incomeChartMode,
        this.showZeroCategories,
      );
    }
  }

  private async handleExportBackup(): Promise<void> {
    this.flushPendingSave();
    try {
      const filename = BackupService.buildBackupFilename(new Date());
      const json = BackupService.serializeBackup(this.state);
      const mode = await exportBackupFile(filename, json);
      this.showToast(mode === 'shared' ? 'Respaldo listo para guardar o compartir' : `Descargado: ${filename}`);
    } catch {
      this.showToast('No se pudo exportar el respaldo');
    }
  }

  private async handleCopyBackup(): Promise<void> {
    const json = BackupService.serializeBackup(this.state);
    const copied = await copyTextToClipboard(json);
    this.showToast(copied ? 'JSON de respaldo copiado al portapapeles' : 'No se pudo copiar el respaldo');
  }

  private handleValidatePastedBackup(): void {
    const pasteEl = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
    if (!pasteEl) {
      return;
    }
    this.processImportCandidate(pasteEl.value, 'Texto JSON pegado');
  }

  private processImportCandidate(rawJson: string, sourceName: string): void {
    const result = BackupService.parseAndValidateBackup(rawJson);
    if (!result.ok) {
      this.showImportError(result.error);
      return;
    }

    this.pendingImportState = result.state;
    byId('backup-import-error').classList.add('hidden');
    byId('backup-import-preview-body').innerHTML = buildBackupImportPreviewHtml(result.preview, sourceName);
    byId('backup-import-preview').classList.remove('hidden');
    renderIcons();
  }

  private showImportError(message: string): void {
    this.pendingImportState = null;
    byId('backup-import-preview').classList.add('hidden');
    byId('backup-import-error-msg').textContent = message;
    byId('backup-import-error').classList.remove('hidden');
    renderIcons();
  }

  private clearPendingImport(): void {
    this.pendingImportState = null;
    byId('backup-import-error').classList.add('hidden');
    byId('backup-import-preview').classList.add('hidden');
    const pasteEl = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
    if (pasteEl) {
      pasteEl.value = '';
    }
  }

  private handleConfirmImportBackup(): void {
    if (!this.pendingImportState) {
      return;
    }

    const currentMonthKey = toLocalMonthKey(new Date());
    this.lastKnownCurrentMonthKey = currentMonthKey;
    this.selectedMonthKey = currentMonthKey;
    this.selectedCategoryFilter = 'ALL';
    this.selectedIncomeCategoryFilter = 'ALL';

    this.persistAndSetState(this.pendingImportState);
    this.clearPendingImport();
    this.renderAll();
    this.showToast('Respaldo importado correctamente');
  }

  private updateThemeUI(): void {
    const isDark = this.state.theme === ThemeMode.DARK;
    document.documentElement.classList.toggle('dark', isDark);

    try {
      localStorage.setItem(THEME_CACHE_KEY, this.state.theme);
    } catch {
      // Ignore storage failures in restricted environments
    }

    void syncAndroidStatusBarTheme(this.state.theme);

    document.querySelectorAll<HTMLElement>('[data-theme-btn="light"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(!isDark));
      btn.className = !isDark
        ? 'py-2 rounded-lg text-xs font-bold transition-all bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs flex items-center justify-center gap-1.5 cursor-pointer'
        : 'py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5 cursor-pointer';
    });

    document.querySelectorAll<HTMLElement>('[data-theme-btn="dark"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.className = isDark
        ? 'py-2 rounded-lg text-xs font-bold transition-all bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs flex items-center justify-center gap-1.5 cursor-pointer'
        : 'py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5 cursor-pointer';
    });
  }

  private updateCurrencyUI(): void {
    const symbol = MoneyService.getCurrencySymbol(this.state.displayCurrency);

    document.querySelectorAll<HTMLElement>('[data-currency-btn="NIO"]').forEach((btn) => {
      const isSettings = !btn.id;
      btn.className =
        this.state.displayCurrency === CurrencyCode.NIO
          ? isSettings
            ? 'py-2 rounded-lg text-xs font-bold transition-all bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs cursor-pointer'
            : 'px-2.5 py-1 rounded-lg text-xs font-bold transition-all bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs cursor-pointer'
          : isSettings
            ? 'py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 cursor-pointer'
            : 'px-2.5 py-1 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 cursor-pointer';
    });

    document.querySelectorAll<HTMLElement>('[data-currency-btn="USD"]').forEach((btn) => {
      const isSettings = !btn.id;
      btn.className =
        this.state.displayCurrency === CurrencyCode.USD
          ? isSettings
            ? 'py-2 rounded-lg text-xs font-bold transition-all bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs cursor-pointer'
            : 'px-2.5 py-1 rounded-lg text-xs font-bold transition-all bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs cursor-pointer'
          : isSettings
            ? 'py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 cursor-pointer'
            : 'px-2.5 py-1 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 cursor-pointer';
    });

    document.querySelectorAll<HTMLElement>('[data-currency-symbol]').forEach((el) => {
      el.textContent = symbol;
    });

    const rateLabel = `1 $ = C$ ${this.state.exchangeRateNioPerUsd}`;
    document.querySelectorAll<HTMLElement>('[data-exchange-rate-label]').forEach((el) => {
      el.textContent = rateLabel;
    });
  }

  private updateSummaryUI(precomputed?: ReturnType<typeof FinanceService.calculateSummary>): void {
    const now = new Date();
    const currentMonthKey = toLocalMonthKey(now);
    const rate = MoneyService.parseDecimal(this.state.exchangeRateNioPerUsd);
    const summary = precomputed ?? FinanceService.calculateSummary(this.state, now);

    byId('home-month-badge').textContent = `Disponible · ${formatMonthLabel(currentMonthKey, true)}`;

    const heroBalance = byId('hero-balance');
    const heroStatus = byId('hero-balance-status');
    const remainingDec = MoneyService.parseDecimal(summary.remainingNio);
    heroBalance.textContent = MoneyService.formatDisplay(summary.remainingNio, this.state.displayCurrency, rate);

    if (summary.isExceeded) {
      heroBalance.className = 'text-3xl lg:text-4xl font-extrabold tracking-tight text-rose-400';
      heroStatus.textContent = '¡Presupuesto excedido este mes!';
      heroStatus.className = 'text-xs text-rose-300 font-semibold mt-0.5';
    } else {
      heroBalance.className = 'text-3xl lg:text-4xl font-extrabold tracking-tight text-white';
      heroStatus.textContent = remainingDec.greaterThan(0) ? 'Disponible este mes' : 'Presupuesto cuadrado';
      heroStatus.className = 'text-xs text-emerald-300 font-medium mt-0.5';
    }

    byId('hero-total-income').textContent = MoneyService.formatDisplay(
      summary.totalIncomeNio,
      this.state.displayCurrency,
      rate,
      true,
    );
    byId('hero-total-outflow').textContent = MoneyService.formatDisplay(
      summary.totalOutflowNio,
      this.state.displayCurrency,
      rate,
      true,
    );

    byId('summary-incomes').textContent = MoneyService.formatDisplay(
      summary.totalIncomeNio,
      this.state.displayCurrency,
      rate,
      true,
    );
    byId('summary-incomes-sub').textContent = `Var: ${MoneyService.formatDisplay(
      summary.totalVariableIncomeNio,
      this.state.displayCurrency,
      rate,
      true,
    )}`;

    byId('summary-expenses').textContent = MoneyService.formatDisplay(
      summary.totalExpensesNio,
      this.state.displayCurrency,
      rate,
      true,
    );
    byId('summary-daily').textContent = MoneyService.formatDisplay(
      summary.totalDailyExpensesNio,
      this.state.displayCurrency,
      rate,
      true,
    );
    byId('summary-goals').textContent = MoneyService.formatDisplay(
      summary.totalGoalContributionsNio,
      this.state.displayCurrency,
      rate,
      true,
    );

    byId('tab-fixed-incomes-total').textContent = MoneyService.formatDisplay(
      summary.totalFixedIncomeNio,
      this.state.displayCurrency,
      rate,
    );
    byId('tab-expenses-total').textContent = MoneyService.formatDisplay(
      summary.totalExpensesNio,
      this.state.displayCurrency,
      rate,
    );
    byId('tab-goals-total').textContent = MoneyService.formatDisplay(
      summary.totalGoalContributionsNio,
      this.state.displayCurrency,
      rate,
    );
    byId('tab-goals-planned').textContent = `Cuota planeada: ${MoneyService.formatDisplay(
      summary.plannedGoalsMonthlyNio,
      this.state.displayCurrency,
      rate,
    )} · Solo se descuenta al abonar`;

    const currentMonthVarIncomeCount = AnalyticsService.getVariableIncomesForMonth(
      this.state.variableIncomes,
      currentMonthKey,
    ).length;
    const currentMonthDailyCount = AnalyticsService.getDailyExpensesForMonth(
      this.state.dailyExpenses,
      currentMonthKey,
    ).length;

    const incomesBadgeText = String(this.state.fixedIncomes.length + currentMonthVarIncomeCount);
    const expensesBadgeText = String(this.state.expenses.length + currentMonthDailyCount);
    const goalsBadgeText = String(this.state.goals.length);

    document.querySelectorAll<HTMLElement>('[data-badge="incomes"]').forEach((el) => {
      el.textContent = incomesBadgeText;
    });
    document.querySelectorAll<HTMLElement>('[data-badge="expenses"]').forEach((el) => {
      el.textContent = expensesBadgeText;
    });
    document.querySelectorAll<HTMLElement>('[data-badge="goals"]').forEach((el) => {
      el.textContent = goalsBadgeText;
    });

    byId('summary-expenses-pct').textContent = `${summary.expensePct}%`;
    byId('summary-daily-pct').textContent = `${summary.dailyPct}%`;
    byId('summary-goals-pct').textContent = `${summary.goalsPct}%`;

    const percentAllocatedEl = byId('percent-allocated');
    if (summary.isExceeded) {
      percentAllocatedEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300';
      percentAllocatedEl.textContent = MoneyService.parseDecimal(summary.totalIncomeNio).isZero()
        ? 'Sin ingresos'
        : `${summary.allocatedPct}% usado`;
    } else {
      percentAllocatedEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/10 text-emerald-300';
      percentAllocatedEl.textContent = `${summary.allocatedPct}% usado`;
    }

    byId('bar-expenses').style.width = `${summary.barExpWidth}%`;
    byId('bar-daily').style.width = `${summary.barDailyWidth}%`;
    byId('bar-goals').style.width = `${summary.barGoalsWidth}%`;

    const recentActivityEl = document.getElementById('home-recent-activity');
    if (recentActivityEl) {
      recentActivityEl.innerHTML = buildHomeRecentActivityHtml(this.state, now);
    }
    byId('home-next-goal').innerHTML = buildHomeNextGoalHtml(this.state);
  }

  private renderAll(): void {
    const summary = FinanceService.calculateSummary(this.state);
    this.updateThemeUI();
    this.updateNavigationUI(this.activeTab);
    this.updateCurrencyUI();
    this.updateSummaryUI(summary);
    this.setIncomeSubTab(this.activeIncomeSubTab);
    this.setExpenseSubTab(this.activeExpenseSubTab);
    this.renderVariableIncomesSection();
    this.renderDailyExpensesSection();
    this.renderAnalyticsSection();
    const backupSummaryEl = document.getElementById('backup-current-summary');
    if (backupSummaryEl) {
      backupSummaryEl.innerHTML = buildBackupCurrentSummaryHtml(this.state);
    }
    byId('fixed-incomes-list').innerHTML = buildFixedIncomesListHtml(this.state, summary.totalIncomeNio);
    byId('expenses-list').innerHTML = buildExpensesListHtml(this.state, summary.totalIncomeNio);
    byId('goals-list').innerHTML = buildGoalsListHtml(this.state);
    renderIcons();
  }
}
