import type { DevicePreferences, LedgerData } from '../domain/ledger/entities';
import { PreferencesService } from '../domain/preferences/preferencesService';
import { toLocalMonthKey, tryParseMonthKey } from '../domain/shared/dateUtils';
import { CurrencyCode, ThemeMode } from '../domain/shared/enums';
import type { MonthKey } from '../domain/shared/types';
import {
  AUTO_LOCK_GRACE_MS,
  AppLockRepository,
  createDefaultAppLockConfig,
  type AppLockConfig,
} from '../infrastructure/storage/appLockRepository';
import type { LedgerRepository } from '../infrastructure/storage/ledgerRepository';
import type { PreferencesRepository } from '../infrastructure/storage/preferencesRepository';
import { ActionDispatcher } from './actionDispatcher';
import { byId } from './dom';
import {
  bindGlobalDomInteractions,
  scrollHorizontalStrip,
  toggleQuickDateField,
} from './domInteractions';
import { ModalId, TabId } from './enums';
import { renderIcons } from './icons';
import { LockScreen } from './lockScreen';
import { ModalManager } from './modalManager';
import { AccountModal } from './modals/accountModal';
import { ExchangeRateModal } from './modals/exchangeRateModal';
import { ExpenseModal } from './modals/expenseModal';
import { GoalContributeModal } from './modals/goalContributeModal';
import { GoalCreateModal } from './modals/goalCreateModal';
import { IncomeModal } from './modals/incomeModal';
import { PinSetupModal } from './modals/pinSetupModal';
import { ResetModal } from './modals/resetModal';
import { TransferModal } from './modals/transferModal';
import { NavigationManager, TAB_ORDER } from './navigationManager';
import { ShellPresenter } from './shellPresenter';
import { AppStore, type StoreChangeEvent } from './store/appStore';
import { renderAppShellHtml } from './templates/appShellTemplate';
import { ToastManager } from './toast';
import type { AppModal, AppView, AppViewContext } from './types';
import { AccountsView } from './views/accountsView';
import { ExpensesView } from './views/expensesView';
import { GoalsView } from './views/goalsView';
import { HomeView } from './views/homeView';
import { IncomesView } from './views/incomesView';
import { SettingsView } from './views/settingsView';

export class AppController {
  private lastKnownCurrentMonthKey: MonthKey = toLocalMonthKey(new Date());
  private dirtyViews = new Set<TabId>(TAB_ORDER);
  private appLockConfig: AppLockConfig;
  private readonly biometricAvailable: boolean;
  private readonly appLockRepository: AppLockRepository;
  private biometricPromptInFlight = false;
  private backgroundedAtMs: number | null = null;

  private readonly store: AppStore;
  private readonly toast = new ToastManager();
  private readonly modals = new ModalManager();
  private readonly actions = new ActionDispatcher();
  private readonly navigation: NavigationManager;
  private readonly lockScreen: LockScreen;
  private readonly views: Record<TabId, AppView>;
  private readonly modalControllers: readonly AppModal[];
  private readonly ctx: AppViewContext;

