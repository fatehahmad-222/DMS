# DMS Architecture

DMS is a distributor-operated management system. The distributor is the tenant and owner of the data; manufacturers/companies are master data carried by the distributor. The product ships as a single codebase usable as multi-tenant SaaS or self-hosted single-tenant.

## 1. Monorepo layout

```
dms/
  apps/
    api/       Fastify API (TypeScript, ESM), REST /api/v1
    web/       Next.js App Router: back-office, /field PWA, /portal, /platform
  packages/
    db/        SQL client, migration runner, generated types, demo seed
    shared/    Zod schemas, permissions, money/tax/pricing/UoM/scheme engines
    ui/        Reusable shadcn-style component kit (used by web)
    config/    Shared tsconfig / lint presets
  supabase/
    migrations Portable, forward-only SQL migrations (source of truth)
    seed.sql   Reference data (plans, permissions, chart-of-accounts template)
  docs/
```

pnpm workspaces + Turborepo. Applications consume workspace packages as TypeScript source in development (`tsx`, Next `transpilePackages`); production API runs the compiled/tsx entry behind a reverse proxy.

## 2. Runtime topology

- `web` (Next.js) serves the UI and proxies `/api/v1/*` to the API using a Next rewrite. Browser calls are same-origin, so the HttpOnly session cookie works in development and in single-domain deployments.
- `api` (Fastify) owns all business rules and database access. It is stateless; connection pooling via `pg`.
- Postgres holds all state. RLS is enabled on every tenant table and the API also filters by `tenant_id` explicitly (defence in depth). Supabase Storage/Auth/Realtime are adapters that activate when environment keys exist; local mode uses disk storage and local sessions.
- Background work is queued in Postgres with `pg-boss` (expiry scans, claim deadlines, recurring reports, webhook retries, analytics refresh). The API can run the worker in-process in development and as a separate process in production.

## 3. Tenancy and identity

- `tenants` are distributors. Every business table carries `tenant_id`.
- Branches/warehouses scope users and documents. `user_roles` + `user_scopes` provide role and data scope (branch, route, team).
- Platform admins are flagged on `users.is_platform_admin` and use `/platform`; they never see tenant data except via explicit, audited impersonation.
- Local/dev auth: email + password verified against `users.password_hash` (scrypt), signed HttpOnly JWT session cookie. Production auth: Supabase Auth adapter - the API verifies the Supabase access token, resolves/creates the local user, then issues the same DMS session. Retailers/field staff can use phone OTP through the same adapter.
- Permissions are `resource:action` strings. Roles are tenant-editable. The API checks permissions on routes and masks cost/margin fields for field roles.

## 4. Data model conventions

- UUID primary keys, `created_at/updated_at`, `created_by/updated_by`, `deleted_at` soft delete, `tenant_id` on all business tables.
- Documents use header/line tables. Posted documents are immutable; corrections are reversal documents.
- Append-only `stock_movements` is the inventory source of truth. `stock_balances` is maintained transactionally for fast reads and reconcilable with a report.
- Double-entry `journal_entries` / `journal_lines` is the financial source of truth with company/route/salesman dimensions for profitability. `party_ledger_entries` provides fast retailer/company/supplier statements and is derived from the same posting transaction.
- Money is `numeric(18,4)` in Postgres and `decimal.js` in code; JSON never carries binary floats for money.
- Number series rows are locked (`FOR UPDATE`) inside the posting transaction so invoice/document numbers are gap-free and concurrency-safe.
- Enumerations used by business logic are Postgres enums or lookup tables; statuses also have CHECK constraints where enums are impractical.
- Indexes on tenant/FK/date/status plus `pg_trgm` GIN indexes for product/retailer/phone search. High-volume append-only tables (`audit_logs`, `stock_movements`, `journal_lines`) are partitioned by month with a default partition and a maintenance job.
- `updated_at` is maintained by a shared trigger. Audit entries are written by the service layer inside the same transaction (chosen over trigger-based auditing for readable before/after payloads and actor context).

## 5. Core business flows

