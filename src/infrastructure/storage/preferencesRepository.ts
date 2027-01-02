import { Preferences } from '@capacitor/preferences';
import { createDefaultDevicePreferences, type DevicePreferences } from '../../domain/ledger/entities';
import { toIsoTimestamp } from '../../domain/shared/dateUtils';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD } from '../../domain/shared/types';
import { sanitizeDevicePreferences } from './sanitizerPrimitives';
import {
  LEGACY_UNIFIED_STORAGE_KEY_V4,
  SerialWriteQueue,
  type StorageSaveResult,
} from './storageTypes';

export const PREFERENCES_STORAGE_KEY = 'finanzameta_preferences_v1';
export const BCN_RATE_MIGRATED_KEY = 'finanzameta_bcn_rate_migrated_v1';
const LEGACY_DEFAULT_EXCHANGE_RATE = '36.62';

export class PreferencesRepository {
  private readonly writeQueue = new SerialWriteQueue();

  private async migrateLegacyDefaultRateOnce(prefs: DevicePreferences): Promise<DevicePreferences> {
    try {
      const { value: migratedFlag } = await Preferences.get({ key: BCN_RATE_MIGRATED_KEY });
      if (migratedFlag === '1') {
        return prefs;
      }

      await Preferences.set({ key: BCN_RATE_MIGRATED_KEY, value: '1' });
      if (prefs.exchangeRateNioPerUsd === LEGACY_DEFAULT_EXCHANGE_RATE) {
        const upgraded: DevicePreferences = {
          ...prefs,
          exchangeRateNioPerUsd: DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
          updatedAt: toIsoTimestamp(),
        };
        await this.save(upgraded);
        return upgraded;
      }
    } catch {
      // If flag read/write fails, return preferences intact
    }
    return prefs;
  }

  private async markBcnRateMigrated(): Promise<void> {
    try {
      await Preferences.set({ key: BCN_RATE_MIGRATED_KEY, value: '1' });
    } catch {
      // Ignore flag persistence errors in restricted environments
    }
  }

  async load(): Promise<DevicePreferences> {
    try {
      const { value: raw } = await Preferences.get({ key: PREFERENCES_STORAGE_KEY });
      if (raw) {
        const sanitized = sanitizeDevicePreferences(JSON.parse(raw));
        if (sanitized) {
          return this.migrateLegacyDefaultRateOnce(sanitized);
        }
      }
    } catch {
      // Fall through to one-time transition read from legacy unified key
    }

    try {
      const { value: legacyRaw } = await Preferences.get({ key: LEGACY_UNIFIED_STORAGE_KEY_V4 });
      if (legacyRaw) {
        const sanitized = sanitizeDevicePreferences(JSON.parse(legacyRaw));
        if (sanitized) {
          const upgraded = await this.migrateLegacyDefaultRateOnce(sanitized);
          if (upgraded === sanitized) {
            await this.save(upgraded);
          }
          return upgraded;
        }
      }
    } catch {
      // Fall through to default preferences
    }

    const defaults = createDefaultDevicePreferences();
    await this.save(defaults);
    await this.markBcnRateMigrated();
    return defaults;
  }

  save(prefs: DevicePreferences): Promise<StorageSaveResult> {
    const serialized = JSON.stringify(prefs);
    return this.writeQueue.enqueue(async () => {
      await Preferences.set({
        key: PREFERENCES_STORAGE_KEY,
        value: serialized,
      });
    });
  }
}
