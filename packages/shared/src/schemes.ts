import Decimal from 'decimal.js';
import { D, money, qty, Numeric } from './money.js';

export type SchemeType =
  | 'percent'
  | 'flat'
  | 'free_goods'
  | 'slab'
  | 'bundle'
  | 'invoice'
  | 'trade'
  | 'cash'
  | 'mix'
  | 'cumulative'
  | 'launch'
  | 'rebate';

export type FundingSource = 'company' | 'shared' | 'distributor';
export type BenefitType = 'percent' | 'flat' | 'free_qty' | 'fixed_price';

export interface SchemeConditions {
  companyIds?: string[];
  brandIds?: string[];
  categoryIds?: string[];
  productIds?: string[];
  routeIds?: string[];
  channelIds?: string[];
  outletClasses?: string[];
  retailerIds?: string[];
  minInvoiceValue?: Numeric;
}

export interface SchemeRule {
  id: string;
  ruleType: 'qualify' | 'benefit';
  productId?: string | null;
  brandId?: string | null;
  categoryId?: string | null;
  minQty?: Numeric;
  maxQty?: Numeric;
  minValue?: Numeric;
  uom?: string | null;
  benefitType?: BenefitType | null;
  benefitValue?: Numeric;
  freeProductId?: string | null;
  freeQty?: Numeric;
  slabOrder?: number | null;
}

export interface SchemeDefinition {
  id: string;
  code: string;
  name: string;
  companyId?: string | null;
  schemeType: SchemeType;
  fundingSource: FundingSource;
  companySharePct?: Numeric;
  priority?: number;
  stackable?: boolean;
  exclusivityGroup?: string | null;
  applyDiscount?: boolean;
  startDate?: string | null;
  endDate?: string | null;
  status?: string | null;
  conditions?: SchemeConditions;
  budgetAmount?: Numeric;
  usedAmount?: Numeric;
  perOutletLimit?: Numeric;
  rules: SchemeRule[];
}

export interface CartLine {
  lineId: string;
  productId: string;
  brandId?: string | null;
  categoryId?: string | null;
  companyId?: string | null;
  qty: Numeric;
  unitPrice: Numeric;
  lineTotal: Numeric;
  uom?: string | null;
}

export interface SchemeContext {
  date?: string;
  retailerId?: string | null;
  routeId?: string | null;
  channelId?: string | null;
  outletClass?: string | null;
  companyId?: string | null;
  invoiceSubtotal?: Numeric;
  cumulativeValue?: Record<string, Numeric>;
  retailerUsage?: Record<string, Numeric>;
  schemeUsage?: Record<string, Numeric>;
  productPrices?: Record<string, Numeric>;
}

export interface SchemeExplanation {
  schemeId: string;
  schemeCode: string;
  schemeName: string;
  schemeType: SchemeType;
  ruleId?: string;
  benefitType: BenefitType;
  fundingSource: FundingSource;
  companySharePct: string;
  qualifyingLines: string[];
  base: string;
  rate?: string;
  computed: string;
  applied: string;
  capAdjustment: string;
  budgetRemaining?: string;
  outletLimitRemaining?: string;
  reason: string;
  retroEligible?: boolean;
}

export interface SchemeBenefit {
  schemeId: string;
  schemeCode: string;
  schemeName: string;
  schemeType: SchemeType;
  lineId?: string;
  ruleId?: string;
  benefitType: BenefitType;
  benefitAmount: string;
  freeQty?: string;
  freeProductId?: string;
  fundingSource: FundingSource;
  companySharePct: string;
  claimAmount: string;
  explanation: SchemeExplanation;
}

export interface SchemeEvaluation {
  schemeId: string;
  code: string;
  name: string;
  status: 'applied' | 'skipped';
  reason?: string;
  benefitAmount: string;
  freeQty: string;
}

