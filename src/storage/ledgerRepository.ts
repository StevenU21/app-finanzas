import { Preferences } from '@capacitor/preferences';
import { createDefaultLedgerData, type LedgerData } from '../domain/dtos';
import { sanitizeLedgerData } from './stateSanitizer';
import {
  LEGACY_UNIFIED_STORAGE_KEY_V4,
  SerialWriteQueue,
  type StorageSaveResult,
} from './storageTypes';

export const LEDGER_STORAGE_KEY = 'finanzameta_ledger_v4';
export const CORRUPT_LEDGER_QUARANTINE_KEY = 'finanzameta_ledger_corrupt_backup_v4';
export const LEDGER_SIZE_WARNING_BYTES = 512 * 1024;

export class LedgerRepository {
  private readonly writeQueue = new SerialWriteQueue();
  private recoveredFromCorruption = false;
  private lastSerializedBytes = 0;

  wasRecoveredFromCorruption(): boolean {
    return this.recoveredFromCorruption;
  }

  isApproachingStorageLimit(): boolean {
    return this.lastSerializedBytes >= LEDGER_SIZE_WARNING_BYTES;
  }

  private async quarantineCorruptPayload(raw: string): Promise<boolean> {
    try {
      await Preferences.set({
        key: CORRUPT_LEDGER_QUARANTINE_KEY,
        value: raw,
      });
      return true;
    } catch {
      return false;
    }
  }

  async load(preferredFallbackRate?: string): Promise<LedgerData> {
    this.recoveredFromCorruption = false;

    let primaryRaw: string | null = null;
    try {
      const { value } = await Preferences.get({ key: LEDGER_STORAGE_KEY });
      primaryRaw = value;
    } catch {
      // Storage read failed transiently; do not overwrite existing data on disk
      return createDefaultLedgerData();
    }

    if (primaryRaw !== null && primaryRaw.trim().length > 0) {
      try {
        const sanitized = sanitizeLedgerData(JSON.parse(primaryRaw), preferredFallbackRate);
        if (sanitized) {
          this.lastSerializedBytes = primaryRaw.length;
          return sanitized;
        }
      } catch {
        // Corrupt JSON payload — fall through to quarantine below
      }

      // Preserve corrupt payload before falling back; NEVER silently destroy user data
      const quarantined = await this.quarantineCorruptPayload(primaryRaw);
      this.recoveredFromCorruption = true;
      if (!quarantined) {
        // Quarantine write failed; leave primary key untouched on disk and return safe empty state in memory
        return createDefaultLedgerData();
      }
    }

    try {
      const { value: legacyRaw } = await Preferences.get({ key: LEGACY_UNIFIED_STORAGE_KEY_V4 });
      if (legacyRaw) {
        const sanitized = sanitizeLedgerData(JSON.parse(legacyRaw), preferredFallbackRate);
        if (sanitized) {
          await this.save(sanitized);
          return sanitized;
        }
      }
    } catch {
      // Fall through to default empty ledger
    }

    const defaults = createDefaultLedgerData();
    await this.save(defaults);
    return defaults;
  }

  save(ledger: LedgerData): Promise<StorageSaveResult> {
    const serialized = JSON.stringify(ledger);
    this.lastSerializedBytes = serialized.length;
    return this.writeQueue.enqueue(async () => {
      await Preferences.set({
        key: LEDGER_STORAGE_KEY,
        value: serialized,
      });
    });
  }
}
