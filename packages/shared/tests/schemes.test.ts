import { describe, expect, it } from 'vitest';
import {
  evaluateSchemes,
  type CartLine,
  type SchemeContext,
  type SchemeDefinition,
  type SchemeRule,
} from '../src/schemes.js';

function scheme(overrides: Partial<SchemeDefinition> = {}): SchemeDefinition {
  return {
    id: 's1',
    code: 'S1',
    name: 'Scheme One',
    schemeType: 'percent',
    fundingSource: 'company',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    status: 'active',
    priority: 100,
    stackable: true,
    rules: [{ id: 'r1', ruleType: 'benefit', benefitType: 'percent', benefitValue: '10' }],
    ...overrides,
  };
}

function benefitRule(overrides: Partial<SchemeRule> = {}): SchemeRule {
  return { id: 'r1', ruleType: 'benefit', benefitType: 'percent', benefitValue: '10', ...overrides };
}

function line(overrides: Partial<CartLine> = {}): CartLine {
  return {
    lineId: 'l1',
    productId: 'p1',
    brandId: 'b1',
    categoryId: 'c1',
    companyId: 'co1',
    qty: '10',
    unitPrice: '100',
    lineTotal: '1000',
    ...overrides,
  };
}

const ctx: SchemeContext = { date: '2026-06-15', routeId: 'r1', channelId: 'ch1', outletClass: 'A', retailerId: 'ret1' };

describe('scheme engine - monetary benefits', () => {
  it('applies a company-funded percentage and full claim', () => {
    const result = evaluateSchemes([scheme()], [line()], ctx);
    expect(result.totalDiscount).toBe('100.00');
    expect(result.totalClaim).toBe('100.00');
    expect(result.invoiceBenefits[0]?.fundingSource).toBe('company');
  });

  it('splits claims for shared funding', () => {
    const result = evaluateSchemes(
      [scheme({ fundingSource: 'shared', companySharePct: '60' })],
      [line()],
      ctx,
    );
    expect(result.totalDiscount).toBe('100.00');
    expect(result.totalClaim).toBe('60.00');
  });

  it('creates no claim for distributor-funded schemes', () => {
    const result = evaluateSchemes([scheme({ fundingSource: 'distributor' })], [line()], ctx);
    expect(result.totalDiscount).toBe('100.00');
    expect(result.totalClaim).toBe('0.00');
  });

  it('applies a flat discount clamped to the cart total', () => {
    const result = evaluateSchemes(
      [scheme({ schemeType: 'flat', rules: [benefitRule({ benefitType: 'flat', benefitValue: '150' })] })],
      [line()],
      ctx,
    );
    expect(result.totalDiscount).toBe('150.00');
    const clamped = evaluateSchemes(
      [scheme({ schemeType: 'flat', rules: [benefitRule({ benefitType: 'flat', benefitValue: '5000' })] })],
      [line()],
      ctx,
    );
    expect(clamped.totalDiscount).toBe('1000.00');
  });

  it('caps a benefit at the scheme budget', () => {
    const result = evaluateSchemes([scheme({ budgetAmount: '40' })], [line()], ctx);
    expect(result.totalDiscount).toBe('40.00');
    expect(result.explanations[0]?.capAdjustment).toBe('60.00');
  });

  it('accounts for previously used budget', () => {
    const result = evaluateSchemes([scheme({ budgetAmount: '100', usedAmount: '60' })], [line()], {
      ...ctx,
      schemeUsage: { s1: '20' },
    });
    expect(result.totalDiscount).toBe('20.00');
  });

  it('caps a benefit at the per-outlet limit', () => {
    const result = evaluateSchemes([scheme({ perOutletLimit: '30' })], [line()], {
      ...ctx,
      retailerUsage: { s1: '10' },
    });
    expect(result.totalDiscount).toBe('20.00');
  });

  it('allocates a percentage across multiple lines exactly', () => {
    const result = evaluateSchemes(
      [scheme()],
      [line({ lineId: 'l1', lineTotal: '1000' }), line({ lineId: 'l2', lineTotal: '500', qty: '5' })],
      ctx,
    );
    expect(result.totalDiscount).toBe('150.00');
    expect(result.lineBenefits.l1?.[0]?.benefitAmount).toBe('100.00');
    expect(result.lineBenefits.l2?.[0]?.benefitAmount).toBe('50.00');
  });

  it('applies a fixed unit price benefit', () => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'launch',
          rules: [benefitRule({ benefitType: 'fixed_price', benefitValue: '90' })],
        }),
      ],
      [line({ qty: '2', lineTotal: '200' })],
      ctx,
    );
    expect(result.totalDiscount).toBe('20.00');
  });

  it('applies a scheme only to products of its company', () => {
    const result = evaluateSchemes([scheme({ companyId: 'co2' })], [line()], ctx);
    expect(result.totalDiscount).toBe('0.00');
    expect(result.evaluations[0]?.reason).toMatch(/qualifying/i);
  });
});

