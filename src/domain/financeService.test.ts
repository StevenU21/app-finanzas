import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { AccountService } from './accounts/accountService';
import { BudgetSummaryService } from './analytics/summaryService';
import { GoalService } from './goals/goalService';
import { createDefaultDevicePreferences, createDefaultLedgerData } from './ledger/entities';
import { LedgerBalanceEngine } from './ledger/ledgerBalanceEngine';
import { MoneyService } from './money/money';
import { PreferencesService } from './preferences/preferencesService';
import { toIsoTimestamp, tryParseIsoTimestamp } from './shared/dateUtils';
import { AccountType, CurrencyCode, ExpenseCategory, GoalStatus, IncomeCategory, ThemeMode } from './shared/enums';
import {
  DEFAULT_ACCOUNT_ID,
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type IsoTimestampString,
} from './shared/types';
import { CATEGORY_META_MAP, EXPENSE_CATEGORIES } from './transactions/categories';
import { ExpenseService } from './transactions/expenseService';
import { INCOME_CATEGORIES, INCOME_CATEGORY_META_MAP } from './transactions/incomeCategories';
import { IncomeService } from './transactions/incomeService';

const RATE = DEFAULT_EXCHANGE_RATE_NIO_PER_USD;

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
    let ledger = createDefaultLedgerData(nowIso);
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          detail: 'Salario',
          amountDisplay: '1.00',
          category: IncomeCategory.SALARIO,
          occurredAtIso: nowIso,
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Item A',
          amountDisplay: '0.1',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Item B',
          amountDisplay: '0.2',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        RATE,
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(ledger, RATE, refNow);
    expect(summary.totalDailyExpensesNio).toBe('0.3000');
    expect(summary.availableTotalNio).toBe('0.7000');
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
    const nowIso = toIsoTimestamp(refNow);
    const ledger = createDefaultLedgerData(nowIso);
    const prefs = createDefaultDevicePreferences(nowIso);

    expect(prefs.exchangeRateNioPerUsd).toBe('36.6243');
    expect(ledger.accounts).toHaveLength(1);
    expect(ledger.accounts[0]?.id).toBe(DEFAULT_ACCOUNT_ID);
    expect(ledger.accounts[0]?.name).toBe('Efectivo');
    expect(ledger.transfers).toEqual([]);
    expect(ledger.variableIncomes).toEqual([]);
    expect(ledger.dailyExpenses).toEqual([]);
    expect(ledger.goals).toEqual([]);

    const summary = BudgetSummaryService.calculateSummary(ledger, prefs.exchangeRateNioPerUsd, refNow);
    expect(summary.availableTotalNio).toBe('0.0000');
    expect(summary.totalIncomeNio).toBe('0.0000');
    expect(summary.totalOutflowNio).toBe('0.0000');
    expect(summary.isTotalNegative).toBe(false);
    expect(summary.isMonthlyExceeded).toBe(false);
  });

  it('keeps DevicePreferences completely decoupled from LedgerData across theme/currency/rate updates', () => {
    const nowIso = iso('2026-12-27T12:00:00.000Z');
    const initialPrefs = createDefaultDevicePreferences(nowIso);
    expect(initialPrefs.theme).toBe(ThemeMode.LIGHT);
    expect(PreferencesService.setTheme(initialPrefs, ThemeMode.LIGHT, nowIso)).toBe(initialPrefs);

    const darkPrefs = PreferencesService.setTheme(initialPrefs, ThemeMode.DARK, nowIso);
    expect(darkPrefs.theme).toBe(ThemeMode.DARK);

    const usdPrefs = PreferencesService.setCurrency(darkPrefs, CurrencyCode.USD, nowIso);
    expect(usdPrefs.displayCurrency).toBe(CurrencyCode.USD);
    expect(usdPrefs.theme).toBe(ThemeMode.DARK);

    const updatedRate = unwrap(PreferencesService.setExchangeRate(usdPrefs, '37.25', nowIso));
    expect(updatedRate.exchangeRateNioPerUsd).toBe('37.25');

    const freshLedger = createDefaultLedgerData(iso('2026-12-29T00:00:00.000Z'));
    expect(freshLedger.dailyExpenses).toEqual([]);
    expect(freshLedger.accounts).toHaveLength(1);
    expect('theme' in freshLedger).toBe(false);
  });

  it('returns pure structured GoalTimeline data without day-31 overflow or UI strings', () => {
    const jan31 = new Date(2026, 0, 31);
    const timeline = GoalService.calculateGoalTime(
      MoneyService.toNonNegativeNioString('2000'),
      MoneyService.toNonNegativeNioString('2000'),
      MoneyService.toNonNegativeNioString('0'),
      jan31,
    );

    expect(timeline).toEqual({
      status: 'scheduled',
      completed: false,
      monthsRemaining: 1,
      estimatedYear: 2026,
      estimatedMonthIndex: 1, // February (0-indexed), never March!
    });

    const completed = GoalService.calculateGoalTime('1000', '200', '1000', jan31);
    expect(completed).toEqual({
      status: 'completed',
      completed: true,
      monthsRemaining: 0,
      estimatedYear: null,
      estimatedMonthIndex: null,
    });
  });

  it('separates consolidated available balance across months from current-month income and outflow', () => {
    const febNow = new Date(2027, 1, 10, 12, 0, 0);
    const janIso = toIsoTimestamp(new Date(2027, 0, 15, 12, 0, 0));
    const febIso = toIsoTimestamp(febNow);
    let ledger = createDefaultLedgerData(janIso);

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Salario Ene', amountDisplay: '10000', category: IncomeCategory.SALARIO, occurredAtIso: janIso },
        RATE,
        janIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        { detail: 'Comida Ene', amountDisplay: '2000', category: ExpenseCategory.ALIMENTACION, occurredAtIso: janIso },
        RATE,
        janIso,
      ),
    );

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Freelance Feb', amountDisplay: '3000', category: IncomeCategory.FREELANCE, occurredAtIso: febIso },
        RATE,
        febIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        { detail: 'Viaje Feb', amountDisplay: '4000', category: ExpenseCategory.TRANSPORTE, occurredAtIso: febIso },
        RATE,
        febIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(ledger, RATE, febNow);
    expect(summary.availableTotalNio).toBe('7000.0000');
    expect(summary.isTotalNegative).toBe(false);

    expect(summary.totalIncomeNio).toBe('3000.0000');
    expect(summary.totalDailyExpensesNio).toBe('4000.0000');
    expect(summary.totalOutflowNio).toBe('4000.0000');
    expect(summary.isMonthlyExceeded).toBe(true);
    expect(summary.allocatedPct).toBe('133');
  });

  it('only counts goals as outflow once a contribution is actively recorded and blocks overdraft', () => {
    const refNow = new Date(2026, 4, 10, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let ledger = createDefaultLedgerData(nowIso);
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Salario', amountDisplay: '1200', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        { detail: 'Renta', amountDisplay: '700', category: ExpenseCategory.VIVIENDA, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      GoalService.addGoal(
        ledger,
        { name: 'Laptop', targetDisplay: '2000', monthlyDisplay: '500', savedDisplay: '0' },
        RATE,
        CurrencyCode.NIO,
        nowIso,
      ),
    );

    const beforeAbono = BudgetSummaryService.calculateSummary(ledger, RATE, refNow);
    expect(beforeAbono.totalGoalContributionsNio).toBe('0.0000');
    expect(beforeAbono.plannedGoalsMonthlyNio).toBe('500.0000');
    expect(beforeAbono.availableTotalNio).toBe('500.0000');

    const goalId = ledger.goals[0]?.id ?? '';
    const abono = unwrap(
      GoalService.addContributionToGoal(
        ledger,
        { goalId, accountId: DEFAULT_ACCOUNT_ID, amountDisplay: '500', occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );
    const afterAbono = BudgetSummaryService.calculateSummary(abono.ledger, RATE, refNow);
    expect(afterAbono.totalGoalContributionsNio).toBe('500.0000');
    expect(afterAbono.totalOutflowNio).toBe('1200.0000');
    expect(afterAbono.availableTotalNio).toBe('0.0000');
    expect(afterAbono.isTotalNegative).toBe(false);
  });

  it('caps saved amount at target and records flexible contributions without dead original* metadata', () => {
    const nowIso = iso('2026-05-01T12:00:00.000Z');
    let ledger = createDefaultLedgerData(nowIso);
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Fondo', amountDisplay: '2000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      GoalService.addGoal(
        ledger,
        { name: 'Audífonos', targetDisplay: '1000', monthlyDisplay: '', savedDisplay: '200' },
        RATE,
        CurrencyCode.NIO,
        nowIso,
      ),
    );

    const flexGoal = ledger.goals[0]!;
    expect(flexGoal.monthlyNio).toBe('0.0000');
    expect('originalMonthly' in flexGoal).toBe(false);
    expect('originalTarget' in flexGoal).toBe(false);
    const flexTimeline = GoalService.calculateGoalTime(flexGoal.targetNio, flexGoal.monthlyNio, flexGoal.savedNio);
    expect(flexTimeline.status).toBe('flexible');
    expect(flexTimeline.monthsRemaining).toBeNull();

    const firstIso = iso('2026-05-10T09:30:00.000Z');
    const first = unwrap(
      GoalService.addContributionToGoal(
        ledger,
        {
          goalId: flexGoal.id,
          accountId: DEFAULT_ACCOUNT_ID,
          amountDisplay: '300',
          note: '  Ahorro extra  ',
          occurredAtIso: firstIso,
        },
        RATE,
        nowIso,
      ),
    );
    expect(first.completed).toBe(false);
    expect(first.wasCapped).toBe(false);
    expect(first.addedNio).toBe('300.0000');
    const firstContrib = first.ledger.goals[0]?.contributions[0];
    expect(firstContrib?.note).toBe('Ahorro extra');
    expect(firstContrib?.accountId).toBe(DEFAULT_ACCOUNT_ID);
    expect(firstContrib?.accountAmount).toBe('300.0000');
    expect(firstContrib?.createdAt).toBe(firstIso);
    expect('originalAmount' in firstContrib!).toBe(false);

    const secondIso = iso('2026-05-15T14:00:00.000Z');
    const result = unwrap(
      GoalService.addContributionToGoal(
        first.ledger,
        { goalId: flexGoal.id, accountId: DEFAULT_ACCOUNT_ID, amountDisplay: '900', occurredAtIso: secondIso },
        RATE,
        secondIso,
      ),
    );
    expect(result.completed).toBe(true);
    expect(result.wasCapped).toBe(true);
    expect(result.addedNio).toBe('500.0000');
    expect(result.deductedNative).toBe('500.0000');

    const updatedGoal = result.ledger.goals[0];
    expect(updatedGoal?.savedNio).toBe('1000.0000');
    expect(updatedGoal?.contributions).toHaveLength(2);
    expect(LedgerBalanceEngine.getAccountBalanceNative(result.ledger, DEFAULT_ACCOUNT_ID)?.toFixed(2)).toBe('1200.00');

    expect(
      GoalService.addContributionToGoal(
        ledger,
        { goalId: flexGoal.id, amountDisplay: '0', occurredAtIso: firstIso },
        RATE,
        firstIso,
      ).ok,
    ).toBe(false);
    expect(
      GoalService.addContributionToGoal(
        result.ledger,
        { goalId: flexGoal.id, amountDisplay: '50', occurredAtIso: secondIso },
        RATE,
        secondIso,
      ).ok,
    ).toBe(false);
  });

  it('uses account native currency (USD/NIO) and effective bank rate when recording incomes and expenses', () => {
    const refNow = new Date(2026, 10, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let ledger = createDefaultLedgerData(nowIso);

    ledger = unwrap(
      AccountService.addAccount(
        ledger,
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
    const lafise = ledger.accounts.find((a) => a.name === 'Lafise $')!;

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Salario',
          amountDisplay: '10000',
          category: IncomeCategory.SALARIO,
          occurredAtIso: nowIso,
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          accountId: lafise.id,
          detail: 'Regalo',
          amountDisplay: '100',
          category: IncomeCategory.REGALOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 12, 10, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          accountId: lafise.id,
          detail: 'Cobro Octubre',
          amountDisplay: '50',
          category: IncomeCategory.ABONOS,
          occurredAtIso: toIsoTimestamp(new Date(2026, 9, 25, 10, 0, 0)),
        },
        RATE,
        nowIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          accountId: lafise.id,
          detail: 'Suscripción',
          amountDisplay: '10',
          category: ExpenseCategory.SUSCRIPCIONES,
          occurredAtIso: toIsoTimestamp(new Date(2026, 10, 10, 9, 30, 0)),
        },
        RATE,
        nowIso,
      ),
    );

    const summary = BudgetSummaryService.calculateSummary(ledger, RATE, refNow);
    expect(summary.totalIncomeNio).toBe('13662.4300');
    expect(summary.totalDailyExpensesNio).toBe('366.2430');
    expect(summary.availableTotalNio).toBe('15127.4020');
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, lafise.id)?.toFixed(2)).toBe('140.00');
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
    let ledger = createDefaultLedgerData(novIso);
    const prefs = PreferencesService.setCurrency(createDefaultDevicePreferences(novIso), CurrencyCode.USD, novIso);

    expect(PreferencesService.setExchangeRate(prefs, '0', novIso).ok).toBe(false);
    expect(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Bono', amountDisplay: '0', category: IncomeCategory.OTROS, occurredAtIso: novIso },
        RATE,
        novIso,
      ).ok,
    ).toBe(false);
    expect(
      ExpenseService.addDailyExpense(
        ledger,
        { detail: 'Pan', amountDisplay: '-5', category: ExpenseCategory.ALIMENTACION, occurredAtIso: novIso },
        RATE,
        novIso,
      ).ok,
    ).toBe(false);
    expect(
      GoalService.addGoal(
        ledger,
        { name: 'Moto', targetDisplay: '100', monthlyDisplay: '-10', savedDisplay: '0' },
        RATE,
        CurrencyCode.USD,
        novIso,
      ).ok,
    ).toBe(false);

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Consultoría', amountDisplay: '500', category: IncomeCategory.FREELANCE, occurredAtIso: novIso },
        RATE,
        novIso,
      ),
    );
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        { detail: 'Hosting', amountDisplay: '20', category: ExpenseCategory.SERVICIOS, occurredAtIso: novIso },
        RATE,
        novIso,
      ),
    );
    const ledgerWithTwo = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        { detail: 'Dominio', amountDisplay: '15', category: ExpenseCategory.SERVICIOS, occurredAtIso: novIso },
        RATE,
        novIso,
      ),
    );
    expect(ledgerWithTwo.dailyExpenses[0]?.id).not.toBe(ledgerWithTwo.dailyExpenses[1]?.id);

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
    let ledger = createDefaultLedgerData(nowIso);

    ledger = unwrap(
      AccountService.addAccount(
        ledger,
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
    const usdAcc = ledger.accounts.find((a) => a.name === 'Ahorro $')!;

    ledger = unwrap(
      GoalService.addGoal(
        ledger,
        { name: 'Laptop', targetDisplay: '1000', monthlyDisplay: '300', savedDisplay: '0' },
        '36.6243',
        CurrencyCode.USD,
        nowIso,
      ),
    );
    const goal = ledger.goals[0]!;
    expect(goal.currency).toBe(CurrencyCode.USD);
    expect(goal.targetNative).toBe('1000.0000');
    expect(goal.status).toBe(GoalStatus.ACTIVE);

    const totalsAfterRateChange = GoalService.getGoalNativeTotals(ledger.goals[0]!);
    expect(totalsAfterRateChange.targetNative.toFixed(2)).toBe('1000.00');

    ledger = unwrap(GoalService.updateGoalMonthly(ledger, goal.id, '400', CurrencyCode.USD, '40', nowIso));
    expect(ledger.goals[0]?.monthlyNative).toBe('400.0000');
    expect(ledger.goals[0]?.currency).toBe(CurrencyCode.USD);

    const contrib1 = unwrap(
      GoalService.addContributionToGoal(
        ledger,
        { goalId: goal.id, accountId: usdAcc.id, amountDisplay: '900', occurredAtIso: 'bad-date' as unknown as IsoTimestampString },
        '40',
        nowIso,
      ),
    );
    ledger = contrib1.ledger;
    expect(ledger.goals[0]?.contributions[0]?.createdAt).toBe(nowIso);
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, usdAcc.id)?.toFixed(2)).toBe('100.00');

    const summaryBeforeComplete = BudgetSummaryService.calculateSummary(ledger, '40', refNow);
    expect(summaryBeforeComplete.plannedGoalsMonthlyNio).toBe('4000.0000');

    ledger = unwrap(
      GoalService.addContributionToGoal(
        ledger,
        { goalId: goal.id, accountId: usdAcc.id, amountDisplay: '100', occurredAtIso: nowIso },
        '40',
        nowIso,
      ),
    ).ledger;
    expect(ledger.goals[0]?.status).toBe(GoalStatus.COMPLETED);
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, usdAcc.id)?.toFixed(2)).toBe('0.00');

    ledger = unwrap(AccountService.archiveOrDeleteAccount(ledger, usdAcc.id, nowIso)).ledger;
    expect(ledger.accounts.find((a) => a.id === usdAcc.id)?.isArchived).toBe(true);

    const archivedGoalRes = unwrap(GoalService.archiveOrDeleteGoal(ledger, goal.id, nowIso));
    expect(archivedGoalRes.deleted).toBe(false);
    ledger = archivedGoalRes.ledger;
    expect(ledger.goals[0]?.status).toBe(GoalStatus.ARCHIVED);
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, usdAcc.id)?.toFixed(2)).toBe('0.00');
    expect(BudgetSummaryService.calculateSummary(ledger, '40', refNow).availableTotalNio).toBe('0.0000');

    expect(GoalService.refundAndDeleteGoal(ledger, goal.id, nowIso).ok).toBe(false);

    ledger = unwrap(
      GoalService.addGoal(
        ledger,
        { name: 'Temporal', targetDisplay: '100', monthlyDisplay: '', savedDisplay: '0' },
        '40',
        CurrencyCode.USD,
        nowIso,
      ),
    );
    const emptyGoal = ledger.goals.find((g) => g.name === 'Temporal')!;
    const deletedEmpty = unwrap(GoalService.archiveOrDeleteGoal(ledger, emptyGoal.id, nowIso));
    expect(deletedEmpty.deleted).toBe(true);
    expect(deletedEmpty.ledger.goals.some((g) => g.id === emptyGoal.id)).toBe(false);
  });

  it('rejects sub-precision zero transactions and performs non-destructive inverse Undo', () => {
    const refNow = new Date(2027, 0, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    let ledger = createDefaultLedgerData(nowIso);

    expect(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Polvo', amountDisplay: '0.00001', category: IncomeCategory.OTROS, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ).ok,
    ).toBe(false);

    ledger = unwrap(
      AccountService.addAccount(
        ledger,
        {
          name: 'Banco $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '100',
        },
        nowIso,
      ),
    );
    const usdAcc = ledger.accounts.find((a) => a.name === 'Banco $')!;
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { accountId: usdAcc.id, detail: 'Freelance', amountDisplay: '100', category: IncomeCategory.FREELANCE, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ),
    );
    expect(
      ExpenseService.addDailyExpense(
        ledger,
        { accountId: usdAcc.id, detail: 'Polvo', amountDisplay: '0.00001', category: ExpenseCategory.OTROS, occurredAtIso: nowIso },
        RATE,
        nowIso,
      ).ok,
    ).toBe(false);

    const summaryAt40 = BudgetSummaryService.calculateSummary(ledger, '40', refNow);
    expect(summaryAt40.availableTotalNio).toBe('8000.0000');

    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        { accountId: usdAcc.id, detail: 'Teclado', amountDisplay: '50', category: ExpenseCategory.OTROS, occurredAtIso: nowIso },
        '40',
        nowIso,
      ),
    );
    const expense = ledger.dailyExpenses[0]!;
    const afterDelete = ExpenseService.deleteDailyExpense(ledger, expense.id, nowIso);
    const restored = unwrap(ExpenseService.restoreDailyExpense(afterDelete, expense, nowIso));
    expect(restored.dailyExpenses).toHaveLength(1);
    expect(LedgerBalanceEngine.getAccountBalanceNative(restored, usdAcc.id)?.toFixed(2)).toBe('150.00');
  });

  it('edits incomes and expenses preserving id/createdAt and enforcing balance and archive invariants', () => {
    const t0 = iso('2027-01-10T10:00:00.000Z');
    const t1 = iso('2027-01-11T15:30:00.000Z');
    let ledger = createDefaultLedgerData(t0);
    ledger = unwrap(
      AccountService.addAccount(
        ledger,
        { name: 'Banpro', type: AccountType.BANK, currency: CurrencyCode.NIO, initialBalanceDisplay: '0' },
        t0,
      ),
    );
    const banpro = ledger.accounts.find((a) => a.name === 'Banpro')!;

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Quincena',
          amountDisplay: '1000',
          category: IncomeCategory.SALARIO,
          occurredAtIso: t0,
        },
        RATE,
        t0,
      ),
    );
    const income = ledger.variableIncomes[0]!;

    // Spend 1000 so default account balance is exactly 0
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Súper',
          amountDisplay: '1000',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: t0,
        },
        RATE,
        t0,
      ),
    );
    const expense = ledger.dailyExpenses[0]!;
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, DEFAULT_ACCOUNT_ID)?.toFixed(2)).toBe('0.00');

    // Editing the 1000 expense on a 0-balance account to 800 succeeds (available is 1000 without itself)
    ledger = unwrap(
      ExpenseService.updateDailyExpense(
        ledger,
        {
          id: expense.id,
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Súper editado',
          amountDisplay: '800',
          category: ExpenseCategory.VIVIENDA,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ),
    );
    expect(ledger.dailyExpenses).toHaveLength(1);
    expect(ledger.dailyExpenses[0]!.id).toBe(expense.id);
    expect(ledger.dailyExpenses[0]!.createdAt).toBe(t0);
    expect(ledger.dailyExpenses[0]!.updatedAt).toBe(t1);
    expect(ledger.dailyExpenses[0]!.detail).toBe('Súper editado');
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, DEFAULT_ACCOUNT_ID)?.toFixed(2)).toBe('200.00');

    // Editing the expense above 1000 fails overdraft check
    expect(
      ExpenseService.updateDailyExpense(
        ledger,
        {
          id: expense.id,
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Demasiado',
          amountDisplay: '1001',
          category: ExpenseCategory.VIVIENDA,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ).ok,
    ).toBe(false);

    // Reducing income below spent amount (800) fails
    expect(
      IncomeService.updateVariableIncome(
        ledger,
        {
          id: income.id,
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Quincena menor',
          amountDisplay: '500',
          category: IncomeCategory.SALARIO,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ).ok,
    ).toBe(false);

    // Moving income to Banpro while default account already spent 800 fails
    expect(
      IncomeService.updateVariableIncome(
        ledger,
        {
          id: income.id,
          accountId: banpro.id,
          detail: 'Quincena movida',
          amountDisplay: '1000',
          category: IncomeCategory.SALARIO,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ).ok,
    ).toBe(false);

    // Increasing income succeeds and preserves id/createdAt
    ledger = unwrap(
      IncomeService.updateVariableIncome(
        ledger,
        {
          id: income.id,
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Quincena con bono',
          amountDisplay: '1500',
          category: IncomeCategory.FREELANCE,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ),
    );
    expect(ledger.variableIncomes[0]!.id).toBe(income.id);
    expect(ledger.variableIncomes[0]!.createdAt).toBe(t0);
    expect(ledger.variableIncomes[0]!.category).toBe(IncomeCategory.FREELANCE);
    expect(LedgerBalanceEngine.getAccountBalanceNative(ledger, DEFAULT_ACCOUNT_ID)?.toFixed(2)).toBe('700.00');

    // Archived account guard: allow metadata-only edits, block amount/account changes
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        {
          accountId: banpro.id,
          detail: 'Depósito',
          amountDisplay: '200',
          category: IncomeCategory.OTROS,
          occurredAtIso: t0,
        },
        RATE,
        t0,
      ),
    );
    const banproIncome = ledger.variableIncomes.find((i) => i.accountId === banpro.id)!;
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          accountId: banpro.id,
          detail: 'Comisión',
          amountDisplay: '200',
          category: ExpenseCategory.OTROS,
          occurredAtIso: t0,
        },
        RATE,
        t0,
      ),
    );
    const banproExpense = ledger.dailyExpenses.find((e) => e.accountId === banpro.id)!;
    const archivedResult = unwrap(AccountService.archiveOrDeleteAccount(ledger, banpro.id, t1));
    expect(archivedResult.deleted).toBe(false);
    ledger = archivedResult.ledger;

    // Metadata-only edits succeed on archived account
    ledger = unwrap(
      IncomeService.updateVariableIncome(
        ledger,
        {
          id: banproIncome.id,
          accountId: banpro.id,
          detail: 'Depósito aclarado',
          amountDisplay: '200',
          category: IncomeCategory.ABONOS,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ),
    );
    ledger = unwrap(
      ExpenseService.updateDailyExpense(
        ledger,
        {
          id: banproExpense.id,
          accountId: banpro.id,
          detail: 'Comisión bancaria',
          amountDisplay: '200',
          category: ExpenseCategory.DEUDAS,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ),
    );
    expect(ledger.variableIncomes.find((i) => i.id === banproIncome.id)?.detail).toBe('Depósito aclarado');
    expect(ledger.dailyExpenses.find((e) => e.id === banproExpense.id)?.detail).toBe('Comisión bancaria');

    // Amount or account change is blocked on archived account
    expect(
      IncomeService.updateVariableIncome(
        ledger,
        {
          id: banproIncome.id,
          accountId: banpro.id,
          detail: 'Cambio monto',
          amountDisplay: '250',
          category: IncomeCategory.ABONOS,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ).ok,
    ).toBe(false);
    expect(
      ExpenseService.updateDailyExpense(
        ledger,
        {
          id: banproExpense.id,
          accountId: DEFAULT_ACCOUNT_ID,
          detail: 'Cambio cuenta',
          amountDisplay: '200',
          category: ExpenseCategory.DEUDAS,
          occurredAtIso: t1,
        },
        RATE,
        t1,
      ).ok,
    ).toBe(false);
  });
});
