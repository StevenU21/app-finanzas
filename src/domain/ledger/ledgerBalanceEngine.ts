import Decimal from 'decimal.js';
import { ExchangeRateService } from '../money/exchangeRate';
import { MoneyService } from '../money/money';
import { CurrencyCode } from '../shared/enums';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type DecimalAmountString,
  type NioDecimalString,
} from '../shared/types';
import type { AccountItem, LedgerData } from './entities';

const ZERO = new Decimal(0);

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

/**
 * Pure ledger balance projection engine (SRP):
 * derives every account's native and NIO-equivalent balance from ledger events.
 */
export const LedgerBalanceEngine = {
  calculateAccountBalances(
    ledger: LedgerData,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): readonly AccountBalanceSummary[] {
    const accMap = new Map<string, { balance: Decimal; hasTransactions: boolean }>();
    for (const acc of ledger.accounts) {
      accMap.set(acc.id, {
        balance: MoneyService.quantize(MoneyService.toNonNegativeDecimal(acc.initialBalanceNative)),
        hasTransactions: false,
      });
    }

    for (const inc of ledger.variableIncomes) {
      const entry = accMap.get(inc.accountId);
      if (entry) {
        entry.balance = entry.balance.plus(MoneyService.quantize(MoneyService.toNonNegativeDecimal(inc.accountAmount)));
        entry.hasTransactions = true;
      }
    }

    for (const exp of ledger.dailyExpenses) {
      const entry = accMap.get(exp.accountId);
      if (entry) {
        entry.balance = entry.balance.minus(MoneyService.quantize(MoneyService.toNonNegativeDecimal(exp.accountAmount)));
        entry.hasTransactions = true;
      }
    }

    for (const goal of ledger.goals) {
      for (const contrib of goal.contributions) {
        const entry = accMap.get(contrib.accountId);
        if (entry) {
          entry.balance = entry.balance.minus(
            MoneyService.quantize(MoneyService.toNonNegativeDecimal(contrib.accountAmount)),
          );
          entry.hasTransactions = true;
        }
      }
    }

    for (const tr of ledger.transfers) {
      const fromEntry = accMap.get(tr.fromAccountId);
      if (fromEntry) {
        fromEntry.balance = fromEntry.balance.minus(
          MoneyService.quantize(MoneyService.toNonNegativeDecimal(tr.fromAmountNative)),
        );
        fromEntry.hasTransactions = true;
      }
      const toEntry = accMap.get(tr.toAccountId);
      if (toEntry) {
        toEntry.balance = toEntry.balance.plus(
          MoneyService.quantize(MoneyService.toNonNegativeDecimal(tr.toAmountNative)),
        );
        toEntry.hasTransactions = true;
      }
    }

    return ledger.accounts.map((account) => {
      const entry = accMap.get(account.id) ?? { balance: ZERO, hasTransactions: false };
      const quantizedBalance = MoneyService.quantize(entry.balance);
      const effectiveRateStr = ExchangeRateService.getEffectiveRateString(account, globalExchangeRate);
      const effectiveRate = MoneyService.parseDecimal(effectiveRateStr);
      const balanceNio = MoneyService.toBaseNioString(
        account.currency === CurrencyCode.NIO ? quantizedBalance : quantizedBalance.times(effectiveRate),
      );
      return {
        account,
        balanceNative: MoneyService.toNativeDecimalString(quantizedBalance),
        balanceNio,
        effectiveRate: effectiveRateStr,
        hasTransactions: entry.hasTransactions,
      };
    });
  },

  getAccountBalanceNative(ledger: LedgerData, accountId: string): Decimal | null {
    const summary = this.calculateAccountBalances(ledger).find((s) => s.account.id === accountId);
    return summary ? MoneyService.parseDecimal(summary.balanceNative) : null;
  },

  summarizeBalancesByCurrency(balances: readonly AccountBalanceSummary[]): AccountCurrencyTotals {
    let hasNio = false;
    let hasUsd = false;
    let totalNioNative = ZERO;
    let totalUsdNative = ZERO;

    for (const entry of balances) {
      const bal = MoneyService.parseDecimal(entry.balanceNative);
      if (entry.account.currency === CurrencyCode.USD) {
        hasUsd = true;
        totalUsdNative = totalUsdNative.plus(bal);
      } else {
        hasNio = true;
        totalNioNative = totalNioNative.plus(bal);
      }
    }

    return {
      hasNio,
      hasUsd,
      totalNioNative: MoneyService.toNativeDecimalString(totalNioNative),
      totalUsdNative: MoneyService.toNativeDecimalString(totalUsdNative),
    };
  },
};
