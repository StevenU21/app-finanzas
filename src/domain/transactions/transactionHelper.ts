import type Decimal from 'decimal.js';
import { AccountService } from '../accounts/accountService';
import type { AccountItem, LedgerData } from '../ledger/entities';
import { ExchangeRateService } from '../money/exchangeRate';
import { MoneyService } from '../money/money';
import { tryParseIsoTimestamp } from '../shared/dateUtils';
import { fail, ok, type DomainResult } from '../shared/result';
import type { DecimalAmountString, IsoTimestampString, NioDecimalString } from '../shared/types';

export interface ValidatedTransactionBase<C extends string> {
  readonly account: AccountItem;
  readonly detail: string;
  readonly category: C;
  readonly quantizedAmount: Decimal;
  readonly accountAmount: DecimalAmountString;
  readonly amountNio: NioDecimalString;
  readonly occurredAt: IsoTimestampString;
}

/**
 * Shared validation, quantization, and base-NIO conversion helper for Income & Expense creation (DRY + OCP).
 */
export function prepareTransactionEntry<C extends string>(opts: {
  readonly ledger: LedgerData;
  readonly accountId?: string;
  readonly detail: string;
  readonly emptyDetailError: string;
  readonly category: C;
  readonly isValidCategory: (val: unknown) => val is C;
  readonly amountDisplay: string;
  readonly occurredAtIso: IsoTimestampString;
  readonly globalExchangeRate: string;
  readonly nowIso: IsoTimestampString;
  readonly validateFunds?: (account: AccountItem, quantizedAmount: Decimal) => string | null;
}): DomainResult<ValidatedTransactionBase<C>> {
  const trimmedDetail = opts.detail.trim();
  if (!trimmedDetail) {
    return fail(opts.emptyDetailError);
  }
  if (!opts.isValidCategory(opts.category)) {
    return fail('Selecciona una categoría válida.');
  }

  const parsedAmount = MoneyService.tryParseNonNegative(opts.amountDisplay);
  const quantizedAmount = parsedAmount ? MoneyService.quantize(parsedAmount) : null;
  if (!quantizedAmount || quantizedAmount.lessThanOrEqualTo(0)) {
    return fail('El monto debe ser mayor que cero.');
  }

  const accRes = AccountService.resolveActiveAccount(opts.ledger, opts.accountId);
  if (!accRes.ok) {
    return accRes;
  }
  const account = accRes.value;

  const fundsError = opts.validateFunds?.(account, quantizedAmount);
  if (fundsError) {
    return fail(fundsError);
  }

  const effectiveRate = ExchangeRateService.getEffectiveRate(account, opts.globalExchangeRate);
  const amountNio = MoneyService.toBaseNio(quantizedAmount, account.currency, effectiveRate);
  if (MoneyService.parseDecimal(amountNio).lessThanOrEqualTo(0)) {
    return fail('El monto es demasiado pequeño para registrar.');
  }

  const occurredAt = tryParseIsoTimestamp(opts.occurredAtIso) ?? opts.nowIso;

  return ok({
    account,
    detail: trimmedDetail,
    category: opts.category,
    quantizedAmount,
    accountAmount: MoneyService.toNativeDecimalString(quantizedAmount),
    amountNio,
    occurredAt,
  });
}
