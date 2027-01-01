import { AnalyticsService } from '../domain/analyticsService';
import { BudgetSummaryService } from '../domain/budgetSummaryService';
import { formatQuickDateChipLabel, shiftMonthKey, toLocalMonthKey } from '../domain/dateUtils';
import {
  extractDevicePreferences,
  extractLedgerData,
  type BudgetState,
  type BudgetSummary,
  type LedgerData,
  type MonthKey,
} from '../domain/dtos';
import { CurrencyCode, ExpenseSubTab, ModalId, TabId, ThemeMode } from '../domain/enums';
import { captureMonthFixedSnapshot } from '../domain/fixedSnapshot';
import { MoneyService } from '../domain/money';
import { PreferencesService } from '../domain/preferencesService';
import { syncAndroidStatusBarTheme } from '../native/androidBridge';
import type { LedgerRepository } from '../storage/ledgerRepository';
import type { PreferencesRepository } from '../storage/preferencesRepository';
import type { StorageSaveResult } from '../storage/storageTypes';
import { byId, setActiveAttr } from './dom';
import { renderIcons } from './icons';
import { ModalManager } from './modalManager';
import { NavigationManager, TAB_ORDER } from './navigationManager';
import { ToastManager } from './toast';
import type { AppView, AppViewContext } from './types';
import { AnalyticsView } from './views/analyticsView';
import { ExpensesView } from './views/expensesView';
import { GoalsView } from './views/goalsView';
import { HomeView } from './views/homeView';
import { IncomesView } from './views/incomesView';
import { SettingsView } from './views/settingsView';

const THEME_CACHE_KEY = 'finanzameta_theme';

export class AppController {
  private state: BudgetState;
  private selectedMonthKey: MonthKey = toLocalMonthKey(new Date());
  private lastKnownCurrentMonthKey: MonthKey = toLocalMonthKey(new Date());
  private dirtyViews = new Set<TabId>(TAB_ORDER);
  private debouncedSaveTimer: number | undefined;
  private pendingDebouncedLedger: LedgerData | null = null;

  private readonly toast = new ToastManager();
  private readonly modals = new ModalManager();
  private readonly navigation: NavigationManager;
  private readonly homeView = new HomeView();
  private readonly incomesView = new IncomesView();
  private readonly expensesView = new ExpensesView();
  private readonly analyticsView = new AnalyticsView();
  private readonly goalsView = new GoalsView();
  private readonly settingsView = new SettingsView();
  private readonly views: Record<TabId, AppView>;
  private readonly ctx: AppViewContext;

  constructor(
    initialState: BudgetState,
    private readonly ledgerRepository: LedgerRepository,
    private readonly preferencesRepository: PreferencesRepository,
  ) {
    this.state = initialState;

    this.views = {
      [TabId.RESUMEN]: this.homeView,
      [TabId.INGRESOS]: this.incomesView,
      [TabId.GASTOS]: this.expensesView,
      [TabId.ANALISIS]: this.analyticsView,
      [TabId.METAS]: this.goalsView,
      [TabId.CONFIGURACION]: this.settingsView,
    };

    this.navigation = new NavigationManager((tab) => {
      if (this.dirtyViews.has(tab)) {
        this.renderActiveView();
      }
    });

    this.ctx = {
      getState: () => this.state,
      getSelectedMonthKey: () => this.selectedMonthKey,
      setSelectedMonthKey: (monthKey: MonthKey) => {
        this.selectedMonthKey = monthKey;
      },
      shiftSelectedMonth: (delta: number) => {
        this.selectedMonthKey = shiftMonthKey(this.selectedMonthKey, delta);
        this.markViewsDirty([TabId.INGRESOS, TabId.GASTOS, TabId.ANALISIS]);
        this.renderActiveView();
      },
      resetSelectedMonthToToday: () => {
        this.selectedMonthKey = toLocalMonthKey(new Date());
        this.markViewsDirty([TabId.INGRESOS, TabId.GASTOS, TabId.ANALISIS]);
        this.renderActiveView();
      },
      commitState: (nextState: BudgetState) => this.persistLedger(nextState),
      commitInlineState: (nextState: BudgetState) => this.scheduleDebouncedLedgerSave(nextState),
      commitImportedState: (nextState: BudgetState) => this.persistImportedState(nextState),
      flushPendingSave: () => this.flushPendingSave(),
      switchTab: (tab: TabId) => {
        this.navigation.switchTab(tab);
      },
      openExpensesSubTab: (subtab: ExpenseSubTab) => {
        this.expensesView.setSubTab(subtab);
        this.navigation.switchTab(TabId.GASTOS);
      },
      openModal: (modalId: ModalId) => this.modals.open(modalId),
      closeModal: (modalId: ModalId) => this.modals.close(modalId),
      showToast: (message: string, isError = false) => this.toast.show(message, isError),
      showUndoToast: (message: string, onUndo: () => void) => this.toast.show(message, false, onUndo),
      refreshShell: (summary?: BudgetSummary) => this.refreshShell(summary),
      markViewsDirty: (tabs?: readonly TabId[]) => this.markViewsDirty(tabs),
      renderActiveView: (summary?: BudgetSummary) => this.renderActiveView(summary),
      resetAllFiltersAndMonth: () => this.resetAllFiltersAndMonth(),
      registerModalBeforeOpen: (modalId: ModalId, hook: () => void) => this.modals.registerBeforeOpen(modalId, hook),
    };
  }

