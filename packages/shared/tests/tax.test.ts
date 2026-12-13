import { describe, expect, it } from 'vitest';
import { computeInvoiceTax, computeLineTax, computeWithholding } from '../src/tax.js';

describe('tax engine', () => {
  it('computes exclusive sales tax', () => {
    const result = computeLineTax({ unitPrice: '100', qty: '2', taxRate: '18' });
    expect(result.taxable).toBe('200.00');
    expect(result.tax).toBe('36.00');
    expect(result.total).toBe('236.00');
  });

  it('extracts inclusive sales tax', () => {
    const result = computeLineTax({ unitPrice: '118', qty: '1', taxRate: '18', inclusive: true });
    expect(result.total).toBe('118.00');
    expect(result.taxable).toBe('100.00');
    expect(result.tax).toBe('18.00');
  });

  it('applies further tax for unregistered buyers', () => {
    const result = computeLineTax({
      unitPrice: '100',
      qty: '1',
      taxRate: '18',
      furtherTaxRate: '3',
      furtherTaxApplicable: true,
    });
    expect(result.tax).toBe('18.00');
    expect(result.furtherTax).toBe('3.00');
    expect(result.total).toBe('121.00');
  });

  it('does not apply further tax when disabled', () => {
    const result = computeLineTax({ unitPrice: '100', qty: '1', taxRate: '18', furtherTaxRate: '3' });
    expect(result.furtherTax).toBe('0.00');
    expect(result.total).toBe('118.00');
  });

  it('applies percentage and flat discounts before tax', () => {
    const percent = computeLineTax({ unitPrice: '100', qty: '2', discountPct: '10', taxRate: '18' });
    expect(percent.discount).toBe('20.00');
    expect(percent.taxable).toBe('180.00');
    expect(percent.tax).toBe('32.40');
    expect(percent.total).toBe('212.40');

    const flat = computeLineTax({ unitPrice: '100', qty: '1', discountAmount: '25', taxRate: '0' });
    expect(flat.total).toBe('75.00');
  });

  it('clamps discounts to the gross amount', () => {
    const result = computeLineTax({ unitPrice: '50', qty: '1', discountAmount: '80', taxRate: '18' });
    expect(result.total).toBe('0.00');
    expect(result.tax).toBe('0.00');
  });

  it('aggregates invoice totals and balances tax', () => {
    const invoice = computeInvoiceTax([
      { unitPrice: '99.99', qty: '3', taxRate: '18' },
      { unitPrice: '50', qty: '1', taxRate: '0' },
    ]);
    expect(invoice.subtotal).toBe('349.97');
    expect(invoice.tax).toBe('53.99');
    expect(invoice.total).toBe('403.96');
  });

  it('supports invoice-level rounding', () => {
    const invoice = computeInvoiceTax([{ unitPrice: '100.49', qty: '1', taxRate: '0' }], 'invoice');
    expect(invoice.total).toBe('100.00');
  });

  it('computes withholding tax on receipts', () => {
    const result = computeWithholding('10000', '0.5');
    expect(result.withheld).toBe('50.00');
    expect(result.net).toBe('9950.00');
  });
});