export interface SchemeResult {
  lineBenefits: Record<string, SchemeBenefit[]>;
  invoiceBenefits: SchemeBenefit[];
  freeGoods: { productId: string; qty: string; schemeId: string; lineId?: string }[];
  explanations: SchemeExplanation[];
  evaluations: SchemeEvaluation[];
  totalDiscount: string;
  totalBenefitValue: string;
  totalFreeQty: string;
  totalClaim: string;
  usage: Record<string, { amount: string; claimAmount: string; freeQty: string }>;
}

function defaultShare(scheme: SchemeDefinition): Decimal {
  if (scheme.companySharePct != null) return D(scheme.companySharePct).clamp(0, 100);
  if (scheme.fundingSource === 'company') return new Decimal(100);
  if (scheme.fundingSource === 'shared') return new Decimal(50);
  return new Decimal(0);
}

function dateMatches(scheme: SchemeDefinition, date: string): boolean {
  if (scheme.status && scheme.status !== 'active') return false;
  if (scheme.startDate && scheme.startDate > date) return false;
  if (scheme.endDate && scheme.endDate < date) return false;
  return true;
}

function ruleMatchesLine(rule: SchemeRule, line: CartLine): boolean {
  if (rule.productId && rule.productId !== line.productId) return false;
  if (rule.brandId && rule.brandId !== line.brandId) return false;
  if (rule.categoryId && rule.categoryId !== line.categoryId) return false;
  return true;
}

function lineMatchesConditions(conditions: SchemeConditions | undefined, line: CartLine): boolean {
  if (!conditions) return true;
  if (conditions.productIds?.length && !conditions.productIds.includes(line.productId)) return false;
  if (conditions.brandIds?.length && (!line.brandId || !conditions.brandIds.includes(line.brandId))) return false;
  if (conditions.categoryIds?.length && (!line.categoryId || !conditions.categoryIds.includes(line.categoryId))) return false;
  if (conditions.companyIds?.length && (!line.companyId || !conditions.companyIds.includes(line.companyId))) return false;
  return true;
}

function schemeMatchesContext(conditions: SchemeConditions | undefined, ctx: SchemeContext): { ok: boolean; reason?: string } {
  if (!conditions) return { ok: true };
  if (conditions.routeIds?.length && (!ctx.routeId || !conditions.routeIds.includes(ctx.routeId))) {
    return { ok: false, reason: 'Route not eligible' };
  }
  if (conditions.channelIds?.length && (!ctx.channelId || !conditions.channelIds.includes(ctx.channelId))) {
    return { ok: false, reason: 'Channel not eligible' };
  }
  if (conditions.outletClasses?.length && (!ctx.outletClass || !conditions.outletClasses.includes(ctx.outletClass))) {
    return { ok: false, reason: 'Outlet class not eligible' };
  }
  if (conditions.retailerIds?.length && (!ctx.retailerId || !conditions.retailerIds.includes(ctx.retailerId))) {
    return { ok: false, reason: 'Retailer not eligible' };
  }
  return { ok: true };
}

function aggregate(lines: CartLine[]): { qty: Decimal; value: Decimal } {
  return lines.reduce(
    (acc, line) => ({
      qty: acc.qty.plus(D(line.qty)),
      value: acc.value.plus(D(line.lineTotal)),
    }),
    { qty: new Decimal(0), value: new Decimal(0) },
  );
}

