import { describe, expect, it } from 'vitest';
import { MoneyService } from '../money/money';
import {
  formatDateGroupLabel,
  formatQuickDateChipLabel,
  formatShortDateTime,
  fromDateTimeLocalInputValue,
  getDaysElapsedInMonth,
  isoToLocalDayOfMonth,
  isoToLocalMonthKey,
  pad2,
  shiftMonthKey,
  toIsoTimestamp,
  tryParseIsoTimestamp,
  tryParseMonthKey,
} from './dateUtils';
import type { DecimalAmountString, MonthKey, NioDecimalString } from './types';

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) {
    throw new Error(`Invalid test MonthKey: ${raw}`);
  }
  return parsed;
}

describe('dateUtils', () => {
  it('pads single-digit numbers and preserves two-digit numbers', () => {
    expect(pad2(0)).toBe('00');
    expect(pad2(7)).toBe('07');
    expect(pad2(12)).toBe('12');
  });

  it('validates nominal constructors for IsoTimestampString and MonthKey', () => {
    const now = new Date(2026, 10, 10, 12, 0, 0);
    expect(toIsoTimestamp(now)).toBe(now.toISOString());
    expect(() => toIsoTimestamp(new Date('invalid'))).toThrow(RangeError);

    expect(tryParseIsoTimestamp(now.toISOString())).toBe(now.toISOString());
    expect(tryParseIsoTimestamp('')).toBeNull();
    expect(tryParseIsoTimestamp('not-a-date')).toBeNull();
    expect(tryParseIsoTimestamp(123)).toBeNull();

    expect(tryParseMonthKey('2026-11')).toBe('2026-11');
    expect(tryParseMonthKey('2026-01')).toBe('2026-01');
    expect(tryParseMonthKey('2026-13')).toBeNull();
    expect(tryParseMonthKey('2026-1')).toBeNull();
    expect(tryParseMonthKey('not-a-month')).toBeNull();
    expect(tryParseMonthKey(null)).toBeNull();
  });

  it('enforces nominal separation of IsoTimestampString, MonthKey, DecimalAmountString, and NioDecimalString at compile time', () => {
    const validIso = toIsoTimestamp(new Date(2026, 10, 10, 12, 0, 0));
    const validMonth = mk('2026-11');
    const validNative = MoneyService.toNonNegativeNativeString('100');
    const acceptNio = (val: NioDecimalString): NioDecimalString => val;
    const acceptNative = (val: DecimalAmountString): DecimalAmountString => val;

    // Never invoked at runtime; tsc verifies every @ts-expect-error actually fails typechecking.
    const compileTimeTypeGuards = () => {
      // @ts-expect-error IsoTimestampString cannot be passed where MonthKey is expected
      shiftMonthKey(validIso, 1);
      // @ts-expect-error MonthKey cannot be passed where NioDecimalString is expected
      acceptNio(validMonth);
      // @ts-expect-error Native DecimalAmountString cannot be passed where NioDecimalString is expected
      acceptNio(validNative);
      // @ts-expect-error Raw unvalidated string cannot be passed where DecimalAmountString is expected
      acceptNative('12,50');
      // @ts-expect-error Raw string cannot be passed where MonthKey is expected
      shiftMonthKey('2026-11', 1);
    };

    expect(typeof compileTimeTypeGuards).toBe('function');
  });

  it('parses valid ISO strings to local month key and day, returning null for corrupt inputs', () => {
    const localDate = new Date(2026, 10, 9, 14, 30, 0);
    const iso = toIsoTimestamp(localDate);

    expect(isoToLocalMonthKey(iso)).toBe('2026-11');
    expect(isoToLocalDayOfMonth(iso)).toBe(9);

    expect(isoToLocalMonthKey('')).toBeNull();
    expect(isoToLocalMonthKey('not-a-date')).toBeNull();
    expect(isoToLocalDayOfMonth('')).toBeNull();
    expect(isoToLocalDayOfMonth('invalid-iso')).toBeNull();
  });

  it('shifts month keys cleanly across year boundaries and February without day-31 overflow', () => {
    expect(shiftMonthKey(mk('2026-12'), 1)).toBe('2027-01');
    expect(shiftMonthKey(mk('2026-01'), -1)).toBe('2025-12');
    expect(shiftMonthKey(mk('2024-01'), 1)).toBe('2024-02');
    expect(shiftMonthKey(mk('2026-03'), -1)).toBe('2026-02');
  });

  it('computes elapsed days accurately for past, leap-year, current, and future months', () => {
    const now = new Date(2026, 10, 15, 12, 0, 0);

    expect(getDaysElapsedInMonth(mk('2024-02'), now)).toBe(29);
    expect(getDaysElapsedInMonth(mk('2026-02'), now)).toBe(28);
    expect(getDaysElapsedInMonth(mk('2026-04'), now)).toBe(30);
    expect(getDaysElapsedInMonth(mk('2026-10'), now)).toBe(31);
    expect(getDaysElapsedInMonth(mk('2026-11'), now)).toBe(15);
    expect(getDaysElapsedInMonth(mk('2026-12'), now)).toBe(0);
  });

  it('converts datetime-local input values safely with explicit fallback', () => {
    const fallbackNow = new Date(2026, 10, 10, 8, 15, 0);
    const localInput = '2026-11-05T09:07';
    const expectedIso = toIsoTimestamp(new Date(localInput));

    expect(fromDateTimeLocalInputValue(localInput, fallbackNow)).toBe(expectedIso);
    expect(fromDateTimeLocalInputValue('', fallbackNow)).toBe(toIsoTimestamp(fallbackNow));
    expect(fromDateTimeLocalInputValue('   ', fallbackNow)).toBe(toIsoTimestamp(fallbackNow));
    expect(fromDateTimeLocalInputValue('not-valid', fallbackNow)).toBe(toIsoTimestamp(fallbackNow));
  });

  it('formats short local date-time labels and handles corrupt ISO values', () => {
    const localDate = new Date(2026, 0, 5, 8, 4, 0);
    expect(formatShortDateTime(toIsoTimestamp(localDate))).toBe('5 Ene · 08:04');
    expect(formatShortDateTime('not-a-date')).toBe('--');
  });

  it('formats quick date chip labels as Hoy, Ayer, or short date', () => {
    const now = new Date(2026, 10, 15, 14, 30, 0);
    expect(formatQuickDateChipLabel('2026-11-15T09:05', now)).toBe('Hoy · 09:05');
    expect(formatQuickDateChipLabel('2026-11-14T21:45', now)).toBe('Ayer · 21:45');
    expect(formatQuickDateChipLabel('2026-11-10T08:00', now)).toBe('10 Nov · 08:00');
    expect(formatQuickDateChipLabel('', now)).toBe('Hoy · 14:30');
    expect(formatQuickDateChipLabel('not-a-date', now)).toBe('Hoy · 14:30');
  });

  it('formats date group labels as Hoy, Ayer, same-year date, cross-year date, or fallback', () => {
    const now = new Date(2026, 10, 15, 14, 30, 0);
    expect(formatDateGroupLabel(toIsoTimestamp(new Date(2026, 10, 15, 8, 0, 0)), now)).toBe('Hoy');
    expect(formatDateGroupLabel(toIsoTimestamp(new Date(2026, 10, 14, 22, 15, 0)), now)).toBe('Ayer');
    expect(formatDateGroupLabel(toIsoTimestamp(new Date(2026, 10, 12, 12, 0, 0)), now)).toBe('12 Nov');
    expect(formatDateGroupLabel(toIsoTimestamp(new Date(2025, 11, 31, 20, 0, 0)), now)).toBe('31 Dic 2025');
    expect(formatDateGroupLabel('not-a-date', now)).toBe('Sin fecha');
  });
});