  init(): void {
    const snapshotted = captureMonthFixedSnapshot(this.state);
    if (snapshotted !== this.state) {
      this.persistLedger(snapshotted);
    }

    this.modals.registerBeforeOpen(ModalId.EXCHANGE_RATE, () => {
      byId<HTMLInputElement>('exchange-rate-input').value = this.state.exchangeRateNioPerUsd;
    });

    this.bindEvents();
    this.navigation.syncNavigationUI();
    this.markViewsDirty();
    this.refreshShell();
    this.renderActiveView();
  }

  handleHardwareBack(): boolean {
    if (this.modals.closeTopmost()) {
      return true;
    }
    return this.navigation.handleHardwareBack();
  }

  private markViewsDirty(tabs: readonly TabId[] = TAB_ORDER): void {
    for (const tab of tabs) {
      this.dirtyViews.add(tab);
    }
  }

  private renderActiveView(precomputed?: BudgetSummary): void {
    const activeTab = this.navigation.getActiveTab();
    const summary = precomputed ?? BudgetSummaryService.calculateSummary(this.state);
    this.views[activeTab].render(this.ctx, summary);
    this.dirtyViews.delete(activeTab);
    renderIcons();
  }

  private refreshShell(precomputed?: BudgetSummary): void {
    this.syncThemeUI();
    this.syncCurrencyUI();
    this.syncBadgesUI(precomputed);
  }

  private resetAllFiltersAndMonth(): void {
    const currentMonthKey = toLocalMonthKey(new Date());
    this.lastKnownCurrentMonthKey = currentMonthKey;
    this.selectedMonthKey = currentMonthKey;
    for (const view of Object.values(this.views)) {
      view.resetFilters?.();
    }
  }

  private reportSaveOutcome(savePromise: Promise<StorageSaveResult>): void {
    void savePromise.then((result) => {
      if (!result.ok) {
        this.toast.show('No se pudieron guardar los cambios. Revisa tu almacenamiento o exporta un respaldo.', true);
      }
    });
  }

  private clearPendingDebouncedLedger(): void {
    if (this.debouncedSaveTimer !== undefined) {
      window.clearTimeout(this.debouncedSaveTimer);
      this.debouncedSaveTimer = undefined;
    }
    this.pendingDebouncedLedger = null;
  }

  private persistLedger(nextState: BudgetState): void {
    this.clearPendingDebouncedLedger();
    this.state = nextState;
    this.reportSaveOutcome(this.ledgerRepository.save(extractLedgerData(nextState)));
  }

  private persistPreferences(nextState: BudgetState): void {
    // Keep any in-flight debounced ledger edit intact while saving device preferences
    this.state = nextState;
    this.reportSaveOutcome(this.preferencesRepository.save(extractDevicePreferences(nextState)));
  }