describe('scheme engine - free goods', () => {
  it('computes buy-10-get-1 free goods', () => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'free_goods',
          rules: [benefitRule({ benefitType: 'free_qty', minQty: '10', freeQty: '1' })],
        }),
      ],
      [line({ qty: '25', lineTotal: '2500' })],
      ctx,
    );
    expect(result.totalFreeQty).toBe('2.0000');
    expect(result.freeGoods[0]?.qty).toBe('2.0000');
    expect(result.totalDiscount).toBe('0.00');
    const benefit = result.lineBenefits.l1?.[0];
    expect(benefit?.benefitType).toBe('free_qty');
    expect(benefit?.claimAmount).toBe('200.00');
  });

  it('values free goods using an explicit product price', () => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'free_goods',
          rules: [
            benefitRule({
              benefitType: 'free_qty',
              minQty: '10',
              freeQty: '1',
              freeProductId: 'gift',
            }),
          ],
        }),
      ],
      [line({ qty: '20' })],
      { ...ctx, productPrices: { gift: '50' } },
    );
    expect(result.totalFreeQty).toBe('2.0000');
    expect(result.invoiceBenefits[0]?.claimAmount).toBe('100.00');
    expect(result.freeGoods[0]?.productId).toBe('gift');
  });

  it('caps free quantities by the remaining budget', () => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'free_goods',
          budgetAmount: '150',
          rules: [benefitRule({ benefitType: 'free_qty', minQty: '10', freeQty: '1' })],
        }),
      ],
      [line({ qty: '20', lineTotal: '2000' })],
      ctx,
    );
    expect(result.totalFreeQty).toBe('1.0000');
  });

  it('tracks free goods usage separately from discounts', () => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'free_goods',
          rules: [benefitRule({ benefitType: 'free_qty', minQty: '5', freeQty: '1' })],
        }),
      ],
      [line({ qty: '10' })],
      ctx,
    );
    expect(result.usage.s1?.amount).toBe('0.00');
    expect(result.usage.s1?.freeQty).toBe('2.0000');
    expect(result.usage.s1?.claimAmount).toBe('200.00');
  });
});

describe('scheme engine - slabs and thresholds', () => {
  const slab = scheme({
    schemeType: 'slab',
    rules: [
      benefitRule({ id: 'low', minQty: '10', benefitType: 'percent', benefitValue: '5', slabOrder: 1 }),
      benefitRule({ id: 'high', minQty: '20', benefitType: 'percent', benefitValue: '10', slabOrder: 2 }),
    ],
  });

  it('selects the highest eligible slab', () => {
    const result = evaluateSchemes([slab], [line({ qty: '25' })], ctx);
    expect(result.totalDiscount).toBe('100.00');
    expect(result.explanations[0]?.ruleId).toBe('high');
  });

  it('falls back to a lower slab when the higher threshold is unmet', () => {
    const result = evaluateSchemes([slab], [line({ qty: '15', lineTotal: '1500' })], ctx);
    expect(result.totalDiscount).toBe('75.00');
    expect(result.explanations[0]?.ruleId).toBe('low');
  });

  it('supports value-based slab thresholds', () => {
    const valueSlab = scheme({
      schemeType: 'slab',
      rules: [benefitRule({ minValue: '5000', benefitType: 'percent', benefitValue: '8' })],
    });
    expect(evaluateSchemes([valueSlab], [line()], ctx).totalDiscount).toBe('0.00');
    expect(
      evaluateSchemes([valueSlab], [line({ lineTotal: '6000', qty: '60' })], ctx).totalDiscount,
    ).toBe('480.00');
  });

  it('skips a scheme when a qualify threshold is not met', () => {
    const qualified = scheme({
      rules: [
        { id: 'q1', ruleType: 'qualify', minQty: '20' },
        benefitRule(),
      ],
    });
    const result = evaluateSchemes([qualified], [line({ qty: '10' })], ctx);
    expect(result.totalDiscount).toBe('0.00');
    expect(result.evaluations[0]?.status).toBe('skipped');
  });

  it('applies a cumulative scheme using prior period value', () => {
    const cumulative = scheme({
      schemeType: 'cumulative',
      rules: [benefitRule({ minValue: '1000', benefitType: 'percent', benefitValue: '10' })],
    });
    const result = evaluateSchemes([cumulative], [line({ qty: '2', lineTotal: '200' })], {
      ...ctx,
      cumulativeValue: { s1: '900' },
    });
    expect(result.totalDiscount).toBe('20.00');
    expect(result.explanations[0]?.retroEligible).toBe(true);
  });

  it('skips a cumulative scheme before the threshold is reached', () => {
    const cumulative = scheme({
      schemeType: 'cumulative',
      rules: [benefitRule({ minValue: '1000', benefitType: 'percent', benefitValue: '10' })],
    });
    const result = evaluateSchemes([cumulative], [line({ qty: '2', lineTotal: '200' })], ctx);
    expect(result.totalDiscount).toBe('0.00');
  });
});

