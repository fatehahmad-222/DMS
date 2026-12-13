import Decimal from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -18,
  toExpPos: 24,
});

export type Numeric = string | number | Decimal | null | undefined;

export const D = (value: Numeric = 0): Decimal => {
  if (value instanceof Decimal) return value;
  if (value === null || value === undefined || value === '') return new Decimal(0);
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
};

export const money = (value: Numeric, places = 2): string =>
  D(value).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places);

export const qty = (value: Numeric, places = 4): string =>
  D(value).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places);

export const roundMoney = (value: Numeric): string => money(value, 2);
export const roundQty = (value: Numeric): string => qty(value, 4);

export const add = (...values: Numeric[]): Decimal => values.reduce<Decimal>((sum, v) => sum.plus(D(v)), new Decimal(0));
export const subtract = (a: Numeric, b: Numeric): Decimal => D(a).minus(D(b));
export const multiply = (a: Numeric, b: Numeric): Decimal => D(a).times(D(b));
export const divide = (a: Numeric, b: Numeric): Decimal => (D(b).isZero() ? new Decimal(0) : D(a).dividedBy(D(b)));

export const sumMoney = (...values: Numeric[]): string => money(add(...values));
export const sumQty = (...values: Numeric[]): string => qty(add(...values));

export const pct = (base: Numeric, percent: Numeric): string => money(D(base).times(D(percent)).dividedBy(100));
export const pctRaw = (base: Numeric, percent: Numeric): Decimal => D(base).times(D(percent)).dividedBy(100);

export const min = (a: Numeric, b: Numeric): Decimal => Decimal.min(D(a), D(b));
export const max = (a: Numeric, b: Numeric): Decimal => Decimal.max(D(a), D(b));

export const isZero = (v: Numeric): boolean => D(v).isZero();
export const isNegative = (v: Numeric): boolean => D(v).isNegative();
export const gt = (a: Numeric, b: Numeric): boolean => D(a).gt(D(b));
export const gte = (a: Numeric, b: Numeric): boolean => D(a).gte(D(b));
export const lt = (a: Numeric, b: Numeric): boolean => D(a).lt(D(b));
export const lte = (a: Numeric, b: Numeric): boolean => D(a).lte(D(b));
export const eq = (a: Numeric, b: Numeric): boolean => D(a).eq(D(b));
export const clamp = (value: Numeric, low: Numeric, high: Numeric): Decimal => Decimal.max(D(low), Decimal.min(D(high), D(value)));

export const formatMoney = (value: Numeric, currency = 'PKR', locale = 'en-PK'): string => {
  const numeric = Number(money(value));
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numeric);
  } catch {
    return `${currency} ${numeric.toFixed(2)}`;
  }
};

export const formatNumber = (value: Numeric, locale = 'en-PK', maximumFractionDigits = 2): string => {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(Number(D(value).toString()));
  } catch {
    return money(value).replace(/\.00$/, '');
  }
};

export const formatCompact = (value: Numeric, locale = 'en-PK'): string => {
  try {
    return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(Number(D(value).toString()));
  } catch {
    return formatNumber(value, locale, 0);
  }
};

export const toNumber = (value: Numeric): number => Number(D(value).toString());

export const allocateProportionally = (
  total: Numeric,
  weights: { key: string; weight: Numeric }[],
): Record<string, string> => {
  const result: Record<string, string> = {};
  const totalWeight = weights.reduce((acc, w) => acc.plus(D(w.weight)), new Decimal(0));
  if (totalWeight.isZero() || D(total).isZero()) {
    for (const w of weights) result[w.key] = '0.00';
    return result;
  }
  let allocated = new Decimal(0);
  weights.forEach((w, index) => {
    const isLast = index === weights.length - 1;
    const share = isLast
      ? D(total).minus(allocated)
      : D(total).times(D(w.weight)).dividedBy(totalWeight).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    result[w.key] = money(share);
    allocated = allocated.plus(share);
  });
  return result;
};

export { Decimal };
