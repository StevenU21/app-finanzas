import { toIsoTimestamp } from '../domain/dateUtils';
import type { BudgetState, FixedIncomeItem, IsoTimestampString } from '../domain/dtos';
import { IncomeCategory } from '../domain/enums';
import { MoneyService } from '../domain/money';
import {
  sanitizeCommonMeta,
  sanitizeDailyExpenses,
  sanitizeExpenses,
  sanitizeGoals,
} from './stateSanitizer';

function scalarIncomeToFixedIncomes(rawIncome: unknown, nowIso: IsoTimestampString): FixedIncomeItem[] {
  const incomeDec = MoneyService.toNonNegativeDecimal(
    typeof rawIncome === 'string' || typeof rawIncome === 'number' ? rawIncome : 0,
  );
  if (incomeDec.lessThanOrEqualTo(0)) {
    return [];
  }
  return [
    {
      id: 'finc-migrated-1',
      name: 'Salario Mensual',
      amountNio: MoneyService.toBaseNioString(incomeDec),
      category: IncomeCategory.SALARIO,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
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

  return {
    schemaVersion: 4,
    ...meta,
    fixedIncomes: scalarIncomeToFixedIncomes(data.incomeNio, nowIso),
    variableIncomes: [],
    expenses: sanitizeExpenses(data.expenses, nowIso),
    dailyExpenses: data.schemaVersion === 3 ? sanitizeDailyExpenses(data.dailyExpenses, nowIso) : [],
    goals: sanitizeGoals(data.goals, nowIso),
    monthlyFixedSnapshots: {},
  };
}
