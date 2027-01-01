import { describe, expect, it } from 'vitest';
import { BackupService } from './backupService';
import { createDefaultBudgetState } from './dtos';
import { CurrencyCode, ExpenseCategory, IncomeCategory, ThemeMode } from './enums';
import { FinanceService } from './financeService';

describe('BackupService', () => {
  it('round-trips a full v4 backup preserving exact decimal amounts, currency, and contributions', () => {
    const nowIso = '2026-12-27T18:00:00.000Z';
    let state = FinanceService.resetBudget(createDefaultBudgetState(nowIso), nowIso);
    state =
      FinanceService.addFixedIncome(
        state,
        { name: 'Salario', amountDisplay: '25000', category: IncomeCategory.SALARIO },
        nowIso,
      ) ?? state;
    state =
      FinanceService.addVariableIncome(
        state,
        {
          detail: 'Bono diciembre',
          amountDisplay: '1500.5',
          category: IncomeCategory.REGALOS,
          occurredAtIso: nowIso,
        },
        nowIso,
      ) ?? state;
    state =
      FinanceService.addExpense(state, { name: 'Renta', amountDisplay: '8000' }, nowIso) ?? state;
    state =
      FinanceService.addDailyExpense(
        state,
        {
          detail: 'Supermercado',
          amountDisplay: '1234.56',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        nowIso,
      ) ?? state;
    state =
      FinanceService.addGoal(
        state,
        { name: 'Laptop', targetDisplay: '30000', monthlyDisplay: '3000', savedDisplay: '0' },
        nowIso,
      ) ?? state;
    const goalId = state.goals[0]?.id ?? '';
    state = FinanceService.addMonthSavingToGoal(state, goalId, nowIso)?.state ?? state;
    state = FinanceService.setCurrency(state, CurrencyCode.USD, nowIso);
    state = FinanceService.setTheme(state, ThemeMode.DARK, nowIso);

    const json = BackupService.serializeBackup(state, nowIso);
    const parsed = BackupService.parseAndValidateBackup(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.state.schemaVersion).toBe(4);
    expect(parsed.state.displayCurrency).toBe(CurrencyCode.USD);
    expect(parsed.state.exchangeRateNioPerUsd).toBe('36.6243');
    expect(parsed.state.theme).toBe(ThemeMode.DARK);
    expect(parsed.state.fixedIncomes[0]?.amountNio).toBe('25000.0000');
    expect(parsed.state.variableIncomes[0]?.amountNio).toBe('1500.5000');
    expect(parsed.state.dailyExpenses[0]?.amountNio).toBe('1234.5600');
    expect(parsed.state.goals[0]?.contributions).toHaveLength(1);
    expect(parsed.preview.exportedAt).toBe(nowIso);
    expect(parsed.preview.counts).toEqual({
      fixedIncomes: 1,
      variableIncomes: 1,
      fixedExpenses: 1,
      dailyExpenses: 1,
      goals: 1,
      totalContributions: 1,
    });
  });

  it('migrates legacy schemaVersion 3 backup cleanly to schemaVersion 4', () => {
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
    expect(result.state.fixedIncomes).toHaveLength(1);
    expect(result.state.fixedIncomes[0]?.amountNio).toBe('18500.0000');
    expect(result.state.expenses).toHaveLength(1);
  });

  it('falls back to light theme when a v4 backup has missing or invalid theme', () => {
    const missingThemeV4 = JSON.stringify({
      schemaVersion: 4,
      displayCurrency: 'NIO',
      exchangeRateNioPerUsd: '36.6243',
      fixedIncomes: [],
      variableIncomes: [],
      expenses: [],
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
      fixedIncomes: [],
      variableIncomes: [],
      expenses: [],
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

  it('formats backup filename using local calendar YYYY-MM-DD', () => {
    const dec27 = new Date(2026, 11, 27, 23, 20, 0);
    expect(BackupService.buildBackupFilename(dec27)).toBe('finanzameta-respaldo-2026-12-27.json');
  });
});
