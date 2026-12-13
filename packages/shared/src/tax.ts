import Decimal from 'decimal.js';
import { D, money, Numeric } from './money.js';

export interface TaxLineInput {
  unitPrice: Numeric;
  qty: Numeric;
  discountPct?: Numeric;
  discountAmount?: Numeric;
  schemeDiscount?: Numeric;
  taxRate?: Numeric;
  inclusive?: boolean;
  furtherTaxRate?: Numeric;
  furtherTaxApplicable?: boolean;
  rounding?: 'line' | 'none';
}

export interface TaxLineResult {
  gross: string;
  discount: string;
  schemeDiscount: string;
  taxable: string;
  tax: string;
  furtherTax: string;
  total: string;
  effectiveRate: string;
}

export function computeLineTax(input: TaxLineInput): TaxLineResult {
  const gross = D(input.unitPrice).times(D(input.qty));
  const pctDiscount = gross.times(D(input.discountPct ?? 0)).dividedBy(100);
  const discount = Decimal.min(gross, D(input.discountAmount ?? pctDiscount));
  const schemeDiscount = Decimal.min(Decimal.max(0, gross.minus(discount)), D(input.schemeDiscount ?? 0));
  const net = Decimal.max(0, gross.minus(discount).minus(schemeDiscount));
  const rate = Decimal.max(0, D(input.taxRate ?? 0));
  const furtherRate = input.furtherTaxApplicable ? Decimal.max(0, D(input.furtherTaxRate ?? 0)) : new Decimal(0);
  const inclusive = Boolean(input.inclusive);

  let taxable: Decimal;
  let tax: Decimal;
  let furtherTax: Decimal;
  let total: Decimal;

  if (inclusive) {
    total = net;
    tax = net.times(rate.dividedBy(new Decimal(100).plus(rate)));
    taxable = net.minus(tax);
    furtherTax = furtherRate.isZero() ? new Decimal(0) : taxable.times(furtherRate).dividedBy(100);
    total = total.plus(furtherTax);
  } else {
    taxable = net;
    tax = taxable.times(rate).dividedBy(100);
    furtherTax = taxable.times(furtherRate).dividedBy(100);
    total = taxable.plus(tax).plus(furtherTax);
  }

  if (input.rounding !== 'none') {
    total = total.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const roundedTax = tax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const roundedFurther = furtherTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    tax = roundedTax;
    furtherTax = roundedFurther;
    taxable = total.minus(tax).minus(furtherTax).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  return {
    gross: money(gross),
    discount: money(discount),
    schemeDiscount: money(schemeDiscount),
    taxable: money(taxable),
    tax: money(tax),
    furtherTax: money(furtherTax),
    total: money(total),
    effectiveRate: taxable.isZero() ? '0' : tax.dividedBy(taxable).times(100).toDecimalPlaces(4).toString(),
  };
}

export interface InvoiceTaxInput extends Omit<TaxLineInput, 'qty' | 'rounding'> {
  qty?: Numeric;
  lines: TaxLineInput[];
  rounding?: 'line' | 'invoice';
}

export function computeInvoiceTax(lines: TaxLineInput[], rounding: 'line' | 'invoice' = 'line'): {
  subtotal: string;
  discount: string;
  schemeDiscount: string;
  taxable: string;
  tax: string;
  furtherTax: string;
  total: string;
  lines: TaxLineResult[];
} {
  const computed = lines.map((line) => computeLineTax({ ...line, rounding: 'none' }));
  const sum = (field: keyof TaxLineResult) =>
    computed.reduce<Decimal>((acc, line) => acc.plus(D(line[field])), new Decimal(0));

  let total = sum('total').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const tax = sum('tax').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const furtherTax = sum('furtherTax').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const subtotal = sum('gross').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const discount = sum('discount').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const schemeDiscount = sum('schemeDiscount').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const taxable = total.minus(tax).minus(furtherTax).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  if (rounding === 'invoice') {
    total = total.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  }

  return {
    subtotal: money(subtotal),
    discount: money(discount),
    schemeDiscount: money(schemeDiscount),
    taxable: money(taxable),
    tax: money(tax),
    furtherTax: money(furtherTax),
    total: money(total),
    lines: computed,
  };
}

export function computeWithholding(amount: Numeric, rate: Numeric): { withheld: string; net: string } {
  const withheld = D(amount).times(D(rate)).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    withheld: money(withheld),
    net: money(D(amount).minus(withheld)),
  };
}
