import Decimal from 'decimal.js';
import type { CreateAccountDto, UpdateAccountDto } from '../ledger/commands';
import type { AccountItem, LedgerData } from '../ledger/entities';
import { LedgerBalanceEngine } from '../ledger/ledgerBalanceEngine';
import { ExchangeRateService } from '../money/exchangeRate';
import { MoneyService } from '../money/money';
import { toIsoTimestamp } from '../shared/dateUtils';
import { AccountType, CurrencyCode } from '../shared/enums';
import { createDomainId, fail, ok, type DomainResult } from '../shared/result';
import type { IsoTimestampString } from '../shared/types';

const ZERO = new Decimal(0);
const VALID_ACCOUNT_TYPES = new Set<string>(Object.values(AccountType));

export interface ArchiveOrDeleteAccountResult {
  readonly ledger: LedgerData;
  readonly deleted: boolean;
  readonly accountName: string;
}

export function isAccountType(val: unknown): val is AccountType {
  return typeof val === 'string' && VALID_ACCOUNT_TYPES.has(val);
}

/**
 * Account catalog queries and lifecycle mutations (CRUD & archiving) (SRP).
 * Balance projection lives in LedgerBalanceEngine; FX lives in ExchangeRateService;
 * inter-account transfers live in TransferService.
 */
