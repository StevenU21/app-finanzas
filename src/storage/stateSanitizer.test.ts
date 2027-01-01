import { describe, expect, it } from 'vitest';
import { tryParseMonthKey } from '../domain/dateUtils';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD, type MonthKey } from '../domain/dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from '../domain/enums';
import { migrateV2OrV3ToV4 } from './legacyMigrations';
import { sanitizeDevicePreferences, sanitizeLedgerData, sanitizeV4State } from './stateSanitizer';

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid test MonthKey: ${raw}`);
  return parsed;
}

describe('stateSanitizer', () => {
  it('sanitizeDevicePreferences rejects invalid payloads and falls back safely on bad fields', () => {
    expect(sanitizeDevicePreferences(null)).toBeNull();
    expect(sanitizeDevicePreferences([])).toBeNull();
    expect(sanitizeDevicePreferences({ schemaVersion: 4, expenses: [] })).toBeNull();

    const sanitized = sanitizeDevicePreferences({
      displayCurrency: 'EUR',
      theme: 'neon',
      exchangeRateNioPerUsd: -10,
      updatedAt: 'not-a-date',
    });
    expect(sanitized).not.toBeNull();
    expect(sanitized?.displayCurrency).toBe(CurrencyCode.NIO);
    expect(sanitized?.theme).toBe(ThemeMode.LIGHT);
    expect(sanitized?.exchangeRateNioPerUsd).toBe(DEFAULT_EXCHANGE_RATE_NIO_PER_USD);
    expect(Number.isNaN(new Date(sanitized!.updatedAt).getTime())).toBe(false);
  });

  it('sanitizeLedgerData rejects wrong schema versions and cleans corrupted records', () => {
    expect(sanitizeLedgerData(null)).toBeNull();
    expect(sanitizeLedgerData([])).toBeNull();
    expect(sanitizeLedgerData({ schemaVersion: 3 })).toBeNull();

    const ledgerUpdatedAt = '2026-11-15T10:30:00.000Z';
    const sanitized = sanitizeLedgerData({
      schemaVersion: 4,
      fixedIncomes: [
        {
          id: 'fi-1',
          name: ' Salario ',
          amountNio: '-500',
          category: 'invalid-cat',
          originalCurrency: CurrencyCode.USD,
          originalAmount: '100',
          recordedExchangeRate: '0',
          createdAt: ledgerUpdatedAt,
          updatedAt: ledgerUpdatedAt,
        },
        { id: 'fi-empty', name: '   ', amountNio: '100', category: IncomeCategory.SALARIO },
      ],
      variableIncomes: [
        {
          id: 'vi-1',
          detail: 'Venta',
          amountNio: 'not-a-number',
          category: 'unknown',
          occurredAt: ledgerUpdatedAt,
          createdAt: ledgerUpdatedAt,
          updatedAt: ledgerUpdatedAt,
        },
      ],
      expenses: [
        { id: 'e-1', name: 'Agua', amountNio: '350.5', createdAt: ledgerUpdatedAt, updatedAt: ledgerUpdatedAt },
      ],
      dailyExpenses: [
        {
          id: 'de-bad',
          detail: 'Invalido',
          amountNio: '100',
          category: 'categoria_falsa',
          occurredAt: ledgerUpdatedAt,
        },
        {
          id: 'de-ok',
          detail: ' Almuerzo ',
          amountNio: '220',
          category: ExpenseCategory.ALIMENTACION,
          occurredAt: ledgerUpdatedAt,
          createdAt: ledgerUpdatedAt,
          updatedAt: ledgerUpdatedAt,
        },
      ],
      goals: [],
      monthlyFixedSnapshots: {
        '2026-13': { fixedExpensesTotalNio: '100', fixedIncomesTotalNio: '200' },
        '2026-11': {
          fixedExpensesTotalNio: '-50',
          fixedIncomesTotalNio: '1000',
          fixedIncomesByCategory: {
            [IncomeCategory.SALARIO]: { totalNio: '1000', count: 1.9 },
            invalid_cat: { totalNio: '500', count: 1 },
          },
          capturedAt: ledgerUpdatedAt,
        },
      },
      updatedAt: ledgerUpdatedAt,
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized?.updatedAt).toBe(ledgerUpdatedAt);
    expect(sanitized?.fixedIncomes).toHaveLength(1);
    expect(sanitized?.fixedIncomes[0]?.name).toBe('Salario');
    expect(sanitized?.fixedIncomes[0]?.amountNio).toBe('0.0000');
    expect(sanitized?.fixedIncomes[0]?.category).toBe(IncomeCategory.SALARIO);
    expect(sanitized?.fixedIncomes[0]?.originalCurrency).toBe(CurrencyCode.USD);
    expect(sanitized?.fixedIncomes[0]?.originalAmount).toBe('100');
    expect(sanitized?.fixedIncomes[0]?.recordedExchangeRate).toBeUndefined();
    expect(sanitized?.variableIncomes[0]?.amountNio).toBe('0.0000');
    expect(sanitized?.variableIncomes[0]?.category).toBe(IncomeCategory.OTROS);
    expect(sanitized?.dailyExpenses).toHaveLength(1);
    expect(sanitized?.dailyExpenses[0]?.detail).toBe('Almuerzo');
    expect(Object.keys(sanitized!.monthlyFixedSnapshots)).toEqual(['2026-11']);
    const novKey = mk('2026-11');
    expect(sanitized?.monthlyFixedSnapshots[novKey]?.fixedExpensesTotalNio).toBe('0.0000');
    expect(sanitized?.monthlyFixedSnapshots[novKey]?.fixedIncomesByCategory[IncomeCategory.SALARIO]).toEqual({
      totalNio: '1000.0000',
      count: 1,
    });
  });

  it('sanitizeLedgerData cleans corrupted goals, contributions, and preserves raw XSS strings for UI escaping', () => {
    const validIso = '2026-11-12T09:00:00.000Z';
    const sanitized = sanitizeLedgerData({
      schemaVersion: 4,
      fixedIncomes: [
        {
          id: 'fi-xss',
          name: '<img src=x onerror=alert(1)>',
          amountNio: '100',
          category: IncomeCategory.SALARIO,
          createdAt: validIso,
          updatedAt: validIso,
        },
      ],
      variableIncomes: [],
      expenses: [],
      dailyExpenses: [],
      goals: [
        {
          id: '',
          name: ' Fondo Emergencia ',
          targetNio: '-1000',
          monthlyNio: 'NaN',
          savedNio: '250.5',
          originalCurrency: CurrencyCode.USD,
          originalTarget: '500',
          originalMonthly: '-20',
          recordedExchangeRate: '36.6243',
          contributions: [
            { id: '', amountNio: '-50', note: '   ', createdAt: 'bad-date' },
            {
              id: 'c-2',
              amountNio: '100.25',
              note: '  Aporte extra  ',
              originalCurrency: CurrencyCode.USD,
              originalAmount: '2.74',
              recordedExchangeRate: '36.6243',
              createdAt: validIso,
            },
          ],
          createdAt: 'not-a-date',
          updatedAt: validIso,
        },
        {
          id: 'g-empty',
          name: '   ',
          targetNio: '500',
          monthlyNio: '50',
          savedNio: '0',
          contributions: [],
        },
      ],
      monthlyFixedSnapshots: {},
      updatedAt: validIso,
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized?.fixedIncomes[0]?.name).toBe('<img src=x onerror=alert(1)>');
    expect(sanitized?.goals).toHaveLength(1);

    const goal = sanitized!.goals[0]!;
    expect(goal.id).toBe('goal-restored-0');
    expect(goal.name).toBe('Fondo Emergencia');
    expect(goal.targetNio).toBe('0.0000');
    expect(goal.monthlyNio).toBe('0.0000');
    expect(goal.savedNio).toBe('250.5000');
    expect(goal.originalCurrency).toBe(CurrencyCode.USD);
    expect(goal.originalTarget).toBe('500');
    expect(goal.originalMonthly).toBeUndefined();
    expect(goal.recordedExchangeRate).toBe('36.6243');
    expect(Number.isNaN(new Date(goal.createdAt).getTime())).toBe(false);
    expect(goal.contributions).toHaveLength(2);
    expect(goal.contributions[0]?.id).toBe('contrib-0-0');
    expect(goal.contributions[0]?.amountNio).toBe('0.0000');
    expect(goal.contributions[0]?.note).toBeUndefined();
    expect(Number.isNaN(new Date(goal.contributions[0]!.createdAt).getTime())).toBe(false);
    expect(goal.contributions[1]?.amountNio).toBe('100.2500');
    expect(goal.contributions[1]?.note).toBe('Aporte extra');
    expect(goal.contributions[1]?.originalCurrency).toBe(CurrencyCode.USD);
    expect(goal.contributions[1]?.originalAmount).toBe('2.74');
    expect(goal.contributions[1]?.recordedExchangeRate).toBe('36.6243');
  });

  it('sanitizeV4State composes ledger and preferences while preserving ledger updatedAt', () => {
    const ledgerUpdatedAt = '2026-11-20T08:00:00.000Z';
    const state = sanitizeV4State({
      schemaVersion: 4,
      fixedIncomes: [],
      variableIncomes: [],
      expenses: [],
      dailyExpenses: [],
      goals: [],
      monthlyFixedSnapshots: {},
      updatedAt: ledgerUpdatedAt,
    });

    expect(state).not.toBeNull();
    expect(state?.displayCurrency).toBe(CurrencyCode.NIO);
    expect(state?.theme).toBe(ThemeMode.LIGHT);
    expect(state?.exchangeRateNioPerUsd).toBe(DEFAULT_EXCHANGE_RATE_NIO_PER_USD);
    expect(state?.updatedAt).toBe(ledgerUpdatedAt);
  });
});

describe('legacyMigrations (migrateV2OrV3ToV4)', () => {
  it('rejects null, arrays, and non-v2/v3 schemas', () => {
    expect(migrateV2OrV3ToV4(null)).toBeNull();
    expect(migrateV2OrV3ToV4([])).toBeNull();
    expect(migrateV2OrV3ToV4({ schemaVersion: 4 })).toBeNull();
  });

  it('converts non-positive legacy incomeNio to empty fixedIncomes and filters invalid v3 daily expenses', () => {
    const iso = '2026-10-01T10:00:00.000Z';
    const migrated = migrateV2OrV3ToV4({
      schemaVersion: 3,
      displayCurrency: CurrencyCode.NIO,
      exchangeRateNioPerUsd: '36.6243',
      incomeNio: '-500',
      expenses: [],
      dailyExpenses: [
        { id: 'de-bad', detail: 'Invalido', amountNio: '100', category: 'no_existe', occurredAt: iso },
        {
          id: 'de-good',
          detail: 'Café',
          amountNio: '85.5',
          category: ExpenseCategory.ALIMENTACION,
          occurredAt: iso,
          createdAt: iso,
          updatedAt: iso,
        },
      ],
      goals: [],
      updatedAt: iso,
    });

    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(4);
    expect(migrated?.fixedIncomes).toEqual([]);
    expect(migrated?.dailyExpenses).toHaveLength(1);
    expect(migrated?.dailyExpenses[0]?.amountNio).toBe('85.5000');
  });
});
