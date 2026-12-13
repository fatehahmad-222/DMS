-- Sales orders, invoices, returns, notes, deliveries and retailer complaints.
create table sales_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid references warehouses(id),
  retailer_id uuid not null references retailers(id),
  route_id uuid references routes(id),
  salesman_staff_id uuid references staff(id),
  order_no text not null,
  order_date date not null default current_date,
  source text not null default 'office' check (source in ('office','field','phone','portal')),
  price_list_id uuid references price_lists(id),
  status text not null default 'draft'
    check (status in ('draft','submitted','approved','picked','invoiced','dispatched','delivered','cancelled','returned')),
  subtotal numeric(18,4) not null default 0,
  discount_amount numeric(18,4) not null default 0,
  scheme_discount numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  notes text,
  credit_status text not null default 'ok' check (credit_status in ('ok','warning','blocked','overridden')),
  invoice_id uuid,
  submitted_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, order_no)
);
create index ix_sales_orders_retailer on sales_orders(tenant_id, retailer_id);
create index ix_sales_orders_status on sales_orders(tenant_id, status, order_date);

create table sales_order_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  sales_order_id uuid not null references sales_orders(id) on delete cascade,
  product_id uuid not null references products(id),
  uom text not null default 'PCS',
  qty numeric(18,4) not null check (qty > 0),
  qty_base numeric(18,4) not null check (qty_base > 0),
  unit_price numeric(18,4) not null default 0,
  discount_pct numeric(9,4) not null default 0,
  discount_amount numeric(18,4) not null default 0,
  scheme_discount numeric(18,4) not null default 0,
  tax_rate numeric(9,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  price_explanation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  retailer_id uuid not null references retailers(id),
  route_id uuid references routes(id),
  salesman_staff_id uuid references staff(id),
  sales_order_id uuid references sales_orders(id),
  trip_id uuid,
  price_list_id uuid references price_lists(id),
  invoice_no text not null,
  invoice_date date not null default current_date,
  due_date date,
  status text not null default 'draft'
    check (status in ('draft','posted','cancelled','partially_returned','returned')),
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending','out_for_delivery','delivered','partially_delivered','failed','not_required')),
  source text not null default 'office' check (source in ('office','field','phone','portal','van')),
  subtotal numeric(18,4) not null default 0,
  discount_amount numeric(18,4) not null default 0,
  scheme_discount numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  freight_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  paid_amount numeric(18,4) not null default 0,
  credit_note_amount numeric(18,4) not null default 0,
  balance numeric(18,4) not null default 0,
  cost_total numeric(18,4) not null default 0,
  notes text,
  tax_invoice_no text,
  e_invoice_qr text,
  journal_entry_id uuid,
  posted_by uuid,
  posted_at timestamptz,
  cancelled_by uuid,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, invoice_no)
);
create index ix_invoices_retailer on invoices(tenant_id, retailer_id, invoice_date);
create index ix_invoices_status on invoices(tenant_id, status, invoice_date);
create index ix_invoices_trip on invoices(trip_id);

create table invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  product_id uuid not null references products(id),
  uom text not null default 'PCS',
  qty numeric(18,4) not null check (qty > 0),
  qty_base numeric(18,4) not null check (qty_base > 0),
  returned_qty numeric(18,4) not null default 0,
  unit_price numeric(18,4) not null default 0,
  discount_pct numeric(9,4) not null default 0,
  discount_amount numeric(18,4) not null default 0,
  scheme_discount numeric(18,4) not null default 0,
  tax_rate numeric(9,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  cost_price numeric(18,4) not null default 0,
  cost_total numeric(18,4) not null default 0,
  price_explanation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index ix_invoice_lines_invoice on invoice_lines(invoice_id);
create index ix_invoice_lines_product on invoice_lines(tenant_id, product_id);

create table invoice_line_batches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  invoice_line_id uuid not null references invoice_lines(id) on delete cascade,
  batch_id uuid references product_batches(id),
  qty numeric(18,4) not null,
  unit_cost numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table invoice_line_schemes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  invoice_line_id uuid not null references invoice_lines(id) on delete cascade,
  scheme_id uuid not null,
  company_id uuid references companies(id),
  scheme_name text,
  benefit_type text not null default 'discount',
  benefit_amount numeric(18,4) not null default 0,
  benefit_qty numeric(18,4) not null default 0,
  funding_source text not null default 'distributor' check (funding_source in ('company','shared','distributor')),
  company_share_pct numeric(9,4) not null default 0,
  claim_amount numeric(18,4) not null default 0,
  explanation jsonb not null default '{}'::jsonb,
  claim_id uuid,
  created_at timestamptz not null default now()
);
create index ix_invoice_line_schemes_invoice on invoice_line_schemes(invoice_id);
create index ix_invoice_line_schemes_claim on invoice_line_schemes(claim_id);

