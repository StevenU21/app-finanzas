import { AccountService } from '../accounts/accountService';
import type { CreateVariableIncomeDto, UpdateVariableIncomeDto } from '../ledger/commands';
import type { LedgerData, VariableIncomeItem } from '../ledger/entities';
import { LedgerBalanceEngine } from '../ledger/ledgerBalanceEngine';
import { MoneyService } from '../money/money';
import { toIsoTimestamp, tryParseIsoTimestamp } from '../shared/dateUtils';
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

  updateVariableIncome(
    ledger: LedgerData,
    dto: UpdateVariableIncomeDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const index = ledger.variableIncomes.findIndex((item) => item.id === dto.id);
    if (index === -1) {
      return fail('No se encontró el ingreso seleccionado.');
    }
    const existing = ledger.variableIncomes[index]!;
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
        return fail('Ingresa un detalle para el ingreso.');
      }
      if (!isIncomeCategory(dto.category)) {
        return fail('Selecciona una categoría válida.');
      }
      const updatedItem: VariableIncomeItem = {
        ...existing,
        detail: trimmedDetail,
        category: dto.category,
        occurredAt: tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso,
        updatedAt: nowIso,
      };
      const variableIncomes = [...ledger.variableIncomes];
      variableIncomes[index] = updatedItem;
      return ok({ ...ledger, variableIncomes, updatedAt: nowIso });
    }

    const prepared = prepareTransactionEntry({
      ledger,
      accountId: dto.accountId,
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
    const updatedItem: VariableIncomeItem = {
      ...existing,
      accountId: v.account.id,
      accountAmount: v.accountAmount,
      detail: v.detail,
      amountNio: v.amountNio,
      category: v.category,
      occurredAt: v.occurredAt,
      updatedAt: nowIso,
    };

    const variableIncomes = [...ledger.variableIncomes];
    variableIncomes[index] = updatedItem;
    const candidateLedger: LedgerData = {
      ...ledger,
      variableIncomes,
      updatedAt: nowIso,
    };

    const prevAccountBalance = LedgerBalanceEngine.getAccountBalanceNative(
      candidateLedger,
      existing.accountId,
    );
    if (prevAccountBalance && prevAccountBalance.isNegative()) {
      const name = existingAccount?.name ?? 'la cuenta';
      const currency = existingAccount?.currency ?? CurrencyCode.NIO;
      return fail(
        `No puedes editar este ingreso: "${name}" quedaría con saldo negativo (${MoneyService.formatNative(prevAccountBalance, currency)}).`,
      );
    }

    return ok(candidateLedger);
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
