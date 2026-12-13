import { describe, expect, it } from 'vitest';
import { computeIncentive } from '../src/commission.js';
import { forecastNext, movingAverage, reorderSuggestion, seasonalIndexes } from '../src/forecast.js';
import { agingBucket, daysOverdue, fiscalYearRange } from '../src/dates.js';

describe('commission', () => {
  it('computes slab percentage payouts', () => {
    const result = computeIncentive(
      'slab',
      { slabs: [{ min: '0', max: '100000', percent: '1' }, { min: '100001', percent: '2' }] },
      { achievement: '150000' },
    );
    expect(result.payout).toBe('3000.00');
  });

  it('adds accelerator payouts above a threshold', () => {
    const result = computeIncentive(
      'accelerator',
      { slabs: [{ min: '0', percent: '1' }], acceleratorAbove: '100000', acceleratorPercent: '2' },
      { achievement: '150000' },
    );
    expect(result.payout).toBe('2500.00');
  });

  it('computes per-SKU unit incentives', () => {
    const result = computeIncentive(
      'per_sku',
      { perUnitRates: { p1: '10', p2: '5' } },
      { achievement: '0', quantities: { p1: '20', p2: '10' } },
    );
    expect(result.payout).toBe('250.00');
    expect(result.components).toHaveLength(2);
  });

  it('computes collection-based incentives', () => {
    const result = computeIncentive(
      'collection',
      { slabs: [{ min: '0', percent: '0.5' }] },
      { achievement: '0', collected: '400000' },
    );
    expect(result.payout).toBe('2000.00');
  });

  it('pays a target bonus only when the target is met', () => {
    expect(
      computeIncentive('target_bonus', { targetBonus: '25000' }, { achievement: '100', target: '90' }).payout,
    ).toBe('25000.00');
    expect(
      computeIncentive('target_bonus', { targetBonus: '25000' }, { achievement: '80', target: '90' }).payout,
    ).toBe('0.00');
  });
});

describe('forecast', () => {
  it('computes a moving average', () => {
    expect(movingAverage(['10', '20', '30', '40'], 3)).toBe('30.00');
  });

  it('computes seasonal indexes and forecasts', () => {
    const series = Array.from({ length: 12 }, (_, index) => ({
      month: `2026-${String(index + 1).padStart(2, '0')}`,
      value: index === 11 ? '200' : '100',
    }));
    const indexes = seasonalIndexes(series);
    expect(Number(indexes['12'])).toBeGreaterThan(1);
    const forecast = forecastNext(series, '2026-12', 3);
    expect(Number(forecast.forecast)).toBeGreaterThan(100);
    expect(forecast.basis).toContain('seasonal index');
  });

  it('suggests reorder quantities and detects risk', () => {
    const suggestion = reorderSuggestion({
      averageDailySales: '10',
      leadTimeDays: 7,
      safetyDays: 3,
      onHand: '40',
      openIncoming: '10',
    });
    expect(suggestion.suggestedQty).toBe('50.00');
    expect(suggestion.stockoutRisk).toBe(true);
    expect(suggestion.coverDays).toBe('4.0');
  });
});

describe('dates', () => {
  it('buckets receivables by overdue days', () => {
    expect(agingBucket('2026-06-30', '2026-06-15')).toBe('current');
    expect(agingBucket('2026-06-10', '2026-06-15')).toBe('1-30');
    expect(agingBucket('2026-05-01', '2026-06-15')).toBe('31-60');
    expect(agingBucket('2026-04-15', '2026-06-15')).toBe('61-90');
    expect(agingBucket('2026-01-01', '2026-06-15')).toBe('90+');
    expect(daysOverdue('2026-06-10', '2026-06-15')).toBe(5);
  });

  it('computes the Pakistani fiscal year', () => {
    expect(fiscalYearRange('2026-12-13').from).toBe('2026-07-01');
    expect(fiscalYearRange('2026-12-13').to).toBe('2027-06-30');
    expect(fiscalYearRange('2026-02-01').from).toBe('2025-07-01');
  });
});
