import Decimal from 'decimal.js';
import type { BudgetState } from './dtos';
import type { CurrencyCode, ThemeMode } from './enums';
import { MoneyService } from './money';
import { fail, formatOriginDecimal, ok, type DomainResult } from './result';

export const PreferencesService = {
  setCurrency(state: BudgetState, currency: CurrencyCode): BudgetState {
    if (state.displayCurrency === currency) {
      return state;
    }
    return {
      ...state,
      displayCurrency: currency,
    };
  },

  setTheme(state: BudgetState, theme: ThemeMode): BudgetState {
    if (state.theme === theme) {
      return state;
    }
    return {
      ...state,
      theme,
    };
  },

  setExchangeRate(
    state: BudgetState,
    rateDisplay: string,
  ): DomainResult<BudgetState> {
    const parsed = MoneyService.parseDecimal(rateDisplay);
    if (parsed.lessThanOrEqualTo(0)) {
      return fail('La tasa de cambio debe ser mayor que cero.');
    }

    return ok({
      ...state,
      exchangeRateNioPerUsd: formatOriginDecimal(parsed.toDecimalPlaces(4, Decimal.ROUND_HALF_UP)),
    });
  },
};
