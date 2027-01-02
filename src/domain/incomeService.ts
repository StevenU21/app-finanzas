import { AccountService } from './accountService';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import type { BudgetState, CreateVariableIncomeDto, IsoTimestampString, VariableIncomeItem } from './dtos';
import { CurrencyCode } from './enums';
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
    const parsedAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
    const quantizedAmount = parsedAmount ? MoneyService.quantize(parsedAmount) : null;
    if (!quantizedAmount || quantizedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const accRes = AccountService.resolveActiveAccount(state, dto.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const account = accRes.value;
    const effectiveRateStr = AccountService.getEffectiveRateString(account, state);
    const effectiveRate = MoneyService.parseDecimal(effectiveRateStr);
    const amountNio = MoneyService.toBaseNio(quantizedAmount, account.currency, effectiveRate);
    if (MoneyService.parseDecimal(amountNio).lessThanOrEqualTo(0)) {
      return fail('El monto es demasiado pequeño para registrar.');
    }
    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;

    const newItem: VariableIncomeItem = {
      id: createDomainId('vinc'),
      accountId: account.id,
      accountAmount: MoneyService.toNativeDecimalString(quantizedAmount),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      originalCurrency: account.currency,
      originalAmount: formatOriginDecimal(quantizedAmount),
      recordedExchangeRate: effectiveRateStr,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...state,
      variableIncomes: [...state.variableIncomes, newItem],
      updatedAt: nowIso,
    });
  },

  deleteVariableIncome(
    state: BudgetState,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const target = state.variableIncomes.find((item) => item.id === id);
    if (!target) {
      return fail('No se encontró el ingreso seleccionado.');
    }

    const candidateState: BudgetState = {
      ...state,
      variableIncomes: state.variableIncomes.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };

    const nextBalance = AccountService.getAccountBalanceNative(candidateState, target.accountId);
    if (nextBalance && nextBalance.isNegative()) {
      const account = AccountService.getAccountById(state, target.accountId);
      const name = account?.name ?? 'la cuenta';
      const currency = account?.currency ?? CurrencyCode.NIO;
      return fail(
        `No puedes eliminar este ingreso: "${name}" quedaría con saldo negativo (${MoneyService.formatNative(nextBalance, currency)}).`,
      );
    }

    return ok(candidateState);
  },

  restoreVariableIncome(
    state: BudgetState,
    item: VariableIncomeItem,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    if (state.variableIncomes.some((v) => v.id === item.id)) {
      return fail('Este ingreso ya existe.');
    }
    const accRes = AccountService.resolveActiveAccount(state, item.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    return ok({
      ...state,
      variableIncomes: [...state.variableIncomes, { ...item, updatedAt: nowIso }],
      updatedAt: nowIso,
    });
  },
};
