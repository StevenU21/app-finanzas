import type Decimal from 'decimal.js';

export type DomainResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

export function ok<T>(value: T): DomainResult<T> {
  return { ok: true, value };
}

export function fail(error: string): DomainResult<never> {
  return { ok: false, error };
}

export function createDomainId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${randomSuffix}`;
}

export function formatOriginDecimal(value: Decimal): string {
  return value.toFixed(4).replace(/\.?0+$/, '');
}
