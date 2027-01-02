import { ExpenseCategory } from '../shared/enums';
import { createCategoryCatalog, type CategoryMeta as BaseCategoryMeta } from './categoryCatalog';

export type CategoryMeta = BaseCategoryMeta<ExpenseCategory>;

export const EXPENSE_CATEGORY_CATALOG = createCategoryCatalog<ExpenseCategory>([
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
]);

export const EXPENSE_CATEGORIES = EXPENSE_CATEGORY_CATALOG.list;
export const CATEGORY_META_MAP = EXPENSE_CATEGORY_CATALOG.map;
export const isExpenseCategory = EXPENSE_CATEGORY_CATALOG.isValid;
