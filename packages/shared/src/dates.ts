import { differenceInCalendarDays, format, isValid, parseISO, startOfMonth, endOfMonth, addDays, addMonths } from 'date-fns';

export const PK_TZ = 'Asia/Karachi';

export function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  try {
    const parsed = parseISO(value);
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function fmtDate(value: string | Date | null | undefined, pattern = 'dd MMM yyyy'): string {
  const date = toDate(value as string | Date);
  return date ? format(date, pattern) : '—';
}

export function daysBetween(from: string | Date, to: string | Date): number {
  const a = toDate(from as string | Date);
  const b = toDate(to as string | Date);
  if (!a || !b) return 0;
  return differenceInCalendarDays(b, a);
}

export function daysOverdue(dueDate: string | Date | null | undefined, asOf: string | Date = new Date()): number {
  const due = toDate(dueDate as string | Date);
  if (!due) return 0;
  return Math.max(0, daysBetween(due, asOf as string | Date));
}

export type AgingBucket = 'current' | '1-30' | '31-60' | '61-90' | '90+';

export function agingBucket(dueDate: string | Date | null | undefined, asOf: string | Date = new Date()): AgingBucket {
  const overdue = daysOverdue(dueDate, asOf);
  if (overdue <= 0) return 'current';
  if (overdue <= 30) return '1-30';
  if (overdue <= 60) return '31-60';
  if (overdue <= 90) return '61-90';
  return '90+';
}

export function addDaysISO(date: string | Date, days: number): string {
  const base = toDate(date as string | Date) ?? new Date();
  return format(addDays(base, days), 'yyyy-MM-dd');
}

export function addMonthsISO(date: string | Date, months: number): string {
  const base = toDate(date as string | Date) ?? new Date();
  return format(addMonths(base, months), 'yyyy-MM-dd');
}

export function monthRange(date: string | Date = new Date()): { from: string; to: string } {
  const base = toDate(date as string | Date) ?? new Date();
  return { from: format(startOfMonth(base), 'yyyy-MM-dd'), to: format(endOfMonth(base), 'yyyy-MM-dd') };
}

export function fiscalYearRange(date: string | Date = new Date(), startMonth = 7): { from: string; to: string; label: string } {
  const base = toDate(date as string | Date) ?? new Date();
  const month = base.getMonth() + 1;
  const year = base.getFullYear();
  const startYear = month >= startMonth ? year : year - 1;
  const from = new Date(startYear, startMonth - 1, 1);
  const to = new Date(startYear + 1, startMonth - 1, 0);
  return {
    from: format(from, 'yyyy-MM-dd'),
    to: format(to, 'yyyy-MM-dd'),
    label: `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`,
  };
}
