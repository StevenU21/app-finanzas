import Decimal from 'decimal.js';
import { AccountService } from './accountService';
import { MONTH_NAMES_SHORT, toIsoTimestamp, tryParseIsoTimestamp } from './dateUtils';
import {
  DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  type AccountItem,
  type AddGoalContributionDto,
  type CreateGoalDto,
  type DecimalAmountString,
  type GoalContribution,
  type GoalItem,
  type GoalTimeline,
  type IsoTimestampString,
  type LedgerData,
  type NioDecimalString,
} from './dtos';
import { CurrencyCode, GoalStatus } from './enums';
import { MoneyService } from './money';
import { createDomainId, fail, ok, type DomainResult } from './result';

const ZERO = new Decimal(0);
const VALID_GOAL_STATUSES = new Set<string>(Object.values(GoalStatus));

export interface GoalNativeTotals {
  readonly currency: CurrencyCode;
  readonly targetNative: Decimal;
  readonly monthlyNative: Decimal;
  readonly initialSavedNative: Decimal;
  readonly contributionsNative: Decimal;
  readonly savedNative: Decimal;
  readonly remainingNative: Decimal;
  readonly progressPct: number;
  readonly completed: boolean;
}

export interface GoalContributionPreview {
  readonly goal: GoalItem;
  readonly account: AccountItem;
  readonly effectiveRateStr: string;
  readonly deductedNative: Decimal;
  readonly addedGoalNative: Decimal;
  readonly addedNio: NioDecimalString;
  readonly nextSavedNative: Decimal;
  readonly targetNative: Decimal;
  readonly nextPct: number;
  readonly completed: boolean;
  readonly wasCapped: boolean;
  readonly availableNative: Decimal;
  readonly hasSufficientFunds: boolean;
}

export interface AddContributionResult {
  readonly ledger: LedgerData;
  readonly contributionId: string;
  readonly goalId: string;
  readonly goalName: string;
  readonly accountName: string;
  readonly accountCurrency: CurrencyCode;
  readonly deductedNative: DecimalAmountString;
  readonly addedNio: NioDecimalString;
  readonly completed: boolean;
  readonly wasCapped: boolean;
}

export interface ArchiveOrDeleteGoalResult {
  readonly ledger: LedgerData;
  readonly deleted: boolean;
  readonly goal: GoalItem;
}

export function isGoalStatus(val: unknown): val is GoalStatus {
  return typeof val === 'string' && VALID_GOAL_STATUSES.has(val);
}

function convertBetweenCurrencies(
  amount: Decimal,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rateNioPerUsd: Decimal,
): Decimal {
  if (fromCurrency === toCurrency) {
    return amount;
  }
  return AccountService.convertTransferAmount(amount, fromCurrency, toCurrency, rateNioPerUsd);
}