  private persistImportedState(nextState: BudgetState): void {
    this.clearPendingDebouncedLedger();
    this.state = nextState;
    this.reportSaveOutcome(this.ledgerRepository.save(extractLedgerData(nextState)));
    this.reportSaveOutcome(this.preferencesRepository.save(extractDevicePreferences(nextState)));
  }

  private scheduleDebouncedLedgerSave(nextState: BudgetState): void {
    this.state = nextState;
    this.pendingDebouncedLedger = extractLedgerData(nextState);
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
    if (this.pendingDebouncedLedger) {
      const toSave = this.pendingDebouncedLedger;
      this.pendingDebouncedLedger = null;
      this.reportSaveOutcome(this.ledgerRepository.save(toSave));
    }
  }

  private syncThemeUI(): void {
    const isDark = this.state.theme === ThemeMode.DARK;
    document.documentElement.classList.toggle('dark', isDark);

    try {
      localStorage.setItem(THEME_CACHE_KEY, this.state.theme);
    } catch {
      // Ignore storage failures in restricted environments
    }

    void syncAndroidStatusBarTheme(this.state.theme);

    document.querySelectorAll<HTMLElement>('[data-theme-btn="light"]').forEach((btn) => {
      setActiveAttr(btn, !isDark, 'aria-pressed');
    });
    document.querySelectorAll<HTMLElement>('[data-theme-btn="dark"]').forEach((btn) => {
      setActiveAttr(btn, isDark, 'aria-pressed');
    });
  }

  private syncCurrencyUI(): void {
    const symbol = MoneyService.getCurrencySymbol(this.state.displayCurrency);
    const isNio = this.state.displayCurrency === CurrencyCode.NIO;

    document.querySelectorAll<HTMLElement>('[data-currency-btn="NIO"]').forEach((btn) => {
      setActiveAttr(btn, isNio, 'aria-pressed');
    });
    document.querySelectorAll<HTMLElement>('[data-currency-btn="USD"]').forEach((btn) => {
      setActiveAttr(btn, !isNio, 'aria-pressed');
    });
    document.querySelectorAll<HTMLElement>('[data-currency-symbol]').forEach((el) => {
      el.textContent = symbol;
    });

    const rateLabel = `1 $ = C$ ${this.state.exchangeRateNioPerUsd}`;
    document.querySelectorAll<HTMLElement>('[data-exchange-rate-label]').forEach((el) => {
      el.textContent = rateLabel;
    });
  }

