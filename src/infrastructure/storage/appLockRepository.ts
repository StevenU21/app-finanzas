import { Preferences } from '@capacitor/preferences';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import type { IsoTimestampString } from '../../domain/shared/types';
import { SerialWriteQueue, type StorageSaveResult } from './storageTypes';

export const APP_LOCK_STORAGE_KEY = 'finanzameta_applock_v1';
export const AUTO_LOCK_GRACE_MS = 30_000;

export interface AppLockConfig {
  readonly enabled: boolean;
  readonly biometricsEnabled: boolean;
  readonly pinHash: string;
  readonly pinSalt: string;
  readonly updatedAt: IsoTimestampString;
}

export function createDefaultAppLockConfig(nowIso: IsoTimestampString = toIsoTimestamp()): AppLockConfig {
  return {
    enabled: false,
    biometricsEnabled: false,
    pinHash: '',
    pinSalt: '',
    updatedAt: nowIso,
  };
}

function isNonEmptyHex(val: unknown): val is string {
  return typeof val === 'string' && val.length >= 16 && /^[0-9a-f]+$/i.test(val);
}

function sanitizeAppLockConfig(raw: unknown): AppLockConfig {
  if (!raw || typeof raw !== 'object') {
    return createDefaultAppLockConfig();
  }
  const obj = raw as Record<string, unknown>;
  const pinHash = isNonEmptyHex(obj.pinHash) ? obj.pinHash : '';
  const pinSalt = isNonEmptyHex(obj.pinSalt) ? obj.pinSalt : '';
  const hasValidCredentials = pinHash.length === 64 && pinSalt.length >= 16;
  const enabled = obj.enabled === true && hasValidCredentials;
  const biometricsEnabled = enabled && obj.biometricsEnabled === true;
  const updatedAt =
    (typeof obj.updatedAt === 'string' ? tryParseIsoTimestamp(obj.updatedAt) : null) ??
    toIsoTimestamp();

  if (!enabled) {
    return {
      enabled: false,
      biometricsEnabled: false,
      pinHash: '',
      pinSalt: '',
      updatedAt,
    };
  }

  return {
    enabled: true,
    biometricsEnabled,
    pinHash,
    pinSalt,
    updatedAt,
  };
}

export class AppLockRepository {
  private readonly writeQueue = new SerialWriteQueue();

  async load(): Promise<AppLockConfig> {
    try {
      const { value: raw } = await Preferences.get({ key: APP_LOCK_STORAGE_KEY });
      if (!raw) {
        return createDefaultAppLockConfig();
      }
      return sanitizeAppLockConfig(JSON.parse(raw));
    } catch {
      // Fail safe: never permanently lock the user out due to corrupted lock metadata
      return createDefaultAppLockConfig();
    }
  }

  save(config: AppLockConfig): Promise<StorageSaveResult> {
    const serialized = JSON.stringify(config);
    return this.writeQueue.enqueue(async () => {
      await Preferences.set({
        key: APP_LOCK_STORAGE_KEY,
        value: serialized,
      });
    });
  }
}