  constructor(
    initialLedger: LedgerData,
    initialPreferences: DevicePreferences,
    ledgerRepository: LedgerRepository,
    preferencesRepository: PreferencesRepository,
    initialAppLock: AppLockConfig = createDefaultAppLockConfig(),
    biometricAvailable = false,
    appLockRepository: AppLockRepository = new AppLockRepository(),
  ) {
    this.appLockConfig = initialAppLock;
    this.biometricAvailable = biometricAvailable;
    this.appLockRepository = appLockRepository;

    this.lockScreen = new LockScreen({
      getConfig: () => this.appLockConfig,
      isBiometricAvailable: () => this.biometricAvailable,
      onBiometricPromptStateChange: (inFlight) => {
        this.biometricPromptInFlight = inFlight;
      },
      onUnlock: () => {
        this.backgroundedAtMs = null;
      },
    });

    this.store = new AppStore(initialLedger, initialPreferences, ledgerRepository, preferencesRepository, {
      onChange: (event) => this.handleStoreChange(event),
      onSaveError: (msg) => this.toast.show(msg, true),
    });

    this.views = {
      [TabId.RESUMEN]: new HomeView(),
      [TabId.INGRESOS]: new IncomesView(),
      [TabId.GASTOS]: new ExpensesView(),
      [TabId.CUENTAS]: new AccountsView(),
      [TabId.METAS]: new GoalsView(),
      [TabId.CONFIGURACION]: new SettingsView(),
    };

    this.modalControllers = [
      new IncomeModal(),
      new ExpenseModal(),
      new GoalCreateModal(),
      new GoalContributeModal(),
      new AccountModal(),
      new TransferModal(),
      new ExchangeRateModal(),
      new ResetModal(),
      new PinSetupModal(),
    ];

    this.navigation = new NavigationManager((tab) => {
      if (this.dirtyViews.has(tab)) {
        this.renderActiveView();
      }
    });

    this.ctx = {
      getLedger: () => this.store.getLedger(),
      getPreferences: () => this.store.getPreferences(),
      getSummary: () => this.store.getSummary(),
      getAccountBalances: () => this.store.getAccountBalances(),
      getActiveAccountBalances: () => this.store.getActiveAccountBalances(),
      getSelectedMonthKey: () => this.store.getSelectedMonthKey(),
      setSelectedMonthKey: (monthKey: MonthKey) => this.store.setSelectedMonthKey(monthKey),
      selectMonth: (monthKey: MonthKey) => this.store.selectMonth(monthKey),
      getPreferredAccountId: () => this.store.getPreferredAccountId(),
      setPreferredAccountId: (accountId: string) => this.store.setPreferredAccountId(accountId),
      dispatchLedger: (nextLedger, options) => this.store.dispatchLedger(nextLedger, options),
      dispatchPreferences: (nextPreferences, options) => this.store.dispatchPreferences(nextPreferences, options),
      replaceAll: (nextLedger, nextPreferences, options) =>
        this.store.replaceAll(nextLedger, nextPreferences, options),
      flushPendingSave: () => this.store.flushPendingSave(),
      openModal: (modalId: ModalId) => this.modals.open(modalId),
      closeModal: (modalId: ModalId) => this.modals.close(modalId),
      registerModalBeforeOpen: (modalId: ModalId, hook: () => void) => this.modals.registerBeforeOpen(modalId, hook),
      showToast: (message: string, isError = false) => this.toast.show(message, isError),
      showUndoToast: (message: string, onUndo: () => void) => this.toast.show(message, false, onUndo),
      resetAllFiltersAndMonth: () => this.resetAllFiltersAndMonth(),
      getAppLockConfig: () => this.appLockConfig,
      isBiometricAvailable: () => this.biometricAvailable,
      updateAppLockConfig: async (nextConfig: AppLockConfig) => {
        await this.updateAppLockConfig(nextConfig);
      },
      lockAppNow: () => this.lockScreen.lock(true),
      setBiometricPromptInFlight: (inFlight: boolean) => {
        this.biometricPromptInFlight = inFlight;
      },
    };

    this.registerAllActions();
  }

  init(): void {
    this.mountLayout();
    this.bindEvents();
    this.navigation.syncNavigationUI();
    this.markViewsDirty();
    ShellPresenter.syncAll(this.store.getLedger(), this.store.getPreferences());
    this.renderActiveView();
    renderIcons(document);
    if (this.appLockConfig.enabled) {
      this.lockScreen.lock(true);
    }
  }

  handleHardwareBack(): boolean {
    if (this.lockScreen.isLocked()) {
      return false;
    }
    return this.modals.closeTopmost() || this.navigation.handleHardwareBack();
  }

  handleAppBackground(): void {
    if (this.biometricPromptInFlight || !this.appLockConfig.enabled) {
      return;
    }
    this.backgroundedAtMs = Date.now();
  }

  handleAppForeground(): void {
    if (this.biometricPromptInFlight || !this.appLockConfig.enabled) {
      this.backgroundedAtMs = null;
      return;
    }
    if (
      this.backgroundedAtMs !== null &&
      Date.now() - this.backgroundedAtMs >= AUTO_LOCK_GRACE_MS
    ) {
      this.lockScreen.lock(true);
    }
    this.backgroundedAtMs = null;
  }

  private async updateAppLockConfig(nextConfig: AppLockConfig): Promise<void> {
    this.appLockConfig = nextConfig;
    const saved = await this.appLockRepository.save(nextConfig);
    if (!saved.ok) {
      this.toast.show('No se pudo guardar la configuración de bloqueo.', true);
    }
    this.markViewsDirty([TabId.CONFIGURACION]);
    if (this.navigation.getActiveTab() === TabId.CONFIGURACION) {
      this.renderActiveView();
    }
  }

  showStartupWarning(message: string): void {
    this.toast.show(message, true);
  }

  private mountLayout(): void {
    const viewsHtml = TAB_ORDER.map((tab) => this.views[tab].renderTemplate()).join('');
    const modalsHtml = this.modalControllers.map((modal) => modal.renderTemplate()).join('');
    byId('app-root').innerHTML = renderAppShellHtml(viewsHtml, modalsHtml);
  }

  private handleStoreChange(event: StoreChangeEvent): void {
    this.markViewsDirty(event.dirtyTabs);
    if (event.refreshShell) {
      ShellPresenter.syncAll(this.store.getLedger(), this.store.getPreferences());
    }
    if (event.switchToTab) {
      const switched = this.navigation.switchTab(event.switchToTab);
      if (!switched && event.render) {
        this.renderActiveView();
      }
      return;
    }
    if (event.render) {
      this.renderActiveView();
    }
  }

  private markViewsDirty(tabs: readonly TabId[] = TAB_ORDER): void {
    for (const tab of tabs) {
      this.dirtyViews.add(tab);
    }
  }

