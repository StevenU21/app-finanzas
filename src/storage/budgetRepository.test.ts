import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultBudgetState } from '../domain/dtos';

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

import { BudgetRepository } from './budgetRepository';

describe('BudgetRepository', () => {
  beforeEach(() => {
    store.clear();
    failNextSet = false;
  });

  it('reports write failures explicitly and keeps the save queue usable afterwards', async () => {
    const repo = new BudgetRepository();
    const state = createDefaultBudgetState('2026-11-10T12:00:00.000Z');

    failNextSet = true;
    const failed = await repo.save(state);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error).toContain('Quota exceeded');
    }

    const recovered = await repo.save(state);
    expect(recovered.ok).toBe(true);
    expect(store.get('finanzameta_mobile_v4')).toBeDefined();
  });

  it('migrates legacy default rate 36.62 to BCN 36.6243 only once and respects later manual edits', async () => {
    const legacyState = {
      ...createDefaultBudgetState('2026-10-01T12:00:00.000Z'),
      exchangeRateNioPerUsd: '36.62',
    };
    store.set('finanzameta_mobile_v4', JSON.stringify(legacyState));

    const repo = new BudgetRepository();
    const loadedFirst = await repo.load();
    expect(loadedFirst.exchangeRateNioPerUsd).toBe('36.6243');

    // User manually sets rate back to 36.62 later; migration flag prevents overwriting it again
    await repo.save({ ...loadedFirst, exchangeRateNioPerUsd: '36.62' });
    const loadedSecond = await repo.load();
    expect(loadedSecond.exchangeRateNioPerUsd).toBe('36.62');
  });

  it('does not overwrite a custom exchange rate during the one-time BCN migration', async () => {
    const customState = {
      ...createDefaultBudgetState('2026-10-01T12:00:00.000Z'),
      exchangeRateNioPerUsd: '37.1',
    };
    store.set('finanzameta_mobile_v4', JSON.stringify(customState));

    const repo = new BudgetRepository();
    const loaded = await repo.load();
    expect(loaded.exchangeRateNioPerUsd).toBe('37.1');
    expect(store.get('finanzameta_bcn_rate_migrated_v1')).toBe('1');
  });
});
