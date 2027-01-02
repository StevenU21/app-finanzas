import Decimal from 'decimal.js';
import { AccountService } from './accountService';
import { MONTH_NAMES_SHORT, toIsoTimestamp } from './dateUtils';
import type {
  AddGoalContributionDto,
  BudgetState,
  CreateGoalDto,
  GoalContribution,
  GoalItem,
  GoalTimeline,
  IsoTimestampString,
  NioDecimalString,
} from './dtos';
import { CurrencyCode } from './enums';
import { MoneyService } from './money';
import { createDomainId, fail, formatOriginDecimal, ok, type DomainResult } from './result';

const ZERO = new Decimal(0);

export interface AddContributionResult {
  readonly state: BudgetState;
  readonly goalName: string;
  readonly accountName: string;
  readonly accountCurrency: CurrencyCode;
  readonly deductedNative: string;
  readonly addedNio: NioDecimalString;
  readonly completed: boolean;
  readonly wasCapped: boolean;
}

export const GoalService = {
  calculateGoalTime(
    targetNio: NioDecimalString,
    monthlyNio: NioDecimalString,
    savedNio: NioDecimalString = MoneyService.toBaseNioString(ZERO),
    now: Date = new Date(),
  ): GoalTimeline {
    const target = MoneyService.toNonNegativeDecimal(targetNio);
    const monthly = MoneyService.toNonNegativeDecimal(monthlyNio);
    const saved = MoneyService.toNonNegativeDecimal(savedNio);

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

  getNextClosestGoal(state: BudgetState, now: Date = new Date()): GoalItem | null {
    const activeGoals = state.goals.filter((g) => {
      const saved = MoneyService.parseDecimal(g.savedNio);
      const target = MoneyService.parseDecimal(g.targetNio);
      return saved.lessThan(target);
    });

    if (activeGoals.length === 0) {
      return null;
    }

    const sorted = [...activeGoals].sort((a, b) => {
      const aTime = this.calculateGoalTime(a.targetNio, a.monthlyNio, a.savedNio, now).monthsCeil;
      const bTime = this.calculateGoalTime(b.targetNio, b.monthlyNio, b.savedNio, now).monthsCeil;
      if (aTime !== bTime) {
        return aTime - bTime;
      }

      const aSaved = MoneyService.toNonNegativeDecimal(a.savedNio);
      const aTarget = MoneyService.toNonNegativeDecimal(a.targetNio);
      const bSaved = MoneyService.toNonNegativeDecimal(b.savedNio);
      const bTarget = MoneyService.toNonNegativeDecimal(b.targetNio);

      const aPct = aTarget.greaterThan(0) ? aSaved.div(aTarget) : ZERO;
      const bPct = bTarget.greaterThan(0) ? bSaved.div(bTarget) : ZERO;
      if (!aPct.equals(bPct)) {
        return bPct.comparedTo(aPct);
      }

      const aRem = Decimal.max(0, aTarget.minus(aSaved));
      const bRem = Decimal.max(0, bTarget.minus(bSaved));
      return aRem.comparedTo(bRem);
    });

    return sorted[0] ?? null;
  },

  addGoal(
    state: BudgetState,
    dto: CreateGoalDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const trimmedName = dto.name.trim();
    if (!trimmedName) {
      return fail('Ingresa un nombre para tu meta.');
    }
    const targetDisplay = MoneyService.parseDecimal(dto.targetDisplay);
    if (targetDisplay.lessThanOrEqualTo(0)) {
      return fail('El precio total debe ser mayor que cero.');
    }

    const monthlyRaw = dto.monthlyDisplay.trim();
    let monthlyDisplay = ZERO;
    if (monthlyRaw !== '') {
      const parsedMonthly = MoneyService.tryParseNonNegative(monthlyRaw);
      if (!parsedMonthly) {
        return fail('La referencia mensual debe ser un número mayor o igual a cero.');
      }
      monthlyDisplay = parsedMonthly;
    }

    const savedDisplay = MoneyService.toNonNegativeDecimal(dto.savedDisplay);

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const targetNioDec = MoneyService.parseDecimal(
      MoneyService.toBaseNio(targetDisplay, state.displayCurrency, rate),
    );
    const monthlyNio = MoneyService.toBaseNio(monthlyDisplay, state.displayCurrency, rate);
    const rawSavedNioDec = MoneyService.parseDecimal(
      MoneyService.toBaseNio(savedDisplay, state.displayCurrency, rate),
    );
    const cappedSavedNio = MoneyService.toBaseNioString(Decimal.min(rawSavedNioDec, targetNioDec));

    const newGoal: GoalItem = {
      id: createDomainId('goal'),
      name: trimmedName,
      targetNio: MoneyService.toBaseNioString(targetNioDec),
      monthlyNio,
      savedNio: cappedSavedNio,
      contributions: [],
      originalCurrency: state.displayCurrency,
      originalTarget: formatOriginDecimal(targetDisplay),
      ...(monthlyDisplay.greaterThan(0) ? { originalMonthly: formatOriginDecimal(monthlyDisplay) } : {}),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return ok({
      ...state,
      goals: [...state.goals, newGoal],
      updatedAt: nowIso,
    });
  },

  updateGoalMonthly(
    state: BudgetState,
    id: string,
    monthlyDisplay: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<BudgetState> {
    const parsed = MoneyService.tryParseNonNegative(monthlyDisplay);
    if (!parsed) {
      return fail('La cuota mensual debe ser un número mayor o igual a cero.');
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const monthlyNio = MoneyService.toBaseNio(parsed, state.displayCurrency, rate);

    return ok({
      ...state,
      goals: state.goals.map((goal) =>
        goal.id === id
          ? {
              ...goal,
              monthlyNio,
              originalCurrency: state.displayCurrency,
              originalMonthly: formatOriginDecimal(parsed),
              recordedExchangeRate: state.exchangeRateNioPerUsd,
              updatedAt: nowIso,
            }
          : goal,
      ),
      updatedAt: nowIso,
    });
  },

  addContributionToGoal(
    state: BudgetState,
    dto: AddGoalContributionDto,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<AddContributionResult> {
    const targetGoal = state.goals.find((g) => g.id === dto.goalId);
    if (!targetGoal) {
      return fail('No se encontró la meta seleccionada.');
    }

    const saved = MoneyService.toNonNegativeDecimal(targetGoal.savedNio);
    const target = MoneyService.toNonNegativeDecimal(targetGoal.targetNio);
    if (saved.greaterThanOrEqualTo(target)) {
      return fail('Esta meta ya fue completada.');
    }

    const parsedNativeAmount = MoneyService.tryParseNonNegative(dto.amountDisplay);
    if (!parsedNativeAmount || parsedNativeAmount.lessThanOrEqualTo(0)) {
      return fail('Ingresa un monto mayor que cero para abonar.');
    }

    const accRes = AccountService.resolveActiveAccount(state, dto.accountId);
    if (!accRes.ok) {
      return accRes;
    }
    const account = accRes.value;
    const effectiveRateStr = AccountService.getEffectiveRateString(account, state);
    const effectiveRate = MoneyService.parseDecimal(effectiveRateStr);
    const requestedNioDec = MoneyService.parseDecimal(
      MoneyService.toBaseNio(parsedNativeAmount, account.currency, effectiveRate),
    );
    if (requestedNioDec.lessThanOrEqualTo(0)) {
      return fail('Ingresa un monto mayor que cero para abonar.');
    }

    const remaining = target.minus(saved);
    const wasCapped = requestedNioDec.greaterThan(remaining);
    const added = Decimal.min(remaining, requestedNioDec);
    const deductedNative = wasCapped
      ? MoneyService.fromBaseNio(added, account.currency, effectiveRate)
      : parsedNativeAmount;

    const available = AccountService.getAccountBalanceNative(state, account.id) ?? ZERO;
    if (deductedNative.greaterThan(available)) {
      return fail(
        `Fondos insuficientes en "${account.name}". Disponible: ${MoneyService.formatNative(available, account.currency)}.`,
      );
    }

    const nextSaved = saved.plus(added);
    const completed = nextSaved.greaterThanOrEqualTo(target);

    const addedNio = MoneyService.toBaseNioString(added);
    const nextSavedNio = MoneyService.toBaseNioString(nextSaved);
    const trimmedNote = dto.note?.trim() ?? '';

    const contribution: GoalContribution = {
      id: createDomainId('contrib'),
      accountId: account.id,
      accountAmount: deductedNative.toFixed(4),
      amountNio: addedNio,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      originalCurrency: account.currency,
      originalAmount: formatOriginDecimal(deductedNative),
      recordedExchangeRate: effectiveRateStr,
      createdAt: dto.occurredAtIso,
    };

    const nextState: BudgetState = {
      ...state,
      goals: state.goals.map((g) =>
        g.id === dto.goalId
          ? {
              ...g,
              savedNio: nextSavedNio,
              contributions: [...g.contributions, contribution],
              updatedAt: nowIso,
            }
          : g,
      ),
      updatedAt: nowIso,
    };

    return ok({
      state: nextState,
      goalName: targetGoal.name,
      accountName: account.name,
      accountCurrency: account.currency,
      deductedNative: deductedNative.toFixed(4),
      addedNio,
      completed,
      wasCapped,
    });
  },

  deleteGoal(state: BudgetState, id: string, nowIso: IsoTimestampString = toIsoTimestamp()): BudgetState {
    return {
      ...state,
      goals: state.goals.filter((g) => g.id !== id),
      updatedAt: nowIso,
    };
  },
};
