import {
  createDefaultAccount,
  type AccountItem,
  type BackupBundle,
  type DailyExpenseItem,
  type VariableIncomeItem,
} from '../../domain/ledger/entities';
import { MoneyService } from '../../domain/money/money';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../../domain/shared/dateUtils';
import { ExpenseCategory, IncomeCategory } from '../../domain/shared/enums';
import type { IsoTimestampString } from '../../domain/shared/types';
import { isRecord, sanitizeCommonMeta } from './sanitizerPrimitives';
import { sanitizeDailyExpenses, sanitizeGoals } from './stateSanitizer';

function scalarIncomeToVariableIncomes(
  rawIncome: unknown,
  defaultAccount: AccountItem,
  occurredAtIso: IsoTimestampString,
): VariableIncomeItem[] {
  const incomeDec = MoneyService.toNonNegativeDecimal(
    typeof rawIncome === 'string' || typeof rawIncome === 'number' ? rawIncome : 0,
  );
  if (incomeDec.lessThanOrEqualTo(0)) {
    return [];
  }
  return [
    {
      id: 'vinc-migrated-1',
      accountId: defaultAccount.id,
      accountAmount: MoneyService.toNativeDecimalString(incomeDec),
      detail: 'Salario',
      amountNio: MoneyService.toBaseNioString(incomeDec),
      category: IncomeCategory.SALARIO,
      occurredAt: occurredAtIso,
      createdAt: occurredAtIso,
      updatedAt: occurredAtIso,
    },
  ];
}

function legacyExpensesToDailyExpenses(
  rawExpenses: unknown,
  defaultAccount: AccountItem,
  nowIso: IsoTimestampString,
): DailyExpenseItem[] {
  if (!Array.isArray(rawExpenses)) {
    return [];
  }
  return rawExpenses
    .filter((e): e is Record<string, unknown> => isRecord(e) && typeof e.name === 'string')
    .map((e, idx) => {
      const occurredAt = tryParseIsoTimestamp(e.createdAt) ?? nowIso;
      const amountDec = MoneyService.toNonNegativeDecimal(
        typeof e.amountNio === 'string' || typeof e.amountNio === 'number' ? e.amountNio : 0,
      );
      return {
        id: typeof e.id === 'string' && e.id ? e.id : `dexp-migrated-${idx}`,
        accountId: defaultAccount.id,
        accountAmount: MoneyService.toNativeDecimalString(amountDec),
        detail: (e.name as string).trim(),
        amountNio: MoneyService.toBaseNioString(amountDec),
        category: ExpenseCategory.SERVICIOS,
        occurredAt,
        createdAt: occurredAt,
        updatedAt: tryParseIsoTimestamp(e.updatedAt) ?? occurredAt,
      };
    })
    .filter((item) => item.detail.length > 0);
}

export function migrateV2OrV3ToV4(raw: unknown): BackupBundle | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (raw.schemaVersion !== 3 && raw.schemaVersion !== 2) {
    return null;
  }

  const nowIso = toIsoTimestamp();
  const meta = sanitizeCommonMeta(raw, nowIso);
  const defaultAccount = createDefaultAccount(meta.updatedAt);
  const accountsById = new Map<string, AccountItem>([[defaultAccount.id, defaultAccount]]);

  const migratedExpenses = legacyExpensesToDailyExpenses(raw.expenses, defaultAccount, meta.updatedAt);
  const existingDaily =
    raw.schemaVersion === 3
      ? sanitizeDailyExpenses(
          raw.dailyExpenses,
          accountsById,
          defaultAccount,
          meta.exchangeRateNioPerUsd,
          meta.updatedAt,
        )
      : [];

  return {
    ledger: {
      schemaVersion: 4,
      accounts: [defaultAccount],
      transfers: [],
      variableIncomes: scalarIncomeToVariableIncomes(raw.incomeNio, defaultAccount, meta.updatedAt),
      dailyExpenses: [...migratedExpenses, ...existingDaily],
      goals: sanitizeGoals(
        raw.goals,
        accountsById,
        defaultAccount,
        meta.exchangeRateNioPerUsd,
        meta.updatedAt,
      ),
      updatedAt: meta.updatedAt,
    },
    settings: {
      displayCurrency: meta.displayCurrency,
      exchangeRateNioPerUsd: meta.exchangeRateNioPerUsd,
    },
  };
}
