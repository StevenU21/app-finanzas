import { describe, expect, it } from 'vitest';
import {
  formatShortDateTime,
  fromDateTimeLocalInputValue,
  getDaysElapsedInMonth,
  isoToLocalDayOfMonth,
  isoToLocalMonthKey,
  pad2,
  shiftMonthKey,
} from './dateUtils';

describe('dateUtils', () => {
  it('pads single-digit numbers and preserves two-digit numbers', () => {
    expect(pad2(0)).toBe('00');
    expect(pad2(7)).toBe('07');
    expect(pad2(12)).toBe('12');
  });

  it('parses valid ISO strings to local month key and day, returning null for corrupt inputs', () => {
    const localDate = new Date(2026, 10, 9, 14, 30, 0);
    const iso = localDate.toISOString();

    expect(isoToLocalMonthKey(iso)).toBe('2026-11');
    expect(isoToLocalDayOfMonth(iso)).toBe(9);

    expect(isoToLocalMonthKey('')).toBeNull();
    expect(isoToLocalMonthKey('not-a-date')).toBeNull();
    expect(isoToLocalDayOfMonth('')).toBeNull();
    expect(isoToLocalDayOfMonth('invalid-iso')).toBeNull();
  });

  it('shifts month keys cleanly across year boundaries and February without day-31 overflow', () => {
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthKey('2024-01', 1)).toBe('2024-02');
    expect(shiftMonthKey('2026-03', -1)).toBe('2026-02');
  });

  it('computes elapsed days accurately for past, leap-year, current, and future months', () => {
    const now = new Date(2026, 10, 15, 12, 0, 0);

    expect(getDaysElapsedInMonth('2024-02', now)).toBe(29);
    expect(getDaysElapsedInMonth('2026-02', now)).toBe(28);
    expect(getDaysElapsedInMonth('2026-04', now)).toBe(30);
    expect(getDaysElapsedInMonth('2026-10', now)).toBe(31);
    expect(getDaysElapsedInMonth('2026-11', now)).toBe(15);
    expect(getDaysElapsedInMonth('2026-12', now)).toBe(0);
  });

  it('converts datetime-local input values safely with explicit fallback', () => {
    const fallbackNow = new Date(2026, 10, 10, 8, 15, 0);
    const localInput = '2026-11-05T09:07';
    const expectedIso = new Date(localInput).toISOString();

    expect(fromDateTimeLocalInputValue(localInput, fallbackNow)).toBe(expectedIso);
    expect(fromDateTimeLocalInputValue('', fallbackNow)).toBe(fallbackNow.toISOString());
    expect(fromDateTimeLocalInputValue('   ', fallbackNow)).toBe(fallbackNow.toISOString());
    expect(fromDateTimeLocalInputValue('not-valid', fallbackNow)).toBe(fallbackNow.toISOString());
  });

  it('formats short local date-time labels and handles corrupt ISO values', () => {
    const localDate = new Date(2026, 0, 5, 8, 4, 0);
    expect(formatShortDateTime(localDate.toISOString())).toBe('5 Ene · 08:04');
    expect(formatShortDateTime('not-a-date')).toBe('--');
  });
});
