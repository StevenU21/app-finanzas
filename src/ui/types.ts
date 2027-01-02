import type { BudgetState, BudgetSummary, MonthKey } from '../domain/dtos';
import type { ModalId, TabId } from '../domain/enums';

export interface AppViewContext {
  getState(): BudgetState;
  getSelectedMonthKey(): MonthKey;
  setSelectedMonthKey(monthKey: MonthKey): void;
  shiftSelectedMonth(delta: number): void;
  resetSelectedMonthToToday(): void;
  getPreferredAccountId(): string;
  setPreferredAccountId(accountId: string): void;
  commitState(nextState: BudgetState): void;
  commitInlineState(nextState: BudgetState): void;
  commitImportedState(nextState: BudgetState): void;
  flushPendingSave(): void;
  switchTab(tab: TabId): void;
  openModal(modalId: ModalId): void;
  closeModal(modalId: ModalId): void;
  showToast(message: string, isError?: boolean): void;
  showUndoToast(message: string, onUndo: () => void): void;
  refreshShell(summary?: BudgetSummary): void;
  markViewsDirty(tabs?: readonly TabId[]): void;
  renderActiveView(summary?: BudgetSummary): void;
  resetAllFiltersAndMonth(): void;
  registerModalBeforeOpen(modalId: ModalId, hook: () => void): void;
}

export interface AppView {
  readonly tabId: TabId;
  bindEvents?(ctx: AppViewContext): void;
  render(ctx: AppViewContext, summary: BudgetSummary): void;
  handleAction?(action: string, el: HTMLElement, ctx: AppViewContext): boolean;
  handleInlineInput?(action: string, id: string, value: string, ctx: AppViewContext): boolean;
  handleInlineFocusOut?(action: string, id: string, inputEl: HTMLInputElement, ctx: AppViewContext): boolean;
  resetFilters?(): void;
}