function evaluateScheme(
  scheme: SchemeDefinition,
  lines: CartLine[],
  ctx: SchemeContext,
  benefitedLines: Set<string>,
  lockedLines: Set<string>,
  usedGroups: Set<string>,
): { benefits: SchemeBenefit[]; freeGoods: { productId: string; qty: string; schemeId: string; lineId?: string }[]; explanation: SchemeExplanation; evaluation: SchemeEvaluation } | { skip: string } {
  const date = ctx.date ?? new Date().toISOString().slice(0, 10);
  if (!dateMatches(scheme, date)) return { skip: 'Not active for this date' };
  if (scheme.exclusivityGroup && usedGroups.has(scheme.exclusivityGroup)) {
    return { skip: `Exclusivity group ${scheme.exclusivityGroup} already applied` };
  }
  const contextMatch = schemeMatchesContext(scheme.conditions, ctx);
  if (!contextMatch.ok) return { skip: contextMatch.reason ?? 'Context not eligible' };

  let eligible = lines.filter(
    (line) =>
      (!scheme.companyId || line.companyId === scheme.companyId) &&
      lineMatchesConditions(scheme.conditions, line),
  );
  const minInvoice = D(scheme.conditions?.minInvoiceValue ?? 0);
  if (!minInvoice.isZero()) {
    const subtotal = D(ctx.invoiceSubtotal ?? aggregate(lines).value);
    if (subtotal.lt(minInvoice)) return { skip: 'Minimum invoice value not reached' };
  }

  const stackable = scheme.stackable !== false;
  if (!stackable) {
    eligible = eligible.filter((line) => !benefitedLines.has(line.lineId));
  } else {
    eligible = eligible.filter((line) => !lockedLines.has(line.lineId));
  }

  const qualifyRules = scheme.rules.filter((rule) => rule.ruleType === 'qualify');
  if (qualifyRules.length) {
    const qualifiedIds = new Set<string>();
    for (const rule of qualifyRules) {
      const ruleLines = eligible.filter((line) => ruleMatchesLine(rule, line));
      const totals = aggregate(ruleLines);
      if (rule.minQty != null && totals.qty.lt(D(rule.minQty))) continue;
      if (rule.maxQty != null && totals.qty.gt(D(rule.maxQty)) && totals.qty.isZero()) continue;
      if (rule.minValue != null && totals.value.lt(D(rule.minValue))) continue;
      for (const line of ruleLines) qualifiedIds.add(line.lineId);
    }
    eligible = eligible.filter((line) => qualifiedIds.has(line.lineId));
  }

  if (!eligible.length) return { skip: 'No qualifying lines' };
  const totals = aggregate(eligible);
  const cumulative = D(ctx.cumulativeValue?.[scheme.id] ?? 0);
  const thresholdQty = totals.qty.plus(scheme.schemeType === 'cumulative' ? 0 : 0);
  const thresholdValue = totals.value.plus(scheme.schemeType === 'cumulative' ? cumulative : 0);

  const benefitRules = scheme.rules.filter((rule) => rule.ruleType === 'benefit');
  if (!benefitRules.length) return { skip: 'No benefit configured' };

  const eligibleBenefitRules = benefitRules.filter((rule) => {
    if (rule.minQty != null && thresholdQty.lt(D(rule.minQty))) return false;
    if (rule.maxQty != null && thresholdQty.gt(D(rule.maxQty))) return false;
    if (rule.minValue != null && thresholdValue.lt(D(rule.minValue))) return false;
    return true;
  });
  if (!eligibleBenefitRules.length) return { skip: 'Benefit thresholds not met' };

  const sortedBenefits = [...eligibleBenefitRules].sort((a, b) => {
    const slab = (b.slabOrder ?? 0) - (a.slabOrder ?? 0);
    if (slab !== 0) return slab;
    const minQty = D(b.minQty ?? 0).cmp(D(a.minQty ?? 0));
    if (minQty !== 0) return minQty;
    return D(b.minValue ?? 0).cmp(D(a.minValue ?? 0));
  });
  const rule = sortedBenefits[0]!;
  const benefitType: BenefitType = rule.benefitType ?? (rule.freeQty != null ? 'free_qty' : 'percent');
  const share = defaultShare(scheme);
  const sharePct = share.toDecimalPlaces(2).toString();

  const isFreeGoods = benefitType === 'free_qty' || scheme.schemeType === 'free_goods';
  if (isFreeGoods) {
    const freeProductId =
      rule.freeProductId ?? (eligible.length === 1 ? eligible[0]!.productId : eligible[0]!.productId);
    const bundleQty = D(rule.minQty ?? 1);
    const perBundle = D(rule.freeQty ?? rule.benefitValue ?? 1);
    let rawFreeQty = bundleQty.gt(1) ? totals.qty.dividedBy(bundleQty).floor().times(perBundle) : perBundle;
    if (rule.maxQty != null) {
      rawFreeQty = Decimal.min(rawFreeQty, D(rule.maxQty));
    }
    if (rawFreeQty.lte(0)) return { skip: 'Free quantity is zero' };
    const avgPrice = totals.qty.isZero() ? new Decimal(0) : totals.value.dividedBy(totals.qty);
    const freePrice = D(ctx.productPrices?.[freeProductId] ?? avgPrice);
    const value = rawFreeQty.times(freePrice);
    const budgetRemaining = scheme.budgetAmount != null
      ? Decimal.max(0, D(scheme.budgetAmount).minus(D(scheme.usedAmount ?? 0)).minus(D(ctx.schemeUsage?.[scheme.id] ?? 0)))
      : null;
    const outletRemaining = scheme.perOutletLimit != null
      ? Decimal.max(0, D(scheme.perOutletLimit).minus(D(ctx.retailerUsage?.[scheme.id] ?? 0)))
      : null;
    let cap = value;
    if (budgetRemaining) cap = Decimal.min(cap, budgetRemaining);
    if (outletRemaining) cap = Decimal.min(cap, outletRemaining);
    let finalQty = rawFreeQty;
    if (freePrice.gt(0) && cap.lt(value)) {
      finalQty = cap.dividedBy(freePrice).floor();
    }
    if (finalQty.lte(0)) return { skip: 'Budget or outlet cap reached' };
    const finalValue = finalQty.times(freePrice);
    const claim = finalValue.times(share).dividedBy(100);
    const explanation: SchemeExplanation = {
      schemeId: scheme.id,
      schemeCode: scheme.code,
      schemeName: scheme.name,
      schemeType: scheme.schemeType,
      ruleId: rule.id,
      benefitType,
      fundingSource: scheme.fundingSource,
      companySharePct: sharePct,
      qualifyingLines: eligible.map((line) => line.lineId),
      base: money(totals.value),
      rate: money(perBundle),
      computed: `${finalQty.toString()} free`,
      applied: `${finalQty.toString()} free`,
      capAdjustment: rawFreeQty.minus(finalQty).toString(),
      budgetRemaining: budgetRemaining ? money(budgetRemaining) : undefined,
      outletLimitRemaining: outletRemaining ? money(outletRemaining) : undefined,
      reason: `Buy ${bundleQty.toString()} get ${perBundle.toString()} free on ${scheme.name}`,
    };
    const lineBenefit: SchemeBenefit = {
      schemeId: scheme.id,
      schemeCode: scheme.code,
      schemeName: scheme.name,
      schemeType: scheme.schemeType,
      lineId: eligible[0]!.lineId,
      ruleId: rule.id,
      benefitType,
      benefitAmount: money(finalValue),
      freeQty: qty(finalQty),
      freeProductId,
      fundingSource: scheme.fundingSource,
      companySharePct: sharePct,
      claimAmount: money(claim),
      explanation,
    };
    return {
      benefits: [lineBenefit],
      freeGoods: [{ productId: freeProductId, qty: qty(finalQty), schemeId: scheme.id, lineId: eligible[0]!.lineId }],
      explanation,
      evaluation: {
        schemeId: scheme.id,
        code: scheme.code,
        name: scheme.name,
        status: 'applied',
        benefitAmount: money(finalValue),
        freeQty: qty(finalQty),
      },
    };
  }

  let potential = new Decimal(0);
  const perLineAmounts = new Map<string, Decimal>();

  if (benefitType === 'fixed_price') {
    const fixed = D(rule.benefitValue ?? 0);
    for (const line of eligible) {
      const diff = Decimal.max(0, D(line.unitPrice).minus(fixed)).times(D(line.qty));
      perLineAmounts.set(line.lineId, diff);
      potential = potential.plus(diff);
    }
  } else if (benefitType === 'percent') {
    const rate = D(rule.benefitValue ?? 0);
    potential = totals.value.times(rate).dividedBy(100);
    for (const line of eligible) {
      const lineBase = D(line.lineTotal);
      perLineAmounts.set(line.lineId, lineBase.times(rate).dividedBy(100));
    }
  } else {
    potential = D(rule.benefitValue ?? 0);
  }

  const budgetRemaining = scheme.budgetAmount != null
    ? Decimal.max(0, D(scheme.budgetAmount).minus(D(scheme.usedAmount ?? 0)).minus(D(ctx.schemeUsage?.[scheme.id] ?? 0)))
    : null;
  const outletRemaining = scheme.perOutletLimit != null
    ? Decimal.max(0, D(scheme.perOutletLimit).minus(D(ctx.retailerUsage?.[scheme.id] ?? 0)))
    : null;

  let applied = potential;
  if (budgetRemaining) applied = Decimal.min(applied, budgetRemaining);
  if (outletRemaining) applied = Decimal.min(applied, outletRemaining);
  applied = Decimal.min(applied, totals.value);
  applied = applied.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  if (applied.lte(0)) return { skip: 'Budget or outlet cap reached' };

  const benefits: SchemeBenefit[] = [];
  const explanations: SchemeExplanation[] = [];
  const explanationBase: SchemeExplanation = {
    schemeId: scheme.id,
    schemeCode: scheme.code,
    schemeName: scheme.name,
    schemeType: scheme.schemeType,
    ruleId: rule.id,
    benefitType,
    fundingSource: scheme.fundingSource,
    companySharePct: sharePct,
    qualifyingLines: eligible.map((line) => line.lineId),
    base: money(totals.value),
    rate: rule.benefitValue != null ? String(rule.benefitValue) : undefined,
    computed: money(potential),
    applied: money(applied),
    capAdjustment: money(potential.minus(applied)),
    budgetRemaining: budgetRemaining ? money(budgetRemaining) : undefined,
    outletLimitRemaining: outletRemaining ? money(outletRemaining) : undefined,
    reason:
      scheme.schemeType === 'cumulative'
        ? `Cumulative target met (${thresholdValue.toString()} vs ${rule.minValue?.toString() ?? '0'})`
        : `${scheme.name} applied to ${eligible.length} line(s)`,
    retroEligible: scheme.schemeType === 'cumulative',
  };

  if (benefitType === 'flat') {
    const proportional = totals.value;
    let allocated = new Decimal(0);
    eligible.forEach((line, index) => {
      const isLast = index === eligible.length - 1;
      const amount = isLast
        ? applied.minus(allocated)
        : proportional.isZero()
          ? new Decimal(0)
          : applied.times(D(line.lineTotal)).dividedBy(proportional).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      allocated = allocated.plus(amount);
      if (amount.gt(0)) {
        benefits.push({
          schemeId: scheme.id,
          schemeCode: scheme.code,
          schemeName: scheme.name,
          schemeType: scheme.schemeType,
          lineId: line.lineId,
          ruleId: rule.id,
          benefitType,
          benefitAmount: money(amount),
          fundingSource: scheme.fundingSource,
          companySharePct: sharePct,
          claimAmount: money(amount.times(share).dividedBy(100)),
          explanation: explanationBase,
        });
      }
    });
  } else {
    const scale = potential.isZero() ? new Decimal(0) : applied.dividedBy(potential);
    for (const line of eligible) {
      const raw = perLineAmounts.get(line.lineId) ?? new Decimal(0);
      const amount = Decimal.min(D(line.lineTotal), raw.times(scale)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      if (amount.gt(0)) {
        benefits.push({
          schemeId: scheme.id,
          schemeCode: scheme.code,
          schemeName: scheme.name,
          schemeType: scheme.schemeType,
          lineId: line.lineId,
          ruleId: rule.id,
          benefitType,
          benefitAmount: money(amount),
          fundingSource: scheme.fundingSource,
          companySharePct: sharePct,
          claimAmount: money(amount.times(share).dividedBy(100)),
          explanation: explanationBase,
        });
      }
    }
  }

  if (!benefits.length) return { skip: 'No line benefit allocated' };
  explanations.push(explanationBase);
  return {
    benefits,
    freeGoods: [],
    explanation: explanationBase,
    evaluation: {
      schemeId: scheme.id,
      code: scheme.code,
      name: scheme.name,
      status: 'applied',
      benefitAmount: money(applied),
      freeQty: '0',
    },
  };
}

export function evaluateSchemes(
  schemes: SchemeDefinition[],
  lines: CartLine[],
  ctx: SchemeContext = {},
): SchemeResult {
  const sorted = [...schemes].sort((a, b) => {
    const priority = (a.priority ?? 100) - (b.priority ?? 100);
    if (priority !== 0) return priority;
    const code = a.code.localeCompare(b.code);
    if (code !== 0) return code;
    return a.id.localeCompare(b.id);
  });

  const lineBenefits: Record<string, SchemeBenefit[]> = {};
  const invoiceBenefits: SchemeBenefit[] = [];
  const freeGoods: SchemeResult['freeGoods'] = [];
  const explanations: SchemeExplanation[] = [];
  const evaluations: SchemeEvaluation[] = [];
  const usage: SchemeResult['usage'] = {};
  const benefitedLines = new Set<string>();
  const lockedLines = new Set<string>();
  const usedGroups = new Set<string>();
  let totalDiscount = new Decimal(0);
  let totalBenefitValue = new Decimal(0);
  let totalFreeQty = new Decimal(0);
  let totalClaim = new Decimal(0);

  for (const scheme of sorted) {
    const result = evaluateScheme(scheme, lines, ctx, benefitedLines, lockedLines, usedGroups);
    if ('skip' in result) {
      evaluations.push({
        schemeId: scheme.id,
        code: scheme.code,
        name: scheme.name,
        status: 'skipped',
        reason: result.skip,
        benefitAmount: '0.00',
        freeQty: '0.0000',
      });
      continue;
    }
    evaluations.push(result.evaluation);
    explanations.push(result.explanation);
    for (const benefit of result.benefits) {
      const amount = D(benefit.benefitAmount);
      totalBenefitValue = totalBenefitValue.plus(amount);
      totalClaim = totalClaim.plus(D(benefit.claimAmount));
      if (benefit.benefitType === 'free_qty') {
        totalFreeQty = totalFreeQty.plus(D(benefit.freeQty ?? 0));
      } else {
        totalDiscount = totalDiscount.plus(amount);
      }
      if (benefit.lineId) {
        lineBenefits[benefit.lineId] = [...(lineBenefits[benefit.lineId] ?? []), benefit];
        benefitedLines.add(benefit.lineId);
        if (scheme.stackable === false) lockedLines.add(benefit.lineId);
      }
      invoiceBenefits.push(benefit);
      const current = usage[scheme.id] ?? { amount: '0', claimAmount: '0', freeQty: '0' };
      usage[scheme.id] = {
        amount: money(D(current.amount).plus(benefit.benefitType === 'free_qty' ? 0 : amount)),
        claimAmount: money(D(current.claimAmount).plus(benefit.claimAmount)),
        freeQty: qty(D(current.freeQty).plus(benefit.freeQty ?? 0)),
      };
    }
    if (scheme.exclusivityGroup) usedGroups.add(scheme.exclusivityGroup);
    for (const goods of result.freeGoods) freeGoods.push(goods);
  }

  const maxDiscount = lines.reduce((acc, line) => acc.plus(D(line.lineTotal)), new Decimal(0));
  if (totalDiscount.gt(maxDiscount)) totalDiscount = maxDiscount;

  return {
    lineBenefits,
    invoiceBenefits,
    freeGoods,
    explanations,
    evaluations,
    totalDiscount: money(totalDiscount),
    totalBenefitValue: money(totalBenefitValue),
    totalFreeQty: qty(totalFreeQty),
    totalClaim: money(totalClaim),
    usage,
  };
}
