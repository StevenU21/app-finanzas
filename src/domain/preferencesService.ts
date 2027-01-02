import Decimal from 'decimal.js';
import { toIsoTimestamp } from './dateUtils';
import type { DevicePreferences, IsoTimestampString } from './dtos';
import type { CurrencyCode, ThemeMode } from './enums';
import { MoneyService } from './money';
import { fail, ok, type DomainResult } from './result';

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
