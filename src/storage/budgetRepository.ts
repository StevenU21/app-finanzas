import { createDefaultBudgetState, type BudgetState } from '../domain/dtos';
import { migrateLegacyV1ToV4, migrateV2OrV3ToV4, sanitizeV4State } from './stateSanitizer';

const STORAGE_KEY_V4 = 'finanzameta_mobile_v4';
const STORAGE_KEY_V3 = 'finanzameta_mobile_v3';
const STORAGE_KEY_V2 = 'finanzameta_mobile_v2';
const LEGACY_STORAGE_KEY_V1 = 'finanzameta_mobile_v1';

export class BudgetRepository {
  private saveQueue: Promise<void> = Promise.resolve();

  async load(): Promise<BudgetState> {
    if (typeof localStorage !== 'undefined') {
      try {
        const v4Raw = localStorage.getItem(STORAGE_KEY_V4);
        if (v4Raw) {
          const sanitized = sanitizeV4State(JSON.parse(v4Raw));
          if (sanitized) {
            return sanitized;
          }
        }
      } catch {
        // Fall through to v3/v2 migration
      }

      for (const legacyKey of [STORAGE_KEY_V3, STORAGE_KEY_V2]) {
        try {
          const raw = localStorage.getItem(legacyKey);
          if (raw) {
            const migrated = migrateV2OrV3ToV4(JSON.parse(raw));
            if (migrated) {
              await this.save(migrated);
              return migrated;
            }
          }
        } catch {
          // Continue migration chain
        }
      }

      try {
        const legacy = localStorage.getItem(LEGACY_STORAGE_KEY_V1);
        if (legacy) {
          const migratedV1 = migrateLegacyV1ToV4(legacy);
          if (migratedV1) {
            await this.save(migratedV1);
            return migratedV1;
          }
        }
      } catch {
        // Ignore localStorage failures in restricted environments
      }
    }

    const fallback = createDefaultBudgetState();
    await this.save(fallback);
    return fallback;
  }

  save(state: BudgetState): Promise<void> {
    const serialized = JSON.stringify(state);
    this.saveQueue = this.saveQueue
      .then(async () => {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY_V4, serialized);
        }
      })
      .catch(() => {
        // Keep queue alive even if a single write fails
      });
    return this.saveQueue;
  }
}
