-- Batches, append-only stock ledger, balances, purchasing documents and stock operations.
create table product_batches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_no text not null,
  mfg_date date,
  expiry_date date,
  cost_price numeric(18,4) not null default 0,
  status text not null default 'active' check (status in ('active','blocked','expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, product_id, batch_no)
);
create index ix_product_batches_expiry on product_batches(tenant_id, expiry_date);

create table stock_movements (
  id uuid not null default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  movement_type text not null check (movement_type in
    ('opening','purchase','purchase_return','sale','sale_return','transfer_in','transfer_out',
     'adjustment','count_variance','writeoff','van_load','van_return','reservation_release')),
  qty_base numeric(18,4) not null,
  unit_cost numeric(18,4) not null default 0,
  value numeric(18,4) not null default 0,
  ref_type text,
  ref_id uuid,
  movement_date date not null default current_date,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);
create table stock_movements_default partition of stock_movements default;
create index ix_stock_movements_wh_product on stock_movements(tenant_id, warehouse_id, product_id, created_at);
create index ix_stock_movements_ref on stock_movements(ref_type, ref_id);
create index ix_stock_movements_date on stock_movements(tenant_id, movement_date);

create or replace function ensure_monthly_partition(p_table regclass, p_month date)
returns void language plpgsql as $$
declare
  v_name text;
  v_start date := date_trunc('month', p_month)::date;
  v_end date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  v_name := p_table::text || '_p' || to_char(v_start, 'YYYYMM');
  if not exists (select 1 from pg_class where relname = replace(v_name, 'public.', '')) then
    execute format('create table if not exists %I partition of %s for values from (%L) to (%L)',
      replace(v_name, 'public.', ''), p_table, v_start, v_end);
  end if;
end $$;

select ensure_monthly_partition('stock_movements'::regclass, current_date);
select ensure_monthly_partition('stock_movements'::regclass, (current_date + interval '1 month')::date);

create table stock_balances (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  warehouse_id uuid not null references warehouses(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  qty numeric(18,4) not null default 0,
  reserved_qty numeric(18,4) not null default 0,
  avg_cost numeric(18,4) not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index ux_stock_balances_dim on stock_balances
  (tenant_id, warehouse_id, product_id, coalesce(batch_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index ix_stock_balances_product on stock_balances(tenant_id, product_id);
create index ix_stock_balances_low on stock_balances(tenant_id, product_id) where qty > 0;

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  company_id uuid references companies(id),
  supplier_id uuid references suppliers(id),
  warehouse_id uuid references warehouses(id),
  po_no text not null,
  order_date date not null default current_date,
  expected_date date,
  status text not null default 'draft' check (status in ('draft','approved','partially_received','received','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  freight_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  notes text,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, po_no)
);

create table purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  purchase_order_id uuid not null references purchase_orders(id) on delete cascade,
  product_id uuid not null references products(id),
  uom text not null default 'PCS',
  qty numeric(18,4) not null check (qty > 0),
  qty_base numeric(18,4) not null check (qty_base > 0),
  received_qty numeric(18,4) not null default 0,
  unit_cost numeric(18,4) not null default 0,
  tax_rate numeric(9,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table grns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  company_id uuid references companies(id),
  supplier_id uuid references suppliers(id),
  purchase_order_id uuid references purchase_orders(id),
  grn_no text not null,
  receipt_date date not null default current_date,
  supplier_invoice_no text,
  supplier_invoice_date date,
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  freight_amount numeric(18,4) not null default 0,
  notes text,
  posted_by uuid,
  posted_at timestamptz,
  purchase_invoice_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, grn_no)
);

create table grn_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  grn_id uuid not null references grns(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  batch_no text,
  mfg_date date,
  expiry_date date,
  qty_received numeric(18,4) not null default 0,
  qty_accepted numeric(18,4) not null default 0,
  qty_short numeric(18,4) not null default 0,
  qty_damaged numeric(18,4) not null default 0,
  unit_cost numeric(18,4) not null default 0,
  tax_rate numeric(9,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table purchase_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  company_id uuid references companies(id),
  supplier_id uuid references suppliers(id),
  grn_id uuid references grns(id),
  invoice_no text not null,
  supplier_invoice_no text,
  invoice_date date not null default current_date,
  due_date date,
  status text not null default 'draft' check (status in ('draft','posted','partially_paid','paid','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  freight_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  paid_amount numeric(18,4) not null default 0,
  balance numeric(18,4) not null default 0,
  journal_entry_id uuid,
  notes text,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, invoice_no)
);

create table purchase_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  purchase_invoice_id uuid not null references purchase_invoices(id) on delete cascade,
  product_id uuid not null references products(id),
  qty numeric(18,4) not null default 0,
  unit_cost numeric(18,4) not null default 0,
  tax_rate numeric(9,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table purchase_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  company_id uuid references companies(id),
  supplier_id uuid references suppliers(id),
  grn_id uuid references grns(id),
  return_no text not null,
  return_date date not null default current_date,
  reason_id uuid references reasons(id),
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  notes text,
  posted_by uuid,
  posted_at timestamptz,
  journal_entry_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, return_no)
);

create table purchase_return_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  purchase_return_id uuid not null references purchase_returns(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  qty numeric(18,4) not null check (qty > 0),
  unit_cost numeric(18,4) not null default 0,
  tax_rate numeric(9,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table stock_transfers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  from_warehouse_id uuid not null references warehouses(id),
  to_warehouse_id uuid not null references warehouses(id),
  transfer_no text not null,
  transfer_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  notes text,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, transfer_no)
);

create table stock_transfer_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  stock_transfer_id uuid not null references stock_transfers(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  qty numeric(18,4) not null check (qty > 0),
  unit_cost numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  adjustment_no text not null,
  adjustment_date date not null default current_date,
  adjustment_type text not null default 'adjustment' check (adjustment_type in ('adjustment','damage','expiry','opening')),
  reason_id uuid references reasons(id),
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','posted','cancelled')),
  total_value numeric(18,4) not null default 0,
  notes text,
  approved_by uuid,
  approved_at timestamptz,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, adjustment_no)
);

create table stock_adjustment_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  stock_adjustment_id uuid not null references stock_adjustments(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  qty_delta numeric(18,4) not null,
  unit_cost numeric(18,4) not null default 0,
  reason_id uuid references reasons(id),
  created_at timestamptz not null default now()
);

create table stock_counts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  count_no text not null,
  count_date date not null default current_date,
  count_type text not null default 'full' check (count_type in ('full','cycle')),
  status text not null default 'draft' check (status in ('draft','counting','posted','cancelled')),
  notes text,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, count_no)
);

create table stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  stock_count_id uuid not null references stock_counts(id) on delete cascade,
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  system_qty numeric(18,4) not null default 0,
  counted_qty numeric(18,4),
  variance_qty numeric(18,4) not null default 0,
  unit_cost numeric(18,4) not null default 0,
  variance_value numeric(18,4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table stock_reservations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  warehouse_id uuid not null references warehouses(id),
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  qty numeric(18,4) not null check (qty > 0),
  ref_type text not null,
  ref_id uuid not null,
  status text not null default 'active' check (status in ('active','fulfilled','released')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index ix_stock_reservations_ref on stock_reservations(ref_type, ref_id);
