export interface ListMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface ListResult<T> {
  data: T[];
  meta: ListMeta;
}

export interface ListQuery {
  page: number;
  pageSize: number;
  offset: number;
  search?: string;
  sort?: string;
  from?: string;
  to?: string;
  filters: Record<string, string | string[] | undefined>;
}

const RESERVED = new Set(['page', 'pageSize', 'sort', 'search', 'from', 'to']);

export function parseListQuery(raw: Record<string, unknown>, maxPageSize = 200): ListQuery {
  const page = Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1);
  const pageSize = Math.min(maxPageSize, Math.max(1, Number.parseInt(String(raw.pageSize ?? '25'), 10) || 25));
  const filters: Record<string, string | string[] | undefined> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (RESERVED.has(key)) continue;
    if (key.startsWith('filter.') || key.startsWith('filter[')) {
      const name = key.replace(/^filter[.[]/, '').replace(/\]$/, '');
      if (typeof value === 'string' || Array.isArray(value)) filters[name] = value as string | string[];
    }
  }
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search: typeof raw.search === 'string' && raw.search.trim() ? raw.search.trim() : undefined,
    sort: typeof raw.sort === 'string' ? raw.sort : undefined,
    from: typeof raw.from === 'string' ? raw.from : undefined,
    to: typeof raw.to === 'string' ? raw.to : undefined,
    filters,
  };
}

export function metaFor(total: number, page: number, pageSize: number): ListMeta {
  const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0;
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

export function listResult<T>(data: T[], total: number, page: number, pageSize: number): ListResult<T> {
  return { data, meta: metaFor(total, page, pageSize) };
}

export function sortClause(sort: string | undefined, allowed: Record<string, string>, fallback: string): string {
  if (!sort) return fallback;
  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  const column = allowed[field];
  if (!column) return fallback;
  return `${column} ${descending ? 'desc' : 'asc'}`;
}
