import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultDevicePreferences, createDefaultLedgerData } from '../../domain/ledger/entities';
import { tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import { CurrencyCode, ThemeMode } from '../../domain/shared/enums';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD, type IsoTimestampString } from '../../domain/shared/types';

function iso(raw: string): IsoTimestampString {
  const parsed = tryParseIsoTimestamp(raw);
  if (!parsed) throw new Error(`Invalid test IsoTimestampString: ${raw}`);
  return parsed;
}

const store = new Map<string, string>();
let failNextSet = false;

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: store.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      if (failNextSet) {
        failNextSet = false;
        throw new Error('Quota exceeded');
      }
      store.set(key, value);
    }),
  },
}));

import {
  BCN_RATE_MIGRATED_KEY,
  PREFERENCES_STORAGE_KEY,
  PreferencesRepository,
} from './preferencesRepository';
import { LEGACY_UNIFIED_STORAGE_KEY_V4 } from './storageTypes';

describe('PreferencesRepository', () => {
  beforeEach(() => {
    store.clear();
    failNextSet = false;
  });

  it('creates and persists default preferences on clean install', async () => {
    const repo = new PreferencesRepository();
    const loaded = await repo.load();

    expect(loaded.displayCurrency).toBe(CurrencyCode.NIO);
    expect(loaded.theme).toBe(ThemeMode.LIGHT);
    expect(loaded.exchangeRateNioPerUsd).toBe(DEFAULT_EXCHANGE_RATE_NIO_PER_USD);
    expect(store.get(PREFERENCES_STORAGE_KEY)).toBeDefined();
    expect(store.get(BCN_RATE_MIGRATED_KEY)).toBe('1');
  });

  it('upgrades transparently from unified v4 storage without copying ledger arrays', async () => {
    const unified = {
      ...createDefaultLedgerData(iso('2026-10-01T12:00:00.000Z')),
      displayCurrency: CurrencyCode.USD,
      theme: ThemeMode.DARK,
      exchangeRateNioPerUsd: '36.62',
      expenses: [
        {
          id: 'exp-1',
          name: 'Internet',
          amountNio: '1200.0000',
          createdAt: '2026-10-01T12:00:00.000Z',
          updatedAt: '2026-10-01T12:00:00.000Z',
        },
      ],
    };
    store.set(LEGACY_UNIFIED_STORAGE_KEY_V4, JSON.stringify(unified));

    const repo = new PreferencesRepository();
    const loaded = await repo.load();

    expect(loaded.displayCurrency).toBe(CurrencyCode.USD);
    expect(loaded.theme).toBe(ThemeMode.DARK);
    expect(loaded.exchangeRateNioPerUsd).toBe(DEFAULT_EXCHANGE_RATE_NIO_PER_USD);

    const persistedRaw = store.get(PREFERENCES_STORAGE_KEY);
    expect(persistedRaw).toBeDefined();
    const persisted = JSON.parse(persistedRaw!) as Record<string, unknown>;
    expect('expenses' in persisted).toBe(false);
    expect('dailyExpenses' in persisted).toBe(false);
    expect('fixedIncomes' in persisted).toBe(false);
    expect('goals' in persisted).toBe(false);
    expect(store.get(BCN_RATE_MIGRATED_KEY)).toBe('1');
  });

  it('migrates legacy default rate 36.62 to BCN 36.6243 only once and respects later manual edits', async () => {
    const legacyPrefs = {
      ...createDefaultDevicePreferences(iso('2026-10-01T12:00:00.000Z')),
      exchangeRateNioPerUsd: '36.62',
    };
    store.set(PREFERENCES_STORAGE_KEY, JSON.stringify(legacyPrefs));

    const repo = new PreferencesRepository();
    const loadedFirst = await repo.load();
    expect(loadedFirst.exchangeRateNioPerUsd).toBe(DEFAULT_EXCHANGE_RATE_NIO_PER_USD);

    await repo.save({ ...loadedFirst, exchangeRateNioPerUsd: '36.62' });
    const loadedSecond = await repo.load();
    expect(loadedSecond.exchangeRateNioPerUsd).toBe('36.62');
  });

  it('does not overwrite a custom exchange rate during the one-time BCN migration', async () => {
    const customPrefs = {
      ...createDefaultDevicePreferences(iso('2026-10-01T12:00:00.000Z')),
      exchangeRateNioPerUsd: '37.1',
    };
    store.set(PREFERENCES_STORAGE_KEY, JSON.stringify(customPrefs));

    const repo = new PreferencesRepository();
    const loaded = await repo.load();
    expect(loaded.exchangeRateNioPerUsd).toBe('37.1');
    expect(store.get(BCN_RATE_MIGRATED_KEY)).toBe('1');
  });

  it('reports write failures explicitly and keeps the save queue usable afterwards', async () => {
    const repo = new PreferencesRepository();
    const prefs = createDefaultDevicePreferences(iso('2026-11-10T12:00:00.000Z'));

    failNextSet = true;
    const failed = await repo.save(prefs);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error).toContain('Quota exceeded');
    }

    const recovered = await repo.save(prefs);
    expect(recovered.ok).toBe(true);
    expect(store.get(PREFERENCES_STORAGE_KEY)).toBeDefined();
  });
});
