-- Companies, products, pricing, taxes, retailers, routes and supporting masters.
create table companies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  short_name text,
  contact_person text,
  phone text,
  email text,
  ntn text,
  strn text,
  address text,
  city text,
  territory text,
  payment_terms_days int not null default 0,
  credit_limit_given numeric(18,4) not null default 0,
  margin_structure jsonb not null default '{}'::jsonb,
  return_policy text,
  claim_rules jsonb not null default '{}'::jsonb,
  claim_deadline_days int not null default 30,
  bank_details jsonb not null default '{}'::jsonb,
  opening_balance numeric(18,4) not null default 0,
  balance numeric(18,4) not null default 0,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table brands (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  code text not null,
  name text not null,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  parent_id uuid references categories(id),
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table tax_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  tax_type text not null default 'sales_tax' check (tax_type in ('sales_tax','fed','exempt','zero')),
  rate numeric(9,4) not null default 0,
  is_inclusive boolean not null default false,
  further_tax_rate numeric(9,4) not null default 0,
  withholding_rate numeric(9,4) not null default 0,
  input_credit_allowed boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  company_id uuid not null references companies(id),
  brand_id uuid references brands(id),
  category_id uuid references categories(id),
  tax_group_id uuid references tax_groups(id),
  code text not null,
  name text not null,
  name_ur text,
  description text,
  barcode text,
  base_uom text not null default 'PCS',
  pack_size numeric(18,4) not null default 1,
  weight_grams numeric(18,4),
  tariff_code text,
  mrp numeric(18,4) not null default 0,
  purchase_price numeric(18,4) not null default 0,
  trade_price numeric(18,4) not null default 0,
  retailer_margin_pct numeric(9,4) not null default 0,
  track_batch boolean not null default false,
  track_expiry boolean not null default false,
  shelf_life_days int,
  min_stock numeric(18,4) not null default 0,
  reorder_level numeric(18,4) not null default 0,
  max_stock numeric(18,4) not null default 0,
  image_url text,
  status text not null default 'active' check (status in ('active','discontinued')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);
create index ix_products_company on products(tenant_id, company_id);
create index ix_products_name_trgm on products using gin (name gin_trgm_ops);
create index ix_products_barcode on products(tenant_id, barcode);

create table product_barcodes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  barcode text not null,
  barcode_type text not null default 'ean13',
  created_at timestamptz not null default now(),
  unique (tenant_id, barcode)
);

create table product_uoms (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  name text not null,
  factor numeric(18,4) not null default 1 check (factor > 0),
  sale_price numeric(18,4),
  is_default_sale boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, name)
);

create table price_lists (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  company_id uuid references companies(id),
  route_id uuid references routes(id),
  code text not null,
  name text not null,
  channel_id uuid,
  outlet_class text check (outlet_class in ('A','B','C')),
  valid_from date not null default current_date,
  valid_to date,
  version int not null default 1,
  parent_id uuid references price_lists(id),
  status text not null default 'active' check (status in ('draft','active','expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code, version)
);

create table price_list_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  price_list_id uuid not null references price_lists(id) on delete cascade,
  product_id uuid not null references products(id),
  uom text not null default 'PCS',
  price numeric(18,4) not null,
  min_price numeric(18,4),
  max_discount_pct numeric(9,4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (price_list_id, product_id, uom)
);

create table channels (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

alter table price_lists drop constraint if exists price_lists_channel_fk;
alter table price_lists add constraint price_lists_channel_fk foreign key (channel_id) references channels(id);

create table retailers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  owner_name text,
  phone text,
  phone2 text,
  email text,
  cnic_encrypted bytea,
  cnic_last4 text,
  ntn text,
  address text,
  area_id uuid references areas(id),
  town_id uuid references towns(id),
  channel_id uuid references channels(id),
  outlet_class text not null default 'C' check (outlet_class in ('A','B','C')),
  outlet_type text,
  route_id uuid references routes(id),
  price_list_id uuid references price_lists(id),
  assigned_staff_id uuid references staff(id),
  portal_user_id uuid references users(id),
  credit_limit numeric(18,4) not null default 0,
  credit_days int not null default 0,
  opening_balance numeric(18,4) not null default 0,
  balance numeric(18,4) not null default 0,
  image_url text,
  status text not null default 'pending' check (status in ('pending','active','blocked')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);
create index ix_retailers_name_trgm on retailers using gin (name gin_trgm_ops);
create index ix_retailers_phone on retailers(tenant_id, phone);
create index ix_retailers_route on retailers(tenant_id, route_id);

create table retailer_contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id) on delete cascade,
  name text not null,
  phone text,
  designation text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table retailer_documents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id) on delete cascade,
  file_id uuid,
  doc_type text not null,
  doc_number text,
  expires_at date,
  created_at timestamptz not null default now()
);

