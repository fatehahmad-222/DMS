-- DMS core helpers, platform reference data and global templates.
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function current_tenant_id() returns uuid
language plpgsql stable as $$
declare v text;
begin
  v := nullif(current_setting('app.tenant_id', true), '');
  if v is not null then return v::uuid; end if;
  begin
    v := nullif(current_setting('request.jwt.claims', true), '');
    if v is not null then return (v::jsonb->>'tenant_id')::uuid; end if;
  exception when others then
    return null;
  end;
  return null;
end $$;

create or replace function current_user_id() returns uuid
language plpgsql stable as $$
declare v text;
begin
  v := nullif(current_setting('app.user_id', true), '');
  if v is not null then return v::uuid; end if;
  begin
    v := nullif(current_setting('request.jwt.claims', true), '');
    if v is not null then return (v::jsonb->>'sub')::uuid; end if;
  exception when others then
    return null;
  end;
  return null;
end $$;

create or replace function is_platform_admin() returns boolean
language plpgsql stable as $$
declare v text;
begin
  v := nullif(current_setting('app.platform_admin', true), '');
  if v is not null then return v::boolean; end if;
  begin
    v := nullif(current_setting('request.jwt.claims', true), '');
    if v is not null then return coalesce((v::jsonb->>'platform_admin')::boolean, false); end if;
  exception when others then
    return false;
  end;
  return false;
end $$;

create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  price_monthly numeric(18,4) not null default 0,
  currency text not null default 'PKR',
  limits jsonb not null default '{}'::jsonb,
  features jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into plans (code, name, description, price_monthly, limits, sort_order) values
  ('starter', 'Starter', 'Small distributor getting started', 5000,
   '{"users":10,"branches":1,"invoices_per_month":3000,"storage_mb":2048}'::jsonb, 1),
  ('growth', 'Growth', 'Growing multi-company distributor', 15000,
   '{"users":50,"branches":5,"invoices_per_month":30000,"storage_mb":20480}'::jsonb, 2),
  ('enterprise', 'Enterprise', 'Large distribution operation', 45000,
   '{"users":500,"branches":50,"invoices_per_month":500000,"storage_mb":204800}'::jsonb, 3)
on conflict (code) do nothing;

create table if not exists global_templates (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('coa','tax','invoice_layout','claim_format','number_series','email')),
  country text not null default 'PK',
  name text not null,
  payload jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, country, name)
);

create table if not exists permissions (
  code text primary key,
  module text not null,
  description text,
  created_at timestamptz not null default now()
);

insert into permissions (code, module, description) values
  ('dashboard:view','dashboard','View dashboards'),
  ('company:view','companies','View companies'),('company:manage','companies','Create and edit companies'),
  ('product:view','products','View products'),('product:manage','products','Create and edit products'),
  ('product:cost_view','products','View cost prices and margins'),
  ('retailer:view','retailers','View retailers'),('retailer:manage','retailers','Create and edit retailers'),
  ('route:view','routes','View routes'),('route:manage','routes','Manage routes and journey plans'),
  ('staff:view','staff','View staff'),('staff:manage','staff','Manage staff'),
  ('supplier:view','suppliers','View suppliers'),('supplier:manage','suppliers','Manage suppliers'),
  ('warehouse:view','warehouses','View warehouses'),('warehouse:manage','warehouses','Manage warehouses'),
  ('purchase:view','purchases','View purchases'),('purchase:manage','purchases','Create and post purchases'),
  ('inventory:view','inventory','View stock'),('inventory:manage','inventory','Transfer, adjust and count stock'),
  ('sale:view','sales','View sales'),('sale:manage','sales','Create and manage sales'),
  ('sale:post','sales','Post invoices'),
  ('sale:price_override','sales','Override prices within limits'),
  ('sale:approve','sales','Approve orders and exceptions'),
  ('scheme:view','schemes','View schemes'),('scheme:manage','schemes','Manage schemes'),
  ('collection:view','collections','View collections'),
  ('collection:manage','collections','Record collections'),
  ('collection:approve','collections','Approve write-offs and settlements'),
  ('claim:view','claims','View claims'),('claim:manage','claims','Create and submit claims'),
  ('claim:settle','claims','Settle claims'),
  ('target:view','targets','View targets'),('target:manage','targets','Manage targets and incentives'),
  ('accounting:view','accounting','View ledgers and statements'),
  ('accounting:manage','accounting','Post vouchers and expenses'),
  ('accounting:close','accounting','Close periods and day close'),
  ('report:view','reports','View reports'),('report:export','reports','Export reports'),
  ('approval:act','approvals','Approve requests'),
  ('settings:view','settings','View settings'),('settings:manage','settings','Manage settings'),
  ('user:view','users','View users'),('user:manage','users','Manage users and roles'),
  ('audit:view','audit','View audit trail'),
  ('import:manage','imports','Import and export master data'),
  ('platform:manage','platform','Platform administration'),
  ('portal:order','portal','Place retailer portal orders')
on conflict (code) do nothing;