export const AccountService = {
  getActiveAccounts(ledger: Pick<LedgerData, 'accounts'>): readonly AccountItem[] {
    return ledger.accounts.filter((acc) => !acc.isArchived);
  },

  getArchivedAccounts(ledger: Pick<LedgerData, 'accounts'>): readonly AccountItem[] {
    return ledger.accounts.filter((acc) => Boolean(acc.isArchived));
  },

  getAccountById(ledger: Pick<LedgerData, 'accounts'>, accountId: string): AccountItem | null {
    return ledger.accounts.find((acc) => acc.id === accountId) ?? null;
  },

  getDefaultActiveAccount(ledger: Pick<LedgerData, 'accounts'>): AccountItem | null {
    return this.getActiveAccounts(ledger)[0] ?? null;
  },

  resolveActiveAccount(
    ledger: Pick<LedgerData, 'accounts'>,
    requestedId?: string,
  ): DomainResult<AccountItem> {
    if (requestedId) {
      const found = ledger.accounts.find((acc) => acc.id === requestedId);
      if (!found) {
        return fail('La cuenta seleccionada no existe.');
      }
      if (found.isArchived) {
        return fail(`La cuenta "${found.name}" está archivada. Reactívala en Configuración para usarla.`);
      }
      return ok(found);
    }
    const fallback = this.getDefaultActiveAccount(ledger);
    if (!fallback) {
      return fail('No tienes cuentas activas. Crea una cuenta primero.');
    }
    return ok(fallback);
  },

  addAccount(
    ledger: LedgerData,
    dto: CreateAccountDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para la cuenta.');
    }
    if (!isAccountType(dto.type)) {
      return fail('Selecciona un tipo de cuenta válido.');
    }
    if (dto.currency !== CurrencyCode.NIO && dto.currency !== CurrencyCode.USD) {
      return fail('Selecciona una moneda válida.');
    }

    const duplicate = this.getActiveAccounts(ledger).some(
      (acc) => acc.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      return fail(`Ya existe una cuenta activa llamada "${trimmedName}".`);
    }

    const rawInitial = dto.initialBalanceDisplay.trim();
    const parsedInitial = rawInitial === '' ? ZERO : MoneyService.tryParseNonNegative(rawInitial);
    if (!parsedInitial) {
      return fail('El saldo inicial debe ser un número mayor o igual a cero.');
    }
    const initialDec = MoneyService.quantize(parsedInitial);

    const rateResult = ExchangeRateService.parseOptionalPositiveRate(dto.exchangeRateNioPerUsd);
    if (!rateResult.ok) {
      return rateResult;
    }

    const newAccount: AccountItem = {
      id: createDomainId('acc'),
      name: trimmedName,
      type: dto.type,
      currency: dto.currency,
      initialBalanceNative: MoneyService.toNativeDecimalString(initialDec),
      ...(rateResult.value !== undefined ? { exchangeRateNioPerUsd: rateResult.value } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      accounts: [...ledger.accounts, newAccount],
      updatedAt: nowIso,
    });
  },

  updateAccount(
    ledger: LedgerData,
    dto: UpdateAccountDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const existing = this.getAccountById(ledger, dto.id);
    if (!existing) {
      return fail('No se encontró la cuenta seleccionada.');
    }
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para la cuenta.');
    }
    if (!isAccountType(dto.type)) {
      return fail('Selecciona un tipo de cuenta válido.');
    }

    const duplicate = this.getActiveAccounts(ledger).some(
      (acc) => acc.id !== dto.id && acc.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      return fail(`Ya existe otra cuenta activa llamada "${trimmedName}".`);
    }

    const rawInitial = dto.initialBalanceDisplay.trim();
    const parsedInitial = rawInitial === '' ? ZERO : MoneyService.tryParseNonNegative(rawInitial);
    if (!parsedInitial) {
      return fail('El saldo inicial debe ser un número mayor o igual a cero.');
    }
    const initialDec = MoneyService.quantize(parsedInitial);

    const rateResult = ExchangeRateService.parseOptionalPositiveRate(dto.exchangeRateNioPerUsd);
    if (!rateResult.ok) {
      return rateResult;
    }

    const updatedAccount: AccountItem = {
      ...existing,
      name: trimmedName,
      type: dto.type,
      initialBalanceNative: MoneyService.toNativeDecimalString(initialDec),
      exchangeRateNioPerUsd: rateResult.value,
      updatedAt: nowIso,
    };
    if (rateResult.value === undefined) {
      delete (updatedAccount as { exchangeRateNioPerUsd?: string }).exchangeRateNioPerUsd;
    }

    const candidateLedger: LedgerData = {
      ...ledger,
      accounts: ledger.accounts.map((acc) => (acc.id === dto.id ? updatedAccount : acc)),
      updatedAt: nowIso,
    };

    const nextBalance = LedgerBalanceEngine.getAccountBalanceNative(candidateLedger, dto.id);
    if (nextBalance && nextBalance.isNegative()) {
      return fail(
        `No puedes reducir el saldo inicial: "${trimmedName}" quedaría en ${MoneyService.formatNative(nextBalance, existing.currency)}.`,
      );
    }

    return ok(candidateLedger);
  },

  archiveOrDeleteAccount(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<ArchiveOrDeleteAccountResult> {
    const target = this.getAccountById(ledger, id);
    if (!target) {
      return fail('No se encontró la cuenta seleccionada.');
    }

    const active = this.getActiveAccounts(ledger);
    if (!target.isArchived && active.length <= 1) {
      return fail('Debes mantener al menos una cuenta activa.');
    }

    const summary = LedgerBalanceEngine.calculateAccountBalances(ledger).find((s) => s.account.id === id);
    const balanceDec = summary ? MoneyService.parseDecimal(summary.balanceNative) : ZERO;
    if (!balanceDec.isZero()) {
      return fail(
        `Traslada el saldo de "${target.name}" (${MoneyService.formatNative(balanceDec, target.currency)}) antes de archivarla o eliminarla.`,
      );
    }

    const hasHistory = summary?.hasTransactions ?? false;
    if (!hasHistory) {
      return ok({
        ledger: {
          ...ledger,
          accounts: ledger.accounts.filter((acc) => acc.id !== id),
          updatedAt: nowIso,
        },
        deleted: true,
        accountName: target.name,
      });
    }

    return ok({
      ledger: {
        ...ledger,
        accounts: ledger.accounts.map((acc) =>
          acc.id === id ? { ...acc, isArchived: true, updatedAt: nowIso } : acc,
        ),
        updatedAt: nowIso,
      },
      deleted: false,
      accountName: target.name,
    });
  },

  unarchiveAccount(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = this.getAccountById(ledger, id);
    if (!target) {
      return fail('No se encontró la cuenta seleccionada.');
    }
    const duplicate = this.getActiveAccounts(ledger).some(
      (acc) => acc.id !== id && acc.name.toLowerCase() === target.name.toLowerCase(),
    );
    if (duplicate) {
      return fail(
        `Ya existe una cuenta activa llamada "${target.name}". Renombra la cuenta activa antes de reactivar esta.`,
      );
    }
    const nextAccount: AccountItem = {
      ...target,
      isArchived: false,
      updatedAt: nowIso,
    };
    return ok({
      ...ledger,
      accounts: ledger.accounts.map((acc) => (acc.id === id ? nextAccount : acc)),
      updatedAt: nowIso,
    });
  },
};
