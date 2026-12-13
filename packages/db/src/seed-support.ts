import { createHash } from 'node:crypto';
import type { Client } from 'pg';

const NAMESPACE = 'dms-demo-v1:';

export function uuidFor(key: string): string {
  const hex = createHash('sha1').update(NAMESPACE + key).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export class SeededRandom {
  private state: number;

  constructor(seed = 0x5eed1234) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (!items.length) throw new Error('Cannot pick from an empty list');
    return items[Math.floor(this.next() * items.length)]!;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.next() * (i + 1));
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  }
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function addDays(value: string, days: number): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

export function dayOfWeek(value: string): number {
  return parseDate(value).getUTCDay();
}

export function monthKey(value: string): string {
  return value.slice(0, 7);
}

export function monthEnd(value: string): string {
  const date = parseDate(value);
  return isoDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)));
}

export function eachDate(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function roundTo(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step);
}

export function timestamp(date: string, hour = 10, minute = 0): string {
  const parsed = parseDate(date);
  parsed.setUTCHours(hour, minute, 0, 0);
  return parsed.toISOString();
}

export type Row = Record<string, unknown>;

export interface InsertOptions {
  chunkSize?: number;
  onConflict?: string;
}

export async function insertRows(
  client: Client,
  table: string,
  columns: string[],
  rows: Row[],
  options: InsertOptions = {},
): Promise<number> {
  if (!rows.length) return 0;
  const chunkSize = options.chunkSize ?? 200;
  const conflict = options.onConflict ? ` on conflict ${options.onConflict}` : '';
  let inserted = 0;
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize);
    const values: string[] = [];
    const params: unknown[] = [];
    let index = 1;
    for (const row of chunk) {
      const placeholders = columns.map((column) => {
        params.push(row[column] === undefined ? null : row[column]);
        return `$${index++}`;
      });
      values.push(`(${placeholders.join(', ')})`);
    }
    const sql = `insert into ${table} (${columns.join(', ')}) values ${values.join(', ')}${conflict}`;
    await client.query(sql, params);
    inserted += chunk.length;
  }
  return inserted;
}