create table route_outlets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  route_id uuid not null references routes(id) on delete cascade,
  retailer_id uuid not null references retailers(id) on delete cascade,
  seq int not null default 0,
  day_of_week int check (day_of_week between 1 and 7),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (route_id, retailer_id)
);
create index ix_route_outlets_route_seq on route_outlets(route_id, seq);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  contact_person text,
  phone text,
  email text,
  ntn text,
  address text,
  payment_terms_days int not null default 0,
  opening_balance numeric(18,4) not null default 0,
  balance numeric(18,4) not null default 0,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table reasons (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  category text not null default 'other'
    check (category in ('return','discount','adjustment','non_visit','cancellation','expense','writeoff','claim','other')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  code text not null,
  name text not null,
  type text not null default 'bank' check (type in ('cash','bank','wallet')),
  bank_name text,
  account_no text,
  account_title text,
  opening_balance numeric(18,4) not null default 0,
  gl_account_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table expense_heads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  gl_account_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,
  bucket text not null default 'dms-files',
  path text not null,
  name text not null,
  mime_type text,
  size_bytes bigint,
  entity_type text,
  entity_id uuid,
  visibility text not null default 'private' check (visibility in ('private','tenant','public')),
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_files_entity on files(entity_type, entity_id);

create table settings (
  tenant_id uuid not null references tenants(id) on delete cascade,
  key text not null,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, key)
);

create table number_series (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id) on delete cascade,
  doc_type text not null,
  prefix text not null,
  next_number int not null default 1,
  padding int not null default 5,
  reset_rule text not null default 'never' check (reset_rule in ('never','yearly','monthly')),
  period_key text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, branch_id, doc_type)
);

create or replace function next_document_number(
  p_tenant uuid, p_branch uuid, p_doc_type text, p_prefix text default null
) returns text
language plpgsql as $$
declare
  v_row number_series;
  v_period text;
  v_prefix text;
  v_number int;
begin
  if p_branch is null then
    raise exception 'branch is required for document numbering';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_tenant::text || ':' || p_branch::text || ':' || p_doc_type));
  select * into v_row from number_series
    where tenant_id = p_tenant and branch_id = p_branch and doc_type = p_doc_type
    for update;
  if not found then
    insert into number_series (tenant_id, branch_id, doc_type, prefix, next_number, padding, reset_rule)
    values (p_tenant, p_branch, p_doc_type, coalesce(p_prefix, upper(p_doc_type) || '-'), 1, 5, 'yearly')
    returning * into v_row;
  end if;
  v_period := case v_row.reset_rule
    when 'yearly' then to_char(now(), 'YYYY')
    when 'monthly' then to_char(now(), 'YYYYMM')
    else '0' end;
  if v_row.period_key <> v_period then
    update number_series set next_number = 1, period_key = v_period where id = v_row.id
      returning * into v_row;
  end if;
  v_prefix := replace(replace(replace(coalesce(p_prefix, v_row.prefix),
    '{YYYY}', to_char(now(), 'YYYY')), '{YY}', to_char(now(), 'YY')), '{MM}', to_char(now(), 'MM'));
  v_number := v_row.next_number;
  update number_series set next_number = next_number + 1, updated_at = now() where id = v_row.id;
  return v_prefix || lpad(v_number::text, v_row.padding, '0');
end $$;

create table import_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  entity text not null,
  file_id uuid references files(id),
  status text not null default 'pending' check (status in ('pending','processing','completed','failed','cancelled')),
  total_rows int not null default 0,
  processed_rows int not null default 0,
  success_rows int not null default 0,
  error_rows int not null default 0,
  error_file_id uuid references files(id),
  options jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table import_job_rows (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references import_jobs(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  row_no int not null,
  data jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','success','error','skipped')),
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table holidays (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  holiday_date date not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, holiday_date)
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  title text not null,
  description text,
  assigned_to_staff_id uuid references staff(id),
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  entity_type text,
  entity_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
