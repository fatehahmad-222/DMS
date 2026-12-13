import { D, money, Numeric } from './money.js';

export type CreditMode = 'block' | 'warn' | 'allow';
export type CreditStatus = 'ok' | 'warning' | 'blocked' | 'overridden';

export interface CreditInput {
  creditLimit: Numeric;
  openInvoices: Numeric;
  unclearedCheques?: Numeric;
  openOrders?: Numeric;
  overdueAmount?: Numeric;
  invoiceTotal: Numeric;
  mode?: CreditMode;
  includeOpenOrders?: boolean;
  override?: boolean;
}

export interface CreditResult {
  exposure: string;
  projected: string;
  available: string;
  limit: string;
  status: CreditStatus;
  canProceed: boolean;
  reason?: string;
}

export function evaluateCredit(input: CreditInput): CreditResult {
  const limit = D(input.creditLimit);
  const exposure = D(input.openInvoices)
    .plus(D(input.unclearedCheques ?? 0))
    .plus(input.includeOpenOrders ? D(input.openOrders ?? 0) : 0);
  const projected = exposure.plus(D(input.invoiceTotal));
  const available = limit.minus(exposure);
  const mode = input.mode ?? 'warn';

  if (limit.lte(0)) {
    return {
      exposure: money(exposure),
      projected: money(projected),
      available: money(available),
      limit: money(limit),
      status: 'ok',
      canProceed: true,
      reason: 'No credit limit configured',
    };
  }

  if (projected.lte(limit)) {
    return {
      exposure: money(exposure),
      projected: money(projected),
      available: money(available),
      limit: money(limit),
      status: 'ok',
      canProceed: true,
    };
  }

  if (input.override) {
    return {
      exposure: money(exposure),
      projected: money(projected),
      available: money(available),
      limit: money(limit),
      status: 'overridden',
      canProceed: true,
      reason: 'Overridden with approval',
    };
  }

  if (mode === 'allow') {
    return {
      exposure: money(exposure),
      projected: money(projected),
      available: money(available),
      limit: money(limit),
      status: 'warning',
      canProceed: true,
      reason: 'Credit limit exceeded; allowed by policy',
    };
  }

  if (mode === 'warn') {
    return {
      exposure: money(exposure),
      projected: money(projected),
      available: money(available),
      limit: money(limit),
      status: 'warning',
      canProceed: true,
      reason: 'Credit limit exceeded; proceed with caution',
    };
  }

  return {
    exposure: money(exposure),
    projected: money(projected),
    available: money(available),
    limit: money(limit),
    status: 'blocked',
    canProceed: false,
    reason: 'Credit limit exceeded',
  };
}

export function creditUtilization(limit: Numeric, exposure: Numeric): number {
  const l = D(limit);
  if (l.lte(0)) return 0;
  return Math.min(999, D(exposure).dividedBy(l).times(100).toDecimalPlaces(2).toNumber());
}
