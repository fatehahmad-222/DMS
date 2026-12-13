import { describe, expect, it } from 'vitest';
import {
  D,
  add,
  allocateProportionally,
  formatMoney,
  money,
  pct,
  qty,
  sumMoney,
  toNumber,
} from '../src/money.js';
import { formatQty } from '../src/format.js';

describe('money', () => {
  it('keeps decimal precision instead of binary floats', () => {
    expect(money(D('0.1').plus('0.2'))).toBe('0.30');
    expect(sumMoney('0.1', '0.2', '0.3')).toBe('0.60');
    expect(money(add('1.005'))).toBe('1.01');
    expect(money('2.675')).toBe('2.68');
  });

  it('rounds half up for currency and quantities', () => {
    expect(money('1.005')).toBe('1.01');
    expect(money('1.004')).toBe('1.00');
    expect(qty('1.00005')).toBe('1.0001');
    expect(qty('3')).toBe('3.0000');
  });

  it('computes percentages without floats', () => {
    expect(pct('199.99', '18')).toBe('36.00');
    expect(pct('1000', '2.5')).toBe('25.00');
  });

  it('allocates totals proportionally and balances rounding', () => {
    const result = allocateProportionally('100.00', [
      { key: 'a', weight: '1' },
      { key: 'b', weight: '1' },
      { key: 'c', weight: '1' },
    ]);
    expect(result.a).toBe('33.33');
    expect(result.b).toBe('33.33');
    expect(result.c).toBe('33.34');
    expect(sumMoney(...Object.values(result))).toBe('100.00');
  });

  it('handles zero and invalid values safely', () => {
    expect(money('')).toBe('0.00');
    expect(money('not-a-number')).toBe('0.00');
    expect(toNumber('12.3456')).toBe(12.3456);
  });

  it('formats currency and quantities', () => {
    expect(formatMoney('1234.5', 'PKR', 'en-PK')).toContain('1,234.50');
    expect(formatQty('12.5000')).toBe('12.5');
    expect(formatQty('12.0000')).toBe('12');
  });
});
