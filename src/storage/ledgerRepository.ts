import { Preferences } from '@capacitor/preferences';
import { createDefaultLedgerData, type LedgerData } from '../domain/dtos';
import { sanitizeLedgerData } from './stateSanitizer';
import {
  LEGACY_UNIFIED_STORAGE_KEY_V4,
  SerialWriteQueue,
  type StorageSaveResult,
} from './storageTypes';

export const LEDGER_STORAGE_KEY = 'finanzameta_ledger_v4';

export class LedgerRepository {
  private readonly writeQueue = new SerialWriteQueue();

  async load(): Promise<LedgerData> {
    try {
      const { value: raw } = await Preferences.get({ key: LEDGER_STORAGE_KEY });
      if (raw) {
        const sanitized = sanitizeLedgerData(JSON.parse(raw));
        if (sanitized) {
          return sanitized;
        }
      }
    } catch {
      // Fall through to one-time transition read from legacy unified key
    }

    try {
      const { value: legacyRaw } = await Preferences.get({ key: LEGACY_UNIFIED_STORAGE_KEY_V4 });
      if (legacyRaw) {
        const sanitized = sanitizeLedgerData(JSON.parse(legacyRaw));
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
    return this.writeQueue.enqueue(async () => {
      await Preferences.set({
        key: LEDGER_STORAGE_KEY,
        value: serialized,
      });
    });
  }
}
