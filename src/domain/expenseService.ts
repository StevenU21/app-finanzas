import Decimal from 'decimal.js';
import { AccountService } from './accountService';
import { isExpenseCategory } from './categories';
import { toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type CreateDailyExpenseDto,
  type DailyExpenseItem,
  type IsoTimestampString,
  type LedgerData,
} from './dtos';
import { MoneyService } from './money';
import { createDomainId, fail, ok, type DomainResult } from './result';

const ZERO = new Decimal(0);

export const ExpenseService = {
  addDailyExpense(
    ledger: LedgerData,
    dto: CreateDailyExpenseDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const trimmedDetail = dto.detail.trim();
    if (!trimmedDetail) {
      return fail('Ingresa un detalle para el gasto.');
    }
    if (!isExpenseCategory(dto.category)) {
      return fail('Selecciona una categoría válida.');
    }
    const parsedAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
    const quantizedAmount = parsedAmount ? MoneyService.quantize(parsedAmount) : null;
    if (!quantizedAmount || quantizedAmount.lessThanOrEqualTo(0)) {
      return fail('El monto debe ser mayor que cero.');
    }

    const accRes = AccountService.resolveActiveAccount(ledger, dto.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const account = accRes.value;
    const available = MoneyService.quantize(AccountService.getAccountBalanceNative(ledger, account.id) ?? ZERO);
    if (quantizedAmount.greaterThan(available)) {
      return fail(
        `Fondos insuficientes en "${account.name}". Disponible: ${MoneyService.formatNative(available, account.currency)}.`,
      );
    }

    const effectiveRate = AccountService.getEffectiveRate(account, globalExchangeRate);
    const amountNio = MoneyService.toBaseNio(quantizedAmount, account.currency, effectiveRate);
    if (MoneyService.parseDecimal(amountNio).lessThanOrEqualTo(0)) {
      return fail('El monto es demasiado pequeño para registrar.');
    }
    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;

    const newItem: DailyExpenseItem = {
      id: createDomainId('dexp'),
      accountId: account.id,
      accountAmount: MoneyService.toNativeDecimalString(quantizedAmount),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      dailyExpenses: [...ledger.dailyExpenses, newItem],
      updatedAt: nowIso,
    });
  },

  deleteDailyExpense(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): LedgerData {
    return {
      ...ledger,
      dailyExpenses: ledger.dailyExpenses.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };
  },

  restoreDailyExpense(
    ledger: LedgerData,
    item: DailyExpenseItem,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    if (ledger.dailyExpenses.some((e) => e.id === item.id)) {
      return fail('Este gasto ya existe.');
    }
    const accRes = AccountService.resolveActiveAccount(ledger, item.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const required = MoneyService.quantize(MoneyService.toNonNegativeDecimal(item.accountAmount));
    const available = MoneyService.quantize(AccountService.getAccountBalanceNative(ledger, item.accountId) ?? ZERO);
    if (required.greaterThan(available)) {
      return fail(
        `No se puede restaurar el gasto: fondos insuficientes en "${accRes.value.name}".`,
      );
    }
    return ok({
      ...ledger,
      dailyExpenses: [...ledger.dailyExpenses, { ...item, updatedAt: nowIso }],
      updatedAt: nowIso,
    });
  },
};
