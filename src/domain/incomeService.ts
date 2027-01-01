import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import type {
  BudgetState,
  CreateFixedIncomeDto,
  CreateVariableIncomeDto,
  FixedIncomeItem,
  IsoTimestampString,
  VariableIncomeItem,
} from './dtos';
import { captureMonthFixedSnapshot } from './fixedSnapshot';
import { isIncomeCategory } from './incomeCategories';
import { MoneyService } from './money';
import { createDomainId, fail, formatOriginDecimal, ok, type DomainResult } from './result';

export const IncomeService = {
  addFixedIncome(
    state: BudgetState,
    dto: CreateFixedIncomeDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para el ingreso fijo.');
    }
    if (!isIncomeCategory(dto.category)) {
      return fail('Selecciona una categoría válida.');
    }
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (parsedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);

    const newItem: FixedIncomeItem = {
      id: createDomainId('finc'),
      name: trimmedName,
      amountNio,
      category: dto.category,
      originalCurrency: state.displayCurrency,
      originalAmount: formatOriginDecimal(parsedAmount),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextState: BudgetState = {
      ...state,
      fixedIncomes: [...state.fixedIncomes, newItem],
      updatedAt: nowIso,
    };
    return ok(captureMonthFixedSnapshot(nextState, new Date(nowIso)));
  },

  updateFixedIncomeAmount(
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
      fixedIncomes: state.fixedIncomes.map((inc) =>
        inc.id === id
          ? {
              ...inc,
              amountNio,
              originalCurrency: state.displayCurrency,
              originalAmount: formatOriginDecimal(parsed),
              recordedExchangeRate: state.exchangeRateNioPerUsd,
              updatedAt: nowIso,
            }
          : inc,
      ),
      updatedAt: nowIso,
    };
    return ok(captureMonthFixedSnapshot(nextState, new Date(nowIso)));
  },

  deleteFixedIncome(state: BudgetState, id: string, nowIso: IsoTimestampString = toIsoTimestamp()): BudgetState {
    const nextState: BudgetState = {
      ...state,
      fixedIncomes: state.fixedIncomes.filter((inc) => inc.id !== id),
      updatedAt: nowIso,
    };
    return captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  addVariableIncome(
    state: BudgetState,
    dto: CreateVariableIncomeDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const trimmedDetail = dto.detail.trim();
    if (!trimmedDetail) {
      return fail('Ingresa un detalle para el ingreso.');
    }
    if (!isIncomeCategory(dto.category)) {
      return fail('Selecciona una categoría válida.');
    }
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (parsedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);
    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;

    const newItem: VariableIncomeItem = {
      id: createDomainId('vinc'),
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
      variableIncomes: [...state.variableIncomes, newItem],
      updatedAt: nowIso,
    });
  },

  deleteVariableIncome(state: BudgetState, id: string, nowIso: IsoTimestampString = toIsoTimestamp()): BudgetState {
    return {
      ...state,
      variableIncomes: state.variableIncomes.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };
  },
};
