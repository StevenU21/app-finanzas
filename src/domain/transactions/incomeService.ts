import { AccountService } from '../accounts/accountService';
import type { CreateVariableIncomeDto } from '../ledger/commands';
import type { LedgerData, VariableIncomeItem } from '../ledger/entities';
import { LedgerBalanceEngine } from '../ledger/ledgerBalanceEngine';
import { MoneyService } from '../money/money';
import { toIsoTimestamp } from '../shared/dateUtils';
import { CurrencyCode } from '../shared/enums';
import { createDomainId, fail, ok, type DomainResult } from '../shared/result';
import { DEFAULT_EXCHANGE_RATE_NIO_PER_USD, type IsoTimestampString } from '../shared/types';
import { isIncomeCategory } from './incomeCategories';
import { prepareTransactionEntry } from './transactionHelper';

export const IncomeService = {
  addVariableIncome(
    ledger: LedgerData,
    dto: CreateVariableIncomeDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const prepared = prepareTransactionEntry({
      ledger,
      ...(dto.accountId !== undefined ? { accountId: dto.accountId } : {}),
      detail: dto.detail,
      emptyDetailError: 'Ingresa un detalle para el ingreso.',
      category: dto.category,
      isValidCategory: isIncomeCategory,
      amountDisplay: dto.amountDisplay,
      occurredAtIso: dto.occurredAtIso,
      globalExchangeRate,
      nowIso,
    });
    if (!prepared.ok) {
      return prepared;
    }

    const v = prepared.value;
    const newItem: VariableIncomeItem = {
      id: createDomainId('vinc'),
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
      variableIncomes: [...ledger.variableIncomes, newItem],
      updatedAt: nowIso,
    });
  },

  deleteVariableIncome(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = ledger.variableIncomes.find((item) => item.id === id);
    if (!target) {
      return fail('No se encontró el ingreso seleccionado.');
    }

    const candidateLedger: LedgerData = {
      ...ledger,
      variableIncomes: ledger.variableIncomes.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };

    const nextBalance = LedgerBalanceEngine.getAccountBalanceNative(candidateLedger, target.accountId);
    if (nextBalance && nextBalance.isNegative()) {
      const account = AccountService.getAccountById(ledger, target.accountId);
      const name = account?.name ?? 'la cuenta';
      const currency = account?.currency ?? CurrencyCode.NIO;
      return fail(
        `No puedes eliminar este ingreso: "${name}" quedaría con saldo negativo (${MoneyService.formatNative(nextBalance, currency)}).`,
      );
    }

    return ok(candidateLedger);
  },

  restoreVariableIncome(
    ledger: LedgerData,
    item: VariableIncomeItem,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    if (ledger.variableIncomes.some((v) => v.id === item.id)) {
      return fail('Este ingreso ya existe.');
    }
    const accRes = AccountService.resolveActiveAccount(ledger, item.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    return ok({
      ...ledger,
      variableIncomes: [...ledger.variableIncomes, { ...item, updatedAt: nowIso }],
      updatedAt: nowIso,
    });
  },
};
