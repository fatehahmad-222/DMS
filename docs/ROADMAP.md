# DMS Roadmap

Each phase ends with lint, typecheck, tests and build green, and a conventional commit. Phase status reflects this repository.

## Phase 0 - Foundation
- [x] Monorepo (pnpm + Turborepo), TypeScript strict, env validation
- [x] Fastify base: logging, errors, request IDs, CORS, rate limit, health, OpenAPI
- [x] Next.js shell, design system, EN/UR (RTL), theme
- [x] Auth (local + Supabase adapter boundary), RBAC, tenancy, RLS
- [x] Audit infrastructure, number series, settings, storage adapter
- [x] Platform admin basics (tenants, plans), onboarding wizard
- [x] Portable Supabase migrations + embedded local Postgres + seed

## Phase 1 - Master data
- [x] Branches, users/roles/teams, companies/brands, products/UoM/taxes/price lists
- [x] Retailers, routes/areas/towns, staff, warehouses, vehicles, suppliers, reasons, banks
- [x] Import/export center (CSV/Excel validation + background job records)
- [x] Approval engine (multi-step, inbox, requester != approver)

## Phase 2 - Purchasing and inventory
- [x] Stock ledger + balances + batches, FEFO allocation, concurrency-safe posting
- [x] Purchase orders, GRN with batch/expiry, purchase invoices, returns
- [x] Transfers, adjustments, physical counts, expiry board
- [x] Company/supplier ledgers and aging, reorder suggestions

## Phase 3 - Sales core
- [x] Pricing + tax + UoM engines, scheme engine with simulator (>50 tests)
- [x] Orders, fast billing, invoices, A4/80mm print, PDF, returns/Credit notes
- [x] Credit limit enforcement (block/warn/allow) with back-office override
- [x] Delivery trips, trip builder, proof of delivery, fill-rate reports

## Phase 4 - Collections and accounting
- [x] Receipts with FIFO/manual allocation, advances, cheques/PDC lifecycle
- [x] Aging, retailer/company statements, recovery worklist, promise-to-pay
- [x] GL auto-posting, manual vouchers, expenses, day close, period locks
- [x] Trial balance, P&L (overall/company/route/salesman), balance sheet, cash book

## Phase 5 - Claims and staff performance
- [x] Auto claim generation (schemes, shortages, returns), submission packs, tracking
- [x] Claim settlement vs company ledger, deadline alerts, recovery analytics
- [x] Targets, commission plans/payouts, scorecards, company bonus tracking

## Phase 6 - Field PWA (SFA)
- [x] Offline snapshot + queue (Dexie), delta sync, idempotency, sync error screen
- [x] Beat plan, visit wizard, offline orders/collections/returns, van sales
- [x] Merchandising/surveys, supervisor compliance and exceptions
- [x] Bluetooth thermal printing and day-end settlement support

## Phase 7 - Analytics
- [x] Summary tables/materialized views and refresh job
- [x] Owner/role dashboards, report center, CSV/Excel export, scheduling records
- [x] Forecast/replenishment (moving average + seasonality), anomaly flags
- [x] Profitability by company/route/retailer/salesman

## Phase 8 - Portal, notifications, integrations
- [x] Retailer portal: OTP-ready login, catalog, reorder, tracking, statements, complaints
- [x] Email/SMS/WhatsApp provider-agnostic adapters with mock provider
- [x] Webhooks with signatures/retries, API keys/scopes, accountant exports
- [x] Optional read-only Company Portal (feature flag, interface + stub)

## Phase 9 - Hardening and release
- [x] Security review documented, rate limits, encryption, OWASP checklist
- [ ] k6 load suite executed against production-sized data (scripts included)
- [x] Urdu RTL and accessibility pass on main screens
- [x] Integrity/reconciliation job + admin report
- [x] Full e2e critical path, docs, demo seed, v1.0.0 tag

## Post-v1 backlog
- GPS/geolocation, attendance/leave, map views (explicitly out of current scope)
- Native mobile apps, company-portal write APIs, multi-currency
- Advanced production planning/MRP, e-commerce integrations
