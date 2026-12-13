-- Schemes, claims receivable, targets, incentives and SFA.
create table schemes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  company_id uuid references companies(id),
  code text not null,
  name text not null,
  description text,
  scheme_type text not null default 'percent'
    check (scheme_type in ('percent','flat','free_goods','slab','bundle','invoice','trade','cash','mix','cumulative','launch','rebate')),
  funding_source text not null default 'distributor' check (funding_source in ('company','shared','distributor')),
  company_share_pct numeric(9,4) not null default 100,
  priority int not null default 100,
  stackable boolean not null default true,
  exclusivity_group text,
  apply_discount boolean not null default true,
  start_date date not null default current_date,
  end_date date,
  conditions jsonb not null default '{}'::jsonb,
  budget_amount numeric(18,4),
  used_amount numeric(18,4) not null default 0,
  per_outlet_limit numeric(18,4),
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, code)
);
create index ix_schemes_active on schemes(tenant_id, status, start_date, end_date);

create table scheme_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  scheme_id uuid not null references schemes(id) on delete cascade,
  rule_type text not null default 'qualify' check (rule_type in ('qualify','benefit')),
  product_id uuid references products(id),
  brand_id uuid references brands(id),
  category_id uuid references categories(id),
  min_qty numeric(18,4),
  max_qty numeric(18,4),
  min_value numeric(18,4),
  uom text,
  benefit_type text check (benefit_type in ('percent','flat','free_qty','fixed_price')),
  benefit_value numeric(18,4),
  free_product_id uuid references products(id),
  free_qty numeric(18,4),
  slab_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ix_scheme_rules_scheme on scheme_rules(scheme_id);

create table scheme_budgets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  scheme_id uuid not null references schemes(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  budget_amount numeric(18,4) not null default 0,
  used_amount numeric(18,4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (scheme_id, period_start, period_end)
);

create table scheme_benefits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  scheme_id uuid not null references schemes(id),
  invoice_id uuid references invoices(id),
  invoice_line_id uuid references invoice_lines(id),
  retailer_id uuid not null references retailers(id),
  company_id uuid references companies(id),
  benefit_date date not null default current_date,
  benefit_amount numeric(18,4) not null default 0,
  benefit_qty numeric(18,4) not null default 0,
  funding_source text not null default 'distributor',
  claim_amount numeric(18,4) not null default 0,
  claim_id uuid,
  created_at timestamptz not null default now()
);
create index ix_scheme_benefits_scheme on scheme_benefits(tenant_id, scheme_id, benefit_date);

alter table invoice_line_schemes drop constraint if exists invoice_line_schemes_scheme_fk;
alter table invoice_line_schemes add constraint invoice_line_schemes_scheme_fk foreign key (scheme_id) references schemes(id);

create table claims (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  company_id uuid not null references companies(id),
  claim_no text not null,
  claim_type text not null
    check (claim_type in ('scheme','damage_expiry','shortage','price_difference','trade_spend','return','freight','other')),
  claim_date date not null default current_date,
  period_start date,
  period_end date,
  status text not null default 'draft'
    check (status in ('draft','submitted','under_review','partially_approved','approved','settled','rejected')),
  subtotal numeric(18,4) not null default 0,
  approved_amount numeric(18,4) not null default 0,
  settled_amount numeric(18,4) not null default 0,
  deadline_date date,
  submission_ref text,
  description text,
  notes text,
  dispute_notes text,
  submitted_at timestamptz,
  submitted_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, claim_no)
);
create index ix_claims_company_status on claims(tenant_id, company_id, status);
create index ix_claims_deadline on claims(tenant_id, deadline_date) where status in ('draft','submitted','under_review');

create table claim_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  claim_id uuid not null references claims(id) on delete cascade,
  product_id uuid references products(id),
  invoice_id uuid references invoices(id),
  invoice_line_id uuid references invoice_lines(id),
  source_type text,
  source_id uuid,
  description text,
  qty numeric(18,4),
  amount numeric(18,4) not null default 0,
  approved_amount numeric(18,4) not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index ix_claim_lines_claim on claim_lines(claim_id);

create table claim_attachments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  claim_id uuid not null references claims(id) on delete cascade,
  file_id uuid references files(id),
  name text,
  created_at timestamptz not null default now()
);

