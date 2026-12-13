import { D, money, qty, Numeric } from './money.js';

export interface UomConversion {
  name: string;
  factor: number | string;
  salePrice?: string | number | null;
}

export function toBaseQty(enteredQty: Numeric, factor: Numeric): string {
  return qty(D(enteredQty).times(D(factor)));
}

export function fromBaseQty(baseQty: Numeric, factor: Numeric): string {
  const f = D(factor);
  return qty(f.isZero() ? 0 : D(baseQty).dividedBy(f));
}

export function pricePerUom(baseUnitPrice: Numeric, factor: Numeric): string {
  return money(D(baseUnitPrice).times(D(factor)));
}

export function unitPriceFromUom(uomPrice: Numeric, factor: Numeric): string {
  const f = D(factor);
  return money(f.isZero() ? 0 : D(uomPrice).dividedBy(f));
}

export function findUom<T extends UomConversion>(uoms: T[], name: string, baseUom: string): { name: string; factor: string } {
  if (name.toUpperCase() === baseUom.toUpperCase()) return { name: baseUom, factor: '1' };
  const found = uoms.find((u) => u.name.toUpperCase() === name.toUpperCase());
  if (!found) throw new Error(`Unknown UoM ${name} for product`);
  return { name: found.name, factor: String(found.factor) };
}

export function normalizeUom(name: string | null | undefined, fallback = 'PCS'): string {
  return (name ?? fallback).trim().toUpperCase() || fallback;
}
