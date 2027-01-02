import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNT_ID, DEFAULT_EXCHANGE_RATE_NIO_PER_USD } from '../domain/dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from '../domain/enums';
import { migrateV2OrV3ToV4 } from './legacyMigrations';
import { sanitizeDevicePreferences, sanitizeLedgerData, sanitizeV4Backup } from './stateSanitizer';

describe('stateSanitizer', () => {
  it('sanitizeDevicePreferences rejects invalid payloads and falls back safely on bad fields', () => {
    expect(sanitizeDevicePreferences(null)).toBeNull();
    expect(sanitizeDevicePreferences([])).toBeNull();
    expect(sanitizeDevicePreferences({ schemaVersion: 4, dailyExpenses: [] })).toBeNull();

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

  it('sanitizeLedgerData rejects wrong schema versions, strips obsolete fixed keys, and cleans corrupted records', () => {
    expect(sanitizeLedgerData(null)).toBeNull();
    expect(sanitizeLedgerData([])).toBeNull();
    expect(sanitizeLedgerData({ schemaVersion: 3 })).toBeNull();

    const ledgerUpdatedAt = '2026-11-15T10:30:00.000Z';
    const sanitized = sanitizeLedgerData({
      schemaVersion: 4,
      fixedIncomes: [{ id: 'old-fi', name: 'Viejo', amountNio: '100' }],
      expenses: [{ id: 'old-exp', name: 'Viejo', amountNio: '50' }],
      monthlyFixedSnapshots: { '2026-11': { fixedExpensesTotalNio: '50' } },
      variableIncomes: [
        {
          id: 'vi-1',
          detail: ' Venta ',
          amountNio: 'not-a-number',
          category: 'unknown',
          occurredAt: ledgerUpdatedAt,
          createdAt: ledgerUpdatedAt,
          updatedAt: ledgerUpdatedAt,
        },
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
      updatedAt: ledgerUpdatedAt,
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized?.updatedAt).toBe(ledgerUpdatedAt);
    expect(sanitized?.accounts).toHaveLength(1);
    expect(sanitized?.accounts[0]?.id).toBe(DEFAULT_ACCOUNT_ID);
    expect(sanitized?.transfers).toEqual([]);
    expect('fixedIncomes' in sanitized!).toBe(false);
    expect('expenses' in sanitized!).toBe(false);
    expect('monthlyFixedSnapshots' in sanitized!).toBe(false);
    expect(sanitized?.variableIncomes[0]?.accountId).toBe(DEFAULT_ACCOUNT_ID);
    expect(sanitized?.variableIncomes[0]?.detail).toBe('Venta');
    expect(sanitized?.variableIncomes[0]?.amountNio).toBe('0.0000');
    expect(sanitized?.variableIncomes[0]?.category).toBe(IncomeCategory.OTROS);
    expect(sanitized?.dailyExpenses).toHaveLength(2);
    expect(sanitized?.dailyExpenses[0]?.detail).toBe('Invalido');
    expect(sanitized?.dailyExpenses[0]?.category).toBe(ExpenseCategory.OTROS);
    expect(sanitized?.dailyExpenses[1]?.detail).toBe('Almuerzo');
    expect(sanitized?.dailyExpenses[1]?.accountAmount).toBe('220.0000');
  });

  it('migrates legacy original* metadata into native fields on read and strips dead original* fields from sanitized output', () => {
    const validIso = '2026-11-12T09:00:00.000Z';
    const sanitized = sanitizeLedgerData({
      schemaVersion: 4,
      variableIncomes: [
        {
          id: 'vi-xss',
          detail: '<img src=x onerror=alert(1)>',
          amountNio: '100',
          category: IncomeCategory.SALARIO,
          originalCurrency: CurrencyCode.NIO,
          originalAmount: '100',
          recordedExchangeRate: '36.6243',
          occurredAt: validIso,
          createdAt: validIso,
          updatedAt: validIso,
        },
      ],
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
      updatedAt: validIso,
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized?.variableIncomes[0]?.detail).toBe('<img src=x onerror=alert(1)>');
    expect('originalCurrency' in sanitized!.variableIncomes[0]!).toBe(false);
    expect('originalAmount' in sanitized!.variableIncomes[0]!).toBe(false);
    expect('recordedExchangeRate' in sanitized!.variableIncomes[0]!).toBe(false);
    expect(sanitized?.goals).toHaveLength(1);

    const goal = sanitized!.goals[0]!;
    expect(goal.id).toBe('goal-restored-0');
    expect(goal.name).toBe('Fondo Emergencia');
    // Legacy originalCurrency + originalTarget rescued into native fields
    expect(goal.currency).toBe(CurrencyCode.USD);
    expect(goal.targetNative).toBe('500.0000');
    expect(goal.monthlyNative).toBe('0.0000');
    // Dead legacy fields are stripped from sanitized output
    expect('originalCurrency' in goal).toBe(false);
    expect('originalTarget' in goal).toBe(false);
    expect('originalMonthly' in goal).toBe(false);
    expect('recordedExchangeRate' in goal).toBe(false);
    expect(Number.isNaN(new Date(goal.createdAt).getTime())).toBe(false);
    expect(goal.contributions).toHaveLength(2);
    expect(goal.contributions[0]?.id).toBe('contrib-0-0');
    expect(goal.contributions[0]?.amountNio).toBe('0.0000');
    expect(goal.contributions[0]?.note).toBeUndefined();
    expect(Number.isNaN(new Date(goal.contributions[0]!.createdAt).getTime())).toBe(false);
    expect(goal.contributions[1]?.amountNio).toBe('100.2500');
    expect(goal.contributions[1]?.goalAmountNative).toBe('2.7400');
    expect(goal.contributions[1]?.note).toBe('Aporte extra');
    expect('originalCurrency' in goal.contributions[1]!).toBe(false);
    expect('originalAmount' in goal.contributions[1]!).toBe(false);
    expect('recordedExchangeRate' in goal.contributions[1]!).toBe(false);
  });

  it('sanitizeV4Backup extracts ledger and currency settings cleanly without theme leakage', () => {
    const ledgerUpdatedAt = '2026-11-20T08:00:00.000Z';
    const bundle = sanitizeV4Backup({
      schemaVersion: 4,
      variableIncomes: [],
      dailyExpenses: [],
      goals: [],
      updatedAt: ledgerUpdatedAt,
      theme: ThemeMode.DARK,
      displayCurrency: CurrencyCode.USD,
      exchangeRateNioPerUsd: '36.6243',
    });

    expect(bundle).not.toBeNull();
    expect(bundle?.settings.displayCurrency).toBe(CurrencyCode.USD);
    expect(bundle?.settings.exchangeRateNioPerUsd).toBe('36.6243');
    expect(bundle?.ledger.updatedAt).toBe(ledgerUpdatedAt);
    expect('theme' in bundle!.settings).toBe(false);
    expect('theme' in bundle!.ledger).toBe(false);
  });

  it('migrateV2OrV3ToV4 rejects non-v2/v3 payloads and migrates legacy v2/v3 data cleanly', () => {
    expect(migrateV2OrV3ToV4(null)).toBeNull();
    expect(migrateV2OrV3ToV4({ schemaVersion: 4 })).toBeNull();

    const v3 = migrateV2OrV3ToV4({
      schemaVersion: 3,
      displayCurrency: CurrencyCode.USD,
      exchangeRateNioPerUsd: '36.6243',
      incomeNio: '15000',
      expenses: [{ id: 'e1', name: 'Internet', amountNio: '1000', createdAt: '2026-10-01T10:00:00.000Z' }],
      dailyExpenses: [
        {
          id: 'd1',
          detail: 'Café',
          amountNio: '120',
          category: ExpenseCategory.ALIMENTACION,
          occurredAt: '2026-10-05T10:00:00.000Z',
        },
      ],
      goals: [],
      updatedAt: '2026-10-05T10:00:00.000Z',
    });

    expect(v3?.ledger.schemaVersion).toBe(4);
    expect(v3?.settings.displayCurrency).toBe(CurrencyCode.USD);
    expect(v3?.ledger.variableIncomes[0]?.amountNio).toBe('15000.0000');
    expect(v3?.ledger.dailyExpenses).toHaveLength(2);
    expect(v3?.ledger.dailyExpenses[0]?.detail).toBe('Internet');
    expect(v3?.ledger.dailyExpenses[1]?.detail).toBe('Café');
  });

  it('reconciles goal savedNio against contributions/target, uses preferredFallbackRate, filters zero-dest transfers, and auto-unarchives non-zero accounts', () => {
    const validIso = '2026-11-12T09:00:00.000Z';
    const sanitized = sanitizeLedgerData(
      {
        schemaVersion: 4,
        accounts: [
          {
            id: 'acc-usd',
            name: 'Banco $',
            type: 'BANK',
            currency: CurrencyCode.USD,
            initialBalanceNative: '50',
            isArchived: true,
            createdAt: validIso,
            updatedAt: validIso,
          },
        ],
        transfers: [
          {
            id: 'trf-zero-dest',
            fromAccountId: 'acc-usd',
            toAccountId: 'acc-usd-2',
            fromAmountNative: '1',
            toAmountNative: '0',
            occurredAt: validIso,
          },
        ],
        variableIncomes: [
          {
            id: 'vi-legacy-usd',
            accountId: 'acc-usd',
            detail: 'Pago USD sin accountAmount',
            amountNio: '400.0000',
            category: IncomeCategory.FREELANCE,
            occurredAt: validIso,
          },
        ],
        dailyExpenses: [],
        goals: [
          {
            id: 'g-reconcile',
            name: 'Meta',
            targetNio: '1000',
            monthlyNio: '200',
            savedNio: '50', // Corrupted: lower than sum of contributions (400)
            contributions: [
              { id: 'c1', accountId: 'acc-usd', accountAmount: '10', amountNio: '400', createdAt: validIso },
            ],
            createdAt: validIso,
            updatedAt: validIso,
          },
        ],
        updatedAt: validIso,
      },
      '40',
    );

    expect(sanitized).not.toBeNull();
    // Preferred fallback rate (40) is applied instead of hardcoded 36.6243 => 400 / 40 = 10.0000 USD
    expect(sanitized?.variableIncomes[0]?.accountAmount).toBe('10.0000');
    // Archived account with non-zero balance is automatically unarchived so funds are never hidden
    expect(sanitized?.accounts[0]?.isArchived).toBe(false);
    // Goal savedNio reconciles up to sum(contributions) = 400.0000
    expect(sanitized?.goals[0]?.savedNio).toBe('400.0000');
    expect(sanitized?.goals[0]?.initialSavedNative).toBe('0.0000');
    // Zero-destination transfers are filtered out
    expect(sanitized?.transfers).toHaveLength(0);
  });
});
