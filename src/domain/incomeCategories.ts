import { IncomeCategory } from './enums';

export interface IncomeCategoryMeta {
  readonly code: IncomeCategory;
  readonly label: string;
}

export const INCOME_CATEGORIES: readonly IncomeCategoryMeta[] = [
  { code: IncomeCategory.SALARIO, label: 'Salario' },
  { code: IncomeCategory.FREELANCE, label: 'Freelance / Extra' },
  { code: IncomeCategory.NEGOCIO, label: 'Negocio / Ventas' },
  { code: IncomeCategory.REGALOS, label: 'Regalos' },
  { code: IncomeCategory.ABONOS, label: 'Abonos / Cobros' },
  { code: IncomeCategory.INVERSIONES, label: 'Inversiones' },
  { code: IncomeCategory.OTROS, label: 'Otros Ingresos' },
] as const;

export const INCOME_CATEGORY_META_MAP = Object.fromEntries(
  INCOME_CATEGORIES.map((meta) => [meta.code, meta]),
) as Readonly<Record<IncomeCategory, IncomeCategoryMeta>>;

export function isIncomeCategory(val: unknown): val is IncomeCategory {
  return typeof val === 'string' && Object.values(IncomeCategory).includes(val as IncomeCategory);
}
