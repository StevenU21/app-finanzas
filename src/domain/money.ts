import Decimal from 'decimal.js';
import type { NioDecimalString } from './dtos';
import { CurrencyCode } from './enums';

Decimal.set({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP,
});

const BASE_DECIMALS = 4;
const DISPLAY_DECIMALS = 2;
const ZERO = new Decimal(0);

function addThousandsSeparators(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatExactDecimalString(value: Decimal, maxDecimals: number): string {
  const isNegative = value.isNegative() && !value.isZero();
  const rounded = value.abs().toDecimalPlaces(maxDecimals, Decimal.ROUND_HALF_UP);
  const fixed = rounded.toFixed(maxDecimals);
  const [rawInt = '0', rawFrac = ''] = fixed.split('.');
  const formattedInt = addThousandsSeparators(rawInt);
  const trimmedFrac = rawFrac.replace(/0+$/, '');
  const sign = isNegative ? '-' : '';

  return trimmedFrac.length > 0 ? `${sign}${formattedInt}.${trimmedFrac}` : `${sign}${formattedInt}`;
}

export const MoneyService = {
  parseDecimal(raw: string | number | null | undefined): Decimal {
    if (raw === null || raw === undefined) {
      return ZERO;
    }

    const normalized = typeof raw === 'number' ? String(raw) : raw.trim().replace(/,/g, '');
    if (normalized === '') {
      return ZERO;
    }

    try {
      const parsed = new Decimal(normalized);
      return parsed.isFinite() ? parsed : ZERO;
    } catch {
      return ZERO;
    }
  },

  tryParseNonNegative(raw: string | number | null | undefined): Decimal | null {
    if (raw === null || raw === undefined) {
      return null;
    }

    const normalized = typeof raw === 'number' ? String(raw) : raw.trim().replace(/,/g, '');
    if (normalized === '') {
      return null;
    }

    try {
      const parsed = new Decimal(normalized);
      if (!parsed.isFinite() || parsed.isNegative()) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  clampNonNegative(value: Decimal): Decimal {
    return value.isNegative() ? ZERO : value;
  },

  toNonNegativeDecimal(raw: string | number | null | undefined): Decimal {
    return this.clampNonNegative(this.parseDecimal(raw));
  },

  toBaseNioString(value: Decimal): NioDecimalString {
    return value.toFixed(BASE_DECIMALS) as NioDecimalString;
  },

  toNonNegativeNioString(raw: string | number | null | undefined): NioDecimalString {
    return this.toNonNegativeDecimal(raw).toFixed(BASE_DECIMALS) as NioDecimalString;
  },

  sumNonNegative<T>(items: readonly T[], selector: (item: T) => string): Decimal {
    let total = ZERO;
    for (const item of items) {
      total = total.plus(this.toNonNegativeDecimal(selector(item)));
    }
    return total;
  },

  toBaseNio(displayAmount: Decimal, currency: CurrencyCode, rateNioPerUsd: Decimal): NioDecimalString {
    const safeAmount = this.clampNonNegative(displayAmount);
    if (currency === CurrencyCode.NIO) {
      return this.toBaseNioString(safeAmount);
    }

    const safeRate = rateNioPerUsd.greaterThan(0) ? rateNioPerUsd : new Decimal(1);
    return this.toBaseNioString(safeAmount.times(safeRate));
  },

  fromBaseNio(baseNio: string | Decimal, currency: CurrencyCode, rateNioPerUsd: Decimal): Decimal {
    const base = baseNio instanceof Decimal ? baseNio : this.parseDecimal(baseNio);
    if (currency === CurrencyCode.NIO) {
      return base;
    }

    const safeRate = rateNioPerUsd.greaterThan(0) ? rateNioPerUsd : new Decimal(1);
    return base.div(safeRate);
  },

  getCurrencySymbol(currency: CurrencyCode): 'C$' | '$' {
    return currency === CurrencyCode.NIO ? 'C$' : '$';
  },

  formatDisplay(
    baseNio: string | Decimal,
    currency: CurrencyCode,
    rateNioPerUsd: Decimal,
    compact = false,
  ): string {
    const converted = this.fromBaseNio(baseNio, currency, rateNioPerUsd);
    const symbol = this.getCurrencySymbol(currency);

    if (compact && converted.abs().greaterThanOrEqualTo(100000)) {
      const sign = converted.isNegative() ? '-' : '';
      const compactVal = converted.abs().div(1000).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
      return `${symbol} ${sign}${compactVal}k`;
    }

    return `${symbol} ${formatExactDecimalString(converted, DISPLAY_DECIMALS)}`;
  },

  formatNative(amount: string | Decimal, currency: CurrencyCode, compact = false): string {
    const val = amount instanceof Decimal ? amount : this.parseDecimal(amount);
    const symbol = this.getCurrencySymbol(currency);

    if (compact && val.abs().greaterThanOrEqualTo(100000)) {
      const sign = val.isNegative() ? '-' : '';
      const compactVal = val.abs().div(1000).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
      return `${symbol} ${sign}${compactVal}k`;
    }

    return `${symbol} ${formatExactDecimalString(val, DISPLAY_DECIMALS)}`;
  },

  formatNativeInputValue(amount: string | Decimal): string {
    const val = amount instanceof Decimal ? amount : this.parseDecimal(amount);
    if (val.isZero()) {
      return '';
    }
    const rounded = val.toDecimalPlaces(DISPLAY_DECIMALS, Decimal.ROUND_HALF_UP);
    if (rounded.isZero()) {
      return '';
    }
    const fixed = rounded.toFixed(DISPLAY_DECIMALS);
    const [intPart = '0', fracPart = ''] = fixed.split('.');
    const trimmedFrac = fracPart.replace(/0+$/, '');
    return trimmedFrac.length > 0 ? `${intPart}.${trimmedFrac}` : intPart;
  },

  formatInputValue(baseNio: string | Decimal, currency: CurrencyCode, rateNioPerUsd: Decimal): string {
    const converted = this.fromBaseNio(baseNio, currency, rateNioPerUsd);
    if (converted.isZero()) {
      return '';
    }

    const rounded = converted.toDecimalPlaces(DISPLAY_DECIMALS, Decimal.ROUND_HALF_UP);
    if (rounded.isZero()) {
      return '';
    }

    const fixed = rounded.toFixed(DISPLAY_DECIMALS);
    const [intPart = '0', fracPart = ''] = fixed.split('.');
    const trimmedFrac = fracPart.replace(/0+$/, '');
    return trimmedFrac.length > 0 ? `${intPart}.${trimmedFrac}` : intPart;
  },
};
