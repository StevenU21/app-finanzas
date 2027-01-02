import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultLedgerData } from '../../domain/ledger/entities';
import { MoneyService } from '../../domain/money/money';
import { tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import { CurrencyCode, ExpenseCategory, ThemeMode } from '../../domain/shared/enums';
import type { IsoTimestampString } from '../../domain/shared/types';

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
        throw new Error('Disk full');
      }
      store.set(key, value);
    }),
  },
}));

import {
  CORRUPT_LEDGER_QUARANTINE_KEY,
  LEDGER_SIZE_WARNING_BYTES,
  LEDGER_STORAGE_KEY,
  LedgerRepository,
} from './ledgerRepository';
import { LEGACY_UNIFIED_STORAGE_KEY_V4 } from './storageTypes';

describe('LedgerRepository', () => {
  beforeEach(() => {
    store.clear();
    failNextSet = false;
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('creates and persists an empty v4 ledger on clean install', async () => {
    const repo = new LedgerRepository();
    const loaded = await repo.load();

    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.accounts).toHaveLength(1);
    expect(loaded.transfers).toEqual([]);
    expect(loaded.variableIncomes).toEqual([]);
    expect(loaded.dailyExpenses).toEqual([]);
    expect(loaded.goals).toEqual([]);
    expect(store.get(LEDGER_STORAGE_KEY)).toBeDefined();
  });

  it('upgrades transparently from unified v4 storage while stripping preference keys', async () => {
    const unified = {
      ...createDefaultLedgerData(iso('2026-10-01T12:00:00.000Z')),
      displayCurrency: CurrencyCode.USD,
      theme: ThemeMode.DARK,
      exchangeRateNioPerUsd: '37.5',
      dailyExpenses: [
        {
          id: 'dexp-1',
          accountId: 'acc-cash-default',
          accountAmount: '8000.0000',
          detail: 'Renta',
          amountNio: '8000.0000',
          category: ExpenseCategory.VIVIENDA,
          occurredAt: '2026-10-01T12:00:00.000Z',
          createdAt: '2026-10-01T12:00:00.000Z',
          updatedAt: '2026-10-01T12:00:00.000Z',
        },
      ],
    };
    store.set(LEGACY_UNIFIED_STORAGE_KEY_V4, JSON.stringify(unified));

    const repo = new LedgerRepository();
    const loaded = await repo.load();
    expect(loaded.dailyExpenses).toHaveLength(1);
    expect(loaded.dailyExpenses[0]?.detail).toBe('Renta');

    const persistedRaw = store.get(LEDGER_STORAGE_KEY);
    expect(persistedRaw).toBeDefined();
    const persisted = JSON.parse(persistedRaw!) as Record<string, unknown>;
    expect('theme' in persisted).toBe(false);
    expect('displayCurrency' in persisted).toBe(false);
    expect('exchangeRateNioPerUsd' in persisted).toBe(false);
  });

  it('ignores obsolete v1/v2/v3 storage keys during startup (YAGNI)', async () => {
    store.set(
      'finanzameta_mobile_v3',
      JSON.stringify({ schemaVersion: 3, incomeNio: '10000', expenses: [], dailyExpenses: [], goals: [] }),
    );
    store.set(
      'finanzameta_mobile_v2',
      JSON.stringify({ schemaVersion: 2, incomeNio: '5000', expenses: [], goals: [] }),
    );

    const repo = new LedgerRepository();
    const loaded = await repo.load();
    expect(loaded.variableIncomes).toEqual([]);
    expect(loaded.dailyExpenses).toEqual([]);
  });

  it('reports write failures explicitly and keeps the save queue usable afterwards', async () => {
    const repo = new LedgerRepository();
    const ledger = createDefaultLedgerData(iso('2026-11-10T12:00:00.000Z'));

    failNextSet = true;
    const failed = await repo.save(ledger);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error).toContain('Disk full');
    }

    const recovered = await repo.save(ledger);
    expect(recovered.ok).toBe(true);
    expect(store.get(LEDGER_STORAGE_KEY)).toBeDefined();
  });

  it('quarantines corrupt JSON instead of silently overwriting primary storage', async () => {
    const corruptBlob = '{"schemaVersion":4, "broken": [';
    store.set(LEDGER_STORAGE_KEY, corruptBlob);

    const repo = new LedgerRepository();
    const loaded = await repo.load();

    expect(repo.wasRecoveredFromCorruption()).toBe(true);
    expect(store.get(CORRUPT_LEDGER_QUARANTINE_KEY)).toBe(corruptBlob);
    expect(loaded.schemaVersion).toBe(4);
  });

  it('leaves primary corrupt blob untouched if quarantine write fails', async () => {
    const corruptBlob = '{"schemaVersion":4, "broken": true';
    store.set(LEDGER_STORAGE_KEY, corruptBlob);
    failNextSet = true;

    const repo = new LedgerRepository();
    const loaded = await repo.load();

    expect(repo.wasRecoveredFromCorruption()).toBe(true);
    expect(store.get(LEDGER_STORAGE_KEY)).toBe(corruptBlob);
    expect(loaded.schemaVersion).toBe(4);
  });

  it('flags approaching storage limit when serialized ledger exceeds warning threshold', async () => {
    const repo = new LedgerRepository();
    const hugeNote = 'x'.repeat(LEDGER_SIZE_WARNING_BYTES + 1024);
    const ledger = {
      ...createDefaultLedgerData(iso('2026-11-10T12:00:00.000Z')),
      dailyExpenses: [
        {
          id: 'd-big',
          accountId: 'acc-cash-default',
          accountAmount: MoneyService.toNonNegativeNativeString('10'),
          detail: hugeNote,
          amountNio: MoneyService.toNonNegativeNioString('10'),
          category: ExpenseCategory.OTROS,
          occurredAt: iso('2026-11-10T12:00:00.000Z'),
          createdAt: iso('2026-11-10T12:00:00.000Z'),
          updatedAt: iso('2026-11-10T12:00:00.000Z'),
        },
      ],
    };

    await repo.save(ledger);
    expect(repo.isApproachingStorageLimit()).toBe(true);
  });
});
