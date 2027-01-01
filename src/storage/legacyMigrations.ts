import { toIsoTimestamp, tryParseIsoTimestamp } from '../domain/dateUtils';
import type { BudgetState, DailyExpenseItem, IsoTimestampString, VariableIncomeItem } from '../domain/dtos';
import { ExpenseCategory, IncomeCategory } from '../domain/enums';
import { MoneyService } from '../domain/money';
import { sanitizeCommonMeta, sanitizeDailyExpenses, sanitizeGoals } from './stateSanitizer';

function scalarIncomeToVariableIncomes(rawIncome: unknown, occurredAtIso: IsoTimestampString): VariableIncomeItem[] {
  const incomeDec = MoneyService.toNonNegativeDecimal(
    typeof rawIncome === 'string' || typeof rawIncome === 'number' ? rawIncome : 0,
  );
  if (incomeDec.lessThanOrEqualTo(0)) {
    return [];
  }
  return [
    {
      id: 'vinc-migrated-1',
      detail: 'Salario',
      amountNio: MoneyService.toBaseNioString(incomeDec),
      category: IncomeCategory.SALARIO,
      occurredAt: occurredAtIso,
      createdAt: occurredAtIso,
      updatedAt: occurredAtIso,
    },
  ];
}

function legacyExpensesToDailyExpenses(rawExpenses: unknown, nowIso: IsoTimestampString): DailyExpenseItem[] {
  if (!Array.isArray(rawExpenses)) {
    return [];
  }
  return rawExpenses
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object' && typeof e.name === 'string'))
    .map((e, idx) => {
      const occurredAt = tryParseIsoTimestamp(e.createdAt) ?? nowIso;
      return {
        id: typeof e.id === 'string' && e.id ? e.id : `dexp-migrated-${idx}`,
        detail: (e.name as string).trim(),
        amountNio: MoneyService.toNonNegativeNioString(
          typeof e.amountNio === 'string' || typeof e.amountNio === 'number' ? e.amountNio : 0,
        ),
        category: ExpenseCategory.SERVICIOS,
        occurredAt,
        createdAt: occurredAt,
        updatedAt: tryParseIsoTimestamp(e.updatedAt) ?? occurredAt,
      };
    })
    .filter((item) => item.detail.length > 0);
}

export function migrateV2OrV3ToV4(raw: unknown): BudgetState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const data = raw as Record<string, unknown>;
  if (data.schemaVersion !== 3 && data.schemaVersion !== 2) {
    return null;
  }

  const nowIso = toIsoTimestamp();
  const meta = sanitizeCommonMeta(data, nowIso);
  const migratedExpenses = legacyExpensesToDailyExpenses(data.expenses, meta.updatedAt);
  const existingDaily = data.schemaVersion === 3 ? sanitizeDailyExpenses(data.dailyExpenses, meta.updatedAt) : [];

  return {
    schemaVersion: 4,
    ...meta,
    variableIncomes: scalarIncomeToVariableIncomes(data.incomeNio, meta.updatedAt),
    dailyExpenses: [...migratedExpenses, ...existingDaily],
    goals: sanitizeGoals(data.goals, meta.updatedAt),
  };
}
