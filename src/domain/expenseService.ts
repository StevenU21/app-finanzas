import Decimal from 'decimal.js';
import { AccountService } from './accountService';
import { isExpenseCategory } from './categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import type { BudgetState, CreateDailyExpenseDto, DailyExpenseItem, IsoTimestampString } from './dtos';
import { MoneyService } from './money';
import { createDomainId, fail, formatOriginDecimal, ok, type DomainResult } from './result';

const ZERO = new Decimal(0);

export const ExpenseService = {
  addDailyExpense(
    state: BudgetState,
    dto: CreateDailyExpenseDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const trimmedDetail = dto.detail.trim();
    if (!trimmedDetail) {
      return fail('Ingresa un detalle para el gasto.');
    }
    if (!isExpenseCategory(dto.category)) {
      return fail('Selecciona una categoría válida.');
    }
    const parsedAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
    if (!parsedAmount || parsedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const accRes = AccountService.resolveActiveAccount(state, dto.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const account = accRes.value;
    const available = AccountService.getAccountBalanceNative(state, account.id) ?? ZERO;
    if (parsedAmount.greaterThan(available)) {
      return fail(
        `Fondos insuficientes en "${account.name}". Disponible: ${MoneyService.formatNative(available, account.currency)}.`,
      );
    }

    const effectiveRateStr = AccountService.getEffectiveRateString(account, state);
    const effectiveRate = MoneyService.parseDecimal(effectiveRateStr);
    const amountNio = MoneyService.toBaseNio(parsedAmount, account.currency, effectiveRate);
    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;

    const newItem: DailyExpenseItem = {
      id: createDomainId('dexp'),
      accountId: account.id,
      accountAmount: parsedAmount.toFixed(4),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      originalCurrency: account.currency,
      originalAmount: formatOriginDecimal(parsedAmount),
      recordedExchangeRate: effectiveRateStr,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...state,
      dailyExpenses: [...state.dailyExpenses, newItem],
      updatedAt: nowIso,
    });
  },

  deleteDailyExpense(state: BudgetState, id: string, nowIso: IsoTimestampString = toIsoTimestamp()): BudgetState {
    return {
      ...state,
      dailyExpenses: state.dailyExpenses.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };
  },
};
