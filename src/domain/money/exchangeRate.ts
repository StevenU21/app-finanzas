import Decimal from 'decimal.js';
import type { AccountItem } from '../ledger/entities';
import { CurrencyCode } from '../shared/enums';
import { fail, ok, type DomainResult } from '../shared/result';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD } from '../shared/types';
import { MoneyService } from './money';

/**
 * Single source of truth for exchange-rate resolution and cross-currency conversion (SRP).
 */
export const ExchangeRateService = {
  parseOptionalPositiveRate(raw: string | undefined): DomainResult<string | undefined> {
    const trimmed = raw?.trim() ?? '';
    if (trimmed === '') {
      return ok(undefined);
    }
    const parsed = MoneyService.tryParseNonNegative(trimmed);
    if (!parsed || parsed.lessThanOrEqualTo(0)) {
      return fail('La tasa de cambio del banco debe ser mayor que cero.');
    }
    return ok(MoneyService.formatTrimmedDecimal(parsed));
  },

  getEffectiveRateString(
    account: Pick<AccountItem, 'exchangeRateNioPerUsd'>,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): string {
    if (account.exchangeRateNioPerUsd) {
      const parsed = MoneyService.tryParseNonNegative(account.exchangeRateNioPerUsd);
      if (parsed && parsed.greaterThan(0)) {
        return MoneyService.formatTrimmedDecimal(parsed);
      }
    }
    const globalParsed = MoneyService.tryParseNonNegative(globalExchangeRate);
    if (globalParsed && globalParsed.greaterThan(0)) {
      return MoneyService.formatTrimmedDecimal(globalParsed);
    }
    return DEFAULT_EXCHANGE_RATE_NIO_PER_USD;
  },

  getEffectiveRate(
    account: Pick<AccountItem, 'exchangeRateNioPerUsd'>,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): Decimal {
    return MoneyService.parseDecimal(this.getEffectiveRateString(account, globalExchangeRate));
  },

  resolveTransferRate(
    fromAcc: Pick<AccountItem, 'id' | 'currency' | 'exchangeRateNioPerUsd'>,
    toAcc: Pick<AccountItem, 'id' | 'currency' | 'exchangeRateNioPerUsd'>,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): string {
    const usdAcc = fromAcc.currency === CurrencyCode.USD ? fromAcc : toAcc;
    if (usdAcc.exchangeRateNioPerUsd) {
      return this.getEffectiveRateString(usdAcc, globalExchangeRate);
    }
    const otherAcc = usdAcc.id === fromAcc.id ? toAcc : fromAcc;
    if (otherAcc.exchangeRateNioPerUsd) {
      return this.getEffectiveRateString(otherAcc, globalExchangeRate);
    }
    return this.getEffectiveRateString(usdAcc, globalExchangeRate);
  },

  convertAmount(
    amountNative: Decimal,
    fromCurrency: CurrencyCode,
    toCurrency: CurrencyCode,
    rateNioPerUsd: Decimal,
  ): Decimal {
    if (fromCurrency === toCurrency) {
      return amountNative;
    }
    const safeRate = rateNioPerUsd.greaterThan(0) ? rateNioPerUsd : new Decimal(1);
    if (fromCurrency === CurrencyCode.USD && toCurrency === CurrencyCode.NIO) {
      return amountNative.times(safeRate);
    }
    return amountNative.div(safeRate);
  },
};
