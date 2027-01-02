export const DEFAULT_EXCHANGE_RATE_NIO_PER_USD = '36.6243';
export const DEFAULT_ACCOUNT_ID = 'acc-cash-default';

declare const NIO_DECIMAL_BRAND: unique symbol;
declare const DECIMAL_AMOUNT_BRAND: unique symbol;
declare const ISO_TIMESTAMP_BRAND: unique symbol;
declare const MONTH_KEY_BRAND: unique symbol;

/** Nominal monetary amount stored in base currency (NIO) with 4 fixed decimal places (e.g. "1234.5600"). */
export type NioDecimalString = string & { readonly [NIO_DECIMAL_BRAND]: 'NioDecimalString' };

/** Nominal monetary amount stored in an entity's native currency (NIO or USD) with 4 fixed decimal places. */
export type DecimalAmountString = string & { readonly [DECIMAL_AMOUNT_BRAND]: 'DecimalAmountString' };

/** Nominal ISO-8601 UTC timestamp string (e.g. "2026-11-10T12:00:00.000Z"). */
export type IsoTimestampString = string & { readonly [ISO_TIMESTAMP_BRAND]: 'IsoTimestampString' };

/** Nominal local calendar month key in YYYY-MM format (e.g. "2026-11"). */
export type MonthKey = string & { readonly [MONTH_KEY_BRAND]: 'MonthKey' };
