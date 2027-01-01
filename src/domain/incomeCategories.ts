import { IncomeCategory } from './enums';

export interface IncomeCategoryMeta {
  readonly code: IncomeCategory;
  readonly label: string;
  readonly icon: string;
  readonly colorHex: string;
  readonly badgeClass: string;
}

export const INCOME_CATEGORIES: readonly IncomeCategoryMeta[] = [
  {
    code: IncomeCategory.SALARIO,
    label: 'Salario',
    icon: 'briefcase',
    colorHex: '#10b981',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  {
    code: IncomeCategory.FREELANCE,
    label: 'Freelance / Extra',
    icon: 'laptop',
    colorHex: '#0ea5e9',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
  },
  {
    code: IncomeCategory.NEGOCIO,
    label: 'Negocio / Ventas',
    icon: 'store',
    colorHex: '#14b8a6',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70',
  },
  {
    code: IncomeCategory.REGALOS,
    label: 'Regalos',
    icon: 'gift',
    colorHex: '#ec4899',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800/70',
  },
  {
    code: IncomeCategory.ABONOS,
    label: 'Abonos / Cobros',
    icon: 'coins',
    colorHex: '#f59e0b',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  },
  {
    code: IncomeCategory.INVERSIONES,
    label: 'Inversiones',
    icon: 'trending-up',
    colorHex: '#6366f1',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  {
    code: IncomeCategory.OTROS,
    label: 'Otros Ingresos',
    icon: 'circle-dollar-sign',
    colorHex: '#64748b',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
] as const;

export const INCOME_CATEGORY_META_MAP: Record<IncomeCategory, IncomeCategoryMeta> = {
  [IncomeCategory.SALARIO]: INCOME_CATEGORIES[0]!,
  [IncomeCategory.FREELANCE]: INCOME_CATEGORIES[1]!,
  [IncomeCategory.NEGOCIO]: INCOME_CATEGORIES[2]!,
  [IncomeCategory.REGALOS]: INCOME_CATEGORIES[3]!,
  [IncomeCategory.ABONOS]: INCOME_CATEGORIES[4]!,
  [IncomeCategory.INVERSIONES]: INCOME_CATEGORIES[5]!,
  [IncomeCategory.OTROS]: INCOME_CATEGORIES[6]!,
};

export function isIncomeCategory(val: unknown): val is IncomeCategory {
  return typeof val === 'string' && Object.values(IncomeCategory).includes(val as IncomeCategory);
}
