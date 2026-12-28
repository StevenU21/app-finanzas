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
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    code: IncomeCategory.FREELANCE,
    label: 'Freelance / Extra',
    icon: 'laptop',
    colorHex: '#0ea5e9',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    code: IncomeCategory.NEGOCIO,
    label: 'Negocio / Ventas',
    icon: 'store',
    colorHex: '#14b8a6',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  {
    code: IncomeCategory.REGALOS,
    label: 'Regalos',
    icon: 'gift',
    colorHex: '#ec4899',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200',
  },
  {
    code: IncomeCategory.ABONOS,
    label: 'Abonos / Cobros',
    icon: 'coins',
    colorHex: '#f59e0b',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  {
    code: IncomeCategory.INVERSIONES,
    label: 'Inversiones',
    icon: 'trending-up',
    colorHex: '#6366f1',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    code: IncomeCategory.OTROS,
    label: 'Otros Ingresos',
    icon: 'circle-dollar-sign',
    colorHex: '#64748b',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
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
