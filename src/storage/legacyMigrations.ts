import { toIsoTimestamp, tryParseIsoTimestamp } from '../domain/dateUtils';
import {
  createDefaultAccount,
  type AccountItem,
  type BackupBundle,
  type DailyExpenseItem,
  type IsoTimestampString,
  type VariableIncomeItem,
} from '../domain/dtos';
import { ExpenseCategory, IncomeCategory } from '../domain/enums';
import { MoneyService } from '../domain/money';
import { sanitizeCommonMeta, sanitizeDailyExpenses, sanitizeGoals } from './stateSanitizer';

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
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object' && typeof e.name === 'string'))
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
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const data = raw as Record<string, unknown>;
  if (data.schemaVersion !== 3 && data.schemaVersion !== 2) {
    return null;
  }

  const nowIso = toIsoTimestamp();
  const meta = sanitizeCommonMeta(data, nowIso);
  const defaultAccount = createDefaultAccount(meta.updatedAt);
  const accountsById = new Map<string, AccountItem>([[defaultAccount.id, defaultAccount]]);

  const migratedExpenses = legacyExpensesToDailyExpenses(data.expenses, defaultAccount, meta.updatedAt);
  const existingDaily =
    data.schemaVersion === 3
      ? sanitizeDailyExpenses(
          data.dailyExpenses,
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
      variableIncomes: scalarIncomeToVariableIncomes(data.incomeNio, defaultAccount, meta.updatedAt),
      dailyExpenses: [...migratedExpenses, ...existingDaily],
      goals: sanitizeGoals(
        data.goals,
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