describe('scheme engine - eligibility and ordering', () => {
  it('skips schemes in the past or future', () => {
    const past = scheme({ startDate: '2025-01-01', endDate: '2026-05-31' });
    const future = scheme({ id: 's2', startDate: '2026-07-01' });
    const result = evaluateSchemes([past, future], [line()], ctx);
    expect(result.totalDiscount).toBe('0.00');
    expect(result.evaluations.every((entry) => entry.status === 'skipped')).toBe(true);
  });

  it('enforces route eligibility', () => {
    const routeScheme = scheme({ conditions: { routeIds: ['r9'] } });
    expect(evaluateSchemes([routeScheme], [line()], ctx).totalDiscount).toBe('0.00');
    expect(
      evaluateSchemes([scheme({ conditions: { routeIds: ['r1'] } })], [line()], ctx).totalDiscount,
    ).toBe('100.00');
  });

  it('enforces outlet class and channel eligibility', () => {
    expect(
      evaluateSchemes([scheme({ conditions: { outletClasses: ['B'] } })], [line()], ctx).totalDiscount,
    ).toBe('0.00');
    expect(
      evaluateSchemes([scheme({ conditions: { channelIds: ['ch1'], outletClasses: ['A'] } })], [line()], ctx)
        .totalDiscount,
    ).toBe('100.00');
  });

  it('enforces minimum invoice value', () => {
    const result = evaluateSchemes(
      [scheme({ conditions: { minInvoiceValue: '2000' } })],
      [line()],
      ctx,
    );
    expect(result.totalDiscount).toBe('0.00');
  });

  it('enforces product conditions', () => {
    const result = evaluateSchemes([scheme({ conditions: { productIds: ['p9'] } })], [line()], ctx);
    expect(result.totalDiscount).toBe('0.00');
  });

  it('respects exclusivity groups', () => {
    const first = scheme({ id: 's1', code: 'A', exclusivityGroup: 'promo' });
    const second = scheme({ id: 's2', code: 'B', exclusivityGroup: 'promo' });
    const result = evaluateSchemes([first, second], [line()], ctx);
    expect(result.totalDiscount).toBe('100.00');
    expect(result.evaluations[1]?.status).toBe('skipped');
    expect(result.evaluations[1]?.reason).toMatch(/Exclusivity/);
  });

  it('blocks later schemes on lines claimed by a non-stackable scheme', () => {
    const first = scheme({ id: 's1', code: 'A', stackable: false, priority: 1 });
    const second = scheme({ id: 's2', code: 'B', priority: 2 });
    const result = evaluateSchemes([first, second], [line()], ctx);
    expect(result.totalDiscount).toBe('100.00');
    expect(result.evaluations[1]?.status).toBe('skipped');
  });

  it('stacks independent schemes on the same lines', () => {
    const first = scheme({ id: 's1', code: 'A', priority: 1 });
    const second = scheme({
      id: 's2',
      code: 'B',
      priority: 2,
      rules: [benefitRule({ id: 'r2', benefitType: 'percent', benefitValue: '5' })],
    });
    const result = evaluateSchemes([first, second], [line()], ctx);
    expect(result.totalDiscount).toBe('150.00');
    expect(result.lineBenefits.l1).toHaveLength(2);
  });

  it('orders schemes deterministically by priority then code', () => {
    const b = scheme({ id: 'sb', code: 'B', priority: 10, rules: [benefitRule({ benefitValue: '5' })] });
    const a = scheme({ id: 'sa', code: 'A', priority: 10, rules: [benefitRule({ benefitValue: '10' })] });
    const result = evaluateSchemes([b, a], [line()], ctx);
    expect(result.evaluations[0]?.code).toBe('A');
    expect(result.totalDiscount).toBe('150.00');
  });

  it('records a reason when no benefit rules exist', () => {
    const result = evaluateSchemes([scheme({ rules: [] })], [line()], ctx);
    expect(result.evaluations[0]?.reason).toMatch(/benefit/i);
  });

  it('does not discount more than the cart value', () => {
    const result = evaluateSchemes(
      [scheme({ rules: [benefitRule({ benefitType: 'flat', benefitValue: '9999' })] })],
      [line({ lineTotal: '100' })],
      { ...ctx },
    );
    expect(result.totalDiscount).toBe('100.00');
  });
});

