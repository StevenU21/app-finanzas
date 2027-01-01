import { Preferences } from '@capacitor/preferences';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  createDefaultBudgetState,
  type BudgetState,
} from '../domain/dtos';
import { migrateLegacyV1ToV4, migrateV2OrV3ToV4, sanitizeV4State } from './stateSanitizer';

const STORAGE_KEY_V4 = 'finanzameta_mobile_v4';
const STORAGE_KEY_V3 = 'finanzameta_mobile_v3';
const STORAGE_KEY_V2 = 'finanzameta_mobile_v2';
const LEGACY_STORAGE_KEY_V1 = 'finanzameta_mobile_v1';
const BCN_RATE_MIGRATED_KEY = 'finanzameta_bcn_rate_migrated_v1';
const LEGACY_DEFAULT_EXCHANGE_RATE = '36.62';

export type StorageSaveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

export class BudgetRepository {
  private saveQueue: Promise<void> = Promise.resolve();

  private async migrateLegacyDefaultRateOnce(state: BudgetState): Promise<BudgetState> {
    try {
      const { value: migratedFlag } = await Preferences.get({ key: BCN_RATE_MIGRATED_KEY });
      if (migratedFlag === '1') {
        return state;
      }

      await Preferences.set({ key: BCN_RATE_MIGRATED_KEY, value: '1' });
      if (state.exchangeRateNioPerUsd === LEGACY_DEFAULT_EXCHANGE_RATE) {
        const upgraded: BudgetState = {
          ...state,
          exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
          updatedAt: new Date().toISOString(),
        };
        await this.save(upgraded);
        return upgraded;
      }
    } catch {
      // If preference flag read/write fails, return state intact
    }
    return state;
  }

  private async markBcnRateMigrated(): Promise<void> {
    try {
      await Preferences.set({ key: BCN_RATE_MIGRATED_KEY, value: '1' });
    } catch {
      // Ignore flag persistence errors in restricted environments
    }
  }

  async load(): Promise<BudgetState> {
    try {
      const { value: v4Raw } = await Preferences.get({ key: STORAGE_KEY_V4 });
      if (v4Raw) {
        const sanitized = sanitizeV4State(JSON.parse(v4Raw));
        if (sanitized) {
          return this.migrateLegacyDefaultRateOnce(sanitized);
        }
      }
    } catch {
      // Fall through to v3 migration
    }

    for (const legacyKey of [STORAGE_KEY_V3, STORAGE_KEY_V2]) {
      try {
        const { value: raw } = await Preferences.get({ key: legacyKey });
        if (raw) {
          const migrated = migrateV2OrV3ToV4(JSON.parse(raw));
          if (migrated) {
            await this.save(migrated);
            return this.migrateLegacyDefaultRateOnce(migrated);
          }
        }
      } catch {
        // Continue migration chain
      }
    }

    try {
      const legacy = typeof localStorage !== 'undefined' ? localStorage.getItem(LEGACY_STORAGE_KEY_V1) : null;
      if (legacy) {
        const migratedV1 = migrateLegacyV1ToV4(legacy);
        if (migratedV1) {
          await this.save(migratedV1);
          await this.markBcnRateMigrated();
          return migratedV1;
        }
      }
    } catch {
      // Ignore localStorage failures in restricted environments
    }

    const fallback = createDefaultBudgetState();
    await this.save(fallback);
    await this.markBcnRateMigrated();
    return fallback;
  }

  save(state: BudgetState): Promise<StorageSaveResult> {
    const serialized = JSON.stringify(state);
    const attempt: Promise<StorageSaveResult> = this.saveQueue.then(async () => {
      try {
        await Preferences.set({
          key: STORAGE_KEY_V4,
          value: serialized,
        });
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error && err.message.trim().length > 0
            ? err.message
            : 'No se pudo escribir en el almacenamiento local.';
        return { ok: false, error: message };
      }
    });
    // Keep internal queue alive even if a single write fails
    this.saveQueue = attempt.then(() => undefined);
    return attempt;
  }
}
