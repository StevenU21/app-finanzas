import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import type { IsoTimestampString } from '../../domain/shared/types';
import { generatePinSalt, hashPin, isValidPin, verifyPin } from '../security/pinCrypto';

const store = new Map<string, string>();

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: store.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      store.set(key, value);
    }),
  },
}));

import { APP_LOCK_STORAGE_KEY, AppLockRepository } from './appLockRepository';

function iso(raw: string): IsoTimestampString {
  const parsed = tryParseIsoTimestamp(raw);
  if (!parsed) throw new Error(`Invalid test IsoTimestampString: ${raw}`);
  return parsed;
}

describe('pinCrypto', () => {
  it('validates exactly 4 numeric digits', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('0000')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
    expect(isValidPin('')).toBe(false);
  });

  it('generates unique salts, hashes deterministically with salt, and verifies correctly', async () => {
    const saltA = generatePinSalt();
    const saltB = generatePinSalt();
    expect(saltA.length).toBeGreaterThanOrEqual(32);
    expect(saltA).not.toBe(saltB);

    const hashA = await hashPin('4829', saltA);
    const hashB = await hashPin('4829', saltB);
    expect(hashA).toHaveLength(64);
    expect(hashA).not.toBe(hashB);

    expect(await verifyPin('4829', saltA, hashA)).toBe(true);
    expect(await verifyPin('4820', saltA, hashA)).toBe(false);
    expect(await verifyPin('4829', saltB, hashA)).toBe(false);
    expect(await verifyPin('abcd', saltA, hashA)).toBe(false);
  });
});

describe('AppLockRepository', () => {
  beforeEach(() => {
    store.clear();
  });

  it('returns disabled defaults on clean install and round-trips valid config', async () => {
    const repo = new AppLockRepository();
    const initial = await repo.load();
    expect(initial.enabled).toBe(false);
    expect(initial.biometricsEnabled).toBe(false);

    const pinSalt = generatePinSalt();
    const pinHash = await hashPin('1357', pinSalt);
    const saved = await repo.save({
      enabled: true,
      biometricsEnabled: true,
      pinHash,
      pinSalt,
      updatedAt: iso('2027-01-01T12:00:00.000Z'),
    });
    expect(saved.ok).toBe(true);

    const loaded = await repo.load();
    expect(loaded.enabled).toBe(true);
    expect(loaded.biometricsEnabled).toBe(true);
    expect(await verifyPin('1357', loaded.pinSalt, loaded.pinHash)).toBe(true);
  });

  it('fails safe by disabling lock if stored JSON is corrupt or missing credentials', async () => {
    const repo = new AppLockRepository();

    store.set(APP_LOCK_STORAGE_KEY, '{corrupt json');
    expect((await repo.load()).enabled).toBe(false);

    store.set(
      APP_LOCK_STORAGE_KEY,
      JSON.stringify({
        enabled: true,
        biometricsEnabled: true,
        pinHash: '',
        pinSalt: '',
        updatedAt: '2027-01-01T12:00:00.000Z',
      }),
    );
    const recovered = await repo.load();
    expect(recovered.enabled).toBe(false);
    expect(recovered.biometricsEnabled).toBe(false);
  });
});
