import { describe, expect, it } from 'vitest';
import { ActionDispatcher } from '../actionDispatcher';
import { ModalId, TabId } from '../enums';
import { isAppIconName } from '../icons';
import { AccountModal } from '../modals/accountModal';
import { ExchangeRateModal } from '../modals/exchangeRateModal';
import { ExpenseModal } from '../modals/expenseModal';
import { GoalContributeModal } from '../modals/goalContributeModal';
import { GoalCreateModal } from '../modals/goalCreateModal';
import { IncomeModal } from '../modals/incomeModal';
import { PinSetupModal } from '../modals/pinSetupModal';
import { ResetModal } from '../modals/resetModal';
import { TransferModal } from '../modals/transferModal';
import { TAB_ORDER } from '../navigationManager';
import type { AppModal, AppView } from '../types';
import { AccountsView } from '../views/accountsView';
import { ExpensesView } from '../views/expensesView';
import { GoalsView } from '../views/goalsView';
import { HomeView } from '../views/homeView';
import { IncomesView } from '../views/incomesView';
import { SettingsView } from '../views/settingsView';
import { renderAppShellHtml } from './appShellTemplate';

const GLOBAL_SHELL_ACTIONS = [
  'toast-undo',
  'go-back',
  'switch-tab',
  'shift-month',
  'reset-month-today',
  'select-analytics-month',
  'scroll-strip',
  'toggle-quick-date',
  'set-currency',
  'set-theme',
  'open-modal',
  'close-modal',
] as const;

function createAllComponents(): {
  readonly views: Record<TabId, AppView>;
  readonly modals: readonly AppModal[];
} {
  return {
    views: {
      [TabId.RESUMEN]: new HomeView(),
      [TabId.INGRESOS]: new IncomesView(),
      [TabId.GASTOS]: new ExpensesView(),
      [TabId.CUENTAS]: new AccountsView(),
      [TabId.METAS]: new GoalsView(),
      [TabId.CONFIGURACION]: new SettingsView(),
    },
    modals: [
      new IncomeModal(),
      new ExpenseModal(),
      new GoalCreateModal(),
      new GoalContributeModal(),
      new AccountModal(),
      new TransferModal(),
      new ExchangeRateModal(),
      new ResetModal(),
      new PinSetupModal(),
    ],
  };
}

describe('Modular App Layout Integrity', () => {
  it('mounts all 6 views and all 9 modals with every required ID and zero duplicate IDs', () => {
    const { views, modals } = createAllComponents();

    const html = renderAppShellHtml(
      TAB_ORDER.map((t) => views[t].renderTemplate()).join(''),
      modals.map((m) => m.renderTemplate()).join(''),
    );

    const ids: string[] = [];
    for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
      ids.push(match[1]!);
    }

    // No duplicate element IDs anywhere in the mounted shell
    const duplicates = ids.filter((id, idx) => ids.indexOf(id) !== idx);
    expect(duplicates).toEqual([]);

    const idSet = new Set(ids);

    // Every view section exists
    for (const tab of TAB_ORDER) {
      expect(idSet.has(`view-${tab}`)).toBe(true);
    }
    // Every modal backdrop exists
    for (const modalId of Object.values(ModalId)) {
      expect(idSet.has(modalId)).toBe(true);
    }
    // Core shell, form, and container hooks exist
    for (const requiredId of [
      'toast',
      'toast-msg',
      'header-title',
      'btn-back',
      'app-logo',
      'hero-balance',
      'home-accounts-preview',
      'home-recent-activity',
      'variable-income-form',
      'daily-expense-form',
      'goal-form',
      'contribute-goal-form',
      'account-form',
      'transfer-form',
      'exchange-rate-form',
      'goals-list',
      'goals-archived-section',
      'accounts-full-list',
      'accounts-transfers-list',
      'ingresos-panel-list',
      'ingresos-panel-analytics',
      'gastos-panel-list',
      'gastos-panel-analytics',
      'backup-current-summary',
      'backup-file-input',
      'security-lock-panel',
      'modal-pin-setup',
    ]) {
      expect(idSet.has(requiredId)).toBe(true);
    }
  });

  it('registers all modal, view, and shell actions with zero collisions and zero dead buttons or unknown icons', () => {
    const { views, modals } = createAllComponents();
    const dispatcher = new ActionDispatcher();

    for (const action of GLOBAL_SHELL_ACTIONS) {
      dispatcher.register(action, () => {});
    }
    for (const modal of modals) {
      for (const action of Object.keys(modal.getActions?.() ?? {})) {
        dispatcher.register(action, () => {});
      }
    }
    for (const view of Object.values(views)) {
      for (const action of Object.keys(view.getActions?.() ?? {})) {
        dispatcher.register(action, () => {});
      }
    }

    const html = renderAppShellHtml(
      TAB_ORDER.map((t) => views[t].renderTemplate()).join(''),
      modals.map((m) => m.renderTemplate()).join(''),
    );

    const unregisteredActions: string[] = [];
    for (const match of html.matchAll(/\bdata-action="([^"]+)"/g)) {
      const action = match[1]!;
      if (!dispatcher.has(action)) {
        unregisteredActions.push(action);
      }
    }
    expect(unregisteredActions).toEqual([]);

    const unknownIcons: string[] = [];
    for (const match of html.matchAll(/\bdata-lucide="([^"]+)"/g)) {
      const iconName = match[1]!;
      if (!isAppIconName(iconName)) {
        unknownIcons.push(iconName);
      }
    }
    expect(unknownIcons).toEqual([]);
  });
});
