import { AccountService } from '../../domain/accounts/accountService';
import type { BudgetSummary } from '../../domain/analytics/readModels';
import { BudgetSummaryService } from '../../domain/analytics/summaryService';
import type { DevicePreferences, LedgerData } from '../../domain/ledger/entities';
import { LedgerBalanceEngine, type AccountBalanceSummary } from '../../domain/ledger/ledgerBalanceEngine';
import { shiftMonthKey, toLocalMonthKey } from '../../domain/shared/dateUtils';
import type { MonthKey } from '../../domain/shared/types';
import type { StorageSaveResult } from '../../infrastructure/storage/storageTypes';
import { TabId } from '../enums';
import type { LedgerDispatchOptions, StoreUpdateOptions } from '../types';

export interface LedgerPersistencePort {
  save(ledger: LedgerData): Promise<StorageSaveResult>;
}

export interface PreferencesPersistencePort {
  save(prefs: DevicePreferences): Promise<StorageSaveResult>;
}

export interface StoreChangeEvent {
  readonly dirtyTabs?: readonly TabId[];
  readonly refreshShell: boolean;
  readonly render: boolean;
  readonly switchToTab?: TabId;
}

export interface AppStoreCallbacks {
  readonly onChange: (event: StoreChangeEvent) => void;
  readonly onSaveError: (message: string) => void;
}

const MONTH_DEPENDENT_TABS: readonly TabId[] = [TabId.INGRESOS, TabId.GASTOS];

export class AppStore {
  private ledger: LedgerData;
  private preferences: DevicePreferences;
  private selectedMonthKey: MonthKey;
  private preferredAccountId = '';

  // Reference-memoized derived selectors: theme or displayCurrency changes never invalidate balances/summary
  private balancesCacheLedger: LedgerData | null = null;
  private balancesCacheRate: string | null = null;
  private cachedBalances: readonly AccountBalanceSummary[] | null = null;
  private cachedActiveBalances: readonly AccountBalanceSummary[] | null = null;

  private summaryCacheLedger: LedgerData | null = null;
  private summaryCacheRate: string | null = null;
  private summaryCacheMonthKey: MonthKey | null = null;
  private cachedSummary: BudgetSummary | null = null;

  // Debounced ledger persistence for inline editing
  private debouncedSaveTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingDebouncedLedger: LedgerData | null = null;

  constructor(
    initialLedger: LedgerData,
    initialPreferences: DevicePreferences,
    private readonly ledgerRepository: LedgerPersistencePort,
    private readonly preferencesRepository: PreferencesPersistencePort,
    private readonly callbacks: AppStoreCallbacks,
    now: Date = new Date(),
  ) {
    this.ledger = initialLedger;
    this.preferences = initialPreferences;
    this.selectedMonthKey = toLocalMonthKey(now);
  }

  getLedger(): LedgerData {
    return this.ledger;
  }

  getPreferences(): DevicePreferences {
    return this.preferences;
  }

  getSelectedMonthKey(): MonthKey {
    return this.selectedMonthKey;
  }

  setSelectedMonthKey(monthKey: MonthKey): void {
    this.selectedMonthKey = monthKey;
  }

  selectMonth(monthKey: MonthKey): void {
    this.selectedMonthKey = monthKey;
    this.callbacks.onChange({
      dirtyTabs: MONTH_DEPENDENT_TABS,
      refreshShell: false,
      render: true,
    });
  }

  shiftSelectedMonth(delta: number): void {
    this.selectedMonthKey = shiftMonthKey(this.selectedMonthKey, delta);
    this.callbacks.onChange({
      dirtyTabs: MONTH_DEPENDENT_TABS,
      refreshShell: false,
      render: true,
    });
  }

  resetSelectedMonthToToday(now: Date = new Date()): void {
    this.selectedMonthKey = toLocalMonthKey(now);
    this.callbacks.onChange({
      dirtyTabs: MONTH_DEPENDENT_TABS,
      refreshShell: false,
      render: true,
    });
  }

  getPreferredAccountId(): string {
    const res = AccountService.resolveActiveAccount(this.ledger, this.preferredAccountId || undefined);
    if (res.ok) {
      this.preferredAccountId = res.value.id;
      return res.value.id;
    }
    return AccountService.getDefaultActiveAccount(this.ledger)?.id ?? '';
  }

  setPreferredAccountId(accountId: string): void {
    this.preferredAccountId = accountId;
  }

