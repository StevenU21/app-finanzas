import { describe, expect, it } from 'vitest';
import { BackupService } from './backupService';
import { tryParseIsoTimestamp } from './dateUtils';
import { createDefaultBudgetState, type IsoTimestampString } from './dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from './enums';
import { ExpenseService } from './expenseService';
import { GoalService } from './goalService';
import { IncomeService } from './incomeService';
import { PreferencesService } from './preferencesService';

function iso(raw: string): IsoTimestampString {
  const parsed = tryParseIsoTimestamp(raw);
  if (!parsed) throw new Error(`Invalid test IsoTimestampString: ${raw}`);
  return parsed;
}

function unwrap<T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.value;
}

describe('BackupService', () => {
  it('round-trips a full v4 backup preserving exact decimal amounts, currency, and contributions', () => {
    const nowIso = iso('2026-12-27T18:00:00.000Z');
    let state = createDefaultBudgetState(nowIso);
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Salario', amountDisplay: '25000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      IncomeService.addVariableIncome(
        state,
        { detail: 'Bono', amountDisplay: '1500.5', category: IncomeCategory.FREELANCE, occurredAtIso: nowIso },
        nowIso,
      ),
    );
    state = unwrap(
      ExpenseService.addDailyExpense(
        state,
        {
          detail: 'Supermercado',
          amountDisplay: '1234.56',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ),
    );
    state = unwrap(
      GoalService.addGoal(
        state,
        { name: 'Laptop', targetDisplay: '30000', monthlyDisplay: '3000', savedDisplay: '0' },
        nowIso,
      ),
    );
    const goalId = state.goals[0]?.id ?? '';
    state = unwrap(
      GoalService.addContributionToGoal(
        state,
        { goalId, amountDisplay: '3000', note: 'Bono quincenal', occurredAtIso: nowIso },
        nowIso,
      ),
    ).state;
    state = PreferencesService.setCurrency(state, CurrencyCode.USD);
    state = PreferencesService.setTheme(state, ThemeMode.DARK);

    const json = BackupService.serializeBackup(state, nowIso);
    const parsed = BackupService.parseAndValidateBackup(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.state.schemaVersion).toBe(4);
    expect(parsed.state.displayCurrency).toBe(CurrencyCode.USD);
    expect(parsed.state.exchangeRateNioPerUsd).toBe('36.6243');
    expect(parsed.state.theme).toBe(ThemeMode.DARK);
    expect(parsed.state.variableIncomes[0]?.amountNio).toBe('25000.0000');
    expect(parsed.state.variableIncomes[1]?.amountNio).toBe('1500.5000');
    expect(parsed.state.dailyExpenses[0]?.amountNio).toBe('1234.5600');
    expect(parsed.state.goals[0]?.contributions).toHaveLength(1);
    expect(parsed.state.goals[0]?.contributions[0]?.note).toBe('Bono quincenal');
    expect(parsed.state.goals[0]?.contributions[0]?.originalAmount).toBe('3000');
    expect(parsed.preview.exportedAt).toBe(nowIso);
    expect(parsed.preview.counts).toEqual({
      incomes: 2,
      expenses: 1,
      goals: 1,
      totalContributions: 1,
    });
  });

  it('migrates legacy schemaVersion 3 backup cleanly to unified variableIncomes and dailyExpenses', () => {
    const legacyV3 = JSON.stringify({
      schemaVersion: 3,
      displayCurrency: 'NIO',
      exchangeRateNioPerUsd: '36.6243',
      incomeNio: '18500.0000',
      expenses: [
        {
          id: 'exp-1',
          name: 'Internet',
          amountNio: '1200.0000',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
      dailyExpenses: [],
      goals: [],
      updatedAt: '2026-10-01T10:00:00.000Z',
    });

    const result = BackupService.parseAndValidateBackup(legacyV3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.schemaVersion).toBe(4);
    expect(result.state.theme).toBe(ThemeMode.LIGHT);
    expect(result.state.variableIncomes).toHaveLength(1);
    expect(result.state.variableIncomes[0]?.amountNio).toBe('18500.0000');
    expect(result.state.dailyExpenses).toHaveLength(1);
    expect(result.state.dailyExpenses[0]?.detail).toBe('Internet');
    expect(result.state.dailyExpenses[0]?.category).toBe(ExpenseCategory.SERVICIOS);
  });

  it('falls back to light theme when a v4 backup has missing or invalid theme', () => {
    const missingThemeV4 = JSON.stringify({
      schemaVersion: 4,
      displayCurrency: 'NIO',
      exchangeRateNioPerUsd: '36.6243',
      variableIncomes: [],
      dailyExpenses: [],
      goals: [],
      updatedAt: '2026-10-01T10:00:00.000Z',
    });
    const missingResult = BackupService.parseAndValidateBackup(missingThemeV4);
    expect(missingResult.ok).toBe(true);
    if (missingResult.ok) {
      expect(missingResult.state.theme).toBe(ThemeMode.LIGHT);
    }

    const invalidThemeV4 = JSON.stringify({
      schemaVersion: 4,
      displayCurrency: 'NIO',
      theme: 'purple-neon',
      exchangeRateNioPerUsd: '36.6243',
      variableIncomes: [],
      dailyExpenses: [],
      goals: [],
      updatedAt: '2026-10-01T10:00:00.000Z',
    });
    const invalidResult = BackupService.parseAndValidateBackup(invalidThemeV4);
    expect(invalidResult.ok).toBe(true);
    if (invalidResult.ok) {
      expect(invalidResult.state.theme).toBe(ThemeMode.LIGHT);
    }
  });

  it('rejects empty, malformed, and unrelated JSON payloads', () => {
    expect(BackupService.parseAndValidateBackup('').ok).toBe(false);
    expect(BackupService.parseAndValidateBackup('{not valid json').ok).toBe(false);
    expect(BackupService.parseAndValidateBackup('{"foo":"bar"}').ok).toBe(false);
    expect(BackupService.parseAndValidateBackup('[1,2,3]').ok).toBe(false);
  });

  it('migrates legacy schemaVersion 2 backup cleanly via isolated legacyMigrations', () => {
    const legacyV2 = JSON.stringify({
      schemaVersion: 2,
      displayCurrency: 'USD',
      exchangeRateNioPerUsd: '36.6243',
      incomeNio: '12000',
      expenses: [
        {
          id: 'exp-v2-1',
          name: 'Energía',
          amountNio: '950.5',
          createdAt: '2026-09-01T10:00:00.000Z',
          updatedAt: '2026-09-01T10:00:00.000Z',
        },
      ],
      goals: [],
      updatedAt: '2026-09-01T10:00:00.000Z',
    });

    const result = BackupService.parseAndValidateBackup(legacyV2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.schemaVersion).toBe(4);
    expect(result.state.displayCurrency).toBe(CurrencyCode.USD);
    expect(result.state.variableIncomes).toHaveLength(1);
    expect(result.state.variableIncomes[0]?.amountNio).toBe('12000.0000');
    expect(result.state.dailyExpenses).toHaveLength(1);
    expect(result.state.dailyExpenses[0]?.amountNio).toBe('950.5000');
  });

  it('preserves local device theme when importing a backup without altering accounting data', () => {
    const nowIso = iso('2026-12-27T18:00:00.000Z');
    let imported = createDefaultBudgetState(nowIso);
    imported = PreferencesService.setCurrency(imported, CurrencyCode.USD);
    imported = PreferencesService.setTheme(imported, ThemeMode.DARK);
    imported = unwrap(
      ExpenseService.addDailyExpense(
        imported,
        { detail: 'Renta', amountDisplay: '300', category: ExpenseCategory.VIVIENDA, occurredAtIso: nowIso },
        nowIso,
      ),
    );

    const merged = BackupService.applyLocalDeviceTheme(imported, ThemeMode.LIGHT);
    expect(merged.theme).toBe(ThemeMode.LIGHT);
    expect(merged.displayCurrency).toBe(CurrencyCode.USD);
    expect(merged.exchangeRateNioPerUsd).toBe(imported.exchangeRateNioPerUsd);
    expect(merged.dailyExpenses).toEqual(imported.dailyExpenses);
  });

  it('formats backup filenames with yyyy-mm-dd', () => {
    expect(BackupService.buildBackupFilename(new Date(2026, 0, 5))).toBe('finanzameta-respaldo-2026-01-05.json');
  });
});