create table credit_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  retailer_id uuid not null references retailers(id),
  invoice_id uuid references invoices(id),
  sales_return_id uuid,
  credit_note_no text not null,
  credit_note_date date not null default current_date,
  reason_id uuid references reasons(id),
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  notes text,
  journal_entry_id uuid,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, credit_note_no)
);

create table credit_note_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  credit_note_id uuid not null references credit_notes(id) on delete cascade,
  invoice_line_id uuid references invoice_lines(id),
  product_id uuid not null references products(id),
  qty numeric(18,4) not null default 0,
  unit_price numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table debit_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  retailer_id uuid not null references retailers(id),
  invoice_id uuid references invoices(id),
  debit_note_no text not null,
  debit_note_date date not null default current_date,
  reason_id uuid references reasons(id),
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  notes text,
  journal_entry_id uuid,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, debit_note_no)
);

create table debit_note_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  debit_note_id uuid not null references debit_notes(id) on delete cascade,
  product_id uuid references products(id),
  description text,
  qty numeric(18,4) not null default 1,
  unit_price numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table sales_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  warehouse_id uuid not null references warehouses(id),
  retailer_id uuid not null references retailers(id),
  invoice_id uuid not null references invoices(id),
  return_no text not null,
  return_date date not null default current_date,
  return_type text not null default 'good' check (return_type in ('good','damaged','expired')),
  reason_id uuid references reasons(id),
  status text not null default 'draft' check (status in ('draft','approved','posted','cancelled')),
  subtotal numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  credit_note_id uuid references credit_notes(id),
  claim_id uuid,
  notes text,
  approved_by uuid,
  approved_at timestamptz,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, return_no)
);

create table sales_return_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  sales_return_id uuid not null references sales_returns(id) on delete cascade,
  invoice_line_id uuid references invoice_lines(id),
  product_id uuid not null references products(id),
  batch_id uuid references product_batches(id),
  qty numeric(18,4) not null check (qty > 0),
  unit_price numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  line_total numeric(18,4) not null default 0,
  condition text not null default 'good' check (condition in ('good','damaged','expired')),
  created_at timestamptz not null default now()
);

create table delivery_trips (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  route_id uuid references routes(id),
  vehicle_id uuid references vehicles(id),
  delivery_staff_id uuid references staff(id),
  salesman_staff_id uuid references staff(id),
  trip_no text not null,
  trip_date date not null default current_date,
  status text not null default 'planned'
    check (status in ('planned','loaded','dispatched','in_progress','completed','cancelled')),
  total_invoices int not null default 0,
  total_amount numeric(18,4) not null default 0,
  cash_collected numeric(18,4) not null default 0,
  notes text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, trip_no)
);

create table delivery_trip_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  trip_id uuid not null references delivery_trips(id) on delete cascade,
  invoice_id uuid not null references invoices(id),
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending','delivered','partially_delivered','failed')),
  delivered_at timestamptz,
  failure_reason_id uuid references reasons(id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, invoice_id)
);

create table delivery_proofs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  trip_id uuid references delivery_trips(id) on delete cascade,
  invoice_id uuid references invoices(id) on delete cascade,
  proof_type text not null default 'signature' check (proof_type in ('signature','photo','otp','manual')),
  file_id uuid references files(id),
  otp_code text,
  received_by_name text,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  trip_id uuid not null references delivery_trips(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  attempt_no int not null default 1,
  status text not null default 'delivered' check (status in ('delivered','failed','partial')),
  reason_id uuid references reasons(id),
  proof_id uuid references delivery_proofs(id),
  notes text,
  attempted_by uuid,
  attempted_at timestamptz not null default now()
);

alter table invoices drop constraint if exists invoices_trip_fk;
alter table invoices add constraint invoices_trip_fk foreign key (trip_id) references delivery_trips(id);
alter table sales_orders drop constraint if exists sales_orders_invoice_fk;
alter table sales_orders add constraint sales_orders_invoice_fk foreign key (invoice_id) references invoices(id);
alter table sales_returns drop constraint if exists sales_returns_credit_note_fk;
alter table sales_returns add constraint sales_returns_credit_note_fk foreign key (credit_note_id) references credit_notes(id);
alter table credit_notes drop constraint if exists credit_notes_return_fk;
alter table credit_notes add constraint credit_notes_return_fk foreign key (sales_return_id) references sales_returns(id);

create table complaints (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id),
  subject text not null,
  description text,
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  resolution text,
  assigned_to uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
