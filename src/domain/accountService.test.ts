import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { AccountService } from './accountService';
import { AnalyticsService } from './analyticsService';
import { BudgetSummaryService } from './budgetSummaryService';
import { toIsoTimestamp, tryParseIsoTimestamp, tryParseMonthKey } from './dateUtils';
import { createDefaultBudgetState, DEFAULT_ACCOUNT_ID, type IsoTimestampString, type MonthKey } from './dtos';
import { AccountType, CurrencyCode, ExpenseCategory, IncomeCategory } from './enums';
import { ExpenseService } from './expenseService';
import { GoalService } from './goalService';
import { IncomeService } from './incomeService';
import { PreferencesService } from './preferencesService';

function iso(raw: string): IsoTimestampString {
  const parsed = tryParseIsoTimestamp(raw);
  if (!parsed) throw new Error(`Invalid test IsoTimestampString: ${raw}`);
  return parsed;
}

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid test MonthKey: ${raw}`);
  return parsed;
}

function unwrap<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.value;
}

describe('AccountService - Multicurrency Accounts, Transfers & Non-Overdraft', () => {
  it('derives native balances independently per account with custom bank rate while keeping USD stable', () => {
    const nowDate = new Date(2027, 0, 5, 12, 0, 0);
    const nowIso = toIsoTimestamp(nowDate);
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Banpro C$',
          type: AccountType.BANK,
          currency: CurrencyCode.NIO,
          initialBalanceDisplay: '5000',
        },
        nowIso,
      ),
    );
    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Lafise $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '100',
          exchangeRateNioPerUsd: '37.1',
        },
        nowIso,
      ),
    );

    const lafise = state.accounts.find((a) => a.name === 'Lafise $')!;
    const banpro = state.accounts.find((a) => a.name === 'Banpro C$')!;

    // Changing global BCN rate must NOT alter Lafise's native balance or custom bank rate
    state = unwrap(PreferencesService.setExchangeRate(state, '36.6243'));
    const balances = AccountService.calculateAccountBalances(state);
    const lafiseBal = balances.find((b) => b.account.id === lafise.id)!;
    const banproBal = balances.find((b) => b.account.id === banpro.id)!;

    expect(lafiseBal.balanceNative).toBe('100.0000');
    expect(lafiseBal.effectiveRate).toBe('37.1');
    expect(lafiseBal.balanceNio).toBe('3710.0000');
    expect(banproBal.balanceNative).toBe('5000.0000');

    // Available total equals exact sum of account NIO equivalents (does NOT distort monthly income/expenses)
    const summary = BudgetSummaryService.calculateSummary(state, nowDate);
    expect(summary.availableTotalNio).toBe('8710.0000');
    expect(summary.totalIncomeNio).toBe('0.0000');
    expect(summary.totalDailyExpensesNio).toBe('0.0000');
  });

  it('executes same-currency and cross-currency transfers without inflating monthly income or expenses', () => {
    const nowDate = new Date(2027, 0, 5, 12, 0, 0);
    const nowIso = toIsoTimestamp(nowDate);
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Banpro C$',
          type: AccountType.BANK,
          currency: CurrencyCode.NIO,
          initialBalanceDisplay: '3700',
        },
        nowIso,
      ),
    );
    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Lafise $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '0',
          exchangeRateNioPerUsd: '37',
        },
        nowIso,
      ),
    );

    const banpro = state.accounts.find((a) => a.name === 'Banpro C$')!;
    const lafise = state.accounts.find((a) => a.name === 'Lafise $')!;

    // Transfer C$ 3,700 from Banpro to Lafise at bank rate 37 => exactly $100
    const trfRes = unwrap(
      AccountService.addTransfer(
        state,
        {
          fromAccountId: banpro.id,
          toAccountId: lafise.id,
          amountDisplay: '3700',
          note: 'Compra USD',
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = trfRes.state;
    expect(trfRes.transfer.exchangeRateUsed).toBe('37');
    expect(AccountService.getAccountBalanceNative(state, banpro.id)?.toFixed(2)).toBe('0.00');
    expect(AccountService.getAccountBalanceNative(state, lafise.id)?.toFixed(2)).toBe('100.00');

    // Monthly income/expenses stay 0; transfer appears in recent activity
    const summary = BudgetSummaryService.calculateSummary(state, nowDate);
    expect(summary.totalIncomeNio).toBe('0.0000');
    expect(summary.totalDailyExpensesNio).toBe('0.0000');
    expect(summary.availableTotalNio).toBe('3700.0000');

    const recent = AnalyticsService.getRecentMonthlyActivity(state, mk('2027-01'), 5);
    expect(recent).toHaveLength(1);
    expect(recent[0]?.kind).toBe('transfer');

    // Transfer back $50 using custom override rate 38 => C$ 1,900
    state = unwrap(
      AccountService.addTransfer(
        state,
        {
          fromAccountId: lafise.id,
          toAccountId: banpro.id,
          amountDisplay: '50',
          exchangeRateOverride: '38',
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    ).state;
    expect(AccountService.getAccountBalanceNative(state, lafise.id)?.toFixed(2)).toBe('50.00');
    expect(AccountService.getAccountBalanceNative(state, banpro.id)?.toFixed(2)).toBe('1900.00');
  });

  it('strictly blocks overdrafts across expenses, goal contributions, transfers, deletions, and balance edits', () => {
    const nowIso = iso('2027-01-10T12:00:00.000Z');
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Banpro C$',
          type: AccountType.BANK,
          currency: CurrencyCode.NIO,
          initialBalanceDisplay: '0',
        },
        nowIso,
      ),
    );
    const banpro = state.accounts.find((a) => a.name === 'Banpro C$')!;

    // Seed C$ 500 income into Efectivo
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Pago',
          amountDisplay: '500',
          category: IncomeCategory.SALARIO,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    const incomeId = state.variableIncomes[0]!.id;

    // Expense > available is blocked
    expect(
      ExpenseService.addDailyExpense(
        state,
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Demasiado caro',
          amountDisplay: '600',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ).ok,
    ).toBe(false);

    // Goal contribution > available is blocked
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Moto', targetDisplay: '10000', monthlyDisplay: '', savedDisplay: '0' },
        nowIso,
      ),
    );
    const goalId = state.goals[0]!.id;
    expect(
      GoalService.addContributionToGoal(
        state,
        { goalId, accountId: DEFAULT_ACCOUNT_ID, amountDisplay: '501', occurredAtIso: nowIso },
        nowIso,
      ).ok,
    ).toBe(false);

    // Transfer > available is blocked
    expect(
      AccountService.addTransfer(
        state,
        { fromAccountId: DEFAULT_ACCOUNT_ID, toAccountId: banpro.id, amountDisplay: '501', occurredAtIso: nowIso },
        nowIso,
      ).ok,
    ).toBe(false);

    // Spend C$ 200 from Efectivo, transfer C$ 300 to Banpro
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Almuerzo',
          amountDisplay: '200',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    const trfRes = unwrap(
      AccountService.addTransfer(
        state,
        { fromAccountId: DEFAULT_ACCOUNT_ID, toAccountId: banpro.id, amountDisplay: '300', occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = trfRes.state;

    // Deleting income would make Efectivo negative (-500) => BLOCKED
    expect(IncomeService.deleteVariableIncome(state, incomeId, nowIso).ok).toBe(false);

    // Spending C$ 250 from Banpro then trying to delete the C$ 300 transfer would leave Banpro -250 => BLOCKED
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          accountId: banpro.id,
          detail: 'Internet',
          amountDisplay: '250',
          category: ExpenseCategory.SERVICIOS,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    expect(AccountService.deleteTransfer(state, trfRes.transfer.id, nowIso).ok).toBe(false);

    // Reducing initial balance below spent amount => BLOCKED
    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Lafise $',
          type: AccountType.SAVINGS,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '100',
        },
        nowIso,
      ),
    );
    const lafise = state.accounts.find((a) => a.name === 'Lafise $')!;
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          accountId: lafise.id,
          detail: 'Software',
          amountDisplay: '60',
          category: ExpenseCategory.SUSCRIPCIONES,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    expect(
      AccountService.updateAccount(
        state,
        { id: lafise.id, name: 'Lafise $', type: AccountType.SAVINGS, initialBalanceDisplay: '50' },
        nowIso,
      ).ok,
    ).toBe(false);
    expect(AccountService.getAccountBalanceNative(state, lafise.id)?.equals(new Decimal('40'))).toBe(true);
  });

  it('archives accounts with history, deletes unused accounts, blocks non-zero balance, and supports unarchive', () => {
    const nowIso = iso('2027-01-10T12:00:00.000Z');
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      AccountService.addAccount(
        state,
        { name: 'Temporal', type: AccountType.OTHER, currency: CurrencyCode.NIO, initialBalanceDisplay: '0' },
        nowIso,
      ),
    );
    const temp = state.accounts.find((a) => a.name === 'Temporal')!;

    // Cannot archive/delete last remaining active account
    expect(AccountService.archiveOrDeleteAccount(state, DEFAULT_ACCOUNT_ID, nowIso).ok).toBe(true);
    const onlyOneLeft = unwrap(AccountService.archiveOrDeleteAccount(state, DEFAULT_ACCOUNT_ID, nowIso)).state;
    expect(AccountService.archiveOrDeleteAccount(onlyOneLeft, temp.id, nowIso).ok).toBe(false);

    // Unused account with 0 balance gets permanently deleted
    const deletedRes = unwrap(AccountService.archiveOrDeleteAccount(state, temp.id, nowIso));
    expect(deletedRes.deleted).toBe(true);
    expect(deletedRes.state.accounts).toHaveLength(1);

    // Account with history and 0 balance gets archived and can be unarchived
    state = unwrap(
      AccountService.addAccount(
        state,
        { name: 'Banpro', type: AccountType.BANK, currency: CurrencyCode.NIO, initialBalanceDisplay: '0' },
        nowIso,
      ),
    );
    const banpro = state.accounts.find((a) => a.name === 'Banpro')!;
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { accountId: banpro.id, detail: 'Ingreso', amountDisplay: '100', category: IncomeCategory.OTROS, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    // Non-zero balance cannot be archived
    expect(AccountService.archiveOrDeleteAccount(state, banpro.id, nowIso).ok).toBe(false);

    // Spend to 0 then archive
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { accountId: banpro.id, detail: 'Gasto', amountDisplay: '100', category: ExpenseCategory.SERVICIOS, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const archivedRes = unwrap(AccountService.archiveOrDeleteAccount(state, banpro.id, nowIso));
    expect(archivedRes.deleted).toBe(false);
    expect(archivedRes.state.accounts.find((a) => a.id === banpro.id)?.isArchived).toBe(true);

    // Unarchive restores it
    const restored = unwrap(AccountService.unarchiveAccount(archivedRes.state, banpro.id, nowIso));
    expect(restored.accounts.find((a) => a.id === banpro.id)?.isArchived).toBe(false);
  });

  it('rejects micro cross-currency transfers that would evaporate to 0.0000, blocks duplicate unarchive names, and supports safe restoreTransfer', () => {
    const nowIso = iso('2027-01-10T12:00:00.000Z');
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Lafise $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '0',
          exchangeRateNioPerUsd: '36.6243',
        },
        nowIso,
      ),
    );
    const lafise = state.accounts.find((a) => a.name === 'Lafise $')!;

    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { accountId: DEFAULT_ACCOUNT_ID, detail: 'Fondo', amountDisplay: '100', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );

    // 0.001 NIO / 36.6243 rounds to 0.0000 USD => MUST be rejected so funds never evaporate
    expect(
      AccountService.addTransfer(
        state,
        { fromAccountId: DEFAULT_ACCOUNT_ID, toAccountId: lafise.id, amountDisplay: '0.001', occurredAtIso: nowIso },
        nowIso,
      ).ok,
    ).toBe(false);

    // Sub-precision amount (< 0.00005) => rejected
    expect(
      AccountService.addTransfer(
        state,
        { fromAccountId: DEFAULT_ACCOUNT_ID, toAccountId: lafise.id, amountDisplay: '0.00001', occurredAtIso: nowIso },
        nowIso,
      ).ok,
    ).toBe(false);

    // Duplicate active name on unarchive must be blocked
    state = unwrap(
      AccountService.addAccount(
        state,
        { name: 'Billetera', type: AccountType.CASH, currency: CurrencyCode.NIO, initialBalanceDisplay: '0' },
        nowIso,
      ),
    );
    const wallet1 = state.accounts.find((a) => a.name === 'Billetera')!;
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { accountId: wallet1.id, detail: 'In', amountDisplay: '50', category: IncomeCategory.OTROS, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { accountId: wallet1.id, detail: 'Out', amountDisplay: '50', category: ExpenseCategory.ALIMENTACION, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(AccountService.archiveOrDeleteAccount(state, wallet1.id, nowIso)).state;
    // Create a new active account with the same name (case-insensitive)
    state = unwrap(
      AccountService.addAccount(
        state,
        { name: 'billetera', type: AccountType.CASH, currency: CurrencyCode.NIO, initialBalanceDisplay: '0' },
        nowIso,
      ),
    );
    expect(AccountService.unarchiveAccount(state, wallet1.id, nowIso).ok).toBe(false);

    // restoreTransfer works on current state without overwriting concurrent preferences, and blocks overdraft
    const trfRes = unwrap(
      AccountService.addTransfer(
        state,
        { fromAccountId: DEFAULT_ACCOUNT_ID, toAccountId: lafise.id, amountDisplay: '73.2486', occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const deletedState = unwrap(AccountService.deleteTransfer(trfRes.state, trfRes.transfer.id, nowIso));
    const withDarkTheme = PreferencesService.setCurrency(deletedState, CurrencyCode.USD);
    const restoredState = unwrap(AccountService.restoreTransfer(withDarkTheme, trfRes.transfer, nowIso));
    expect(restoredState.displayCurrency).toBe(CurrencyCode.USD);
    expect(restoredState.transfers).toHaveLength(1);

    // Spending Efectivo down to 10 then attempting restoreTransfer of 73.2486 must fail
    const spentDown = unwrap(
      ExpenseService.addDailyExpense(
        deletedState,
        { accountId: DEFAULT_ACCOUNT_ID, detail: 'Compra', amountDisplay: '90', category: ExpenseCategory.ALIMENTACION, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    expect(AccountService.restoreTransfer(spentDown, trfRes.transfer, nowIso).ok).toBe(false);
  });
});
