import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import type { BudgetState, CreateVariableIncomeDto, IsoTimestampString, VariableIncomeItem } from './dtos';
import { isIncomeCategory } from './incomeCategories';
import { MoneyService } from './money';
import { createDomainId, fail, formatOriginDecimal, ok, type DomainResult } from './result';

export const IncomeService = {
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
