import type { BackupSettings, DevicePreferences } from '../../domain/ledger/entities';
import { MoneyService } from '../../domain/money/money';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import { CurrencyCode, ThemeMode } from '../../domain/shared/enums';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD, type IsoTimestampString } from '../../domain/shared/types';

export interface LegacyOriginFallback {
  readonly originalCurrency?: CurrencyCode;
  readonly originalAmount?: string;
  readonly recordedExchangeRate?: string;
}

export function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

export function isValidCurrency(val: unknown): val is CurrencyCode {
  return val === CurrencyCode.NIO || val === CurrencyCode.USD;
}

export function isValidTheme(val: unknown): val is ThemeMode {
  return val === ThemeMode.LIGHT || val === ThemeMode.DARK;
}

export function sanitizeIso(val: unknown, fallback: IsoTimestampString): IsoTimestampString {
  return tryParseIsoTimestamp(val) ?? fallback;
}

export function sanitizeOptionalPositiveDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed || parsed.lessThanOrEqualTo(0)) {
    return undefined;
  }
  return MoneyService.formatTrimmedDecimal(parsed);
}

export function sanitizeOptionalNonNegativeDecimalString(val: unknown): string | undefined {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return undefined;
  }
  const parsed = MoneyService.tryParseNonNegative(val);
  if (!parsed) {
    return undefined;
  }
  return MoneyService.formatTrimmedDecimal(parsed);
}

/**
 * Read-only helper for upgrading legacy v4 records that carried original* metadata before
 * accountAmount/targetNative became the single source of truth. Never re-emitted on output.
 */
export function readLegacyOriginFallback(record: Record<string, unknown>): LegacyOriginFallback {
  const originalCurrency = isValidCurrency(record.originalCurrency) ? record.originalCurrency : undefined;
  const originalAmount = sanitizeOptionalNonNegativeDecimalString(record.originalAmount);
  const recordedExchangeRate = sanitizeOptionalPositiveDecimalString(record.recordedExchangeRate);
  return {
    ...(originalCurrency !== undefined ? { originalCurrency } : {}),
    ...(originalAmount !== undefined ? { originalAmount } : {}),
    ...(recordedExchangeRate !== undefined ? { recordedExchangeRate } : {}),
  };
}

export function sanitizeCommonMeta(data: Record<string, unknown>, nowIso: IsoTimestampString): DevicePreferences {
  const displayCurrency = isValidCurrency(data.displayCurrency) ? data.displayCurrency : CurrencyCode.NIO;
  const theme = isValidTheme(data.theme) ? data.theme : ThemeMode.LIGHT;
  const parsedRate = MoneyService.parseDecimal(
    typeof data.exchangeRateNioPerUsd === 'string' || typeof data.exchangeRateNioPerUsd === 'number'
      ? data.exchangeRateNioPerUsd
      : DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  );
  const exchangeRateNioPerUsd = parsedRate.greaterThan(0)
    ? MoneyService.formatTrimmedDecimal(parsedRate)
    : DEFAULT_EXCHANGE_RATE_NIO_PER_USD;

  return {
    displayCurrency,
    theme,
    exchangeRateNioPerUsd,
    updatedAt: sanitizeIso(data.updatedAt, nowIso),
  };
}

export function sanitizeBackupSettings(raw: unknown): BackupSettings {
  const data = isRecord(raw) ? raw : {};
  const meta = sanitizeCommonMeta(data, toIsoTimestamp());
  return {
    displayCurrency: meta.displayCurrency,
    exchangeRateNioPerUsd: meta.exchangeRateNioPerUsd,
  };
}

export function sanitizeDevicePreferences(raw: unknown): DevicePreferences | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (!('theme' in raw) && !('displayCurrency' in raw) && !('exchangeRateNioPerUsd' in raw)) {
    return null;
  }
  return sanitizeCommonMeta(raw, toIsoTimestamp());
}
