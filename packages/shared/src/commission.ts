import { D, money, Numeric } from './money.js';

export interface IncentiveSlab {
  min: Numeric;
  max?: Numeric | null;
  percent?: Numeric;
  fixed?: Numeric;
}

export interface IncentivePlanConfig {
  slabs?: IncentiveSlab[];
  acceleratorAbove?: Numeric;
  acceleratorPercent?: Numeric;
  perUnitRates?: Record<string, Numeric>;
  targetBonus?: Numeric;
}

export interface IncentiveInput {
  achievement: Numeric;
  target?: Numeric;
  collected?: Numeric;
  quantities?: Record<string, Numeric>;
}

export interface IncentiveResult {
  payout: string;
  components: { label: string; amount: string }[];
}

export function computeIncentive(
  planType: 'slab' | 'accelerator' | 'per_sku' | 'collection' | 'target_bonus',
  config: IncentivePlanConfig,
  input: IncentiveInput,
): IncentiveResult {
  const components: { label: string; amount: string }[] = [];
  let payout = D(0);
  const achievement = D(input.achievement);

  if (planType === 'per_sku') {
    for (const [productId, rate] of Object.entries(config.perUnitRates ?? {})) {
      const quantity = D(input.quantities?.[productId] ?? 0);
      const amount = quantity.times(D(rate)).toDecimalPlaces(2);
      if (amount.gt(0)) {
        payout = payout.plus(amount);
        components.push({ label: `Units ${productId}`, amount: money(amount) });
      }
    }
    return { payout: money(payout), components };
  }

  if (planType === 'collection') {
    const slab = (config.slabs ?? [])[0];
    const percent = slab?.percent ?? config.acceleratorPercent ?? 0;
    payout = D(input.collected ?? 0).times(D(percent)).dividedBy(100).toDecimalPlaces(2);
    components.push({ label: 'Collection incentive', amount: money(payout) });
    return { payout: money(payout), components };
  }

  if (planType === 'target_bonus') {
    if (config.targetBonus != null && achievement.gte(D(input.target ?? 0))) {
      payout = D(config.targetBonus);
      components.push({ label: 'Target bonus', amount: money(payout) });
    }
    return { payout: money(payout), components };
  }

  const slabs = [...(config.slabs ?? [])].sort((a, b) => D(a.min).cmp(D(b.min)));
  let matched: IncentiveSlab | undefined;
  for (const slab of slabs) {
    if (achievement.lt(D(slab.min))) continue;
    if (slab.max != null && achievement.gt(D(slab.max))) continue;
    matched = slab;
  }
  if (!matched && slabs.length) {
    matched = slabs[slabs.length - 1];
  }
  if (matched) {
    const fixed = D(matched.fixed ?? 0);
    const percentage = achievement.times(D(matched.percent ?? 0)).dividedBy(100).toDecimalPlaces(2);
    payout = payout.plus(fixed).plus(percentage);
    if (!fixed.isZero()) components.push({ label: 'Slab fixed', amount: money(fixed) });
    if (!percentage.isZero()) components.push({ label: 'Slab percentage', amount: money(percentage) });
  }

  if (planType === 'accelerator' && config.acceleratorAbove != null) {
    const above = D(config.acceleratorAbove);
    if (achievement.gt(above)) {
      const extra = achievement.minus(above).times(D(config.acceleratorPercent ?? 0)).dividedBy(100).toDecimalPlaces(2);
      payout = payout.plus(extra);
      components.push({ label: 'Accelerator', amount: money(extra) });
    }
  }

  return { payout: money(payout), components };
}
