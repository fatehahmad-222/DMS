import { formatMoney, formatNumber, formatCompact, Numeric } from './money.js';
import { fmtDate } from './dates.js';

export { formatMoney, formatNumber, formatCompact };

export function formatPercent(value: Numeric, digits = 1): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0%';
  return `${number.toFixed(digits).replace(/\.0+$/, '')}%`;
}

export function formatQty(value: Numeric): string {
  return formatNumber(value, 'en-PK', 4).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

export function formatDate(value: string | Date | null | undefined, pattern = 'dd MMM yyyy'): string {
  return fmtDate(value, pattern);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

export function titleCase(value: string): string {
  return value.replace(/[_-]/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export function humanizeKey(key: string): string {
  return titleCase(key.replace(/([a-z])([A-Z])/g, '$1 $2'));
}

export type Tone = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

export function statusTone(status: string | null | undefined): Tone {
  const value = (status ?? '').toLowerCase();
  if (['active', 'approved', 'posted', 'delivered', 'cleared', 'settled', 'paid', 'completed', 'ok', 'open'].includes(value)) return 'success';
  if (['pending', 'submitted', 'warning', 'partially_approved', 'under_review', 'in_progress', 'deposited', 'trialing', 'trial', 'partial'].includes(value)) return 'warning';
  if (['blocked', 'rejected', 'failed', 'bounced', 'cancelled', 'overdue', 'breach', 'suspended', 'dead'].includes(value)) return 'danger';
  if (['draft', 'planned', 'received', 'new'].includes(value)) return 'info';
  return 'muted';
}

export function truncate(value: string | null | undefined, length = 60): string {
  if (!value) return '';
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function initialsColor(name: string): string {
  const palette = ['#0f766e', '#7c3aed', '#b45309', '#be123c', '#1d4ed8', '#15803d', '#a21caf'];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % palette.length;
  return palette[hash] ?? palette[0]!;
}

export function qrPayload(text: string): string {
  return `DMS|${text}`;
}
