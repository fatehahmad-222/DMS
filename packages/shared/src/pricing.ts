import { D, money, Numeric } from './money.js';

export interface PriceListDefinition {
  id: string;
  code: string;
  name: string;
  companyId?: string | null;
  routeId?: string | null;
  channelId?: string | null;
  outletClass?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  status?: string | null;
  version?: number | null;
  updatedAt?: string | null;
}

export interface PriceListContext {
  date?: string;
  companyId?: string | null;
  routeId?: string | null;
  channelId?: string | null;
  outletClass?: string | null;
  retailerId?: string | null;
}

export interface PriceItemDefinition {
  priceListId: string;
  productId: string;
  uom: string;
  price: string | number;
  minPrice?: string | number | null;
  maxDiscountPct?: string | number | null;
}

export interface ResolvedPrice {
  price: string;
  source: 'price_list' | 'trade_price' | 'mrp';
  priceListId?: string;
  priceListCode?: string;
  item?: PriceItemDefinition;
  explanation: {
    context: PriceListContext;
    rankedLists: { id: string; code: string; score: number }[];
    reason: string;
  };
}

export function rankPriceLists(lists: PriceListDefinition[], ctx: PriceListContext): { list: PriceListDefinition; score: number }[] {
  const date = ctx.date ?? new Date().toISOString().slice(0, 10);
  return lists
    .filter((list) => !list.status || list.status === 'active')
    .filter((list) => !list.validFrom || list.validFrom <= date)
    .filter((list) => !list.validTo || list.validTo >= date)
    .filter((list) => !list.companyId || !ctx.companyId || list.companyId === ctx.companyId)
    .filter((list) => !list.routeId || (ctx.routeId != null && list.routeId === ctx.routeId))
    .filter((list) => !list.channelId || (ctx.channelId != null && list.channelId === ctx.channelId))
    .filter((list) => !list.outletClass || (ctx.outletClass != null && list.outletClass === ctx.outletClass))
    .map((list) => {
      let score = 0;
      if (list.routeId) score += 8;
      if (list.outletClass) score += 4;
      if (list.channelId) score += 2;
      if (list.companyId) score += 1;
      return { list, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const version = (b.list.version ?? 0) - (a.list.version ?? 0);
      if (version !== 0) return version;
      return String(b.list.validFrom ?? '').localeCompare(String(a.list.validFrom ?? ''));
    });
}

export function resolveLinePrice(args: {
  lists: PriceListDefinition[];
  items: PriceItemDefinition[];
  productId: string;
  uom: string;
  fallbackPrice: Numeric;
  fallbackSource?: 'trade_price' | 'mrp';
  ctx: PriceListContext;
}): ResolvedPrice {
  const ranked = rankPriceLists(args.lists, args.ctx);
  for (const { list } of ranked) {
    const item = args.items.find(
      (candidate) =>
        candidate.priceListId === list.id &&
        candidate.productId === args.productId &&
        candidate.uom.toUpperCase() === args.uom.toUpperCase(),
    );
    if (item) {
      return {
        price: money(item.price),
        source: 'price_list',
        priceListId: list.id,
        priceListCode: list.code,
        item,
        explanation: {
          context: args.ctx,
          rankedLists: ranked.map((r) => ({ id: r.list.id, code: r.list.code, score: r.score })),
          reason: `Matched ${list.code} for ${args.productId}/${args.uom}`,
        },
      };
    }
  }
  return {
    price: money(args.fallbackPrice),
    source: args.fallbackSource ?? 'trade_price',
    explanation: {
      context: args.ctx,
      rankedLists: ranked.map((r) => ({ id: r.list.id, code: r.list.code, score: r.score })),
      reason: 'No price-list item found; using product default',
    },
  };
}

export interface DiscountValidation {
  unitPrice: string;
  discountPct: string;
  discountAmount: string;
  lineTotal: string;
  violations: { code: string; message: string }[];
  requiresApproval: boolean;
}

export function validateLineDiscount(args: {
  resolvedPrice: Numeric;
  qty: Numeric;
  discountPct?: Numeric;
  discountAmount?: Numeric;
  manualPrice?: Numeric;
  minPrice?: Numeric;
  maxDiscountPct?: Numeric;
  overrideAllowed?: boolean;
}): DiscountValidation {
  const violations: { code: string; message: string }[] = [];
  let unitPrice = D(args.resolvedPrice);
  const manual = args.manualPrice != null && String(args.manualPrice) !== '';
  if (manual) {
    const requested = D(args.manualPrice);
    if (requested.isNegative()) {
      violations.push({ code: 'NEGATIVE_PRICE', message: 'Price cannot be negative' });
    }
    if (args.minPrice != null && requested.lt(D(args.minPrice))) {
      violations.push({
        code: 'BELOW_MIN_PRICE',
        message: `Price ${money(requested)} is below minimum ${money(args.minPrice)}`,
      });
    }
    unitPrice = requested;
  }
  const gross = unitPrice.times(D(args.qty));
  const maxPct = D(args.maxDiscountPct ?? 0);
  let discountPct = D(args.discountPct ?? 0);
  if (discountPct.lt(0) || discountPct.gt(100)) {
    violations.push({ code: 'INVALID_DISCOUNT', message: 'Discount percent must be between 0 and 100' });
    discountPct = D(Math.max(0, Math.min(100, discountPct.toNumber())));
  }
  if (!maxPct.isZero() && discountPct.gt(maxPct)) {
    violations.push({
      code: 'DISCOUNT_LIMIT',
      message: `Discount ${discountPct}% exceeds max ${maxPct}%`,
    });
  }
  const discountAmount = args.discountAmount != null ? D(args.discountAmount) : gross.times(discountPct).dividedBy(100);
  if (discountAmount.gt(gross)) {
    violations.push({ code: 'DISCOUNT_GT_TOTAL', message: 'Discount cannot exceed line total' });
  }
  const lineTotal = gross.minus(discountAmount);
  return {
    unitPrice: money(unitPrice),
    discountPct: discountPct.toDecimalPlaces(4).toString(),
    discountAmount: money(discountAmount),
    lineTotal: money(lineTotal),
    violations,
    requiresApproval: Boolean(args.overrideAllowed) && violations.length > 0,
  };
}
