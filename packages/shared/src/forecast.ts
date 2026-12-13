import Decimal from 'decimal.js';
import { D, money, Numeric } from './money.js';

export function movingAverage(values: Numeric[], window = 3): string {
  const slice = values.slice(-Math.max(1, window));
  if (!slice.length) return '0.00';
  const sum = slice.reduce<Decimal>((acc, value) => acc.plus(D(value)), new Decimal(0));
  return money(sum.dividedBy(slice.length));
}

export interface MonthlyPoint {
  month: string;
  value: Numeric;
}

export function seasonalIndexes(series: MonthlyPoint[]): Record<string, number> {
  const byMonth = new Map<string, number[]>();
  for (const point of series) {
    const month = point.month.slice(5, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), Number(D(point.value).toString())]);
  }
  const overall = series
    .reduce<Decimal>((acc, point) => acc.plus(D(point.value)), new Decimal(0))
    .dividedBy(Math.max(1, series.length));
  const result: Record<string, number> = {};
  for (const [month, values] of byMonth) {
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    result[month] = overall.isZero() ? 1 : Number((average / Number(overall.toString())).toFixed(4));
  }
  return result;
}

export function forecastNext(series: MonthlyPoint[], nextMonth: string, window = 3): { forecast: string; basis: string } {
  const average = movingAverage(series.map((point) => point.value), window);
  const indexes = seasonalIndexes(series);
  const index = indexes[nextMonth.slice(5, 7)] ?? 1;
  return {
    forecast: money(D(average).times(index)),
    basis: `${window}-month moving average ${average} x seasonal index ${index}`,
  };
}

export function reorderSuggestion(input: {
  averageDailySales: Numeric;
  leadTimeDays: number;
  safetyDays?: number;
  onHand: Numeric;
  openIncoming?: Numeric;
}): { suggestedQty: string; coverDays: string; stockoutRisk: boolean } {
  const daily = D(input.averageDailySales);
  const safety = input.safetyDays ?? 7;
  const target = daily.times(input.leadTimeDays + safety);
  const projected = D(input.onHand).plus(D(input.openIncoming ?? 0));
  const suggested = target.minus(projected);
  const cover = daily.isZero() ? new Decimal(999) : D(input.onHand).dividedBy(daily);
  return {
    suggestedQty: money(suggested.gt(0) ? suggested : 0),
    coverDays: cover.toDecimalPlaces(1).toFixed(1),
    stockoutRisk: cover.lt(input.leadTimeDays),
  };
}
