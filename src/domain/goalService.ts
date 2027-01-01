import Decimal from 'decimal.js';
import { MONTH_NAMES_SHORT, toIsoTimestamp } from './dateUtils';
import type {
  BudgetState,
  CreateGoalDto,
  GoalContribution,
  GoalItem,
  GoalTimeline,
  IsoTimestampString,
  NioDecimalString,
} from './dtos';
import { MoneyService } from './money';
import { createDomainId, fail, formatOriginDecimal, ok, type DomainResult } from './result';

export interface AddContributionResult {
  readonly state: BudgetState;
  readonly goalName: string;
  readonly addedNio: NioDecimalString;
  readonly completed: boolean;
}

export const GoalService = {
  calculateGoalTime(
    targetNio: NioDecimalString,
    monthlyNio: NioDecimalString,
    savedNio: NioDecimalString = MoneyService.toBaseNioString(new Decimal(0)),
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
        label: 'Sin ahorro mensual',
        dateLabel: 'Define cuota',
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
      return aTime - bTime;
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
    const monthlyDisplay = MoneyService.parseDecimal(dto.monthlyDisplay);
    if (monthlyDisplay.lessThanOrEqualTo(0)) {
      return fail('La cuota mensual debe ser mayor que cero.');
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
      originalMonthly: formatOriginDecimal(monthlyDisplay),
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

  addMonthSavingToGoal(
    state: BudgetState,
    id: string,
    nowIso: IsoTimestampString = toIsoTimestamp(),
  ): DomainResult<AddContributionResult> {
    const targetGoal = state.goals.find((g) => g.id === id);
    if (!targetGoal) {
      return fail('No se encontró la meta seleccionada.');
    }

    const saved = MoneyService.toNonNegativeDecimal(targetGoal.savedNio);
    const target = MoneyService.toNonNegativeDecimal(targetGoal.targetNio);
    const monthly = MoneyService.toNonNegativeDecimal(targetGoal.monthlyNio);

    if (saved.greaterThanOrEqualTo(target)) {
      return fail('Esta meta ya fue completada.');
    }
    if (monthly.lessThanOrEqualTo(0)) {
      return fail('Define una cuota mensual mayor a 0 para abonar.');
    }

    const remaining = target.minus(saved);
    const added = Decimal.min(remaining, monthly);
    const nextSaved = saved.plus(added);
    const completed = nextSaved.greaterThanOrEqualTo(target);

    const addedNio = MoneyService.toBaseNioString(added);
    const nextSavedNio = MoneyService.toBaseNioString(nextSaved);

    const contribution: GoalContribution = {
      id: createDomainId('contrib'),
      amountNio: addedNio,
      createdAt: nowIso,
    };

    const nextState: BudgetState = {
      ...state,
      goals: state.goals.map((g) =>
        g.id === id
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
      addedNio,
      completed,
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
