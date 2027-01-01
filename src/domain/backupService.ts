import { migrateV2OrV3ToV4 } from '../storage/legacyMigrations';
import { sanitizeV4State } from '../storage/stateSanitizer';
import { pad2 } from './dateUtils';
import type { BudgetState } from './dtos';
import { CurrencyCode, type ThemeMode } from './enums';

export interface FinanzaMetaBackupEnvelope {
  readonly app: 'FinanzaMeta';
  readonly backupVersion: 1;
  readonly exportedAt: string;
  readonly data: BudgetState;
}

export interface StateSummaryCounts {
  readonly fixedIncomes: number;
  readonly variableIncomes: number;
  readonly fixedExpenses: number;
  readonly dailyExpenses: number;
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
      readonly state: BudgetState;
      readonly preview: BackupPreview;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export const BackupService = {
  createBackupEnvelope(
    state: BudgetState,
    nowIso: string = new Date().toISOString(),
  ): FinanzaMetaBackupEnvelope {
    return {
      app: 'FinanzaMeta',
      backupVersion: 1,
      exportedAt: nowIso,
      data: state,
    };
  },

  serializeBackup(state: BudgetState, nowIso: string = new Date().toISOString()): string {
    return JSON.stringify(this.createBackupEnvelope(state, nowIso), null, 2);
  },

  buildBackupFilename(now: Date = new Date()): string {
    const yyyy = now.getFullYear();
    const mm = pad2(now.getMonth() + 1);
    const dd = pad2(now.getDate());
    return `finanzameta-respaldo-${yyyy}-${mm}-${dd}.json`;
  },

  buildStateSummaryCounts(state: BudgetState): StateSummaryCounts {
    const totalContributions = state.goals.reduce((sum, goal) => sum + goal.contributions.length, 0);
    return {
      fixedIncomes: state.fixedIncomes.length,
      variableIncomes: state.variableIncomes.length,
      fixedExpenses: state.expenses.length,
      dailyExpenses: state.dailyExpenses.length,
      goals: state.goals.length,
      totalContributions,
    };
  },

  applyLocalDeviceTheme(imported: BudgetState, localTheme: ThemeMode): BudgetState {
    return {
      ...imported,
      theme: localTheme,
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
    let candidateState: unknown = null;

    if (record.app === 'FinanzaMeta' && 'data' in record) {
      exportedAt = typeof record.exportedAt === 'string' && record.exportedAt.trim().length > 0
        ? record.exportedAt
        : null;
      candidateState = record.data;
    } else if (
      record.schemaVersion === 4 ||
      record.schemaVersion === 3 ||
      record.schemaVersion === 2
    ) {
      candidateState = record;
    } else {
      return {
        ok: false,
        error: 'Este archivo JSON no pertenece a un respaldo válido de FinanzaMeta.',
      };
    }

    const sanitized = sanitizeV4State(candidateState) ?? migrateV2OrV3ToV4(candidateState);
    if (!sanitized) {
      return {
        ok: false,
        error: 'Los datos del respaldo están dañados o son incompatibles.',
      };
    }

    return {
      ok: true,
      state: sanitized,
      preview: {
        exportedAt,
        displayCurrency: sanitized.displayCurrency,
        exchangeRateNioPerUsd: sanitized.exchangeRateNioPerUsd,
        counts: this.buildStateSummaryCounts(sanitized),
      },
    };
  },
};
