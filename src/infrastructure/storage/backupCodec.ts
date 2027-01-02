import type { BackupBundle, BackupSettings, LedgerData } from '../../domain/ledger/entities';
import { pad2, toIsoTimestamp, tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import type { CurrencyCode } from '../../domain/shared/enums';
import type { IsoTimestampString } from '../../domain/shared/types';
import { migrateV2OrV3ToV4 } from './legacyMigrations';
import { isRecord } from './sanitizerPrimitives';
import { sanitizeV4Backup } from './stateSanitizer';

export interface FinanzaMetaBackupEnvelope {
  readonly app: 'FinanzaMeta';
  readonly backupVersion: 2;
  readonly exportedAt: IsoTimestampString;
  readonly ledger: LedgerData;
  readonly settings: BackupSettings;
}

export interface StateSummaryCounts {
  readonly accounts: number;
  readonly transfers: number;
  readonly incomes: number;
  readonly expenses: number;
  readonly goals: number;
  readonly totalContributions: number;
}

export interface BackupPreview {
  readonly exportedAt: string | null;
  readonly displayCurrency: CurrencyCode;
  readonly exchangeRateNioPerUsd: string;
  readonly counts: StateSummaryCounts;
}

export type BackupParseResult =
  | {
      readonly ok: true;
      readonly bundle: BackupBundle;
      readonly preview: BackupPreview;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

/**
 * JSON Backup serializer & parser living in Infrastructure (fixes Domain -> Storage inversion).
 */
export const BackupCodec = {
  createBackupEnvelope(
    ledger: LedgerData,
    settings: BackupSettings,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): FinanzaMetaBackupEnvelope {
    return {
      app: 'FinanzaMeta',
      backupVersion: 2,
      exportedAt: nowIso,
      ledger,
      settings: {
        displayCurrency: settings.displayCurrency,
        exchangeRateNioPerUsd: settings.exchangeRateNioPerUsd,
      },
    };
  },

  serializeBackup(
    ledger: LedgerData,
    settings: BackupSettings,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): string {
    return JSON.stringify(this.createBackupEnvelope(ledger, settings, nowIso), null, 2);
  },

  buildBackupFilename(now: Date = new Date()): string {
    const yyyy = now.getFullYear();
    const mm = pad2(now.getMonth() + 1);
    const dd = pad2(now.getDate());
    return `finanzameta-respaldo-${yyyy}-${mm}-${dd}.json`;
  },

  buildStateSummaryCounts(ledger: LedgerData): StateSummaryCounts {
    const totalContributions = ledger.goals.reduce((sum, goal) => sum + goal.contributions.length, 0);
    return {
      accounts: ledger.accounts.length,
      transfers: ledger.transfers.length,
      incomes: ledger.variableIncomes.length,
      expenses: ledger.dailyExpenses.length,
      goals: ledger.goals.length,
      totalContributions,
    };
  },

  parseAndValidateBackup(rawJson: string): BackupParseResult {
    const trimmed = rawJson.trim();
    if (trimmed.length === 0) {
      return { ok: false, error: 'El respaldo está vacío.' };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: 'El contenido no es un archivo JSON válido.' };
    }

    if (!isRecord(parsed)) {
      return { ok: false, error: 'Formato de respaldo no reconocido.' };
    }

    let exportedAt: string | null = null;
    let candidate: unknown = null;

    if (parsed.app === 'FinanzaMeta' && 'ledger' in parsed) {
      exportedAt = tryParseIsoTimestamp(parsed.exportedAt);
      candidate = { ledger: parsed.ledger, settings: parsed.settings };
    } else if (parsed.app === 'FinanzaMeta' && 'data' in parsed) {
      exportedAt = tryParseIsoTimestamp(parsed.exportedAt);
      candidate = parsed.data;
    } else if (
      parsed.schemaVersion === 4 ||
      parsed.schemaVersion === 3 ||
      parsed.schemaVersion === 2
    ) {
      candidate = parsed;
    } else {
      return {
        ok: false,
        error: 'Este archivo JSON no pertenece a un respaldo válido de FinanzaMeta.',
      };
    }

    const bundle = sanitizeV4Backup(candidate) ?? migrateV2OrV3ToV4(candidate);
    if (!bundle) {
      return {
        ok: false,
        error: 'Los datos del respaldo están dañados o son incompatibles.',
      };
    }

    return {
      ok: true,
      bundle,
      preview: {
        exportedAt,
        displayCurrency: bundle.settings.displayCurrency,
        exchangeRateNioPerUsd: bundle.settings.exchangeRateNioPerUsd,
        counts: this.buildStateSummaryCounts(bundle.ledger),
      },
    };
  },
};