  private renderActiveView(): void {
    const activeTab = this.navigation.getActiveTab();
    this.views[activeTab].render(this.ctx);
    this.dirtyViews.delete(activeTab);
    renderIcons(byId(`view-${activeTab}`));
  }

  private resetAllFiltersAndMonth(): void {
    const currentMonthKey = toLocalMonthKey(new Date());
    this.lastKnownCurrentMonthKey = currentMonthKey;
    this.store.setSelectedMonthKey(currentMonthKey);
    for (const view of Object.values(this.views)) {
      view.resetFilters?.();
    }
  }

  private syncCurrentMonthIfRolledOver(): void {
    const latestKey = toLocalMonthKey(new Date());
    if (latestKey === this.lastKnownCurrentMonthKey) {
      return;
    }
    if (this.store.getSelectedMonthKey() === this.lastKnownCurrentMonthKey) {
      this.store.setSelectedMonthKey(latestKey);
    }
    this.lastKnownCurrentMonthKey = latestKey;
    this.markViewsDirty();
    this.navigation.updateHeaderTitle();
    ShellPresenter.syncAll(this.store.getLedger(), this.store.getPreferences());
    this.renderActiveView();
  }

  private registerAllActions(): void {
    this.actions.registerMany({
      'toast-undo': () => this.toast.triggerUndo(),
      'go-back': () => this.navigation.goBack(),
      'switch-tab': (el) => {
        const tab = el.dataset.tab;
        if (this.navigation.isTabId(tab)) {
          this.navigation.switchTab(tab);
        }
      },
      'shift-month': (el) => {
        const delta = Number(el.dataset.delta ?? '0');
        if (Number.isFinite(delta) && delta !== 0) {
          this.store.shiftSelectedMonth(delta);
        }
      },
      'reset-month-today': () => this.store.resetSelectedMonthToToday(),
      'select-analytics-month': (el) => {
        const monthKey = tryParseMonthKey(el.dataset.month);
        if (monthKey) {
          this.store.selectMonth(monthKey);
        }
      },
      'scroll-strip': (el) => scrollHorizontalStrip(el),
      'toggle-quick-date': (el) => toggleQuickDateField(el),
      'set-currency': (el) => {
        const currency = el.dataset.currency;
        if (currency === CurrencyCode.NIO || currency === CurrencyCode.USD) {
          const next = PreferencesService.setCurrency(this.store.getPreferences(), currency);
          this.store.dispatchPreferences(next);
          this.toast.show(
            `Moneda: ${currency === CurrencyCode.NIO ? 'Córdobas (C$)' : 'Dólares ($)'} · Tasa C$ ${next.exchangeRateNioPerUsd}`,
          );
        }
      },
      'set-theme': (el) => {
        const theme = el.dataset.theme;
        const current = this.store.getPreferences();
        if ((theme === ThemeMode.LIGHT || theme === ThemeMode.DARK) && current.theme !== theme) {
          const next = PreferencesService.setTheme(current, theme);
          this.store.dispatchPreferences(next, { dirtyTabs: [], refreshShell: false, render: false });
          ShellPresenter.syncTheme(next.theme);
          this.toast.show(theme === ThemeMode.DARK ? 'Modo oscuro activado' : 'Modo claro activado');
        }
      },
      'open-modal': (el) => {
        const modalId = el.dataset.modal;
        if (this.modals.isModalId(modalId)) {
          this.modals.open(modalId);
        }
      },
      'close-modal': (el) => {
        const modalId = el.dataset.modal;
        if (this.modals.isModalId(modalId)) {
          this.modals.close(modalId);
        }
      },
    });

    const registerComponentActions = (component: { readonly getActions?: AppView['getActions'] }) => {
      const actionMap = component.getActions?.();
      if (!actionMap) {
        return;
      }
      for (const [action, handler] of Object.entries(actionMap)) {
        this.actions.register(action, (el) => handler(el, this.ctx));
      }
    };

    for (const modal of this.modalControllers) {
      registerComponentActions(modal);
    }
    for (const view of Object.values(this.views)) {
      registerComponentActions(view);
    }
  }

  private bindEvents(): void {
    bindGlobalDomInteractions({
      modals: this.modals,
      onFlushPendingSave: () => this.store.flushPendingSave(),
      onCheckMonthRollover: () => this.syncCurrentMonthIfRolledOver(),
      onResize: () => this.navigation.updateHeaderTitle(),
      onAction: (action, el) => {
        this.actions.dispatch(action, el);
      },
      onInlineInput: (action, id, value) => {
        for (const view of Object.values(this.views)) {
          if (view.handleInlineInput?.(action, id, value, this.ctx)) {
            return;
          }
        }
      },
      onInlineFocusOut: (action, id, inputEl) => {
        for (const view of Object.values(this.views)) {
          if (view.handleInlineFocusOut?.(action, id, inputEl, this.ctx)) {
            return;
          }
        }
      },
    });

    for (const modal of this.modalControllers) {
      modal.bindEvents?.(this.ctx);
    }
    for (const view of Object.values(this.views)) {
      view.bindEvents?.(this.ctx);
    }
  }
}
