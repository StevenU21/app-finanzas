import { describe, expect, it } from 'vitest';
import { AccountService } from '../../domain/accounts/accountService';
import { TransferService } from '../../domain/accounts/transferService';
import { GoalService } from '../../domain/goals/goalService';
import { createDefaultLedgerData } from '../../domain/ledger/entities';
import { tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import { AccountType, CurrencyCode, ExpenseCategory, IncomeCategory } from '../../domain/shared/enums';
import {
  DEFAULT_ACCOUNT_ID,
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type IsoTimestampString,
} from '../../domain/shared/types';
import { ExpenseService } from '../../domain/transactions/expenseService';
import { IncomeService } from '../../domain/transactions/incomeService';
import { BackupCodec } from './backupCodec';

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

describe('BackupCodec (Infrastructure)', () => {
  it('round-trips a v2 structured backup without exporting device theme or dead original* metadata', () => {
    const nowIso = iso('2026-12-27T18:00:00.000Z');
    const rate = DEFAULT_EXCHANGE_RATE_NIO_PER_USD;
    let ledger = createDefaultLedgerData(nowIso);
    ledger = unwrap(
      AccountService.addAccount(
        ledger,
        {
          name: 'Lafise $',
          type: AccountType.BANK,
          currency: CurrencyCode.USD,
          initialBalanceDisplay: '50',
          exchangeRateNioPerUsd: '37.1',
        },
        nowIso,
      ),
    );
    const lafise = ledger.accounts.find((a) => a.name === 'Lafise $')!;

    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Salario', amountDisplay: '25000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
        rate,
        nowIso,
      ),
    );
    ledger = unwrap(
      IncomeService.addVariableIncome(
        ledger,
        { detail: 'Bono', amountDisplay: '1500.5', category: IncomeCategory.FREELANCE, occurredAtIso: nowIso },
        rate,
        nowIso,
      ),
    );
    ledger = unwrap(
      TransferService.addTransfer(
        ledger,
        { fromAccountId: DEFAULT_ACCOUNT_ID, toAccountId: lafise.id, amountDisplay: '3710', occurredAtIso: nowIso },
        rate,
        nowIso,
      ),
    ).ledger;
    ledger = unwrap(
      ExpenseService.addDailyExpense(
        ledger,
        {
          detail: 'Supermercado',
          amountDisplay: '1234.56',
          category: ExpenseCategory.ALIMENTACION,
          occurredAtIso: nowIso,
        },
        rate,
        nowIso,
      ),
    );
    ledger = unwrap(
      GoalService.addGoal(
        ledger,
        { name: 'Laptop', targetDisplay: '30000', monthlyDisplay: '3000', savedDisplay: '0' },
        rate,
        CurrencyCode.NIO,
        nowIso,
      ),
    );
    const goalId = ledger.goals[0]?.id ?? '';
    ledger = unwrap(
      GoalService.addContributionToGoal(
        ledger,
        { goalId, amountDisplay: '3000', note: 'Bono quincenal', occurredAtIso: nowIso },
        rate,
        nowIso,
      ),
    ).ledger;

    const json = BackupCodec.serializeBackup(
      ledger,
      { displayCurrency: CurrencyCode.USD, exchangeRateNioPerUsd: rate },
      nowIso,
    );

    expect(json).not.toContain('"theme"');
    expect(json).not.toContain('"originalAmount"');
    expect(json).not.toContain('"recordedExchangeRate"');

    const parsed = BackupCodec.parseAndValidateBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.bundle.ledger.schemaVersion).toBe(4);
    expect(parsed.bundle.ledger.accounts).toHaveLength(2);
    expect(parsed.bundle.ledger.transfers).toHaveLength(1);
    expect(parsed.bundle.ledger.accounts.find((a) => a.name === 'Lafise $')?.exchangeRateNioPerUsd).toBe('37.1');
    expect(parsed.bundle.settings.displayCurrency).toBe(CurrencyCode.USD);
    expect(parsed.bundle.settings.exchangeRateNioPerUsd).toBe('36.6243');
    expect(parsed.bundle.ledger.variableIncomes[0]?.amountNio).toBe('25000.0000');
    expect(parsed.bundle.ledger.variableIncomes[1]?.amountNio).toBe('1500.5000');
    expect(parsed.bundle.ledger.dailyExpenses[0]?.amountNio).toBe('1234.5600');
    expect(parsed.bundle.ledger.goals[0]?.contributions).toHaveLength(1);
    expect(parsed.bundle.ledger.goals[0]?.contributions[0]?.note).toBe('Bono quincenal');
    expect(parsed.bundle.ledger.goals[0]?.contributions[0]?.accountAmount).toBe('3000.0000');
    expect(parsed.preview.exportedAt).toBe(nowIso);
    expect(parsed.preview.counts).toEqual({
      accounts: 2,
      transfers: 1,
      incomes: 2,
      expenses: 1,
      goals: 1,
      totalContributions: 1,
    });
  });

  it('imports legacy v1 backup envelopes and ignores their embedded theme field', () => {
    const legacyV1Envelope = JSON.stringify({
      app: 'FinanzaMeta',
      backupVersion: 1,
      exportedAt: '2026-10-01T10:00:00.000Z',
      data: {
        schemaVersion: 4,
        theme: 'dark',
        displayCurrency: 'USD',
        exchangeRateNioPerUsd: '37.2',
        variableIncomes: [],
        dailyExpenses: [],
        goals: [],
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
    });
    const parsed = BackupCodec.parseAndValidateBackup(legacyV1Envelope);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.bundle.settings.displayCurrency).toBe(CurrencyCode.USD);
    expect(parsed.bundle.settings.exchangeRateNioPerUsd).toBe('37.2');
    expect('theme' in parsed.bundle.settings).toBe(false);
    expect('theme' in parsed.bundle.ledger).toBe(false);
  });

  it('migrates legacy schemaVersion 3 backup cleanly to unified accounts, incomes, and expenses', () => {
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

    const result = BackupCodec.parseAndValidateBackup(legacyV3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.bundle.ledger.schemaVersion).toBe(4);
    expect(result.bundle.ledger.accounts).toHaveLength(1);
    expect(result.bundle.ledger.variableIncomes[0]?.accountId).toBe(DEFAULT_ACCOUNT_ID);
    expect(result.bundle.ledger.dailyExpenses[0]?.accountId).toBe(DEFAULT_ACCOUNT_ID);
    expect(result.bundle.ledger.dailyExpenses[0]?.detail).toBe('Internet');
    expect(result.bundle.ledger.dailyExpenses[0]?.category).toBe(ExpenseCategory.SERVICIOS);
  });

  it('falls back to default Efectivo account when a raw v4 backup lacks accounts', () => {
    const missingFieldsV4 = JSON.stringify({
      schemaVersion: 4,
      displayCurrency: 'NIO',
      exchangeRateNioPerUsd: '36.6243',
      variableIncomes: [],
      dailyExpenses: [],
      goals: [],
      updatedAt: '2026-10-01T10:00:00.000Z',
    });
    const missingResult = BackupCodec.parseAndValidateBackup(missingFieldsV4);
    expect(missingResult.ok).toBe(true);
    if (missingResult.ok) {
      expect(missingResult.bundle.ledger.accounts).toHaveLength(1);
      expect(missingResult.bundle.ledger.accounts[0]?.id).toBe(DEFAULT_ACCOUNT_ID);
      expect(missingResult.bundle.ledger.transfers).toEqual([]);
    }
  });

  it('rejects empty, malformed, and unrelated JSON payloads', () => {
    expect(BackupCodec.parseAndValidateBackup('').ok).toBe(false);
    expect(BackupCodec.parseAndValidateBackup('{not valid json').ok).toBe(false);
    expect(BackupCodec.parseAndValidateBackup('{"foo":"bar"}').ok).toBe(false);
    expect(BackupCodec.parseAndValidateBackup('[1,2,3]').ok).toBe(false);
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

    const result = BackupCodec.parseAndValidateBackup(legacyV2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.bundle.ledger.schemaVersion).toBe(4);
    expect(result.bundle.settings.displayCurrency).toBe(CurrencyCode.USD);
    expect(result.bundle.ledger.variableIncomes[0]?.amountNio).toBe('12000.0000');
    expect(result.bundle.ledger.dailyExpenses[0]?.amountNio).toBe('950.5000');
  });

  it('formats backup filenames with yyyy-mm-dd', () => {
    expect(BackupCodec.buildBackupFilename(new Date(2026, 0, 5))).toBe('finanzameta-respaldo-2026-01-05.json');
  });
});
