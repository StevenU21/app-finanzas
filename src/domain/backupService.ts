import { migrateV2OrV3ToV4 } from '../storage/legacyMigrations';
import { sanitizeV4Backup } from '../storage/stateSanitizer';
import { pad2, toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import type { BackupBundle, BackupSettings, IsoTimestampString, LedgerData } from './dtos';
import type { CurrencyCode } from './enums';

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

export const BackupService = {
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

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Formato de respaldo no reconocido.' };
    }

    const record = parsed as Record<string, unknown>;
    let exportedAt: string | null = null;
    let candidate: unknown = null;

    if (record.app === 'FinanzaMeta' && 'ledger' in record) {
      exportedAt = tryParseIsoTimestamp(record.exportedAt);
      candidate = { ledger: record.ledger, settings: record.settings };
    } else if (record.app === 'FinanzaMeta' && 'data' in record) {
      exportedAt = tryParseIsoTimestamp(record.exportedAt);
      candidate = record.data;
    } else if (
      record.schemaVersion === 4 ||
      record.schemaVersion === 3 ||
      record.schemaVersion === 2
    ) {
      candidate = record;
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
