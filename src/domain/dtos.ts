import { AccountType, CurrencyCode, ExpenseCategory, GoalStatus, IncomeCategory, ThemeMode } from './enums';

export const DEFAULT_EXCHANGE_RATE_NIO_PER_USD = '36.6243';
export const DEFAULT_ACCOUNT_ID = 'acc-cash-default';

declare const NIO_DECIMAL_BRAND: unique symbol;
declare const DECIMAL_AMOUNT_BRAND: unique symbol;
declare const ISO_TIMESTAMP_BRAND: unique symbol;
declare const MONTH_KEY_BRAND: unique symbol;

/** Nominal monetary amount stored in base currency (NIO) with 4 fixed decimal places (e.g. "1234.5600"). */
export type NioDecimalString = string & { readonly [NIO_DECIMAL_BRAND]: 'NioDecimalString' };

/** Nominal monetary amount stored in an entity's native currency (NIO or USD) with 4 fixed decimal places. */
export type DecimalAmountString = string & { readonly [DECIMAL_AMOUNT_BRAND]: 'DecimalAmountString' };

/** Nominal ISO-8601 UTC timestamp string (e.g. "2026-11-10T12:00:00.000Z"). */
export type IsoTimestampString = string & { readonly [ISO_TIMESTAMP_BRAND]: 'IsoTimestampString' };

/** Nominal local calendar month key in YYYY-MM format (e.g. "2026-11"). */
export type MonthKey = string & { readonly [MONTH_KEY_BRAND]: 'MonthKey' };

