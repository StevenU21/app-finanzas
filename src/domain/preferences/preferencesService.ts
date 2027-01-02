import Decimal from 'decimal.js';
import type { DevicePreferences } from '../ledger/entities';
import { MoneyService } from '../money/money';
import { toIsoTimestamp } from '../shared/dateUtils';
import type { CurrencyCode, ThemeMode } from '../shared/enums';
import { fail, ok, type DomainResult } from '../shared/result';
import type { IsoTimestampString } from '../shared/types';

export const PreferencesService = {
  setCurrency(
    prefs: DevicePreferences,
    currency: CurrencyCode,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DevicePreferences {
    if (prefs.displayCurrency === currency) {
      return prefs;
    }
    return {
      ...prefs,
      displayCurrency: currency,
      updatedAt: nowIso,
    };
  },

  setTheme(
    prefs: DevicePreferences,
    theme: ThemeMode,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DevicePreferences {
    if (prefs.theme === theme) {
      return prefs;
    }
    return {
      ...prefs,
      theme,
      updatedAt: nowIso,
    };
  },

  setExchangeRate(
    prefs: DevicePreferences,
    rateDisplay: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<DevicePreferences> {
    const parsed = MoneyService.parseDecimal(rateDisplay);
    if (parsed.lessThanOrEqualTo(0)) {
      return fail('La tasa de cambio debe ser mayor que cero.');
    }

    return ok({
      ...prefs,
      exchangeRateNioPerUsd: MoneyService.formatTrimmedDecimal(parsed.toDecimalPlaces(4, Decimal.ROUND_HALF_UP)),
      updatedAt: nowIso,
    });
  },
};