create table claim_settlements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  claim_id uuid not null references claims(id) on delete cascade,
  settlement_date date not null default current_date,
  settlement_type text not null default 'credit_note'
    check (settlement_type in ('credit_note','payment','adjustment')),
  amount numeric(18,4) not null check (amount > 0),
  reference text,
  journal_entry_id uuid references journal_entries(id),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid
);

alter table sales_returns drop constraint if exists sales_returns_claim_fk;
alter table sales_returns add constraint sales_returns_claim_fk foreign key (claim_id) references claims(id);
alter table invoice_line_schemes drop constraint if exists invoice_line_schemes_claim_fk;
alter table invoice_line_schemes add constraint invoice_line_schemes_claim_fk foreign key (claim_id) references claims(id);
alter table scheme_benefits drop constraint if exists scheme_benefits_claim_fk;
alter table scheme_benefits add constraint scheme_benefits_claim_fk foreign key (claim_id) references claims(id);

create table targets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  period_start date not null,
  period_end date not null,
  scope_type text not null default 'salesman'
    check (scope_type in ('company','brand','product','route','salesman','team','overall')),
  scope_id uuid,
  target_type text not null default 'value' check (target_type in ('value','volume','lines','new_outlets','collections','strike_rate')),
  target_value numeric(18,4) not null default 0,
  achieved_value numeric(18,4) not null default 0,
  weekly_phasing jsonb not null default '[]'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);
create index ix_targets_period on targets(tenant_id, period_start, period_end, scope_type);

create table target_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  target_id uuid not null references targets(id) on delete cascade,
  product_id uuid references products(id),
  brand_id uuid references brands(id),
  value_target numeric(18,4) not null default 0,
  volume_target numeric(18,4) not null default 0,
  created_at timestamptz not null default now()
);

create table incentive_plans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  plan_type text not null default 'slab' check (plan_type in ('slab','accelerator','per_sku','collection','target_bonus')),
  config jsonb not null default '{}'::jsonb,
  effective_from date not null default current_date,
  effective_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, code)
);

alter table staff drop constraint if exists staff_commission_plan_fk;
alter table staff add constraint staff_commission_plan_fk foreign key (commission_plan_id) references incentive_plans(id);

create table incentive_payouts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  staff_id uuid not null references staff(id),
  incentive_plan_id uuid references incentive_plans(id),
  period_start date not null,
  period_end date not null,
  achieved_value numeric(18,4) not null default 0,
  payout_amount numeric(18,4) not null default 0,
  status text not null default 'draft' check (status in ('draft','approved','paid','cancelled')),
  details jsonb not null default '{}'::jsonb,
  approved_by uuid,
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table visits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  route_id uuid references routes(id),
  retailer_id uuid not null references retailers(id),
  staff_id uuid references staff(id),
  visit_date date not null default current_date,
  status text not null default 'planned'
    check (status in ('planned','in_progress','completed','missed','cancelled')),
  is_planned boolean not null default true,
  check_in_at timestamptz,
  check_out_at timestamptz,
  duration_seconds int,
  order_id uuid references sales_orders(id),
  sales_value numeric(18,4) not null default 0,
  collected_amount numeric(18,4) not null default 0,
  notes text,
  reason_id uuid references reasons(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, route_id, retailer_id, visit_date, staff_id)
);
create index ix_visits_date on visits(tenant_id, visit_date);
create index ix_visits_staff on visits(tenant_id, staff_id, visit_date);

create table visit_activities (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  visit_id uuid not null references visits(id) on delete cascade,
  activity_type text not null
    check (activity_type in ('order','collection','return','audit','photo','survey','note','competitor','merchandising')),
  ref_type text,
  ref_id uuid,
  file_id uuid references files(id),
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table surveys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  questions jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table survey_responses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  survey_id uuid not null references surveys(id) on delete cascade,
  visit_id uuid references visits(id),
  retailer_id uuid references retailers(id),
  staff_id uuid references staff(id),
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table sync_cursors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  device_id text not null default 'default',
  last_pulled_at timestamptz,
  last_pushed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, device_id)
);

create table portal_payment_proofs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id),
  file_id uuid references files(id),
  amount numeric(18,4) not null default 0,
  reference_no text,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table recovery_actions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id),
  staff_id uuid references staff(id),
  action_date date not null default current_date,
  action_type text not null default 'call' check (action_type in ('call','visit','sms','whatsapp','email','legal','notice')),
  outcome text,
  promised_amount numeric(18,4),
  promised_date date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid
);
