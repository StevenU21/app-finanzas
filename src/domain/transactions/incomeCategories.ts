import { IncomeCategory } from '../shared/enums';
import { createCategoryCatalog, type CategoryMeta } from './categoryCatalog';

export type IncomeCategoryMeta = CategoryMeta<IncomeCategory>;

export const INCOME_CATEGORY_CATALOG = createCategoryCatalog<IncomeCategory>([
  { code: IncomeCategory.SALARIO, label: 'Salario' },
  { code: IncomeCategory.FREELANCE, label: 'Freelance / Extra' },
  { code: IncomeCategory.NEGOCIO, label: 'Negocio / Ventas' },
  { code: IncomeCategory.REGALOS, label: 'Regalos' },
  { code: IncomeCategory.ABONOS, label: 'Abonos / Cobros' },
  { code: IncomeCategory.INVERSIONES, label: 'Inversiones' },
  { code: IncomeCategory.OTROS, label: 'Otros Ingresos' },
]);

export const INCOME_CATEGORIES = INCOME_CATEGORY_CATALOG.list;
export const INCOME_CATEGORY_META_MAP = INCOME_CATEGORY_CATALOG.map;
export const isIncomeCategory = INCOME_CATEGORY_CATALOG.isValid;
