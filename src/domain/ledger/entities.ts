import {
  AccountType,
  CurrencyCode,
  ExpenseCategory,
  GoalStatus,
  IncomeCategory,
  ThemeMode,
} from '../shared/enums';
import {
  DEFAULT_ACCOUNT_ID,
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type DecimalAmountString,
  type IsoTimestampString,
  type NioDecimalString,
} from '../shared/types';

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
