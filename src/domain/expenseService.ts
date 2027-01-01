import { isExpenseCategory } from './categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import type {
  BudgetState,
  CreateDailyExpenseDto,
  CreateExpenseDto,
  DailyExpenseItem,
  ExpenseItem,
  IsoTimestampString,
} from './dtos';
import { captureMonthFixedSnapshot } from './fixedSnapshot';
import { MoneyService } from './money';
import { createDomainId, fail, formatOriginDecimal, ok, type DomainResult } from './result';

export const ExpenseService = {
  addExpense(
    state: BudgetState,
    dto: CreateExpenseDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para el gasto fijo.');
    }
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (parsedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);

    const newItem: ExpenseItem = {
      id: createDomainId('exp'),
      name: trimmedName,
      amountNio,
      originalCurrency: state.displayCurrency,
      originalAmount: formatOriginDecimal(parsedAmount),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextState: BudgetState = {
      ...state,
      expenses: [...state.expenses, newItem],
      updatedAt: nowIso,
    };
    return ok(captureMonthFixedSnapshot(nextState, new Date(nowIso)));
  },

  updateExpenseAmount(
    state: BudgetState,
    id: string,
    amountDisplay: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const parsed = MoneyService.tryParseNonNegative(amountDisplay);
    if (!parsed) {
      return fail('El monto debe ser un número mayor o igual a cero.');
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsed, state.displayCurrency, rate);

    const nextState: BudgetState = {
      ...state,
      expenses: state.expenses.map((exp) =>
        exp.id === id
          ? {
              ...exp,
              amountNio,
              originalCurrency: state.displayCurrency,
              originalAmount: formatOriginDecimal(parsed),
              recordedExchangeRate: state.exchangeRateNioPerUsd,
              updatedAt: nowIso,
            }
          : exp,
      ),
      updatedAt: nowIso,
    };
    return ok(captureMonthFixedSnapshot(nextState, new Date(nowIso)));
  },

  deleteExpense(state: BudgetState, id: string, nowIso: IsoTimestampString = toIsoTimestamp()): BudgetState {
    const nextState: BudgetState = {
      ...state,
      expenses: state.expenses.filter((exp) => exp.id !== id),
      updatedAt: nowIso,
    };
    return captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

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
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (parsedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);
    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;

    const newItem: DailyExpenseItem = {
      id: createDomainId('dexp'),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      originalCurrency: state.displayCurrency,
      originalAmount: formatOriginDecimal(parsedAmount),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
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
