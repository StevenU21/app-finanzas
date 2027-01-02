import { describe, expect, it, vi } from 'vitest';
import { ExpenseCategory, IncomeCategory } from '../domain/shared/enums';
import { EXPENSE_CATEGORY_CATALOG } from '../domain/transactions/categories';
import { createCategoryCatalog } from '../domain/transactions/categoryCatalog';
import { INCOME_CATEGORY_CATALOG } from '../domain/transactions/incomeCategories';
import { ActionDispatcher } from './actionDispatcher';
import { EXPENSE_CATEGORY_STYLES, INCOME_CATEGORY_STYLES } from './categoryStyles';
import { ModalId, TabId } from './enums';
import { isAppIconName } from './icons';
import { MODAL_REGISTRY } from './modalManager';
import { PRIMARY_TABS, SECONDARY_TABS, TAB_ORDER, TAB_REGISTRY, TAB_SPEC_MAP } from './navigationManager';

describe('ActionDispatcher', () => {
  it('registers and dispatches actions in O(1) and returns false for unknown actions', () => {
    const dispatcher = new ActionDispatcher();
    const handler = vi.fn();
    dispatcher.register('test-action', handler);

    const fakeEl = {} as HTMLElement;
    expect(dispatcher.has('test-action')).toBe(true);
    expect(dispatcher.dispatch('test-action', fakeEl)).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(fakeEl);

    expect(dispatcher.has('missing-action')).toBe(false);
    expect(dispatcher.dispatch('missing-action', fakeEl)).toBe(false);
  });

  it('fails fast when a duplicate action name is registered', () => {
    const dispatcher = new ActionDispatcher();
    dispatcher.register('duplicate-action', () => {});
    expect(() => dispatcher.register('duplicate-action', () => {})).toThrow(
      /Duplicate UI action handler/,
    );
  });
});

describe('OCP Registries & Category Catalogs', () => {
  it('createCategoryCatalog keeps list, map, and O(1) type guard synchronized', () => {
    const catalog = createCategoryCatalog([
      { code: 'A', label: 'Alpha' },
      { code: 'B', label: 'Beta' },
    ] as const);

    expect(catalog.list).toHaveLength(2);
    expect(catalog.map.A.label).toBe('Alpha');
    expect(catalog.isValid('A')).toBe(true);
    expect(catalog.isValid('B')).toBe(true);
    expect(catalog.isValid('C')).toBe(false);
    expect(catalog.isValid(null)).toBe(false);
  });

  it('covers every ExpenseCategory and IncomeCategory with valid icons and styles', () => {
    const expenseValues = Object.values(ExpenseCategory);
    expect(EXPENSE_CATEGORY_CATALOG.list.map((c) => c.code)).toEqual(expenseValues);
    for (const code of expenseValues) {
      expect(EXPENSE_CATEGORY_CATALOG.isValid(code)).toBe(true);
      expect(isAppIconName(EXPENSE_CATEGORY_STYLES[code].icon)).toBe(true);
    }

    const incomeValues = Object.values(IncomeCategory);
    expect(INCOME_CATEGORY_CATALOG.list.map((c) => c.code)).toEqual(incomeValues);
    for (const code of incomeValues) {
      expect(INCOME_CATEGORY_CATALOG.isValid(code)).toBe(true);
      expect(isAppIconName(INCOME_CATEGORY_STYLES[code].icon)).toBe(true);
    }
  });

  it('TAB_REGISTRY covers every TabId, puts Cuentas in slot 4 of primary tabs, and uses registered icons', () => {
    const allTabIds = Object.values(TabId);
    expect(TAB_ORDER).toHaveLength(allTabIds.length);
    expect(new Set(TAB_ORDER)).toEqual(new Set(allTabIds));
    expect(PRIMARY_TABS.map((t) => t.id)).toEqual([
      TabId.RESUMEN,
      TabId.INGRESOS,
      TabId.GASTOS,
      TabId.CUENTAS,
      TabId.METAS,
    ]);
    expect(SECONDARY_TABS.map((t) => t.id)).toEqual([TabId.CONFIGURACION]);
    for (const spec of TAB_REGISTRY) {
      expect(TAB_SPEC_MAP[spec.id]).toBe(spec);
      expect(isAppIconName(spec.icon)).toBe(true);
    }
  });

  it('MODAL_REGISTRY covers every ModalId and marks RESET as a centered dialog', () => {
    const allModalIds = Object.values(ModalId);
    expect(Object.keys(MODAL_REGISTRY).sort()).toEqual([...allModalIds].sort());
    expect(MODAL_REGISTRY[ModalId.RESET].presentation).toBe('dialog');
    expect(MODAL_REGISTRY[ModalId.ADD_DAILY_EXPENSE].presentation).toBe('sheet');
  });
});
