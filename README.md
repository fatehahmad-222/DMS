# DMS

Distributor Management System (Next.js + Postgres/Supabase).

## Quick start

1. Install deps: `pnpm install`
2. Configure env: copy `.env.local.example` to `.env` (or set env vars). Required: `DATABASE_URL`/`DIRECT_URL` or embedded DB settings, `AUTH_SECRET`.
3. Start local DB (embedded): `pnpm db:dev`
4. Migrate + seed: `pnpm db:migrate` then `pnpm db:seed`
5. Run web: `pnpm dev:web` (or `pnpm dev` to run db+web)

Default demo login (after seed): `owner@demo.dms` / `Demo@12345` (see `packages/db/src/seed/demo.ts`).

## Scripts

- `pnpm dev` - run local DB + web
- `pnpm build` / `pnpm lint` / `pnpm typecheck` / `pnpm test`
- `pnpm test:e2e` - Playwright smoke (needs running app + seeded user; set `E2E_EMAIL`/`E2E_PASSWORD`/`E2E_BASE_URL`)
- `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:reset`

## Architecture (actual)

- `apps/web`: Next.js App Router (back office + portal routes). Business APIs are Next route handlers under `apps/web/app/api/*`.
- `packages/db`: SQL migrations runner, seed, embedded/local DB tooling.
- `packages/shared`: shared schemas/permissions/domain helpers.
- `packages/ui`: UI components.
- `supabase/migrations`: forward-only SQL migrations (source of truth).

Supports embedded Postgres (local) and Supabase/Postgres via `DATABASE_URL`/`SUPABASE_*` env.

## Tests

- E2E smoke: `tests/e2e/critical-path.spec.ts` (Playwright).
- Load smoke: `tests/load/k6/smoke.js`.
