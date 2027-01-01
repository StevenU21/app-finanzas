import Decimal from 'decimal.js';
import { isExpenseCategory } from './categories';
import { isoToLocalMonthKey, toLocalMonthKey } from './dateUtils';
import type {
  BudgetState,
  BudgetSummary,
  CreateDailyExpenseDto,
  CreateExpenseDto,
  CreateFixedIncomeDto,
  CreateGoalDto,
  CreateVariableIncomeDto,
  DailyExpenseItem,
  ExpenseItem,
  FixedIncomeItem,
  GoalContribution,
  GoalItem,
  GoalTimeline,
  MonthlyFixedCategorySnapshot,
  MonthlyFixedSnapshot,
  VariableIncomeItem,
} from './dtos';
import { CurrencyCode, IncomeCategory, ThemeMode } from './enums';
import { isIncomeCategory } from './incomeCategories';
import { MoneyService } from './money';

const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;

function createId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${randomSuffix}`;
}

function buildMonthFixedSnapshot(state: BudgetState, capturedAtIso: string): MonthlyFixedSnapshot {
  const fixedExpensesTotalDec = state.expenses.reduce(
    (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
    new Decimal(0),
  );

  let fixedIncomesTotalDec = new Decimal(0);
  const byCategoryAcc = new Map<IncomeCategory, { total: Decimal; count: number }>();

  for (const item of state.fixedIncomes) {
    const amount = MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio));
    fixedIncomesTotalDec = fixedIncomesTotalDec.plus(amount);
    const existing = byCategoryAcc.get(item.category);
    if (existing) {
      existing.total = existing.total.plus(amount);
      existing.count += 1;
    } else {
      byCategoryAcc.set(item.category, { total: amount, count: 1 });
    }
  }

  const fixedIncomesByCategory: Partial<Record<IncomeCategory, MonthlyFixedCategorySnapshot>> = {};
  for (const [cat, entry] of byCategoryAcc.entries()) {
    fixedIncomesByCategory[cat] = {
      totalNio: entry.total.toFixed(4),
      count: entry.count,
    };
  }

  return {
    fixedExpensesTotalNio: fixedExpensesTotalDec.toFixed(4),
    fixedIncomesTotalNio: fixedIncomesTotalDec.toFixed(4),
    fixedIncomesByCategory,
    capturedAt: capturedAtIso,
  };
}

function snapshotsHaveSameTotals(a: MonthlyFixedSnapshot, b: MonthlyFixedSnapshot): boolean {
  if (
    a.fixedExpensesTotalNio !== b.fixedExpensesTotalNio ||
    a.fixedIncomesTotalNio !== b.fixedIncomesTotalNio
  ) {
    return false;
  }
  const keysA = Object.keys(a.fixedIncomesByCategory) as IncomeCategory[];
  const keysB = Object.keys(b.fixedIncomesByCategory) as IncomeCategory[];
  if (keysA.length !== keysB.length) {
    return false;
  }
  return keysA.every((key) => {
    const entryA = a.fixedIncomesByCategory[key];
    const entryB = b.fixedIncomesByCategory[key];
    return entryA?.totalNio === entryB?.totalNio && entryA?.count === entryB?.count;
  });
}

export interface AddContributionResult {
  readonly state: BudgetState;
  readonly goalName: string;
  readonly addedNio: string;
  readonly completed: boolean;
}

export const FinanceService = {
  calculateGoalTime(
    targetNio: string,
    monthlyNio: string,
    savedNio = '0',
    now: Date = new Date(),
  ): GoalTimeline {
    const target = MoneyService.clampNonNegative(MoneyService.parseDecimal(targetNio));
    const monthly = MoneyService.clampNonNegative(MoneyService.parseDecimal(monthlyNio));
    const saved = MoneyService.clampNonNegative(MoneyService.parseDecimal(savedNio));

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
    const monthName = MONTH_NAMES[targetDate.getMonth()] ?? 'Ene';
    const dateLabel = `${monthName} ${targetDate.getFullYear()}`;

    return {
      completed: false,
      monthsCeil,
      label,
      dateLabel,
    };
  },

  calculateSummary(state: BudgetState, now: Date = new Date()): BudgetSummary {
    const currentMonthKey = toLocalMonthKey(now);

    const totalFixedIncome = state.fixedIncomes.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );

    const totalVariableIncome = state.variableIncomes.reduce((sum, item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== currentMonthKey) {
        return sum;
      }
      return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio)));
    }, new Decimal(0));

    const totalIncome = totalFixedIncome.plus(totalVariableIncome);

    const totalExpenses = state.expenses.reduce(
      (sum, item) => sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio))),
      new Decimal(0),
    );

    const totalDailyExpenses = state.dailyExpenses.reduce((sum, item) => {
      if (isoToLocalMonthKey(item.occurredAt) !== currentMonthKey) {
        return sum;
      }
      return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.amountNio)));
    }, new Decimal(0));

    // Goals only count as a monthly expense once the user actually records a contribution in this month.
    const totalGoalContributions = state.goals.reduce((goalSum, goal) => {
      const contribInMonth = goal.contributions.reduce((cSum, contrib) => {
        if (isoToLocalMonthKey(contrib.createdAt) !== currentMonthKey) {
          return cSum;
        }
        return cSum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(contrib.amountNio)));
      }, new Decimal(0));
      return goalSum.plus(contribInMonth);
    }, new Decimal(0));

    const plannedGoalsMonthly = state.goals.reduce((sum, item) => {
      const saved = MoneyService.clampNonNegative(MoneyService.parseDecimal(item.savedNio));
      const target = MoneyService.clampNonNegative(MoneyService.parseDecimal(item.targetNio));
      if (saved.lessThan(target)) {
        return sum.plus(MoneyService.clampNonNegative(MoneyService.parseDecimal(item.monthlyNio)));
      }
      return sum;
    }, new Decimal(0));

    const totalOutflow = totalExpenses.plus(totalDailyExpenses).plus(totalGoalContributions);
    const remaining = totalIncome.minus(totalOutflow);

    let expensePct = '0';
    let dailyPct = '0';
    let goalsPct = '0';
    let allocatedPct = '0';
    let barExpWidth = 0;
    let barDailyWidth = 0;
    let barGoalsWidth = 0;

    if (totalIncome.greaterThan(0)) {
      const expRatio = totalExpenses.div(totalIncome).times(100);
      const dailyRatio = totalDailyExpenses.div(totalIncome).times(100);
      const goalsRatio = totalGoalContributions.div(totalIncome).times(100);
      const totalRatio = totalOutflow.div(totalIncome).times(100);

      expensePct = expRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      dailyPct = dailyRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      goalsPct = goalsRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
      allocatedPct = totalRatio.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);

      const clampedExp = Decimal.min(100, Decimal.max(0, expRatio));
      const clampedDaily = Decimal.min(new Decimal(100).minus(clampedExp), Decimal.max(0, dailyRatio));
      const clampedGoals = Decimal.min(
        new Decimal(100).minus(clampedExp).minus(clampedDaily),
        Decimal.max(0, goalsRatio),
      );
      barExpWidth = clampedExp.toNumber();
      barDailyWidth = clampedDaily.toNumber();
      barGoalsWidth = clampedGoals.toNumber();
    }

    return {
      totalFixedIncomeNio: totalFixedIncome.toFixed(4),
      totalVariableIncomeNio: totalVariableIncome.toFixed(4),
      totalIncomeNio: totalIncome.toFixed(4),
      totalExpensesNio: totalExpenses.toFixed(4),
      totalDailyExpensesNio: totalDailyExpenses.toFixed(4),
      totalGoalContributionsNio: totalGoalContributions.toFixed(4),
      plannedGoalsMonthlyNio: plannedGoalsMonthly.toFixed(4),
      totalOutflowNio: totalOutflow.toFixed(4),
      remainingNio: remaining.toFixed(4),
      expensePct,
      dailyPct,
      goalsPct,
      allocatedPct,
      barExpWidth,
      barDailyWidth,
      barGoalsWidth,
      isExceeded: remaining.isNegative(),
    };
  },

  calculatePercentOfTotal(partNio: string, totalNio: string): string {
    const total = MoneyService.parseDecimal(totalNio);
    if (total.lessThanOrEqualTo(0)) {
      return '0';
    }
    const part = MoneyService.clampNonNegative(MoneyService.parseDecimal(partNio));
    return part.div(total).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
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

  setCurrency(state: BudgetState, currency: CurrencyCode, nowIso: string = new Date().toISOString()): BudgetState {
    if (state.displayCurrency === currency) {
      return state;
    }
    return {
      ...state,
      displayCurrency: currency,
      updatedAt: nowIso,
    };
  },

  setTheme(state: BudgetState, theme: ThemeMode, nowIso: string = new Date().toISOString()): BudgetState {
    if (state.theme === theme) {
      return state;
    }
    return {
      ...state,
      theme,
      updatedAt: nowIso,
    };
  },

  setExchangeRate(
    state: BudgetState,
    rateDisplay: string,
    nowIso: string = new Date().toISOString(),
  ): { readonly ok: true; readonly state: BudgetState } | { readonly ok: false; readonly error: string } {
    const parsed = MoneyService.parseDecimal(rateDisplay);
    if (parsed.lessThanOrEqualTo(0)) {
      return { ok: false, error: 'La tasa de cambio debe ser mayor que cero.' };
    }

    return {
      ok: true,
      state: {
        ...state,
        exchangeRateNioPerUsd: parsed.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4).replace(/\.?0+$/, ''),
        updatedAt: nowIso,
      },
    };
  },

  captureMonthFixedSnapshot(state: BudgetState, now: Date = new Date()): BudgetState {
    const monthKey = toLocalMonthKey(now);
    const nextSnapshot = buildMonthFixedSnapshot(state, now.toISOString());
    const existing = state.monthlyFixedSnapshots[monthKey];
    if (existing && snapshotsHaveSameTotals(existing, nextSnapshot)) {
      return state;
    }

    return {
      ...state,
      monthlyFixedSnapshots: {
        ...state.monthlyFixedSnapshots,
        [monthKey]: nextSnapshot,
      },
    };
  },

  addFixedIncome(
    state: BudgetState,
    dto: CreateFixedIncomeDto,
    nowIso: string = new Date().toISOString(),
  ): BudgetState | null {
    const trimmedName = dto.name.trim();
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (!trimmedName || parsedAmount.lessThanOrEqualTo(0) || !isIncomeCategory(dto.category)) {
      return null;
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);

    const newItem: FixedIncomeItem = {
      id: createId('finc'),
      name: trimmedName,
      amountNio,
      category: dto.category,
      originalCurrency: state.displayCurrency,
      originalAmount: parsedAmount.toFixed(4).replace(/\.?0+$/, ''),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextState: BudgetState = {
      ...state,
      fixedIncomes: [...state.fixedIncomes, newItem],
      updatedAt: nowIso,
    };
    return this.captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  updateFixedIncomeAmount(
    state: BudgetState,
    id: string,
    amountDisplay: string,
    nowIso: string = new Date().toISOString(),
  ): BudgetState {
    const parsed = MoneyService.tryParseNonNegative(amountDisplay);
    if (!parsed) {
      return state;
    }
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsed, state.displayCurrency, rate);

    const nextState: BudgetState = {
      ...state,
      fixedIncomes: state.fixedIncomes.map((inc) =>
        inc.id === id
          ? {
              ...inc,
              amountNio,
              originalCurrency: state.displayCurrency,
              originalAmount: parsed.toFixed(4).replace(/\.?0+$/, ''),
              recordedExchangeRate: state.exchangeRateNioPerUsd,
              updatedAt: nowIso,
            }
          : inc,
      ),
      updatedAt: nowIso,
    };
    return this.captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  deleteFixedIncome(state: BudgetState, id: string, nowIso: string = new Date().toISOString()): BudgetState {
    const nextState: BudgetState = {
      ...state,
      fixedIncomes: state.fixedIncomes.filter((inc) => inc.id !== id),
      updatedAt: nowIso,
    };
    return this.captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  addVariableIncome(
    state: BudgetState,
    dto: CreateVariableIncomeDto,
    nowIso: string = new Date().toISOString(),
  ): BudgetState | null {
    const trimmedDetail = dto.detail.trim();
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (!trimmedDetail || parsedAmount.lessThanOrEqualTo(0) || !isIncomeCategory(dto.category)) {
      return null;
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);
    const parsedDate = new Date(dto.occurredAtIso);
    const occurredAt = Number.isNaN(parsedDate.getTime()) ? nowIso : parsedDate.toISOString();

    const newItem: VariableIncomeItem = {
      id: createId('vinc'),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      originalCurrency: state.displayCurrency,
      originalAmount: parsedAmount.toFixed(4).replace(/\.?0+$/, ''),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return {
      ...state,
      variableIncomes: [...state.variableIncomes, newItem],
      updatedAt: nowIso,
    };
  },

  deleteVariableIncome(state: BudgetState, id: string, nowIso: string = new Date().toISOString()): BudgetState {
    return {
      ...state,
      variableIncomes: state.variableIncomes.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };
  },

  addExpense(
    state: BudgetState,
    dto: CreateExpenseDto,
    nowIso: string = new Date().toISOString(),
  ): BudgetState | null {
    const trimmedName = dto.name.trim();
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (!trimmedName || parsedAmount.lessThanOrEqualTo(0)) {
      return null;
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);

    const newItem: ExpenseItem = {
      id: createId('exp'),
      name: trimmedName,
      amountNio,
      originalCurrency: state.displayCurrency,
      originalAmount: parsedAmount.toFixed(4).replace(/\.?0+$/, ''),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextState: BudgetState = {
      ...state,
      expenses: [...state.expenses, newItem],
      updatedAt: nowIso,
    };
    return this.captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  updateExpenseAmount(
    state: BudgetState,
    id: string,
    amountDisplay: string,
    nowIso: string = new Date().toISOString(),
  ): BudgetState {
    const parsed = MoneyService.tryParseNonNegative(amountDisplay);
    if (!parsed) {
      return state;
    }
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsed, state.displayCurrency, rate);

    const nextState: BudgetState = {
      ...state,
      expenses: state.expenses.map((exp) =>
        exp.id === id
          ? {
              ...exp,
              amountNio,
              originalCurrency: state.displayCurrency,
              originalAmount: parsed.toFixed(4).replace(/\.?0+$/, ''),
              recordedExchangeRate: state.exchangeRateNioPerUsd,
              updatedAt: nowIso,
            }
          : exp,
      ),
      updatedAt: nowIso,
    };
    return this.captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  deleteExpense(state: BudgetState, id: string, nowIso: string = new Date().toISOString()): BudgetState {
    const nextState: BudgetState = {
      ...state,
      expenses: state.expenses.filter((exp) => exp.id !== id),
      updatedAt: nowIso,
    };
    return this.captureMonthFixedSnapshot(nextState, new Date(nowIso));
  },

  addGoal(state: BudgetState, dto: CreateGoalDto, nowIso: string = new Date().toISOString()): BudgetState | null {
    const trimmedName = dto.name.trim();
    const targetDisplay = MoneyService.parseDecimal(dto.targetDisplay);
    const monthlyDisplay = MoneyService.parseDecimal(dto.monthlyDisplay);
    const savedDisplay = MoneyService.clampNonNegative(MoneyService.parseDecimal(dto.savedDisplay));

    if (!trimmedName || targetDisplay.lessThanOrEqualTo(0) || monthlyDisplay.lessThanOrEqualTo(0)) {
      return null;
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const targetNioDec = MoneyService.parseDecimal(
      MoneyService.toBaseNio(targetDisplay, state.displayCurrency, rate),
    );
    const monthlyNio = MoneyService.toBaseNio(monthlyDisplay, state.displayCurrency, rate);
    const rawSavedNioDec = MoneyService.parseDecimal(
      MoneyService.toBaseNio(savedDisplay, state.displayCurrency, rate),
    );
    const cappedSavedNio = Decimal.min(rawSavedNioDec, targetNioDec).toFixed(4);

    const newGoal: GoalItem = {
      id: createId('goal'),
      name: trimmedName,
      targetNio: targetNioDec.toFixed(4),
      monthlyNio,
      savedNio: cappedSavedNio,
      contributions: [],
      originalCurrency: state.displayCurrency,
      originalTarget: targetDisplay.toFixed(4).replace(/\.?0+$/, ''),
      originalMonthly: monthlyDisplay.toFixed(4).replace(/\.?0+$/, ''),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return {
      ...state,
      goals: [...state.goals, newGoal],
      updatedAt: nowIso,
    };
  },

  updateGoalMonthly(
    state: BudgetState,
    id: string,
    monthlyDisplay: string,
    nowIso: string = new Date().toISOString(),
  ): BudgetState {
    const parsed = MoneyService.tryParseNonNegative(monthlyDisplay);
    if (!parsed) {
      return state;
    }
    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const monthlyNio = MoneyService.toBaseNio(parsed, state.displayCurrency, rate);

    return {
      ...state,
      goals: state.goals.map((goal) =>
        goal.id === id
          ? {
              ...goal,
              monthlyNio,
              originalCurrency: state.displayCurrency,
              originalMonthly: parsed.toFixed(4).replace(/\.?0+$/, ''),
              recordedExchangeRate: state.exchangeRateNioPerUsd,
              updatedAt: nowIso,
            }
          : goal,
      ),
      updatedAt: nowIso,
    };
  },

  addMonthSavingToGoal(
    state: BudgetState,
    id: string,
    nowIso: string = new Date().toISOString(),
  ): AddContributionResult | null {
    const targetGoal = state.goals.find((g) => g.id === id);
    if (!targetGoal) {
      return null;
    }

    const saved = MoneyService.clampNonNegative(MoneyService.parseDecimal(targetGoal.savedNio));
    const target = MoneyService.clampNonNegative(MoneyService.parseDecimal(targetGoal.targetNio));
    const monthly = MoneyService.clampNonNegative(MoneyService.parseDecimal(targetGoal.monthlyNio));

    if (saved.greaterThanOrEqualTo(target) || monthly.lessThanOrEqualTo(0)) {
      return null;
    }

    const remaining = target.minus(saved);
    const added = Decimal.min(remaining, monthly);
    const nextSaved = saved.plus(added);
    const completed = nextSaved.greaterThanOrEqualTo(target);

    const contribution: GoalContribution = {
      id: createId('contrib'),
      amountNio: added.toFixed(4),
      createdAt: nowIso,
    };

    const nextState: BudgetState = {
      ...state,
      goals: state.goals.map((g) =>
        g.id === id
          ? {
              ...g,
              savedNio: nextSaved.toFixed(4),
              contributions: [...g.contributions, contribution],
              updatedAt: nowIso,
            }
          : g,
      ),
      updatedAt: nowIso,
    };

    return {
      state: nextState,
      goalName: targetGoal.name,
      addedNio: added.toFixed(4),
      completed,
    };
  },

  deleteGoal(state: BudgetState, id: string, nowIso: string = new Date().toISOString()): BudgetState {
    return {
      ...state,
      goals: state.goals.filter((g) => g.id !== id),
      updatedAt: nowIso,
    };
  },

  addDailyExpense(
    state: BudgetState,
    dto: CreateDailyExpenseDto,
    nowIso: string = new Date().toISOString(),
  ): BudgetState | null {
    const trimmedDetail = dto.detail.trim();
    const parsedAmount = MoneyService.parseDecimal(dto.amountDisplay);
    if (!trimmedDetail || parsedAmount.lessThanOrEqualTo(0) || !isExpenseCategory(dto.category)) {
      return null;
    }

    const rate = MoneyService.parseDecimal(state.exchangeRateNioPerUsd);
    const amountNio = MoneyService.toBaseNio(parsedAmount, state.displayCurrency, rate);
    const parsedDate = new Date(dto.occurredAtIso);
    const occurredAt = Number.isNaN(parsedDate.getTime()) ? nowIso : parsedDate.toISOString();

    const newItem: DailyExpenseItem = {
      id: createId('dexp'),
      detail: trimmedDetail,
      amountNio,
      category: dto.category,
      occurredAt,
      originalCurrency: state.displayCurrency,
      originalAmount: parsedAmount.toFixed(4).replace(/\.?0+$/, ''),
      recordedExchangeRate: state.exchangeRateNioPerUsd,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return {
      ...state,
      dailyExpenses: [...state.dailyExpenses, newItem],
      updatedAt: nowIso,
    };
  },

  deleteDailyExpense(state: BudgetState, id: string, nowIso: string = new Date().toISOString()): BudgetState {
    return {
      ...state,
      dailyExpenses: state.dailyExpenses.filter((item) => item.id !== id),
      updatedAt: nowIso,
    };
  },

  resetBudget(state: BudgetState, nowIso: string = new Date().toISOString()): BudgetState {
    return {
      schemaVersion: 4,
      displayCurrency: state.displayCurrency,
      theme: state.theme,
      exchangeRateNioPerUsd: state.exchangeRateNioPerUsd,
      fixedIncomes: [],
      variableIncomes: [],
      expenses: [],
      dailyExpenses: [],
      goals: [],
      monthlyFixedSnapshots: {},
      updatedAt: nowIso,
    };
  },
};
