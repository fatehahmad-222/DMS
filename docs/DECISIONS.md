# Architecture Decisions

Format: decision - rationale - consequences.

## ADR-001: Distributor is the tenant
The distributor owns the database tenant and all operations. Companies/manufacturers are master data (`companies`), not auth tenants. A distributor can carry many companies with per-company pricing, ledger, claims and P&L.
Consequence: every document references a company where relevant; company portal is an optional, feature-flagged read-only view.

## ADR-002: SQL-first schema, portable Supabase migrations
`supabase/migrations/*.sql` is the source of truth, written as plain Postgres plus guarded Supabase helpers so it also runs on an embedded local Postgres. Drizzle (`drizzle-orm` + `pg`) provides the query layer and parameterised SQL composition; domain types are maintained in `packages/shared` and generated DB row types in `packages/db`.
Why: avoids duplicating a ~100-table schema in an ORM DSL, keeps RLS/triggers/functions first-class, and guarantees the migrations can be exported to Supabase unchanged.

## ADR-003: Embedded Postgres for local development
Since Supabase/Docker are not installed on the build machine, `packages/db` runs `embedded-postgres` when `DMS_DB_MODE=embedded`. Migrations and seeds stay Supabase-compatible. Production points `DATABASE_URL` at Supabase.
Consequence: no Docker prerequisite; local data lives under `.data/`.

## ADR-004: API-owned sessions, pluggable auth
The API issues its own HttpOnly JWT session. Local mode verifies scrypt passwords on `users`; Supabase mode validates a Supabase access token and links it via `users.auth_user_id`. Web calls the API through a same-origin rewrite.
Consequence: identical UI/API behaviour in both modes; Supabase Auth can be enabled later without rewriting screens.

## ADR-005: Service-layer auditing, not DB triggers
Audit rows are written in the same transaction as mutations, capturing actor, IP, request ID and before/after JSON. `updated_at` uses a trigger.
Why: trigger audits cannot see request context cleanly, produce noisy diffs and complicate migrations.

## ADR-006: RLS enabled on all tenant tables, API filters too
Policies use `app.current_tenant_id()` / JWT claims. The API sets the tenant per request/transaction and also adds explicit `tenant_id` predicates. Direct database access by client roles is restricted.
Why: defence in depth. In Supabase, the service role bypasses RLS by design; direct client access remains protected.

## ADR-007: Money as numeric + decimal.js
No binary floats for money; `numeric(18,4)` in DB, decimal strings over the wire, decimal.js in engines. Formatting at the UI boundary only.

## ADR-008: Stock ledger is append-only
`stock_movements` immutable; `stock_balances` maintained in the posting transaction and rebuildable. Negative stock is blocked by default (tenant setting), row locks ensure concurrency safety. FEFO by default; weighted-average valuation per setting.

## ADR-009: Posted documents immutable
Cancellation posts reversal stock/GL/party entries. Corrections via credit/debit notes or new documents. Number gaps are allowed only for cancelled drafts; posted numbers are never reused.

## ADR-010: Scheme engine deterministic and explainable
`packages/shared/src/schemes.ts` evaluates schemes in deterministic priority order with exclusivity groups, caps and funding shares; every invoice line stores an explanation tree and funding split. Claim accrual is derived from the same records.

## ADR-011: Next.js + Tailwind 3 + hand-curated shadcn-style kit
Pinned Next 15/React 19/Tailwind 3.4 for stability. `packages/ui` holds the primitives used by the web app (radix-based dialogs/selects, tables, forms) so the design system is consistent and tree-shakeable.

## ADR-012: No GPS, attendance, or maps
Explicitly excluded from v1 per product direction. Routes are sequence-based. No location columns, map dependencies or tracking UI are created; future nullable fields can be added in a new migration.

## ADR-013: PWA offline via Dexie + custom service worker
The field module caches an app shell and API snapshot in IndexedDB. Documents carry client UUIDs + Idempotency-Key. Sync is pull-then-push with per-item results; server wins for master data.

## ADR-014: Background jobs via pg-boss
Postgres-only queue keeps infrastructure simple and consistent with Supabase. Worker handles expiry alerts, claim deadlines, scheduled reports, webhook retries, analytics refresh, partition creation and integrity checks.

## ADR-015: Currency/tax defaults for Pakistan, configurable
PKR, 18% standard sales tax preset, further tax for unregistered buyers, withholding options; all rates per tenant tax group. FBR-style invoice QR is a pluggable adapter (stub in v1) so a certification-specific implementation can be added later.

## ADR-016: Local file storage fallback
Files use a storage interface with a Supabase Storage adapter and a local disk adapter (`.data/files`). The API serves authenticated downloads in local mode.

## ADR-017: Report performance through summary tables
Heavy reports read `daily_sales_summary`, `daily_product_summary`, `ar_aging_summary` refreshed by jobs/materialized views; live screens use indexed queries. Exports stream server-side.

## ADR-018: Single web app, multiple audiences
Route groups: `(app)` back-office, `/field`, `/portal`, `/platform`, with role guards. Chosen over multiple Next apps to share the design system and auth with lower build complexity.

## ADR-019: Demo limits are documented, not hidden
Where a v1 flow is intentionally simplified (e.g. GRN auto-posts the purchase invoice; claim submission packs use a generic template), the simplification is documented and has a clear extension point.

## ADR-020: Version pins
Pinned stable versions (Next 15.5, React 19, Tailwind 3.4, Fastify 5, Zod 3, Drizzle 0.45, next-intl 4, Vitest 3) to keep CI reproducible in 2026.


## ADR-021: Next route handlers as current API surface
- Decision: implement business APIs as Next.js route handlers (`apps/web/app/api/*`) in this repo state.
- Rationale: matches shipped codebase and avoids maintaining a parallel Fastify service while completing workflows.
- Consequence: `docs/ARCHITECTURE.md` describes route handlers as current; Fastify split remains a possible future extraction.
