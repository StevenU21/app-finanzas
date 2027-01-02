export interface CategoryMeta<C extends string> {
  readonly code: C;
  readonly label: string;
}

export interface CategoryCatalog<C extends string> {
  readonly list: readonly CategoryMeta<C>[];
  readonly map: Readonly<Record<C, CategoryMeta<C>>>;
  readonly isValid: (val: unknown) => val is C;
}

/**
 * Single source of truth factory for category catalogs (OCP):
 * adding a new category entry automatically updates the list, O(1) lookup map, and type guard.
 */
export function createCategoryCatalog<C extends string>(
  entries: readonly CategoryMeta<C>[],
): CategoryCatalog<C> {
  const validCodes = new Set<string>(entries.map((entry) => entry.code));
  const map = Object.fromEntries(entries.map((meta) => [meta.code, meta])) as Readonly<
    Record<C, CategoryMeta<C>>
  >;

  return {
    list: entries,
    map,
    isValid(val: unknown): val is C {
      return typeof val === 'string' && validCodes.has(val);
    },
  };
}
