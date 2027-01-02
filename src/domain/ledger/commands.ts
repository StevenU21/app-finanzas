import type { AccountType, CurrencyCode, ExpenseCategory, IncomeCategory } from '../shared/enums';
import type { IsoTimestampString } from '../shared/types';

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

export interface UpdateVariableIncomeDto {
  readonly id: string;
  readonly accountId: string;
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

export interface UpdateDailyExpenseDto {
  readonly id: string;
  readonly accountId: string;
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
