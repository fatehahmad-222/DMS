import { describe, expect, it } from 'vitest';
import {
  rankPriceLists,
  resolveLinePrice,
  validateLineDiscount,
  type PriceItemDefinition,
  type PriceListDefinition,
} from '../src/pricing.js';
import { evaluateCredit, creditUtilization } from '../src/credit.js';
import { findUom, fromBaseQty, pricePerUom, toBaseQty } from '../src/uom.js';

const lists: PriceListDefinition[] = [
  { id: 'generic', code: 'GEN', name: 'General', status: 'active', version: 1, validFrom: '2026-01-01' },
  {
    id: 'route-a',
    code: 'RA',
    name: 'Route A',
    status: 'active',
    routeId: 'r1',
    version: 1,
    validFrom: '2026-01-01',
  },
  {
    id: 'class-a',
    code: 'CA',
    name: 'Class A',
    status: 'active',
    outletClass: 'A',
    version: 2,
    validFrom: '2026-01-01',
  },
  { id: 'expired', code: 'OLD', name: 'Old', status: 'active', validTo: '2025-12-31', validFrom: '2025-01-01' },
];

const items: PriceItemDefinition[] = [
  { priceListId: 'generic', productId: 'p1', uom: 'PCS', price: '100' },
  { priceListId: 'route-a', productId: 'p1', uom: 'PCS', price: '90' },
  { priceListId: 'class-a', productId: 'p1', uom: 'PCS', price: '95', minPrice: '85', maxDiscountPct: '5' },
];

describe('pricing engine', () => {
  it('ranks route-specific lists above class and generic', () => {
    const ranked = rankPriceLists(lists, { date: '2026-06-01', routeId: 'r1', outletClass: 'A' });
    expect(ranked[0]?.list.id).toBe('route-a');
    expect(ranked[1]?.list.id).toBe('class-a');
  });

  it('excludes lists outside their validity window', () => {
    const ranked = rankPriceLists(lists, { date: '2026-06-01', routeId: 'r2' });
    expect(ranked.find((entry) => entry.list.id === 'expired')).toBeUndefined();
  });

  it('resolves the most specific price-list item', () => {
    const result = resolveLinePrice({
      lists,
      items,
      productId: 'p1',
      uom: 'PCS',
      fallbackPrice: '110',
      ctx: { date: '2026-06-01', routeId: 'r1', outletClass: 'A' },
    });
    expect(result.price).toBe('90.00');
    expect(result.source).toBe('price_list');
    expect(result.priceListId).toBe('route-a');
  });

  it('falls back to product trade price when no list item exists', () => {
    const result = resolveLinePrice({
      lists,
      items,
      productId: 'missing',
      uom: 'PCS',
      fallbackPrice: '120.00',
      ctx: { date: '2026-06-01' },
    });
    expect(result.price).toBe('120.00');
    expect(result.source).toBe('trade_price');
  });

  it('flags below-minimum manual prices and discount limits', () => {
    const result = validateLineDiscount({
      resolvedPrice: '100',
      qty: '2',
      discountPct: '10',
      manualPrice: '80',
      minPrice: '90',
      maxDiscountPct: '5',
    });
    expect(result.requiresApproval).toBe(false);
    expect(result.violations.map((violation) => violation.code)).toEqual([
      'BELOW_MIN_PRICE',
      'DISCOUNT_LIMIT',
    ]);
    expect(result.unitPrice).toBe('80.00');
  });

  it('accepts discounts inside the allowed limits', () => {
    const result = validateLineDiscount({
      resolvedPrice: '100',
      qty: '3',
      discountPct: '4',
      maxDiscountPct: '5',
    });
    expect(result.violations).toHaveLength(0);
    expect(result.discountAmount).toBe('12.00');
    expect(result.lineTotal).toBe('288.00');
  });
});

describe('credit engine', () => {
  it('allows invoices within the credit limit', () => {
    const result = evaluateCredit({ creditLimit: '100000', openInvoices: '40000', invoiceTotal: '50000' });
    expect(result.status).toBe('ok');
    expect(result.canProceed).toBe(true);
    expect(result.available).toBe('60000.00');
  });

  it('includes uncleared cheques and open orders in exposure', () => {
    const result = evaluateCredit({
      creditLimit: '100000',
      openInvoices: '40000',
      unclearedCheques: '20000',
      openOrders: '10000',
      invoiceTotal: '10000',
      includeOpenOrders: true,
    });
    expect(result.exposure).toBe('70000.00');
    expect(result.projected).toBe('80000.00');
  });

  it('blocks when policy is block and balance would exceed the limit', () => {
    const result = evaluateCredit({
      creditLimit: '100000',
      openInvoices: '90000',
      invoiceTotal: '20000',
      mode: 'block',
    });
    expect(result.status).toBe('blocked');
    expect(result.canProceed).toBe(false);
  });

  it('warns when policy is warn', () => {
    const result = evaluateCredit({
      creditLimit: '100000',
      openInvoices: '90000',
      invoiceTotal: '20000',
      mode: 'warn',
    });
    expect(result.status).toBe('warning');
    expect(result.canProceed).toBe(true);
  });

  it('honours an approved override', () => {
    const result = evaluateCredit({
      creditLimit: '1000',
      openInvoices: '900',
      invoiceTotal: '500',
      mode: 'block',
      override: true,
    });
    expect(result.status).toBe('overridden');
    expect(result.canProceed).toBe(true);
  });

  it('reports utilization', () => {
    expect(creditUtilization('100000', '45000')).toBe(45);
    expect(creditUtilization('0', '45000')).toBe(0);
  });
});

describe('uom engine', () => {
  it('converts entered quantities into base units', () => {
    expect(toBaseQty('2', '12')).toBe('24.0000');
    expect(fromBaseQty('24', '12')).toBe('2.0000');
  });

  it('converts base prices to carton prices', () => {
    expect(pricePerUom('10', '12')).toBe('120.00');
  });

  it('resolves named UoMs and rejects unknown ones', () => {
    expect(findUom([{ name: 'Carton', factor: 12 }], 'carton', 'PCS').factor).toBe('12');
    expect(findUom([], 'PCS', 'PCS').factor).toBe('1');
    expect(() => findUom([], 'KG', 'PCS')).toThrow(/Unknown UoM/);
  });
});