### Invoice posting (atomic transaction)
1. Validate document, period lock, branch/warehouse and retailer credit.
2. Lock stock rows and allocate batches FEFO (non-batch items use a synthetic balance row).
3. Resolve price list, apply scheme engine (priority, exclusivity, caps, funding), tax rules and rounding.
4. Enforce credit mode (`block|warn|allow`) with approved overrides.
5. Draw number from `number_series` with a row lock.
6. Insert invoice, lines, batch allocations, scheme usage/claim accrual.
7. Write signed `stock_movements`, update `stock_balances`, write GL (Dr Receivable, Cr Sales, Cr Tax Payable, Dr COGS/Cr Inventory) and party ledger.
8. Write audit log, emit webhook/notification. Commit once; any failure rolls everything back.

### GRN
GRN posting increases stock and records shortages/damage, creates company claims for shortages, and posts the purchase invoice (Dr Inventory, Dr Input Tax, Cr Company Payable) in the same transaction for the received quantities. Purchase returns reverse inventory and payables.

### Collections
Receipts allocate to invoices FIFO or manually. Cheques move through received → deposited → cleared/bounced; a bounce reverses the allocation and restores exposure. Day close reconciles per salesman/van cash, cheques, returns and stock, posting variances only after approval.

### Claims
Claims are generated from `invoice_line_schemes` (scheme funding), GRN shortages, sales returns and expiry write-offs. Submission packs export per company template. Settlement posts against the company ledger and GL. Deadlines are derived per company.

### Offline field PWA
The field app stores a delta-synced snapshot (products, prices, schemes, retailers, route, stock) in IndexedDB (Dexie). Documents are created locally with UUIDs and idempotency keys, queued, and pushed to `POST /sync/push`; the server returns per-item results. Master data conflicts resolve server-wins; client-created documents are accepted idempotently. Van sales use the van warehouse for stock.

## 6. API conventions

- Base path `/api/v1`. REST resources plus explicit action endpoints (`/invoices/:id/post`, `/claims/:id/submit`).
- `?page&pageSize&sort&filter[...]&search&from&to`; response `{data, meta}`; cursor sync endpoints.
- Errors: `{error:{code,message,details,requestId}}`.
- `Idempotency-Key` supported on mutating endpoints (stored response replay).
- OpenAPI generated from Zod schemas at `/docs`; `/health` and `/ready` for probes.
- Every mutation is permission-checked and audited. Multi-table business actions run in one transaction.

## 7. Frontend

- Next.js App Router with role-aware shell: sidebar, branch switcher, command palette, notifications, offline indicator, EN/UR (RTL) toggle, theme toggle.
- TanStack Query for server state; server-paginated tables with saved views/export; RHF + Zod forms; Recharts dashboards.
- Fast billing screen optimised for keyboard and barcode scanners; 80mm and A4 print styles; PDF endpoints for statements/invoices.
- `/field` is a mobile-first PWA with Dexie, service worker and a visible sync queue.
- `/portal` is a lightweight phone-OTP retailer ordering portal (dev login in local mode).
- `/platform` is the product-owner console for tenants, plans, usage and announcements.

## 8. Environment modes

| Mode | Auth | DB | Storage | Integrations |
|---|---|---|---|---|
| local (default) | dev password / demo accounts | embedded Postgres (`pnpm db:dev`) | local disk | mock adapters |
| supabase | Supabase Auth token exchange | Supabase Postgres | Supabase Storage | real/mocked by env |
| self-hosted | Supabase Auth or OIDC adapter | managed Postgres | S3-compatible | provider env |

Environment is validated with Zod at API boot. `.env.example` documents every variable; `.env*` secrets are git-ignored.

## 9. Observability, security, integrity

- pino structured logs with request/tenant/user IDs; Sentry hook via DSN.
- Rate limits, CORS allow-list, Helmet headers, scrypt password hashing, JWT session rotation, login audit, optional TOTP, CNIC encrypted with `pgcrypto`.
- Nightly integrity job: stock ledger vs balances, journal debits vs credits, party ledger vs GL, duplicate document numbers. Admin report surfaces discrepancies.
- Backups/exports per tenant; deletion/anonymisation runbook in `docs/SECURITY.md`.

## 10. Out of scope (by design)
GPS/geolocation, attendance and maps are intentionally excluded. The schema leaves room for nullable location fields in a future migration without changing current contracts.