const fundingSources = ['company', 'shared', 'distributor'] as const;
const monetaryTypes = ['percent', 'flat', 'invoice', 'trade', 'cash', 'launch', 'rebate'] as const;

describe('scheme engine - scenario matrix', () => {
  const cases = monetaryTypes.flatMap((schemeType) =>
    fundingSources.map((fundingSource) => ({ schemeType, fundingSource })),
  );

  it.each(cases)('applies $schemeType scheme funded by $fundingSource', ({ schemeType, fundingSource }) => {
    const rule =
      schemeType === 'flat'
        ? benefitRule({ benefitType: 'flat', benefitValue: '50' })
        : benefitRule({ benefitType: 'percent', benefitValue: '10' });
    const result = evaluateSchemes(
      [scheme({ schemeType, fundingSource, companySharePct: fundingSource === 'shared' ? '50' : undefined, rules: [rule] })],
      [line()],
      ctx,
    );
    expect(Number(result.totalDiscount)).toBeGreaterThan(0);
    expect(result.evaluations[0]?.status).toBe('applied');
    if (fundingSource === 'distributor') expect(result.totalClaim).toBe('0.00');
    if (fundingSource === 'company') expect(result.totalClaim).toBe(result.totalDiscount);
  });

  it.each(fundingSources)('applies a free goods scheme funded by %s', (fundingSource) => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'free_goods',
          fundingSource,
          companySharePct: fundingSource === 'shared' ? '50' : undefined,
          rules: [benefitRule({ benefitType: 'free_qty', minQty: '5', freeQty: '1' })],
        }),
      ],
      [line({ qty: '10' })],
      ctx,
    );
    expect(result.totalFreeQty).toBe('2.0000');
    if (fundingSource === 'distributor') expect(result.totalClaim).toBe('0.00');
  });

  it.each(fundingSources)('applies a slab scheme funded by %s', (fundingSource) => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'slab',
          fundingSource,
          rules: [
            benefitRule({ minQty: '5', benefitType: 'percent', benefitValue: '5', slabOrder: 1 }),
            benefitRule({ minQty: '20', benefitType: 'percent', benefitValue: '10', slabOrder: 2 }),
          ],
        }),
      ],
      [line({ qty: '25' })],
      ctx,
    );
    expect(result.totalDiscount).toBe('100.00');
  });

  it.each(fundingSources)('applies a fixed-price scheme funded by %s', (fundingSource) => {
    const result = evaluateSchemes(
      [
        scheme({
          schemeType: 'launch',
          fundingSource,
          rules: [benefitRule({ benefitType: 'fixed_price', benefitValue: '85' })],
        }),
      ],
      [line({ qty: '2', lineTotal: '200' })],
      ctx,
    );
    expect(result.totalDiscount).toBe('30.00');
  });

  it.each([
    { schemeType: 'percent', rate: '5' },
    { schemeType: 'percent', rate: '12.5' },
    { schemeType: 'percent', rate: '25' },
    { schemeType: 'trade', rate: '3' },
    { schemeType: 'cash', rate: '2' },
    { schemeType: 'bundle', rate: '7.5' },
    { schemeType: 'mix', rate: '15' },
    { schemeType: 'rebate', rate: '4' },
  ] as const)('computes $schemeType at $rate%', ({ schemeType, rate }) => {
    const result = evaluateSchemes(
      [scheme({ schemeType, rules: [benefitRule({ benefitValue: rate })] })],
      [line()],
      ctx,
    );
    expect(result.totalDiscount).toBe(`${((1000 * Number(rate)) / 100).toFixed(2)}`);
  });
});
