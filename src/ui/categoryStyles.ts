import { ExpenseCategory, IncomeCategory } from '../domain/shared/enums';
import type { AppIconName } from './icons';

export interface CategoryVisualStyle {
  readonly icon: AppIconName;
  readonly shortLabel: string;
  readonly colorHex: string;
  readonly badgeClass: string;
}

export const EXPENSE_CATEGORY_STYLES: Readonly<Record<ExpenseCategory, CategoryVisualStyle>> = {
  [ExpenseCategory.ALIMENTACION]: {
    icon: 'utensils',
    shortLabel: 'Comida',
    colorHex: '#f97316',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
  },
  [ExpenseCategory.SERVICIOS]: {
    icon: 'zap',
    shortLabel: 'Servicios',
    colorHex: '#eab308',
    badgeClass: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/60 dark:text-yellow-300 dark:border-yellow-800/70',
  },
  [ExpenseCategory.TRANSPORTE]: {
    icon: 'bus',
    shortLabel: 'Transporte',
    colorHex: '#3b82f6',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
  },
  [ExpenseCategory.COMBUSTIBLE]: {
    icon: 'fuel',
    shortLabel: 'Gasolina',
    colorHex: '#ef4444',
    badgeClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/70',
  },
  [ExpenseCategory.VIVIENDA]: {
    icon: 'home',
    shortLabel: 'Vivienda',
    colorHex: '#14b8a6',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70',
  },
  [ExpenseCategory.ENTRETENIMIENTO]: {
    icon: 'film',
    shortLabel: 'Ocio',
    colorHex: '#a855f7',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/70',
  },
  [ExpenseCategory.SALUD]: {
    icon: 'heart-pulse',
    shortLabel: 'Salud',
    colorHex: '#ec4899',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800/70',
  },
  [ExpenseCategory.SUSCRIPCIONES]: {
    icon: 'repeat',
    shortLabel: 'Suscrip.',
    colorHex: '#6366f1',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  [ExpenseCategory.MASCOTAS]: {
    icon: 'paw-print',
    shortLabel: 'Mascotas',
    colorHex: '#84cc16',
    badgeClass: 'bg-lime-50 text-lime-700 border-lime-200 dark:bg-lime-950/60 dark:text-lime-300 dark:border-lime-800/70',
  },
  [ExpenseCategory.DEUDAS]: {
    icon: 'credit-card',
    shortLabel: 'Deudas',
    colorHex: '#64748b',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  [ExpenseCategory.OTROS]: {
    icon: 'receipt',
    shortLabel: 'Otros',
    colorHex: '#94a3b8',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export const INCOME_CATEGORY_STYLES: Readonly<Record<IncomeCategory, CategoryVisualStyle>> = {
  [IncomeCategory.SALARIO]: {
    icon: 'briefcase',
    shortLabel: 'Salario',
    colorHex: '#10b981',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  [IncomeCategory.FREELANCE]: {
    icon: 'laptop',
    shortLabel: 'Freelance',
    colorHex: '#0ea5e9',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
  },
  [IncomeCategory.NEGOCIO]: {
    icon: 'store',
    shortLabel: 'Negocio',
    colorHex: '#14b8a6',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70',
  },
  [IncomeCategory.REGALOS]: {
    icon: 'gift',
    shortLabel: 'Regalos',
    colorHex: '#ec4899',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800/70',
  },
  [IncomeCategory.ABONOS]: {
    icon: 'coins',
    shortLabel: 'Abonos',
    colorHex: '#f59e0b',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  },
  [IncomeCategory.INVERSIONES]: {
    icon: 'trending-up',
    shortLabel: 'Inversión',
    colorHex: '#6366f1',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  [IncomeCategory.OTROS]: {
    icon: 'circle-dollar-sign',
    shortLabel: 'Otros',
    colorHex: '#64748b',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};
