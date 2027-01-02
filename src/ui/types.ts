import type { BudgetSummary } from '../domain/analytics/readModels';
import type { DevicePreferences, LedgerData } from '../domain/ledger/entities';
import type { AccountBalanceSummary } from '../domain/ledger/ledgerBalanceEngine';
import type { MonthKey } from '../domain/shared/types';
import type { AppLockConfig } from '../infrastructure/storage/appLockRepository';
import type { ModalId, TabId } from './enums';

export interface StoreUpdateOptions {
  readonly dirtyTabs?: readonly TabId[];
  readonly refreshShell?: boolean;
  readonly render?: boolean;
  readonly switchToTab?: TabId;
}

export interface LedgerDispatchOptions extends StoreUpdateOptions {
  readonly inline?: boolean;
}

export interface AppViewContext {
  getLedger(): LedgerData;
  getPreferences(): DevicePreferences;
  getSummary(): BudgetSummary;
  getAccountBalances(): readonly AccountBalanceSummary[];
  getActiveAccountBalances(): readonly AccountBalanceSummary[];
  getSelectedMonthKey(): MonthKey;
  setSelectedMonthKey(monthKey: MonthKey): void;
  selectMonth(monthKey: MonthKey): void;
  getPreferredAccountId(): string;
  setPreferredAccountId(accountId: string): void;
  dispatchLedger(nextLedger: LedgerData, options?: LedgerDispatchOptions): void;
  dispatchPreferences(nextPreferences: DevicePreferences, options?: StoreUpdateOptions): void;
  replaceAll(nextLedger: LedgerData, nextPreferences: DevicePreferences, options?: StoreUpdateOptions): void;
  flushPendingSave(): void;
  openModal(modalId: ModalId): void;
  closeModal(modalId: ModalId): void;
  registerModalBeforeOpen(modalId: ModalId, hook: () => void): void;
  showToast(message: string, isError?: boolean): void;
  showUndoToast(message: string, onUndo: () => void): void;
  resetAllFiltersAndMonth(): void;
  getAppLockConfig(): AppLockConfig;
  isBiometricAvailable(): boolean;
  updateAppLockConfig(nextConfig: AppLockConfig): Promise<void>;
  lockAppNow(): void;
  setBiometricPromptInFlight(inFlight: boolean): void;
}

export type ViewActionHandler = (el: HTMLElement, ctx: AppViewContext) => void;

export interface AppView {
  readonly tabId: TabId;
  renderTemplate(): string;
  bindEvents?(ctx: AppViewContext): void;
  render(ctx: AppViewContext): void;
  getActions?(): Readonly<Record<string, ViewActionHandler>>;
  handleInlineInput?(action: string, id: string, value: string, ctx: AppViewContext): boolean;
  handleInlineFocusOut?(action: string, id: string, inputEl: HTMLInputElement, ctx: AppViewContext): boolean;
  resetFilters?(): void;
}

export interface AppModal {
  readonly modalId: ModalId;
  renderTemplate(): string;
  bindEvents?(ctx: AppViewContext): void;
  getActions?(): Readonly<Record<string, ViewActionHandler>>;
}
