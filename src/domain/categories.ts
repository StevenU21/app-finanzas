import { ExpenseCategory } from './enums';

export interface CategoryMeta {
  readonly code: ExpenseCategory;
  readonly label: string;
}

export const EXPENSE_CATEGORIES: readonly CategoryMeta[] = [
  { code: ExpenseCategory.ALIMENTACION, label: 'Alimentación' },
  { code: ExpenseCategory.SERVICIOS, label: 'Servicios' },
  { code: ExpenseCategory.TRANSPORTE, label: 'Transporte' },
  { code: ExpenseCategory.COMBUSTIBLE, label: 'Combustible' },
  { code: ExpenseCategory.VIVIENDA, label: 'Vivienda' },
  { code: ExpenseCategory.ENTRETENIMIENTO, label: 'Entretenimiento' },
  { code: ExpenseCategory.SALUD, label: 'Salud' },
  { code: ExpenseCategory.SUSCRIPCIONES, label: 'Suscripciones' },
  { code: ExpenseCategory.MASCOTAS, label: 'Mascotas' },
  { code: ExpenseCategory.DEUDAS, label: 'Deudas' },
  { code: ExpenseCategory.OTROS, label: 'Otros Gastos' },
] as const;

export const CATEGORY_META_MAP = Object.fromEntries(
  EXPENSE_CATEGORIES.map((meta) => [meta.code, meta]),
) as Readonly<Record<ExpenseCategory, CategoryMeta>>;

export function isExpenseCategory(val: unknown): val is ExpenseCategory {
  return typeof val === 'string' && Object.values(ExpenseCategory).includes(val as ExpenseCategory);
}
