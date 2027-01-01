import { ExpenseCategory } from './enums';

export interface CategoryMeta {
  readonly code: ExpenseCategory;
  readonly label: string;
  readonly icon: string;
  readonly colorHex: string;
  readonly badgeClass: string;
}

export const EXPENSE_CATEGORIES: readonly CategoryMeta[] = [
  {
    code: ExpenseCategory.ALIMENTACION,
    label: 'Alimentación',
    icon: 'utensils',
    colorHex: '#f97316',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
  },
  {
    code: ExpenseCategory.SERVICIOS,
    label: 'Servicios',
    icon: 'zap',
    colorHex: '#eab308',
    badgeClass: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/60 dark:text-yellow-300 dark:border-yellow-800/70',
  },
  {
    code: ExpenseCategory.TRANSPORTE,
    label: 'Transporte',
    icon: 'bus',
    colorHex: '#3b82f6',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
  },
  {
    code: ExpenseCategory.COMBUSTIBLE,
    label: 'Combustible',
    icon: 'fuel',
    colorHex: '#ef4444',
    badgeClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/70',
  },
  {
    code: ExpenseCategory.VIVIENDA,
    label: 'Vivienda',
    icon: 'home',
    colorHex: '#14b8a6',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70',
  },
  {
    code: ExpenseCategory.ENTRETENIMIENTO,
    label: 'Entretenimiento',
    icon: 'film',
    colorHex: '#a855f7',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/70',
  },
  {
    code: ExpenseCategory.SALUD,
    label: 'Salud',
    icon: 'heart-pulse',
    colorHex: '#ec4899',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800/70',
  },
  {
    code: ExpenseCategory.SUSCRIPCIONES,
    label: 'Suscripciones',
    icon: 'repeat',
    colorHex: '#6366f1',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  {
    code: ExpenseCategory.MASCOTAS,
    label: 'Mascotas',
    icon: 'paw-print',
    colorHex: '#84cc16',
    badgeClass: 'bg-lime-50 text-lime-700 border-lime-200 dark:bg-lime-950/60 dark:text-lime-300 dark:border-lime-800/70',
  },
  {
    code: ExpenseCategory.DEUDAS,
    label: 'Deudas',
    icon: 'credit-card',
    colorHex: '#64748b',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
] as const;

export const CATEGORY_META_MAP: Record<ExpenseCategory, CategoryMeta> = {
  [ExpenseCategory.ALIMENTACION]: EXPENSE_CATEGORIES[0]!,
  [ExpenseCategory.SERVICIOS]: EXPENSE_CATEGORIES[1]!,
  [ExpenseCategory.TRANSPORTE]: EXPENSE_CATEGORIES[2]!,
  [ExpenseCategory.COMBUSTIBLE]: EXPENSE_CATEGORIES[3]!,
  [ExpenseCategory.VIVIENDA]: EXPENSE_CATEGORIES[4]!,
  [ExpenseCategory.ENTRETENIMIENTO]: EXPENSE_CATEGORIES[5]!,
  [ExpenseCategory.SALUD]: EXPENSE_CATEGORIES[6]!,
  [ExpenseCategory.SUSCRIPCIONES]: EXPENSE_CATEGORIES[7]!,
  [ExpenseCategory.MASCOTAS]: EXPENSE_CATEGORIES[8]!,
  [ExpenseCategory.DEUDAS]: EXPENSE_CATEGORIES[9]!,
};

export function isExpenseCategory(val: unknown): val is ExpenseCategory {
  return typeof val === 'string' && Object.values(ExpenseCategory).includes(val as ExpenseCategory);
}