export const GoalService = {
  getActiveGoals(ledger: Pick<LedgerData, 'goals'>): readonly GoalItem[] {
    return ledger.goals.filter((g) => g.status !== GoalStatus.ARCHIVED);
  },

  getArchivedGoals(ledger: Pick<LedgerData, 'goals'>): readonly GoalItem[] {
    return ledger.goals.filter((g) => g.status === GoalStatus.ARCHIVED);
  },

  getGoalNativeTotals(goal: GoalItem): GoalNativeTotals {
    const targetNative = MoneyService.quantize(MoneyService.toNonNegativeDecimal(goal.targetNative));
    const monthlyNative = MoneyService.quantize(MoneyService.toNonNegativeDecimal(goal.monthlyNative));
    const initialSavedNative = MoneyService.quantize(MoneyService.toNonNegativeDecimal(goal.initialSavedNative));

    let contributionsNative = ZERO;
    for (const contrib of goal.contributions) {
      contributionsNative = contributionsNative.plus(
        MoneyService.quantize(MoneyService.toNonNegativeDecimal(contrib.goalAmountNative)),
      );
    }

    const rawSaved = MoneyService.quantize(initialSavedNative.plus(contributionsNative));
    const savedNative = targetNative.greaterThan(0) ? Decimal.min(targetNative, rawSaved) : ZERO;
    const remainingNative = MoneyService.quantize(Decimal.max(ZERO, targetNative.minus(savedNative)));
    const completed = targetNative.greaterThan(0) && remainingNative.isZero();
    const progressPct = targetNative.greaterThan(0)
      ? Decimal.min(100, savedNative.div(targetNative).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)).toNumber()
      : 0;

    return {
      currency: goal.currency,
      targetNative,
      monthlyNative,
      initialSavedNative,
      contributionsNative,
      savedNative,
      remainingNative,
      progressPct,
      completed,
    };
  },

  toDisplayCurrency(
    nativeAmount: Decimal,
    goalCurrency: CurrencyCode,
    displayCurrency: CurrencyCode,
    rateNioPerUsd: Decimal,
  ): Decimal {
    return convertBetweenCurrencies(nativeAmount, goalCurrency, displayCurrency, rateNioPerUsd);
  },

  calculateGoalTime(
    targetAmount: string,
    monthlyAmount: string,
    savedAmount: string = MoneyService.toBaseNioString(ZERO),
    now: Date = new Date(),
  ): GoalTimeline {
    const target = MoneyService.toNonNegativeDecimal(targetAmount);
    const monthly = MoneyService.toNonNegativeDecimal(monthlyAmount);
    const saved = MoneyService.toNonNegativeDecimal(savedAmount);

    const remaining = Decimal.max(0, target.minus(saved));
    if (remaining.isZero()) {
      return {
        completed: true,
        monthsCeil: 0,
        label: '¡Completada!',
        dateLabel: 'Lista para comprar',
      };
    }

    if (monthly.lessThanOrEqualTo(0)) {
      return {
        completed: false,
        monthsCeil: Infinity,
        label: 'A tu ritmo',
        dateLabel: 'Abonos libres',
      };
    }

    const monthsCeil = remaining.div(monthly).ceil().toNumber();
    let label = '';
    if (monthsCeil < 12) {
      label = monthsCeil === 1 ? '1 mes' : `${monthsCeil} meses`;
    } else {
      const years = Math.floor(monthsCeil / 12);
      const remMonths = monthsCeil % 12;
      const yearStr = years === 1 ? '1 año' : `${years} años`;
      const monthStr = remMonths > 0 ? ` y ${remMonths}m` : '';
      label = `${yearStr}${monthStr}`;
    }

    // Anchor on day 1 so adding months on day 29-31 never overflows to the following month.
    const targetDate = new Date(now.getFullYear(), now.getMonth() + monthsCeil, 1);
    const monthName = MONTH_NAMES_SHORT[targetDate.getMonth()] ?? 'Ene';
    const dateLabel = `${monthName} ${targetDate.getFullYear()}`;

    return {
      completed: false,
      monthsCeil,
      label,
      dateLabel,
    };
  },

  addGoal(
    ledger: LedgerData,
    dto: CreateGoalDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    defaultCurrency: CurrencyCode = CurrencyCode.NIO,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para tu meta.');
    }

    const parsedTarget = MoneyService.tryParseNonNegative(dto.targetDisplay);
    const targetNative = parsedTarget ? MoneyService.quantize(parsedTarget) : ZERO;
    if (targetNative.lessThanOrEqualTo(0)) {
      return fail('El precio total debe ser mayor que cero.');
    }

    const monthlyRaw = dto.monthlyDisplay.trim();
    let monthlyNative = ZERO;
    if (monthlyRaw !== '') {
      const parsedMonthly = MoneyService.tryParseNonNegative(monthlyRaw);
      if (!parsedMonthly) {
        return fail('La referencia mensual debe ser un número mayor o igual a cero.');
      }
      monthlyNative = MoneyService.quantize(parsedMonthly);
    }

    const savedRaw = dto.savedDisplay.trim();
    let savedNativeInput = ZERO;
    if (savedRaw !== '') {
      const parsedSaved = MoneyService.tryParseNonNegative(savedRaw);
      if (!parsedSaved) {
        return fail('El ahorro inicial debe ser un número mayor o igual a cero.');
      }
      savedNativeInput = MoneyService.quantize(parsedSaved);
    }

    const goalCurrency = dto.currency ?? defaultCurrency;
    const rate = MoneyService.parseDecimal(globalExchangeRate);
    const cappedSavedNative = Decimal.min(savedNativeInput, targetNative);

    const targetNio = MoneyService.toBaseNio(targetNative, goalCurrency, rate);
    const monthlyNio = MoneyService.toBaseNio(monthlyNative, goalCurrency, rate);
    const savedNio = MoneyService.toBaseNio(cappedSavedNative, goalCurrency, rate);
    const status = cappedSavedNative.greaterThanOrEqualTo(targetNative)
      ? GoalStatus.COMPLETED
      : GoalStatus.ACTIVE;

    const newGoal: GoalItem = {
      id: createDomainId('goal'),
      name: trimmedName,
      currency: goalCurrency,
      status,
      targetNative: MoneyService.toNativeDecimalString(targetNative),
      monthlyNative: MoneyService.toNativeDecimalString(monthlyNative),
      initialSavedNative: MoneyService.toNativeDecimalString(cappedSavedNative),
      targetNio,
      monthlyNio,
      savedNio,
      contributions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      goals: [...ledger.goals, newGoal],
      updatedAt: nowIso,
    });
  },

  updateGoalMonthly(
    ledger: LedgerData,
    id: string,
    monthlyDisplay: string,
    displayCurrency: CurrencyCode = CurrencyCode.NIO,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const existing = ledger.goals.find((g) => g.id === id);
    if (!existing) {
      return fail('No se encontró la meta seleccionada.');
    }

    const parsed = MoneyService.tryParseNonNegative(monthlyDisplay);
    if (!parsed) {
      return fail('La cuota mensual debe ser un número mayor o igual a cero.');
    }

    const rate = MoneyService.parseDecimal(globalExchangeRate);
    const monthlyNative = MoneyService.quantize(
      convertBetweenCurrencies(parsed, displayCurrency, existing.currency, rate),
    );
    const monthlyNio = MoneyService.toBaseNio(monthlyNative, existing.currency, rate);

    return ok({
      ...ledger,
      goals: ledger.goals.map((goal) =>
        goal.id === id
          ? {
              ...goal,
              monthlyNative: MoneyService.toNativeDecimalString(monthlyNative),
              monthlyNio,
              updatedAt: nowIso,
            }
          : goal,
      ),
      updatedAt: nowIso,
    });
  },

  previewContribution(
    ledger: LedgerData,
    goalId: string,
    accountId: string | undefined,
    amountDisplay: string,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
  ): DomainResult<GoalContributionPreview> {
    const targetGoal = ledger.goals.find((g) => g.id === goalId);
    if (!targetGoal) {
      return fail('No se encontró la meta seleccionada.');
    }
    if (targetGoal.status === GoalStatus.ARCHIVED) {
      return fail('Esta meta está archivada. Reactívala antes de abonar.');
    }

    const totals = this.getGoalNativeTotals(targetGoal);
    if (totals.completed || totals.remainingNative.lessThanOrEqualTo(0)) {
      return fail('Esta meta ya fue completada.');
    }

    const parsedNative = MoneyService.tryParseNonNegative(amountDisplay);
    const quantizedNative = parsedNative ? MoneyService.quantize(parsedNative) : ZERO;
    if (!parsedNative || quantizedNative.lessThanOrEqualTo(0)) {
      return fail('Ingresa un monto mayor que cero para abonar.');
    }

    const accRes = AccountService.resolveActiveAccount(ledger, accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const account = accRes.value;
    const effectiveRateStr = AccountService.getEffectiveRateString(account, globalExchangeRate);
    const effectiveRate = MoneyService.parseDecimal(effectiveRateStr);

    const requestedGoalNative = MoneyService.quantize(
      convertBetweenCurrencies(quantizedNative, account.currency, targetGoal.currency, effectiveRate),
    );
    if (requestedGoalNative.lessThanOrEqualTo(0)) {
      return fail('El monto es demasiado pequeño para abonarlo a esta meta.');
    }

    const wasCapped = requestedGoalNative.greaterThan(totals.remainingNative);
    const addedGoalNative = wasCapped ? totals.remainingNative : requestedGoalNative;
    const deductedNative = wasCapped
      ? MoneyService.quantize(
          convertBetweenCurrencies(addedGoalNative, targetGoal.currency, account.currency, effectiveRate),
        )
      : quantizedNative;

    if (deductedNative.lessThanOrEqualTo(0)) {
      return fail('El monto restante es demasiado pequeño para descontarlo desde esta cuenta.');
    }

    const addedNio = MoneyService.toBaseNio(deductedNative, account.currency, effectiveRate);
    if (MoneyService.parseDecimal(addedNio).lessThanOrEqualTo(0)) {
      return fail('Ingresa un monto mayor que cero para abonar.');
    }

    const availableNative = MoneyService.quantize(AccountService.getAccountBalanceNative(ledger, account.id) ?? ZERO);
    const hasSufficientFunds = !deductedNative.greaterThan(availableNative);

    const nextSavedNative = Decimal.min(totals.targetNative, totals.savedNative.plus(addedGoalNative));
    const completed = nextSavedNative.greaterThanOrEqualTo(totals.targetNative);
    const nextPct = totals.targetNative.greaterThan(0)
      ? Decimal.min(
          100,
          nextSavedNative.div(totals.targetNative).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP),
        ).toNumber()
      : 0;

    return ok({
      goal: targetGoal,
      account,
      effectiveRateStr,
      deductedNative,
      addedGoalNative,
      addedNio,
      nextSavedNative,
      targetNative: totals.targetNative,
      nextPct,
      completed,
      wasCapped,
      availableNative,
      hasSufficientFunds,
    });
  },

  addContributionToGoal(
    ledger: LedgerData,
    dto: AddGoalContributionDto,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<AddContributionResult> {
    const previewRes = this.previewContribution(
      ledger,
      dto.goalId,
      dto.accountId,
      dto.amountDisplay,
      globalExchangeRate,
    );
    if (!previewRes.ok) {
      return previewRes;
    }

    const preview = previewRes.value;
    if (!preview.hasSufficientFunds) {
      return fail(
        `Fondos insuficientes en "${preview.account.name}". Disponible: ${MoneyService.formatNative(preview.availableNative, preview.account.currency)}.`,
      );
    }

    const occurredAt = tryParseIsoTimestamp(dto.occurredAtIso) ?? nowIso;
    const trimmedNote = dto.note?.trim() ?? '';
    const contributionId = createDomainId('contrib');

    const contribution: GoalContribution = {
      id: contributionId,
      accountId: preview.account.id,
      accountAmount: MoneyService.toNativeDecimalString(preview.deductedNative),
      goalAmountNative: MoneyService.toNativeDecimalString(preview.addedGoalNative),
      amountNio: preview.addedNio,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      createdAt: occurredAt,
    };

    const globalRate = MoneyService.parseDecimal(globalExchangeRate);
    const nextSavedNio = MoneyService.toBaseNio(preview.nextSavedNative, preview.goal.currency, globalRate);
    const nextStatus = preview.completed ? GoalStatus.COMPLETED : GoalStatus.ACTIVE;

    const nextLedger: LedgerData = {
      ...ledger,
      goals: ledger.goals.map((g) =>
        g.id === dto.goalId
          ? {
              ...g,
              status: nextStatus,
              savedNio: nextSavedNio,
              contributions: [...g.contributions, contribution],
              updatedAt: nowIso,
            }
          : g,
      ),
      updatedAt: nowIso,
    };

    return ok({
      ledger: nextLedger,
      contributionId,
      goalId: preview.goal.id,
      goalName: preview.goal.name,
      accountName: preview.account.name,
      accountCurrency: preview.account.currency,
      deductedNative: MoneyService.toNativeDecimalString(preview.deductedNative),
      addedNio: preview.addedNio,
      completed: preview.completed,
      wasCapped: preview.wasCapped,
    });
  },

  removeContributionFromGoal(
    ledger: LedgerData,
    goalId: string,
    contributionId: string,
    globalExchangeRate: string = DEFAULT_EXCHANGE_RATE_NIO_PER_USD,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const goal = ledger.goals.find((g) => g.id === goalId);
    if (!goal) {
      return fail('No se encontró la meta seleccionada.');
    }
    const exists = goal.contributions.some((c) => c.id === contributionId);
    if (!exists) {
      return fail('No se encontró el abono seleccionado.');
    }

    const remainingContributions = goal.contributions.filter((c) => c.id !== contributionId);
    const candidateGoal: GoalItem = {
      ...goal,
      contributions: remainingContributions,
    };
    const nextTotals = this.getGoalNativeTotals(candidateGoal);
    const globalRate = MoneyService.parseDecimal(globalExchangeRate);
    const nextStatus =
      goal.status === GoalStatus.ARCHIVED
        ? GoalStatus.ARCHIVED
        : nextTotals.completed
          ? GoalStatus.COMPLETED
          : GoalStatus.ACTIVE;

    const updatedGoal: GoalItem = {
      ...candidateGoal,
      status: nextStatus,
      savedNio: MoneyService.toBaseNio(nextTotals.savedNative, goal.currency, globalRate),
      updatedAt: nowIso,
    };

    return ok({
      ...ledger,
      goals: ledger.goals.map((g) => (g.id === goalId ? updatedGoal : g)),
      updatedAt: nowIso,
    });
  },

  archiveOrDeleteGoal(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<ArchiveOrDeleteGoalResult> {
    const target = ledger.goals.find((g) => g.id === id);
    if (!target) {
      return fail('No se encontró la meta seleccionada.');
    }

    // Goals without contributions have zero ledger impact -> safe to delete permanently
    if (target.contributions.length === 0) {
      return ok({
        ledger: {
          ...ledger,
          goals: ledger.goals.filter((g) => g.id !== id),
          updatedAt: nowIso,
        },
        deleted: true,
        goal: target,
      });
    }

    // Goals with contributions MUST be archived by default to prevent phantom account refunds
    // and preserve historical analytics.
    return ok({
      ledger: {
        ...ledger,
        goals: ledger.goals.map((g) =>
          g.id === id ? { ...g, status: GoalStatus.ARCHIVED, updatedAt: nowIso } : g,
        ),
        updatedAt: nowIso,
      },
      deleted: false,
      goal: target,
    });
  },

  unarchiveGoal(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = ledger.goals.find((g) => g.id === id);
    if (!target) {
      return fail('No se encontró la meta seleccionada.');
    }
    const totals = this.getGoalNativeTotals(target);
    const nextStatus = totals.completed ? GoalStatus.COMPLETED : GoalStatus.ACTIVE;

    return ok({
      ...ledger,
      goals: ledger.goals.map((g) =>
        g.id === id ? { ...g, status: nextStatus, updatedAt: nowIso } : g,
      ),
      updatedAt: nowIso,
    });
  },

  refundAndDeleteGoal(
    ledger: LedgerData,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    const target = ledger.goals.find((g) => g.id === id);
    if (!target) {
      return fail('No se encontró la meta seleccionada.');
    }

    const totals = this.getGoalNativeTotals(target);
    if (totals.completed) {
      return fail('No puedes reembolsar una meta completada; mantenla archivada para conservar el historial.');
    }

    for (const contrib of target.contributions) {
      const account = AccountService.getAccountById(ledger, contrib.accountId);
      if (!account) {
        return fail('No se encontró la cuenta origen de uno de los abonos.');
      }
      if (account.isArchived) {
        return fail(
          `Reactiva la cuenta "${account.name}" antes de reembolsar los abonos de esta meta.`,
        );
      }
    }

    return ok({
      ...ledger,
      goals: ledger.goals.filter((g) => g.id !== id),
      updatedAt: nowIso,
    });
  },

  restoreGoal(
    ledger: LedgerData,
    goal: GoalItem,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<LedgerData> {
    if (ledger.goals.some((g) => g.id === goal.id)) {
      return fail('Esta meta ya existe.');
    }

    // Verify restoring contributions cannot overdraft any account
    if (goal.contributions.length > 0) {
      const totalsByAccount = new Map<string, Decimal>();
      for (const contrib of goal.contributions) {
        const acc = AccountService.getAccountById(ledger, contrib.accountId);
        if (!acc || acc.isArchived) {
          return fail('No se puede restaurar la meta porque una cuenta origen ya no está activa.');
        }
        const prev = totalsByAccount.get(contrib.accountId) ?? ZERO;
        totalsByAccount.set(
          contrib.accountId,
          prev.plus(MoneyService.quantize(MoneyService.toNonNegativeDecimal(contrib.accountAmount))),
        );
      }

      for (const [accountId, required] of totalsByAccount.entries()) {
        const available = MoneyService.quantize(AccountService.getAccountBalanceNative(ledger, accountId) ?? ZERO);
        if (required.greaterThan(available)) {
          const acc = AccountService.getAccountById(ledger, accountId);
          return fail(
            `No se puede restaurar la meta: fondos insuficientes en "${acc?.name ?? 'cuenta'}".`,
          );
        }
      }
    }

    return ok({
      ...ledger,
      goals: [...ledger.goals, { ...goal, updatedAt: nowIso }],
      updatedAt: nowIso,
    });
  },
};