export interface AccountItem {
  readonly id: string;
  readonly name: string;
  readonly type: AccountType;
  readonly currency: CurrencyCode;
  readonly initialBalanceNative: DecimalAmountString;
  readonly exchangeRateNioPerUsd?: string;
  readonly isArchived?: boolean;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface TransferItem {
  readonly id: string;
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly fromAmountNative: DecimalAmountString;
  readonly toAmountNative: DecimalAmountString;
  readonly exchangeRateUsed?: string;
  readonly note?: string;
  readonly occurredAt: IsoTimestampString;
  readonly createdAt: IsoTimestampString;
}

export interface AccountBalanceSummary {
  readonly account: AccountItem;
  readonly balanceNative: DecimalAmountString;
  readonly balanceNio: NioDecimalString;
  readonly effectiveRate: string;
  readonly hasTransactions: boolean;
}

export interface AccountCurrencyTotals {
  readonly hasNio: boolean;
  readonly hasUsd: boolean;
  readonly totalNioNative: DecimalAmountString;
  readonly totalUsdNative: DecimalAmountString;
}

export interface VariableIncomeItem {
  readonly id: string;
  readonly accountId: string;
  readonly accountAmount: DecimalAmountString;
  readonly detail: string;
  readonly amountNio: NioDecimalString;
  readonly category: IncomeCategory;
  readonly occurredAt: IsoTimestampString;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface DailyExpenseItem {
  readonly id: string;
  readonly accountId: string;
  readonly accountAmount: DecimalAmountString;
  readonly detail: string;
  readonly amountNio: NioDecimalString;
  readonly category: ExpenseCategory;
  readonly occurredAt: IsoTimestampString;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface GoalContribution {
  readonly id: string;
  readonly accountId: string;
  readonly accountAmount: DecimalAmountString;
  readonly goalAmountNative: DecimalAmountString;
  readonly amountNio: NioDecimalString;
  readonly note?: string;
  readonly createdAt: IsoTimestampString;
}

export interface GoalItem {
  readonly id: string;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly status: GoalStatus;
  readonly targetNative: DecimalAmountString;
  readonly monthlyNative: DecimalAmountString;
  readonly initialSavedNative: DecimalAmountString;
  readonly targetNio: NioDecimalString;
  readonly monthlyNio: NioDecimalString;
  readonly savedNio: NioDecimalString;
  readonly contributions: readonly GoalContribution[];
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface CreateAccountDto {
  readonly name: string;
  readonly type: AccountType;
  readonly currency: CurrencyCode;
  readonly initialBalanceDisplay: string;
  readonly exchangeRateNioPerUsd?: string;
}

export interface UpdateAccountDto {
  readonly id: string;
  readonly name: string;
  readonly type: AccountType;
  readonly initialBalanceDisplay: string;
  readonly exchangeRateNioPerUsd?: string;
}

export interface CreateTransferDto {
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly amountDisplay: string;
  readonly exchangeRateOverride?: string;
  readonly note?: string;
  readonly occurredAtIso: IsoTimestampString;
}

export interface CreateVariableIncomeDto {
  readonly accountId?: string;
  readonly detail: string;
  readonly amountDisplay: string;
  readonly category: IncomeCategory;
  readonly occurredAtIso: IsoTimestampString;
}

export interface CreateDailyExpenseDto {
  readonly accountId?: string;
  readonly detail: string;
  readonly amountDisplay: string;
  readonly category: ExpenseCategory;
  readonly occurredAtIso: IsoTimestampString;
}

export interface CreateGoalDto {
  readonly name: string;
  readonly currency?: CurrencyCode;
  readonly targetDisplay: string;
  readonly monthlyDisplay: string;
  readonly savedDisplay: string;
}

export interface AddGoalContributionDto {
  readonly goalId: string;
  readonly accountId?: string;
  readonly amountDisplay: string;
  readonly note?: string;
  readonly occurredAtIso: IsoTimestampString;
}

export interface GoalTimeline {
  readonly completed: boolean;
  readonly monthsCeil: number;
  readonly label: string;
  readonly dateLabel: string;
}

export interface BudgetSummary {
  // Disponible consolidado actual (derivado directamente de los saldos nativos de cuentas)
  readonly availableTotalNio: NioDecimalString;
  readonly isTotalNegative: boolean;

  // Mes actual
  readonly totalIncomeNio: NioDecimalString;
  readonly totalDailyExpensesNio: NioDecimalString;
  readonly totalGoalContributionsNio: NioDecimalString;
  readonly plannedGoalsMonthlyNio: NioDecimalString;
  readonly totalOutflowNio: NioDecimalString;
  readonly dailyPct: string;
  readonly goalsPct: string;
  readonly allocatedPct: string;
  readonly barDailyWidth: number;
  readonly barGoalsWidth: number;
  readonly isMonthlyExceeded: boolean;
}

export interface CategoryBreakdownItem {
  readonly category: ExpenseCategory;
  readonly totalNio: NioDecimalString;
  readonly count: number;
  readonly percent: number;
}

export interface MonthlyComparisonPoint {
  readonly monthKey: MonthKey;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly dailyTotalNio: NioDecimalString;
  readonly goalContributionsNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
}

export interface MonthDashboardData {
  readonly selectedMonthKey: MonthKey;
  readonly monthLabel: string;
  readonly dailyTotalNio: NioDecimalString;
  readonly goalContributionsNio: NioDecimalString;
  readonly combinedTotalNio: NioDecimalString;
  readonly transactionCount: number;
  readonly dailyAverageNio: NioDecimalString | null;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: CategoryBreakdownItem | null;
  readonly categories: readonly CategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyComparisonPoint[];
}

export interface IncomeCategoryBreakdownItem {
  readonly category: IncomeCategory;
  readonly totalNio: NioDecimalString;
  readonly count: number;
  readonly percent: number;
}

export interface MonthlyIncomeComparisonPoint {
  readonly monthKey: MonthKey;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly totalNio: NioDecimalString;
  readonly transactionCount: number;
}

export interface IncomeDashboardData {
  readonly selectedMonthKey: MonthKey;
  readonly monthLabel: string;
  readonly totalNio: NioDecimalString;
  readonly transactionCount: number;
  readonly averagePerMovementNio: NioDecimalString | null;
  readonly comparisonCutoffDay: number | null;
  readonly vsPreviousMonthPct: number | null;
  readonly topCategory: IncomeCategoryBreakdownItem | null;
  readonly categories: readonly IncomeCategoryBreakdownItem[];
  readonly monthlySeries: readonly MonthlyIncomeComparisonPoint[];
  readonly monthlyHistoryTable: readonly MonthlyIncomeComparisonPoint[];
}

export interface DevicePreferences {
  readonly displayCurrency: CurrencyCode;
  readonly theme: ThemeMode;
  readonly exchangeRateNioPerUsd: string;
  readonly updatedAt: IsoTimestampString;
}

export interface LedgerData {
  readonly schemaVersion: 4;
  readonly accounts: readonly AccountItem[];
  readonly transfers: readonly TransferItem[];
  readonly variableIncomes: readonly VariableIncomeItem[];
  readonly dailyExpenses: readonly DailyExpenseItem[];
  readonly goals: readonly GoalItem[];
  readonly updatedAt: IsoTimestampString;
}

export interface BackupSettings {
  readonly displayCurrency: CurrencyCode;
  readonly exchangeRateNioPerUsd: string;
}

export interface BackupBundle {
  readonly ledger: LedgerData;
  readonly settings: BackupSettings;
}

export function createDefaultAccount(
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): AccountItem {
  return {
    id: DEFAULT_ACCOUNT_ID,
    name: 'Efectivo',
    type: AccountType.CASH,
    currency: CurrencyCode.NIO,
    initialBalanceNative: '0.0000' as DecimalAmountString,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function createDefaultDevicePreferences(
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): DevicePreferences {
  return {
    displayCurrency: CurrencyCode.NIO,
    theme: ThemeMode.LIGHT,
    exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    updatedAt: nowIso,
  };
}

export function createDefaultLedgerData(
  nowIso: IsoTimestampString = new Date().toISOString() as IsoTimestampString,
): LedgerData {
  return {
    schemaVersion: 4,
    accounts: [createDefaultAccount(nowIso)],
    transfers: [],
    variableIncomes: [],
    dailyExpenses: [],
    goals: [],
    updatedAt: nowIso,
  };
}
