import Decimal from 'decimal.js';
import { AccountService } from '../accounts/accountService';
import type { CreateDailyExpenseDto, UpdateDailyExpenseDto } from '../ledger/commands';
import type { DailyExpenseItem, LedgerData } from '../ledger/entities';
import { LedgerBalanceEngine } from '../ledger/ledgerBalanceEngine';
import { MoneyService } from '../money/money';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../shared/dateUtils';
import { createDomainId, fail, ok, type DomainResult } from '../shared/result';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD, type IsoTimestampString } from '../shared/types';
import { isExpenseCategory } from './categories';
import { prepareTransactionEntry } from './transactionHelper';

const ZERO = new Decimal(0);

export const ExpenseService = {
  addDailyExpense(
    ledger: LedgerData,
    dto: CreateDailyExpenseDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const prepared = prepareTransactionEntry({
      ledger,
      ...(dto.accountId !== undefined ? { accountId: dto.accountId } : {}),
      detail: dto.detail,
      emptyDetailError: 'Ingresa un detalle para el gasto.',
      category: dto.category,
      isValidCategory: isExpenseCategory,
      amountDisplay: dto.amountDisplay,
      occurredAtIso: dto.occurredAtIso,
      globalExchangeRate,
      nowIso,
      validateFunds: (account, quantizedAmount) => {
        const available = MoneyService.quantize(
          LedgerBalanceEngine.getAccountBalanceNative(ledger, account.id) ?? ZERO,
        );
        if (quantizedAmount.greaterThan(available)) {
          return `Fondos insuficientes en "${account.name}". Disponible: ${MoneyService.formatNative(available, account.currency)}.`;
        }
        return null;
      },
    });
    if (!prepared.ok) {
      return prepared;
    }

    const v = prepared.value;
    const newItem: DailyExpenseItem = {
      id: createDomainId('dexp'),
      accountId: v.account.id,
      accountAmount: v.accountAmount,
      detail: v.detail,
      amountNio: v.amountNio,
      category: v.category,
      occurredAt: v.occurredAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      dailyExpenses: [...ledger.dailyExpenses, newItem],
      updatedAt: nowIso,
    });
  },

  updateDailyExpense(
    ledger: LedgerData,
    dto: UpdateDailyExpenseDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const index = ledger.dailyExpenses.findIndex((item) => item.id === dto.id);
    if (index === -1) {
      return fail('No se encontró el gasto seleccionado.');
    }
    const existing = ledger.dailyExpenses[index]!;
    const existingAccount = AccountService.getAccountById(ledger, existing.accountId);

    if (existingAccount?.isArchived) {
      const parsedAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
      const quantizedAmount = parsedAmount ? MoneyService.quantize(parsedAmount) : null;
      const existingAmount = MoneyService.quantize(MoneyService.toNonNegativeDecimal(existing.accountAmount));
      if (dto.accountId !== existing.accountId || !quantizedAmount || !quantizedAmount.equals(existingAmount)) {
        return fail(
          `La cuenta "${existingAccount.name}" está archivada. Desarchívala para cambiar la cuenta o el monto.`,
        );
      }
      const trimmedDetail = dto.detail.trim();
      if (!trimmedDetail) {
        return fail('Ingresa un detalle para el gasto.');
      }
      if (!isExpenseCategory(dto.category)) {
        return fail('Selecciona una categoría válida.');
      }
      const updatedItem: DailyExpenseItem = {
        ...existing,
        detail: trimmedDetail,
        category: dto.category,
        occurredAt: tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso,
        updatedAt: nowIso,
      };
      const dailyExpenses = [...ledger.dailyExpenses];
      dailyExpenses[index] = updatedItem;
      return ok({ ...ledger, dailyExpenses, updatedAt: nowIso });
    }

    const ledgerWithoutExisting: LedgerData = {
      ...ledger,
      dailyExpenses: ledger.dailyExpenses.filter((item) => item.id !== dto.id),
    };

    const prepared = prepareTransactionEntry({
      ledger: ledgerWithoutExisting,
      accountId: dto.accountId,
      detail: dto.detail,
      emptyDetailError: 'Ingresa un detalle para el gasto.',
      category: dto.category,
      isValidCategory: isExpenseCategory,
      amountDisplay: dto.amountDisplay,
      occurredAtIso: dto.occurredAtIso,
      globalExchangeRate,
      nowIso,
      validateFunds: (account, quantizedAmount) => {
        const available = MoneyService.quantize(
          LedgerBalanceEngine.getAccountBalanceNative(ledgerWithoutExisting, account.id) ?? ZERO,
        );
        if (quantizedAmount.greaterThan(available)) {
          return `Fondos insuficientes en "${account.name}". Disponible: ${MoneyService.formatNative(available, account.currency)}.`;
        }
        return null;
      },
    });
    if (!prepared.ok) {
      return prepared;
    }

    const v = prepared.value;
    const updatedItem: DailyExpenseItem = {
      ...existing,
      accountId: v.account.id,
      accountAmount: v.accountAmount,
      detail: v.detail,
      amountNio: v.amountNio,
      category: v.category,
      occurredAt: v.occurredAt,
      updatedAt: nowIso,
    };

    const dailyExpenses = [...ledger.dailyExpenses];
    dailyExpenses[index] = updatedItem;
    return ok({
      ...ledger,
      dailyExpenses,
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
    const available = MoneyService.quantize(
      LedgerBalanceEngine.getAccountBalanceNative(ledger, item.accountId) ?? ZERO,
    );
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