  private syncBadgesUI(_precomputed?: BudgetSummary): void {
    const currentMonthKey = toLocalMonthKey(new Date());
    const currentMonthVarIncomeCount = AnalyticsService.getVariableIncomesForMonth(
      this.state.variableIncomes,
      currentMonthKey,
    ).length;
    const currentMonthDailyCount = AnalyticsService.getDailyExpensesForMonth(
      this.state.dailyExpenses,
      currentMonthKey,
    ).length;

    const incomesCount = this.state.fixedIncomes.length + currentMonthVarIncomeCount;
    const expensesCount = this.state.expenses.length + currentMonthDailyCount;
    const goalsCount = this.state.goals.length;

    const applyCountBadge = (selector: string, count: number) => {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        el.textContent = String(count);
        el.classList.toggle('hidden', count === 0);
      });
    };

    applyCountBadge('[data-badge="incomes"]', incomesCount);
    applyCountBadge('[data-badge="expenses"]', expensesCount);
    applyCountBadge('[data-badge="goals"]', goalsCount);
  }

  private handleGlobalAction(action: string, el: HTMLElement): boolean {
    switch (action) {
      case 'toast-undo':
        this.toast.triggerUndo();
        return true;
      case 'go-back':
        this.navigation.goBack();
        return true;
      case 'switch-tab': {
        const tab = el.dataset.tab;
        if (this.navigation.isTabId(tab)) {
          this.navigation.switchTab(tab);
        }
        return true;
      }
      case 'open-expenses-subtab': {
        const subtab = el.dataset.subtab;
        if (subtab === ExpenseSubTab.DAILY || subtab === ExpenseSubTab.FIXED) {
          this.expensesView.setSubTab(subtab);
        }
        this.navigation.switchTab(TabId.GASTOS);
        return true;
      }
      case 'shift-month': {
        const delta = Number(el.dataset.delta ?? '0');
        if (Number.isFinite(delta) && delta !== 0) {
          this.ctx.shiftSelectedMonth(delta);
        }
        return true;
      }
      case 'reset-month-today':
        this.ctx.resetSelectedMonthToToday();
        return true;
      case 'scroll-strip': {
        const direction = Number(el.dataset.direction ?? '0');
        const container = el.closest<HTMLElement>('[data-scroll-container]');
        const scrollEl = container?.querySelector<HTMLElement>('[data-horizontal-scroll]');
        if (scrollEl && Number.isFinite(direction) && direction !== 0) {
          scrollEl.scrollBy({ left: direction * 240, behavior: 'smooth' });
        }
        return true;
      }
      case 'set-currency': {
        const currency = el.dataset.currency;
        if (currency === CurrencyCode.NIO || currency === CurrencyCode.USD) {
          this.persistPreferences(PreferencesService.setCurrency(this.state, currency));
          this.markViewsDirty();
          this.refreshShell();
          this.renderActiveView();
          this.toast.show(
            `Moneda: ${currency === CurrencyCode.NIO ? 'Córdobas (C$)' : 'Dólares ($)'} · Tasa C$ ${this.state.exchangeRateNioPerUsd}`,
          );
        }
        return true;
      }
      case 'set-theme': {
        const theme = el.dataset.theme;
        if ((theme === ThemeMode.LIGHT || theme === ThemeMode.DARK) && this.state.theme !== theme) {
          this.persistPreferences(PreferencesService.setTheme(this.state, theme));
          this.syncThemeUI();
          this.toast.show(theme === ThemeMode.DARK ? 'Modo oscuro activado' : 'Modo claro activado');
        }
        return true;
      }
      case 'open-quick-add': {
        const modalId =
          this.navigation.getActiveTab() === TabId.INGRESOS
            ? ModalId.ADD_VARIABLE_INCOME
            : ModalId.ADD_DAILY_EXPENSE;
        this.modals.open(modalId);
        return true;
      }
      case 'switch-quick-modal': {
        const fromId = el.dataset.from;
        const toId = el.dataset.to;
        if (!this.modals.isModalId(fromId) || !this.modals.isModalId(toId) || fromId === toId) {
          return true;
        }
        const fromPrefix = fromId === ModalId.ADD_VARIABLE_INCOME ? 'variable-income' : 'daily-expense';
        const toPrefix = toId === ModalId.ADD_VARIABLE_INCOME ? 'variable-income' : 'daily-expense';

        const draftAmount = (document.getElementById(`${fromPrefix}-amount`) as HTMLInputElement | null)?.value ?? '';
        const draftDetail = (document.getElementById(`${fromPrefix}-detail`) as HTMLInputElement | null)?.value ?? '';
        const draftOccurredAt =
          (document.getElementById(`${fromPrefix}-occurred-at`) as HTMLInputElement | null)?.value ?? '';
        const wasDateExpanded = !document.getElementById(`${fromPrefix}-date-field`)?.classList.contains('hidden');

        this.modals.close(fromId);
        this.modals.open(toId);

        const targetAmountEl = document.getElementById(`${toPrefix}-amount`) as HTMLInputElement | null;
        const targetDetailEl = document.getElementById(`${toPrefix}-detail`) as HTMLInputElement | null;
        const targetOccurredEl = document.getElementById(`${toPrefix}-occurred-at`) as HTMLInputElement | null;
        const targetDateField = document.getElementById(`${toPrefix}-date-field`);
        const targetDateChip = document.getElementById(`btn-${toPrefix}-date-chip`);
        const targetDateChipLabel = document.getElementById(`${toPrefix}-date-chip-label`);

        if (targetAmountEl && draftAmount) {
          targetAmountEl.value = draftAmount;
        }
        if (targetDetailEl && draftDetail) {
          targetDetailEl.value = draftDetail;
        }
        if (targetOccurredEl && draftOccurredAt) {
          targetOccurredEl.value = draftOccurredAt;
          if (targetDateChipLabel) {
            targetDateChipLabel.textContent = formatQuickDateChipLabel(draftOccurredAt);
          }
        }
        if (wasDateExpanded && targetDateField) {
          targetDateField.classList.remove('hidden');
          targetDateChip?.setAttribute('aria-expanded', 'true');
        }
        return true;
      }
      case 'toggle-quick-date': {
        const targetId = el.dataset.target;
        const container = targetId ? document.getElementById(targetId) : null;
        if (container) {
          const isNowHidden = container.classList.toggle('hidden');
          el.setAttribute('aria-expanded', String(!isNowHidden));
          if (!isNowHidden) {
            const dateInput = container.querySelector<HTMLInputElement>('input[type="datetime-local"]');
            dateInput?.focus();
          }
        }
        return true;
      }
      case 'open-modal': {
        const modalId = el.dataset.modal;
        if (this.modals.isModalId(modalId)) {
          this.modals.open(modalId);
        }
        return true;
      }
      case 'close-modal': {
        const modalId = el.dataset.modal;
        if (this.modals.isModalId(modalId)) {
          this.modals.close(modalId);
        }
        return true;
      }
      default:
        return false;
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
        const snapshotted = captureMonthFixedSnapshot(this.state, now);
        if (snapshotted !== this.state) {
          this.persistLedger(snapshotted);
        }
        this.markViewsDirty();
        this.navigation.updateHeaderTitle();
        this.refreshShell();
        this.renderActiveView();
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
      this.navigation.updateHeaderTitle();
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
      if (this.modals.hasOpenModals()) {
        this.modals.handleKeydown(event);
        return;
      }
      if (event.key === 'Enter') {
        const target = event.target as HTMLElement | null;
        if (target instanceof HTMLInputElement && target.dataset.action?.startsWith('update-')) {
          event.preventDefault();
          target.blur();
        }
      }
    });

    document.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target || this.modals.handleBackdropClick(target)) {
        return;
      }

      const actionEl = target.closest<HTMLElement>('[data-action]');
      const action = actionEl?.dataset.action;
      if (!actionEl || !action) {
        return;
      }

      if (this.handleGlobalAction(action, actionEl)) {
        return;
      }

      for (const view of Object.values(this.views)) {
        if (view.handleAction?.(action, actionEl, this.ctx)) {
          return;
        }
      }
    });

    document.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement | null;
      const action = target?.dataset.action;
      const id = target?.dataset.id;
      if (!target || !action || !id) {
        return;
      }

      for (const view of Object.values(this.views)) {
        if (view.handleInlineInput?.(action, id, target.value, this.ctx)) {
          return;
        }
      }
    });

    document.addEventListener('focusout', (event) => {
      const target = event.target as HTMLInputElement | null;
      const action = target?.dataset.action;
      const id = target?.dataset.id;
      if (!target || !action || !id) {
        return;
      }

      for (const view of Object.values(this.views)) {
        if (view.handleInlineFocusOut?.(action, id, target, this.ctx)) {
          return;
        }
      }
    });

    byId<HTMLFormElement>('exchange-rate-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const rateInput = byId<HTMLInputElement>('exchange-rate-input');
      const result = PreferencesService.setExchangeRate(this.state, rateInput.value);
      if (!result.ok) {
        this.toast.show(result.error, true);
        return;
      }

      this.persistPreferences(result.value);
      this.modals.close(ModalId.EXCHANGE_RATE);
      this.markViewsDirty();
      this.refreshShell();
      this.renderActiveView();
      this.toast.show(`Tasa: 1 $ = C$ ${this.state.exchangeRateNioPerUsd}`);
    });

    for (const view of Object.values(this.views)) {
      view.bindEvents?.(this.ctx);
    }
  }
}
