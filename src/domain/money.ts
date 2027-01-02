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
const COMPACT_THOUSANDS_THRESHOLD = new Decimal(100_000);
const COMPACT_MILLIONS_THRESHOLD = new Decimal(1_000_000);

function addThousandsSeparators(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function normalizeNumericInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }

  if (!trimmed.includes(',')) {
    return trimmed;
  }

  const signMatch = /^([+-])?(.*)$/.exec(trimmed);
  const sign = signMatch?.[1] ?? '';
  const body = signMatch?.[2] ?? '';
  if (body === '' || !/^[\d.,]+$/.test(body)) {
    return null;
  }

  const hasDot = body.includes('.');
  if (hasDot) {
    const lastComma = body.lastIndexOf(',');
    const lastDot = body.lastIndexOf('.');
    if (lastComma > lastDot) {
      if (body.indexOf(',') !== lastComma) {
        return null;
      }
      const intPart = body.slice(0, lastComma);
      const fracPart = body.slice(lastComma + 1);
      if (fracPart.length === 0 || !/^\d{1,3}(\.\d{3})+$/.test(intPart) || !/^\d+$/.test(fracPart)) {
        return null;
      }
      return `${sign}${intPart.replace(/\./g, '')}.${fracPart}`;
    }

    if (body.indexOf('.') !== lastDot) {
      return null;
    }
    const intPart = body.slice(0, lastDot);
    const fracPart = body.slice(lastDot + 1);
    if (fracPart.length === 0 || !/^\d{1,3}(,\d{3})+$/.test(intPart) || !/^\d+$/.test(fracPart)) {
      return null;
    }
    return `${sign}${intPart.replace(/,/g, '')}.${fracPart}`;
  }

  const parts = body.split(',');
  if (parts.length > 2) {
    if (!/^\d{1,3}(,\d{3})+$/.test(body)) {
      return null;
    }
    return `${sign}${body.replace(/,/g, '')}`;
  }

  const [intPart = '', fracPart = ''] = parts;
  if (fracPart.length === 0 || !/^\d*$/.test(intPart) || !/^\d+$/.test(fracPart)) {
    return null;
  }

  // Distinguish standard thousands grouping (e.g. "1,000", "12,500") from decimal comma ("12,50", "0,500", "36,6243").
  if (fracPart.length === 3 && /^[1-9]\d{0,2}$/.test(intPart)) {
    return `${sign}${intPart}${fracPart}`;
  }

  return `${sign}${intPart || '0'}.${fracPart}`;
}

function tryParseDecimalInternal(raw: string | number | null | undefined): Decimal | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  const normalized = typeof raw === 'number' ? String(raw) : normalizeNumericInput(raw);
  if (normalized === null || normalized === '') {
    return null;
  }

  try {
    const parsed = new Decimal(normalized);
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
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
    return tryParseDecimalInternal(raw) ?? ZERO;
  },

  tryParseNonNegative(raw: string | number | null | undefined): Decimal | null {
    const parsed = tryParseDecimalInternal(raw);
    if (!parsed || parsed.isNegative()) {
      return null;
    }
    return parsed;
  },

  quantize(value: Decimal): Decimal {
    return value.toDecimalPlaces(BASE_DECIMALS, Decimal.ROUND_HALF_UP);
  },

  clampNonNegative(value: Decimal): Decimal {
    return value.isNegative() ? ZERO : value;
  },

  toNonNegativeDecimal(raw: string | number | null | undefined): Decimal {
    return this.clampNonNegative(this.parseDecimal(raw));
  },

  toNativeDecimalString(value: Decimal): string {
    return this.quantize(value).toFixed(BASE_DECIMALS);
  },

  toNonNegativeNativeString(raw: string | number | null | undefined): string {
    return this.toNativeDecimalString(this.toNonNegativeDecimal(raw));
  },

  toBaseNioString(value: Decimal): NioDecimalString {
    return this.quantize(value).toFixed(BASE_DECIMALS) as NioDecimalString;
  },

  toNonNegativeNioString(raw: string | number | null | undefined): NioDecimalString {
    return this.toBaseNioString(this.toNonNegativeDecimal(raw));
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
    return this.formatNative(converted, currency, compact);
  },

  formatNative(amount: string | Decimal, currency: CurrencyCode, compact = false): string {
    const val = amount instanceof Decimal ? amount : this.parseDecimal(amount);
    const symbol = this.getCurrencySymbol(currency);
    const absVal = val.abs();

    if (compact && absVal.greaterThanOrEqualTo(COMPACT_MILLIONS_THRESHOLD)) {
      const sign = val.isNegative() ? '-' : '';
      const compactVal = absVal.div(COMPACT_MILLIONS_THRESHOLD).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
      return `${symbol} ${sign}${compactVal}M`;
    }

    if (compact && absVal.greaterThanOrEqualTo(COMPACT_THOUSANDS_THRESHOLD)) {
      const sign = val.isNegative() ? '-' : '';
      const compactVal = absVal.div(1000).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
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
    return this.formatNativeInputValue(converted);
  },
};