  getAccountBalances(): readonly AccountBalanceSummary[] {
    const rate = this.preferences.exchangeRateNioPerUsd;
    if (
      this.balancesCacheLedger !== this.ledger ||
      this.balancesCacheRate !== rate ||
      this.cachedBalances === null
    ) {
      this.cachedBalances = LedgerBalanceEngine.calculateAccountBalances(this.ledger, rate);
      this.cachedActiveBalances = this.cachedBalances.filter((b) => !b.account.isArchived);
      this.balancesCacheLedger = this.ledger;
      this.balancesCacheRate = rate;
    }
    return this.cachedBalances;
  }

  getActiveAccountBalances(): readonly AccountBalanceSummary[] {
    this.getAccountBalances();
    return this.cachedActiveBalances ?? [];
  }

  getSummary(now: Date = new Date()): BudgetSummary {
    const currentMonthKey = toLocalMonthKey(now);
    const rate = this.preferences.exchangeRateNioPerUsd;
    if (
      this.summaryCacheLedger !== this.ledger ||
      this.summaryCacheRate !== rate ||
      this.summaryCacheMonthKey !== currentMonthKey ||
      this.cachedSummary === null
    ) {
      const balances = this.getAccountBalances();
      this.cachedSummary = BudgetSummaryService.calculateSummary(this.ledger, rate, now, balances);
      this.summaryCacheLedger = this.ledger;
      this.summaryCacheRate = rate;
      this.summaryCacheMonthKey = currentMonthKey;
    }
    return this.cachedSummary;
  }

  dispatchLedger(nextLedger: LedgerData, options: LedgerDispatchOptions = {}): void {
    this.ledger = nextLedger;
    if (options.inline) {
      this.pendingDebouncedLedger = nextLedger;
      if (this.debouncedSaveTimer !== undefined) {
        clearTimeout(this.debouncedSaveTimer);
      }
      this.debouncedSaveTimer = setTimeout(() => {
        this.flushPendingSave();
      }, 250);
    } else {
      this.clearPendingDebouncedLedger();
      this.reportSaveOutcome(this.ledgerRepository.save(nextLedger));
    }

    this.notifyChange(options);
  }

  dispatchPreferences(nextPreferences: DevicePreferences, options: StoreUpdateOptions = {}): void {
    this.preferences = nextPreferences;
    // Keep any in-flight debounced ledger edit intact while saving device preferences
    this.reportSaveOutcome(this.preferencesRepository.save(nextPreferences));
    this.notifyChange(options);
  }

  replaceAll(
    nextLedger: LedgerData,
    nextPreferences: DevicePreferences,
    options: StoreUpdateOptions = {},
  ): void {
    this.ledger = nextLedger;
    this.preferences = nextPreferences;
    this.clearPendingDebouncedLedger();
    this.reportSaveOutcome(this.ledgerRepository.save(nextLedger));
    this.reportSaveOutcome(this.preferencesRepository.save(nextPreferences));
    this.notifyChange(options);
  }

  flushPendingSave(): void {
    if (this.debouncedSaveTimer !== undefined) {
      clearTimeout(this.debouncedSaveTimer);
      this.debouncedSaveTimer = undefined;
    }
    if (this.pendingDebouncedLedger) {
      const toSave = this.pendingDebouncedLedger;
      this.pendingDebouncedLedger = null;
      this.reportSaveOutcome(this.ledgerRepository.save(toSave));
    }
  }

  private notifyChange(options: StoreUpdateOptions): void {
    this.callbacks.onChange({
      ...(options.dirtyTabs !== undefined ? { dirtyTabs: options.dirtyTabs } : {}),
      refreshShell: options.refreshShell ?? true,
      render: options.render ?? true,
      ...(options.switchToTab !== undefined ? { switchToTab: options.switchToTab } : {}),
    });
  }

  private clearPendingDebouncedLedger(): void {
    if (this.debouncedSaveTimer !== undefined) {
      clearTimeout(this.debouncedSaveTimer);
      this.debouncedSaveTimer = undefined;
    }
    this.pendingDebouncedLedger = null;
  }

  private reportSaveOutcome(savePromise: Promise<StorageSaveResult>): void {
    void savePromise.then((result) => {
      if (!result.ok) {
        this.callbacks.onSaveError(
          'No se pudieron guardar los cambios. Revisa tu almacenamiento o exporta un respaldo.',
        );
      }
    });
  }
}
