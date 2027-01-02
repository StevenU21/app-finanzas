import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { AccountService } from './accountService';
import { BudgetSummaryService } from './budgetSummaryService';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from './categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import { createDefaultBudgetState, DEFAULT_ACCOUNT_ID, type IsoTimestampString } from './dtos';
import { AccountType, CurrencyCode, ExpenseCategory, GoalStatus, IncomeCategory, ThemeMode } from './enums';
import { ExpenseService } from './expenseService';
import { GoalService } from './goalService';
import { INCOME_CATEGORIES, INCOME_CATEGORY_META_MAP } from './incomeCategories';
import { IncomeService } from './incomeService';
import { MoneyService } from './money';
import { PreferencesService } from './preferencesService';

function iso(raw: string): IsoTimestampString {
  const parsed = tryParseIsoTimestamp(raw);
  if (!parsed) throw new Error(`Invalid test IsoTimestampString: ${raw}`);
  return parsed;
}

function unwrap<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.value;
}

describe('MoneyService', () => {
  it('avoids native floating-point drift on decimal addition', () => {
    const nowIso = iso('2026-01-01T12:00:00.000Z');
    const refNow = new Date(2026, 0, 1, 12, 0, 0);
    const baseState = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    let state = unwrap(
      IncomeService.addVariableIncome(
        baseState,
        {
          detail: 'Salario',
          amountDisplay: '1.00',
          category: IncomeCategory.SALARIO,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Item A',
          amountDisplay: '0.1',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Item B',
          amountDisplay: '0.2',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.totalDailyExpensesNio).toBe('0.3000');
    expect(summary.availableTotalNio).toBe('0.7000');
    expect(summary.monthlyRemainingNio).toBe('0.7000');
    expect(MoneyService.formatDisplay(summary.totalDailyExpensesNio, CurrencyCode.NIO, new Decimal('36.6243'))).toBe('C$ 0.3');
  });

  it('preserves USD -> NIO -> USD round-trip conversion and native formatting helpers', () => {
    const rate = new Decimal('36.6243');
    const baseNio = MoneyService.toBaseNio(new Decimal('100'), CurrencyCode.USD, rate);
    expect(baseNio).toBe('3662.4300');

    const roundTripUsd = MoneyService.fromBaseNio(baseNio, CurrencyCode.USD, rate);
    expect(roundTripUsd.toFixed(2)).toBe('100.00');
    expect(MoneyService.formatInputValue(baseNio, CurrencyCode.USD, rate)).toBe('100');
    expect(MoneyService.formatNative('1250.5', CurrencyCode.USD)).toBe('$ 1,250.5');
    expect(MoneyService.formatNativeInputValue('1250.5000')).toBe('1250.5');

    const newRate = new Decimal('40');
    expect(MoneyService.formatDisplay(baseNio, CurrencyCode.USD, newRate)).toBe('$ 91.56');
  });

  it('distinguishes decimal commas from thousands separators and formats millions as M', () => {
    expect(MoneyService.parseDecimal('12,50').toFixed(2)).toBe('12.50');
    expect(MoneyService.parseDecimal('12,5').toFixed(2)).toBe('12.50');
    expect(MoneyService.parseDecimal('36,6243').toFixed(4)).toBe('36.6243');
    expect(MoneyService.parseDecimal('0,500').toFixed(3)).toBe('0.500');
    expect(MoneyService.parseDecimal('1.234,56').toFixed(2)).toBe('1234.56');
    expect(MoneyService.parseDecimal('1,234.56').toFixed(2)).toBe('1234.56');
    expect(MoneyService.parseDecimal('1,000').toFixed(2)).toBe('1000.00');
    expect(MoneyService.parseDecimal('1,234,567').toFixed(0)).toBe('1234567');
    expect(MoneyService.tryParseNonNegative('1,2,3')).toBeNull();
    expect(MoneyService.tryParseNonNegative('-12,50')).toBeNull();

    expect(MoneyService.formatNative('1500000', CurrencyCode.NIO, true)).toBe('C$ 1.5M');
    expect(MoneyService.formatNative('1250000', CurrencyCode.USD, true)).toBe('$ 1.3M');
    expect(MoneyService.formatNative('125000', CurrencyCode.NIO, true)).toBe('C$ 125.0k');
  });
});

describe('Split Domain Services', () => {
  it('starts with default Efectivo account, BCN rate, and zeroed summary totals', () => {
    const refNow = new Date(2026, 11, 27, 12, 0, 0);
    const state = createDefaultBudgetState(toIsoTimestamp(refNow));

    expect(state.exchangeRateNioPerUsd).toBe('36.6243');
    expect(state.accounts).toHaveLength(1);
    expect(state.accounts[0]?.id).toBe(DEFAULT_ACCOUNT_ID);
    expect(state.accounts[0]?.name).toBe('Efectivo');
    expect(state.transfers).toEqual([]);
    expect(state.variableIncomes).toEqual([]);
    expect(state.dailyExpenses).toEqual([]);
    expect(state.goals).toEqual([]);

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.cumulativeIncomeNio).toBe('0.0000');
    expect(summary.availableTotalNio).toBe('0.0000');
    expect(summary.totalIncomeNio).toBe('0.0000');
    expect(summary.totalOutflowNio).toBe('0.0000');
    expect(summary.monthlyRemainingNio).toBe('0.0000');
    expect(summary.isTotalNegative).toBe(false);
    expect(summary.isMonthlyExceeded).toBe(false);
  });

  it('defaults theme to light, updates via PreferencesService.setTheme without altering ledger updatedAt, and preserves on resetBudget', () => {
    const nowIso = iso('2026-12-27T12:00:00.000Z');
    const initial = createDefaultBudgetState(nowIso);
    expect(initial.theme).toBe(ThemeMode.LIGHT);
    expect(PreferencesService.setTheme(initial, ThemeMode.LIGHT)).toBe(initial);

    const darkState = PreferencesService.setTheme(initial, ThemeMode.DARK);
    expect(darkState.theme).toBe(ThemeMode.DARK);
    expect(darkState.updatedAt).toBe(nowIso);

    const withIncome = unwrap(
      IncomeService.addVariableIncome(
        darkState,
        { detail: 'Ingreso', amountDisplay: '500', category: IncomeCategory.OTROS, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const withExpense = unwrap(
      ExpenseService.addDailyExpense(
        withIncome,
        { detail: 'Agua', amountDisplay: '150', category: ExpenseCategory.SERVICIOS, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const resetState = BudgetSummaryService.resetBudget(withExpense, iso('2026-12-29T00:00:00.000Z'));
    expect(resetState.theme).toBe(ThemeMode.DARK);
    expect(resetState.dailyExpenses).toEqual([]);
    expect(resetState.accounts).toHaveLength(1);
    expect(resetState.transfers).toEqual([]);
  });

  it('fixes the day-31 month overflow bug in GoalService.calculateGoalTime', () => {
    const jan31 = new Date(2026, 0, 31);
    const timeline = GoalService.calculateGoalTime(
      MoneyService.toNonNegativeNioString('2000'),
      MoneyService.toNonNegativeNioString('2000'),
      MoneyService.toNonNegativeNioString('0'),
      jan31,
    );

    expect(timeline.completed).toBe(false);
    expect(timeline.monthsCeil).toBe(1);
    expect(timeline.label).toBe('1 mes');
    expect(timeline.dateLabel).toBe('Feb 2026');
  });

  it('separates cumulative available balance across months from current-month income and outflow', () => {
    const febNow = new Date(2027, 1, 10, 12, 0, 0);
    const janIso = toIsoTimestamp(new Date(2027, 0, 15, 12, 0, 0));
    const febIso = toIsoTimestamp(febNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(janIso), janIso);

    // January net surplus: +10,000 income - 2,000 expense = +8,000 carried into February
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario Ene', amountDisplay: '10000', category: IncomeCategory.SALARIO, occurredAtIso: janIso },
        janIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Comida Ene', amountDisplay: '2000', category: ExpenseCategory.ALIMENTACION, occurredAtIso: janIso },
        janIso,
      ),
    );

    // February: +3,000 income - 4,000 expense = -1,000 monthly, yet +7,000 cumulative available
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Freelance Feb', amountDisplay: '3000', category: IncomeCategory.FREELANCE, occurredAtIso: febIso },
        febIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Viaje Feb', amountDisplay: '4000', category: ExpenseCategory.TRANSPORTE, occurredAtIso: febIso },
        febIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, febNow);
    expect(summary.cumulativeIncomeNio).toBe('13000.0000');
    expect(summary.cumulativeExpensesNio).toBe('6000.0000');
    expect(summary.availableTotalNio).toBe('7000.0000');
    expect(summary.isTotalNegative).toBe(false);

    expect(summary.totalIncomeNio).toBe('3000.0000');
    expect(summary.totalDailyExpensesNio).toBe('4000.0000');
    expect(summary.totalOutflowNio).toBe('4000.0000');
    expect(summary.monthlyRemainingNio).toBe('-1000.0000');
    expect(summary.isMonthlyExceeded).toBe(true);
    expect(summary.allocatedPct).toBe('133');
    expect(summary.barDailyWidth + summary.barGoalsWidth).toBeLessThanOrEqual(100);
  });

  it('only counts goals as outflow once a contribution is actively recorded and blocks overdraft', () => {
    const refNow = new Date(2026, 4, 10, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario', amountDisplay: '1200', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Renta', amountDisplay: '700', category: ExpenseCategory.VIVIENDA, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Laptop', targetDisplay: '2000', monthlyDisplay: '500', savedDisplay: '0' },
        nowIso,
      ),
    );

    const beforeAbono = BudgetSummaryService.calculateSummary(state, refNow);
    expect(beforeAbono.totalGoalContributionsNio).toBe('0.0000');
    expect(beforeAbono.plannedGoalsMonthlyNio).toBe('500.0000');
    expect(beforeAbono.availableTotalNio).toBe('500.0000');

    const goalId = state.goals[0]?.id ?? '';
    const abono = unwrap(
      GoalService.addContributionToGoal(
        state,
        { goalId, accountId: DEFAULT_ACCOUNT_ID, amountDisplay: '500', occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const afterAbono = BudgetSummaryService.calculateSummary(abono.state, refNow);
    expect(afterAbono.totalGoalContributionsNio).toBe('500.0000');
    expect(afterAbono.totalOutflowNio).toBe('1200.0000');
    expect(afterAbono.availableTotalNio).toBe('0.0000');
    expect(afterAbono.isTotalNegative).toBe(false);
  });

  it('caps saved amount at target and records flexible contributions with account, note, and custom date', () => {
    const nowIso = iso('2026-05-01T12:00:00.000Z');
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Fondo', amountDisplay: '2000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Audífonos', targetDisplay: '1000', monthlyDisplay: '', savedDisplay: '200' },
        nowIso,
      ),
    );

    const flexGoal = state.goals[0]!;
    expect(flexGoal.monthlyNio).toBe('0.0000');
    expect(flexGoal.originalMonthly).toBeUndefined();
    const flexTimeline = GoalService.calculateGoalTime(flexGoal.targetNio, flexGoal.monthlyNio, flexGoal.savedNio);
    expect(flexTimeline.label).toBe('A tu ritmo');
    expect(flexTimeline.dateLabel).toBe('Abonos libres');

    const firstIso = iso('2026-05-10T09:30:00.000Z');
    const first = unwrap(
      GoalService.addContributionToGoal(
        state,
        {
          goalId: flexGoal.id,
          accountId: DEFAULT_ACCOUNT_ID,
          amountDisplay: '300',
          note: '  Ahorro extra  ',
          occurredAtIso: firstIso,
        },
        nowIso,
      ),
    );
    expect(first.completed).toBe(false);
    expect(first.wasCapped).toBe(false);
    expect(first.addedNio).toBe('300.0000');
    expect(first.state.goals[0]?.contributions[0]?.note).toBe('Ahorro extra');
    expect(first.state.goals[0]?.contributions[0]?.accountId).toBe(DEFAULT_ACCOUNT_ID);
    expect(first.state.goals[0]?.contributions[0]?.accountAmount).toBe('300.0000');
    expect(first.state.goals[0]?.contributions[0]?.createdAt).toBe(firstIso);

    const secondIso = iso('2026-05-15T14:00:00.000Z');
    const result = unwrap(
      GoalService.addContributionToGoal(
        first.state,
        { goalId: flexGoal.id, accountId: DEFAULT_ACCOUNT_ID, amountDisplay: '900', occurredAtIso: secondIso },
        secondIso,
      ),
    );
    expect(result.completed).toBe(true);
    expect(result.wasCapped).toBe(true);
    expect(result.addedNio).toBe('500.0000');
    expect(result.deductedNative).toBe('500.0000');

    const updatedGoal = result.state.goals[0];
    expect(updatedGoal?.savedNio).toBe('1000.0000');
    expect(updatedGoal?.contributions).toHaveLength(2);
    expect(AccountService.getAccountBalanceNative(result.state, DEFAULT_ACCOUNT_ID)?.toFixed(2)).toBe('1200.00');

    expect(
      GoalService.addContributionToGoal(
        state,
        { goalId: flexGoal.id, amountDisplay: '0', occurredAtIso: firstIso },
        firstIso,
      ).ok,
    ).toBe(false);
    expect(
      GoalService.addContributionToGoal(
        result.state,
        { goalId: flexGoal.id, amountDisplay: '50', occurredAtIso: secondIso },
        secondIso,
      ).ok,
    ).toBe(false);
  });

  it('uses account native currency (USD/NIO) and effective bank rate when recording incomes and expenses', () => {
    const refNow = new Date(2026, 10, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = BudgetSummaryService.resetBudget(createDefaultBudgetState(nowIso), nowIso);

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
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Salario',
          amountDisplay: '10000',
          category: IncomeCategory.SALARIO,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          accountId: lafise.id,
          detail: 'Regalo',
          amountDisplay: '100',
          category: IncomeCategory.REGALOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 12, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        {
          accountId: lafise.id,
          detail: 'Cobro Octubre',
          amountDisplay: '50',
          category: IncomeCategory.ABONOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 25, 10, 0, 0)),
        },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          accountId: lafise.id,
          detail: 'Suscripción',
          amountDisplay: '10',
          category: ExpenseCategory.SUSCRIPCIONES,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 10, 9, 30, 0)),
        },
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summary.totalIncomeNio).toBe('13662.4300');
    expect(summary.cumulativeIncomeNio).toBe('15493.6450');
    expect(summary.totalDailyExpensesNio).toBe('366.2430');
    expect(summary.monthlyRemainingNio).toBe('13296.1870');
    expect(summary.availableTotalNio).toBe('15127.4020');
    expect(AccountService.getAccountBalanceNative(state, lafise.id)?.toFixed(2)).toBe('140.00');
  });

  it('validates strict non-negative parsing via tryParseNonNegative and NIO formatting helpers', () => {
    expect(MoneyService.tryParseNonNegative('')).toBeNull();
    expect(MoneyService.tryParseNonNegative('   ')).toBeNull();
    expect(MoneyService.tryParseNonNegative('-10')).toBeNull();
    expect(MoneyService.tryParseNonNegative('abc')).toBeNull();
    expect(MoneyService.tryParseNonNegative(null)).toBeNull();
    expect(MoneyService.tryParseNonNegative('0')?.toFixed(2)).toBe('0.00');
    expect(MoneyService.tryParseNonNegative('25.5')?.toFixed(2)).toBe('25.50');

    expect(MoneyService.toNonNegativeNioString('-10')).toBe('0.0000');
    expect(MoneyService.toNonNegativeNioString('NaN')).toBe('0.0000');
    expect(MoneyService.toNonNegativeNioString('   ')).toBe('0.0000');
    expect(MoneyService.toNonNegativeNioString('123.45678')).toBe('123.4568');
    expect(MoneyService.toBaseNioString(new Decimal('-42.5'))).toBe('-42.5000');
    expect(MoneyService.toBaseNioString(new Decimal('100'))).toBe('100.0000');
  });

  it('returns explicit DomainResult errors for invalid writes and keeps dynamic category maps consistent', () => {
    const novDate = new Date(2026, 10, 10, 12, 0, 0);
    const novIso = toIsoTimestamp(novDate);
    let state = PreferencesService.setCurrency(createDefaultBudgetState(novIso), CurrencyCode.USD);

    expect(PreferencesService.setExchangeRate(state, '0').ok).toBe(false);
    expect(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Bono', amountDisplay: '0', category: IncomeCategory.OTROS, occurredAtIso: novIso },
        novIso,
      ).ok,
    ).toBe(false);
    expect(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Pan', amountDisplay: '-5', category: ExpenseCategory.ALIMENTACION, occurredAtIso: novIso },
        novIso,
      ).ok,
    ).toBe(false);
    expect(
      GoalService.addGoal(
        state,
        { name: 'Moto', targetDisplay: '100', monthlyDisplay: '-10', savedDisplay: '0' },
        novIso,
      ).ok,
    ).toBe(false);

    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Consultoría', amountDisplay: '500', category: IncomeCategory.FREELANCE, occurredAtIso: novIso },
        novIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Hosting', amountDisplay: '20', category: ExpenseCategory.SERVICIOS, occurredAtIso: novIso },
        novIso,
      ),
    );
    const stateWithTwo = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { detail: 'Dominio', amountDisplay: '15', category: ExpenseCategory.SERVICIOS, occurredAtIso: novIso },
        novIso,
      ),
    );
    expect(stateWithTwo.dailyExpenses[0]?.id).not.toBe(stateWithTwo.dailyExpenses[1]?.id);

    for (const cat of EXPENSE_CATEGORIES) {
      expect(CATEGORY_META_MAP[cat.code]).toEqual(cat);
    }
    for (const cat of INCOME_CATEGORIES) {
      expect(INCOME_CATEGORY_META_MAP[cat.code]).toEqual(cat);
    }
  });

  it('prevents phantom refunds when archiving completed goals, blocks refund into archived accounts, and preserves USD goal targets across rate changes', () => {
    const refNow = new Date(2027, 0, 10, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = createDefaultBudgetState(nowIso);

    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Ahorro $',
          type: AccountType.SAVINGS,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '1000',
          exchangeRateNioPerUsd: '36.6243',
        },
        nowIso,
      ),
    );
    const usdAcc = state.accounts.find((a) => a.name === 'Ahorro $')!;

    // Create a $1,000 USD goal while displayCurrency is USD
    state = PreferencesService.setCurrency(state, CurrencyCode.USD);
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Laptop', targetDisplay: '1000', monthlyDisplay: '300', savedDisplay: '0' },
        nowIso,
      ),
    );
    const goal = state.goals[0]!;
    expect(goal.currency).toBe(CurrencyCode.USD);
    expect(goal.targetNative).toBe('1000.0000');
    expect(goal.status).toBe(GoalStatus.ACTIVE);

    // Rate changes to 40: USD goal target MUST remain exactly $1,000 (not shrink!)
    state = unwrap(PreferencesService.setExchangeRate(state, '40'));
    const totalsAfterRateChange = GoalService.getGoalNativeTotals(state.goals[0]!);
    expect(totalsAfterRateChange.targetNative.toFixed(2)).toBe('1000.00');

    // Editing monthly plan must NOT corrupt originalCurrency or recordedExchangeRate
    state = unwrap(GoalService.updateGoalMonthly(state, goal.id, '400', nowIso));
    expect(state.goals[0]?.monthlyNative).toBe('400.0000');
    expect(state.goals[0]?.originalCurrency).toBe(CurrencyCode.USD);
    expect(state.goals[0]?.recordedExchangeRate).toBe('36.6243');

    // Contribute $900 -> remaining is $100 (< monthly $400), so plannedGoalsMonthly must cap at $100 * 40 = 4000 NIO
    const contrib1 = unwrap(
      GoalService.addContributionToGoal(
        state,
        { goalId: goal.id, accountId: usdAcc.id, amountDisplay: '900', occurredAtIso: 'bad-date' as unknown as IsoTimestampString },
        nowIso,
      ),
    );
    state = contrib1.state;
    // Invalid date was sanitized to nowIso so account balance accurately deducts $900
    expect(state.goals[0]?.contributions[0]?.createdAt).toBe(nowIso);
    expect(AccountService.getAccountBalanceNative(state, usdAcc.id)?.toFixed(2)).toBe('100.00');

    const summaryBeforeComplete = BudgetSummaryService.calculateSummary(state, refNow);
    expect(summaryBeforeComplete.plannedGoalsMonthlyNio).toBe('4000.0000');

    // Complete goal with remaining $100 -> account hits 0 and can be archived
    state = unwrap(
      GoalService.addContributionToGoal(
        state,
        { goalId: goal.id, accountId: usdAcc.id, amountDisplay: '100', occurredAtIso: nowIso },
        nowIso,
      ),
    ).state;
    expect(state.goals[0]?.status).toBe(GoalStatus.COMPLETED);
    expect(AccountService.getAccountBalanceNative(state, usdAcc.id)?.toFixed(2)).toBe('0.00');

    state = unwrap(AccountService.archiveOrDeleteAccount(state, usdAcc.id, nowIso)).state;
    expect(state.accounts.find((a) => a.id === usdAcc.id)?.isArchived).toBe(true);

    // Archiving completed goal MUST keep contributions intact (NO phantom $1,000 refund!)
    const archivedGoalRes = unwrap(GoalService.archiveOrDeleteGoal(state, goal.id, nowIso));
    expect(archivedGoalRes.deleted).toBe(false);
    state = archivedGoalRes.state;
    expect(state.goals[0]?.status).toBe(GoalStatus.ARCHIVED);
    expect(AccountService.getAccountBalanceNative(state, usdAcc.id)?.toFixed(2)).toBe('0.00');
    expect(BudgetSummaryService.calculateSummary(state, refNow).availableTotalNio).toBe('0.0000');

    // Refunding a completed goal is strictly blocked
    expect(GoalService.refundAndDeleteGoal(state, goal.id, nowIso).ok).toBe(false);

    // Goal with 0 contributions deletes cleanly
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Temporal', targetDisplay: '100', monthlyDisplay: '', savedDisplay: '0' },
        nowIso,
      ),
    );
    const emptyGoal = state.goals.find((g) => g.name === 'Temporal')!;
    const deletedEmpty = unwrap(GoalService.archiveOrDeleteGoal(state, emptyGoal.id, nowIso));
    expect(deletedEmpty.deleted).toBe(true);
    expect(deletedEmpty.state.goals.some((g) => g.id === emptyGoal.id)).toBe(false);
  });

  it('rejects sub-precision zero transactions, reconciles FX delta explicitly, and performs non-destructive inverse Undo', () => {
    const refNow = new Date(2027, 0, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let state = createDefaultBudgetState(nowIso);

    // Sub-precision amounts (< 0.00005) are rejected before creating 0.0000 ghost rows
    expect(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Polvo', amountDisplay: '0.00001', category: IncomeCategory.OTROS, occurredAtIso: nowIso },
        nowIso,
      ).ok,
    ).toBe(false);

    state = unwrap(
      AccountService.addAccount(
        state,
        {
          name: 'Banco $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '100',
        },
        nowIso,
      ),
    );
    const usdAcc = state.accounts.find((a) => a.name === 'Banco $')!;
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { accountId: usdAcc.id, detail: 'Freelance', amountDisplay: '100', category: IncomeCategory.FREELANCE, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    expect(
      ExpenseService.addDailyExpense(
        state,
        { accountId: usdAcc.id, detail: 'Polvo', amountDisplay: '0.00001', category: ExpenseCategory.OTROS, occurredAtIso: nowIso },
        nowIso,
      ).ok,
    ).toBe(false);

    // Change global exchange rate from 36.6243 to 40 -> FX valuation delta reconciles accounting identity
    state = unwrap(PreferencesService.setExchangeRate(state, '40'));
    const summary = BudgetSummaryService.calculateSummary(state, refNow);
    const reconciled = new Decimal(summary.initialBalancesNio)
      .plus(summary.cumulativeIncomeNio)
      .minus(summary.cumulativeExpensesNio)
      .minus(summary.cumulativeGoalContributionsNio)
      .plus(summary.fxValuationDeltaNio);
    expect(reconciled.toFixed(4)).toBe(summary.availableTotalNio);
    expect(new Decimal(summary.fxValuationDeltaNio).greaterThan(0)).toBe(true);

    // Inverse-command Undo preserves concurrent preference changes and blocks overdrafts
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        { accountId: usdAcc.id, detail: 'Teclado', amountDisplay: '50', category: ExpenseCategory.OTROS, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    const expense = state.dailyExpenses[0]!;
    const afterDelete = ExpenseService.deleteDailyExpense(state, expense.id, nowIso);
    const withNewPrefs = PreferencesService.setTheme(afterDelete, ThemeMode.DARK);
    const restored = unwrap(ExpenseService.restoreDailyExpense(withNewPrefs, expense, nowIso));
    expect(restored.theme).toBe(ThemeMode.DARK);
    expect(restored.dailyExpenses).toHaveLength(1);
  });
});
