import Decimal from 'decimal.js';
import { AccountService } from '../accounts/accountService';
import type { CreateDailyExpenseDto } from '../ledger/commands';
import type { DailyExpenseItem, LedgerData } from '../ledger/entities';
import { LedgerBalanceEngine } from '../ledger/ledgerBalanceEngine';
import { MoneyService } from '../money/money';
import { toIsoTimestamp } from '../shared/dateUtils';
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
