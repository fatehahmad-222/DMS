-- Approvals, audit, notifications, integrations, idempotency and tenant provisioning.
create table approval_flows (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  entity_type text not null,
  steps jsonb not null default '[]'::jsonb,
  condition jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, code)
);

create table approval_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  flow_id uuid references approval_flows(id),
  entity_type text not null,
  entity_id uuid not null,
  title text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','cancelled','escalated')),
  current_step int not null default 1,
  requested_by uuid references users(id),
  requester_staff_id uuid references staff(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ix_approval_requests_status on approval_requests(tenant_id, status, created_at);

create table approval_steps (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  request_id uuid not null references approval_requests(id) on delete cascade,
  step_no int not null,
  approver_role_id uuid references roles(id),
  approver_user_id uuid references users(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected','skipped','escalated')),
  comment text,
  decided_by uuid,
  decided_at timestamptz,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ix_approval_steps_request on approval_steps(request_id, step_no);

create table audit_logs (
  id uuid not null default gen_random_uuid(),
  tenant_id uuid,
  user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  ip text,
  user_agent text,
  request_id text,
  created_at timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);
create table audit_logs_default partition of audit_logs default;
create index ix_audit_logs_tenant_date on audit_logs(tenant_id, created_at);
create index ix_audit_logs_entity on audit_logs(entity_type, entity_id);
select ensure_monthly_partition('audit_logs'::regclass, current_date);
select ensure_monthly_partition('audit_logs'::regclass, (current_date + interval '1 month')::date);

create table auth_attempts (
  id uuid primary key default gen_random_uuid(),
  email text,
  ip text,
  success boolean not null default false,
  user_agent text,
  created_at timestamptz not null default now()
);
create index ix_auth_attempts_email on auth_attempts(email, created_at);

create table notification_templates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,
  code text not null,
  channel text not null default 'in_app' check (channel in ('in_app','email','sms','whatsapp')),
  subject text,
  body text not null,
  variables jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index ux_notification_templates_code on notification_templates
  (coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), code, channel);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,
  user_id uuid references users(id),
  channel text not null default 'in_app' check (channel in ('in_app','email','sms','whatsapp')),
  template_code text,
  title text not null,
  body text,
  data jsonb not null default '{}'::jsonb,
  entity_type text,
  entity_id uuid,
  status text not null default 'pending' check (status in ('pending','sent','failed','read')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  read_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index ix_notifications_user on notifications(user_id, read_at, created_at desc);

create table notification_preferences (
  user_id uuid primary key references users(id) on delete cascade,
  email_enabled boolean not null default true,
  sms_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  in_app_enabled boolean not null default true,
  digest_frequency text not null default 'daily' check (digest_frequency in ('realtime','daily','weekly','off')),
  updated_at timestamptz not null default now()
);

create table webhooks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  url text not null,
  secret text not null,
  events text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

create table webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  webhook_id uuid not null references webhooks(id) on delete cascade,
  event text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','success','failed','dead')),
  attempts int not null default 0,
  response_status int,
  response_body text,
  next_retry_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ix_webhook_deliveries_pending on webhook_deliveries(status, next_retry_at);

create table api_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default '{}',
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid,
  key text not null,
  endpoint text not null,
  request_hash text,
  status text not null default 'processing' check (status in ('processing','completed','failed')),
  response_code int,
  response_body jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '72 hours',
  unique (tenant_id, key)
);

create table impersonation_logs (
  id uuid primary key default gen_random_uuid(),
  platform_user_id uuid not null references users(id),
  tenant_id uuid not null references tenants(id),
  target_user_id uuid references users(id),
  reason text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  ip text
);

create table saved_views (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references users(id),
  resource text not null,
  name text not null,
  config jsonb not null default '{}'::jsonb,
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table scheduled_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  report_code text not null,
  format text not null default 'csv' check (format in ('csv','xlsx','pdf')),
  filters jsonb not null default '{}'::jsonb,
  recipients text[] not null default '{}',
  cron text NOT NULL DEFAULT '0 8 * * 1',
  is_active boolean not null default true,
  last_run_at timestamptz,
  last_status text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table company_portal_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  token_hash text not null,
  description text,
  scopes text[] not null default '{sell_out,stock}',
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- Idempotent tenant bootstrap: roles, COA, taxes, channels, reasons, defaults.
create or replace function provision_tenant(p_tenant uuid) returns void
language plpgsql as $$
declare
  v_branch uuid;
  v_year_start date;
begin
  insert into roles (tenant_id, code, name, is_system, is_editable, description) values
    (p_tenant,'owner','Owner',true,false,'Full access'),
    (p_tenant,'gm','General Manager',true,true,'Business administration'),
    (p_tenant,'accountant','Accountant',true,true,'Finance and accounting'),
    (p_tenant,'store_keeper','Store Keeper',true,true,'Warehouse operations'),
    (p_tenant,'billing_operator','Billing Operator',true,true,'Office billing'),
    (p_tenant,'sales_supervisor','Sales Supervisor',true,true,'Field supervision'),
    (p_tenant,'order_booker','Order Booker',true,true,'Field order taking'),
    (p_tenant,'van_salesman','Van Salesman',true,true,'Van sales'),
    (p_tenant,'delivery_man','Delivery Man',true,true,'Delivery'),
    (p_tenant,'recovery_officer','Recovery Officer',true,true,'Collections'),
    (p_tenant,'auditor','Auditor',true,true,'Read-only audit'),
    (p_tenant,'retailer','Retailer Portal',true,false,'Retailer self-service')
  on conflict (tenant_id, code) do nothing;

  with grants(role_code, pattern) as (values
    ('owner','%'),
    ('gm','%'),
    ('accountant','dashboard:view'),('accountant','company:view'),('accountant','product:view'),('accountant','product:cost_view'),
      ('accountant','retailer:view'),('accountant','supplier:view'),('accountant','purchase:view'),('accountant','sale:view'),
      ('accountant','collection:%'),('accountant','claim:view'),('accountant','claim:manage'),('accountant','accounting:%'),
      ('accountant','report:%'),('accountant','approval:act'),('accountant','audit:view'),('accountant','target:view'),
      ('accountant','settings:view'),('accountant','scheme:view'),('accountant','user:view'),('accountant','inventory:view'),
    ('store_keeper','dashboard:view'),('store_keeper','company:view'),('store_keeper','product:view'),('store_keeper','supplier:view'),
      ('store_keeper','warehouse:%'),('store_keeper','purchase:view'),('store_keeper','purchase:manage'),('store_keeper','inventory:%'),
      ('store_keeper','report:view'),('store_keeper','approval:act'),('store_keeper','settings:view'),('store_keeper','import:manage'),
    ('billing_operator','dashboard:view'),('billing_operator','retailer:view'),('billing_operator','product:view'),
      ('billing_operator','sale:view'),('billing_operator','sale:manage'),('billing_operator','sale:post'),
      ('billing_operator','scheme:view'),('billing_operator','collection:view'),('billing_operator','collection:manage'),
      ('billing_operator','inventory:view'),('billing_operator','report:view'),('billing_operator','settings:view'),
    ('sales_supervisor','dashboard:view'),('sales_supervisor','company:view'),('sales_supervisor','product:view'),
      ('sales_supervisor','product:cost_view'),('sales_supervisor','retailer:%'),('sales_supervisor','route:%'),
      ('sales_supervisor','staff:view'),('sales_supervisor','sale:%'),('sales_supervisor','scheme:%'),
      ('sales_supervisor','collection:%'),('sales_supervisor','target:%'),('sales_supervisor','report:%'),
      ('sales_supervisor','approval:act'),('sales_supervisor','claim:view'),('sales_supervisor','settings:view'),
      ('sales_supervisor','user:view'),('sales_supervisor','import:manage'),('sales_supervisor','purchase:view'),
      ('sales_supervisor','inventory:view'),
    ('order_booker','dashboard:view'),('order_booker','retailer:view'),('order_booker','retailer:manage'),
      ('order_booker','product:view'),('order_booker','route:view'),('order_booker','sale:view'),('order_booker','sale:manage'),
      ('order_booker','scheme:view'),('order_booker','collection:view'),('order_booker','collection:manage'),
      ('order_booker','target:view'),('order_booker','report:view'),('order_booker','inventory:view'),('order_booker','settings:view'),
    ('van_salesman','dashboard:view'),('van_salesman','retailer:view'),('van_salesman','retailer:manage'),
      ('van_salesman','product:view'),('van_salesman','route:view'),('van_salesman','sale:view'),('van_salesman','sale:manage'),
      ('van_salesman','sale:post'),('van_salesman','scheme:view'),('van_salesman','collection:view'),
      ('van_salesman','collection:manage'),('van_salesman','target:view'),('van_salesman','report:view'),
      ('van_salesman','inventory:view'),('van_salesman','settings:view'),
    ('delivery_man','dashboard:view'),('delivery_man','sale:view'),('delivery_man','route:view'),
      ('delivery_man','inventory:view'),('delivery_man','settings:view'),
    ('recovery_officer','dashboard:view'),('recovery_officer','retailer:view'),('recovery_officer','sale:view'),
      ('recovery_officer','collection:%'),('recovery_officer','target:view'),('recovery_officer','report:view'),
      ('recovery_officer','settings:view'),
    ('auditor','dashboard:view'),('auditor','company:view'),('auditor','product:view'),('auditor','product:cost_view'),
      ('auditor','retailer:view'),('auditor','route:view'),('auditor','staff:view'),('auditor','supplier:view'),
      ('auditor','warehouse:view'),('auditor','purchase:view'),('auditor','sale:view'),('auditor','scheme:view'),
      ('auditor','collection:view'),('auditor','claim:view'),('auditor','target:view'),('auditor','accounting:view'),
      ('auditor','report:%'),('auditor','audit:view'),('auditor','settings:view'),('auditor','user:view'),
      ('auditor','inventory:view'),
    ('retailer','portal:order')
  )
  insert into role_permissions (role_id, permission_code)
  select distinct r.id, p.code
  from roles r
  join grants g on g.role_code = r.code
  join permissions p on p.code like g.pattern
  where r.tenant_id = p_tenant
  on conflict do nothing;

  delete from role_permissions rp using roles r
    where rp.role_id = r.id and r.tenant_id = p_tenant and r.code = 'gm' and rp.permission_code = 'platform:manage';

  insert into ledger_accounts (tenant_id, code, name, account_type, normal_balance, is_system)
  select p_tenant, v.code, v.name, v.account_type, v.normal_balance, true
  from (values
    ('1000','Cash','asset','debit'),('1010','Bank','asset','debit'),('1020','Cheques in Hand','asset','debit'),
    ('1100','Accounts Receivable','asset','debit'),('1110','Company Receivables - Claims','asset','debit'),
    ('1200','Inventory','asset','debit'),('1300','Input Sales Tax','asset','debit'),('1400','Advances to Suppliers','asset','debit'),
    ('1500','Fixed Assets','asset','debit'),
    ('2000','Accounts Payable - Companies','liability','credit'),('2010','Accounts Payable - Suppliers','liability','credit'),
    ('2100','Output Sales Tax','liability','credit'),('2200','Accrued Expenses','liability','credit'),
    ('2300','Customer Advances','liability','credit'),
    ('3000','Capital','equity','credit'),('3100','Retained Earnings','equity','credit'),
    ('4000','Sales','income','credit'),('4010','Sales Discounts','expense','debit'),('4020','Scheme Income','income','credit'),
    ('4030','Claim Income','income','credit'),('4100','Other Income','income','credit'),
    ('4900','Inventory Adjustment','expense','debit'),
    ('5000','Cost of Goods Sold','expense','debit'),('5010','Purchase Price Variance','expense','debit'),
    ('5100','Salaries','expense','debit'),('5110','Rent','expense','debit'),('5120','Utilities','expense','debit'),
    ('5130','Fuel and Vehicle','expense','debit'),('5140','Marketing and Trade Spend','expense','debit'),
    ('5150','Bad Debts','expense','debit'),('5160','Bank Charges','expense','debit'),('5900','Other Expenses','expense','debit')
  ) as v(code, name, account_type, normal_balance)
  where not exists (select 1 from ledger_accounts la where la.tenant_id = p_tenant and la.code = v.code);

  insert into tax_groups (tenant_id, code, name, tax_type, rate, is_inclusive, further_tax_rate) values
    (p_tenant,'GST18','Standard Sales Tax 18%','sales_tax',18,false,3),
    (p_tenant,'GST18I','Sales Tax 18% (Inclusive)','sales_tax',18,true,0),
    (p_tenant,'GST0','Zero Rated','zero',0,false,0),
    (p_tenant,'EXEMPT','Exempt','exempt',0,false,0),
    (p_tenant,'FED16','Federal Excise 16%','fed',16,false,0)
  on conflict (tenant_id, code) do nothing;

  insert into channels (tenant_id, code, name) values
    (p_tenant,'GT','General Trade'),(p_tenant,'WS','Wholesale'),(p_tenant,'PH','Pharmacy'),
    (p_tenant,'MT','Modern Trade'),(p_tenant,'HORECA','HoReCa')
  on conflict (tenant_id, code) do nothing;

  insert into reasons (tenant_id, code, name, category) values
    (p_tenant,'RET-GOOD','Good Stock Return','return'),
    (p_tenant,'RET-DAMAGED','Damaged Stock Return','return'),
    (p_tenant,'RET-EXPIRED','Expired Stock Return','return'),
    (p_tenant,'DISC','Discount','discount'),
    (p_tenant,'ADJ','Stock Adjustment','adjustment'),
    (p_tenant,'NONVISIT','Outlet Closed / Non-Visit','non_visit'),
    (p_tenant,'CANCEL','Order Cancelled','cancellation'),
    (p_tenant,'WRITEOFF','Bad Debt Write-off','writeoff'),
    (p_tenant,'CLAIM-SHORT','Shortage Claim','claim'),
    (p_tenant,'SHORT-DELIVERY','Short Delivery','other')
  on conflict (tenant_id, code) do nothing;

  insert into expense_heads (tenant_id, code, name, gl_account_id)
  select p_tenant, v.code, v.name, la.id
  from (values
    ('FUEL','Fuel and Vehicle','5130'),('SALARY','Salaries','5100'),('RENT','Rent','5110'),
    ('UTIL','Utilities','5120'),('MKT','Marketing','5140'),('OTHER','Other Expenses','5900')
  ) as v(code, name, gl_code)
  join ledger_accounts la on la.tenant_id = p_tenant and la.code = v.gl_code
  on conflict (tenant_id, code) do nothing;

  insert into branches (tenant_id, code, name, is_default)
  select p_tenant, 'HO', t.name || ' Head Office', true from tenants t where t.id = p_tenant
  on conflict (tenant_id, code) do nothing;

  select id into v_branch from branches where tenant_id = p_tenant and is_default limit 1;
  if v_branch is null then
    select id into v_branch from branches where tenant_id = p_tenant order by created_at limit 1;
  end if;

  if v_branch is not null then
    insert into warehouses (tenant_id, branch_id, code, name, type)
    values (p_tenant, v_branch, 'MAIN', 'Main Warehouse', 'main')
    on conflict (tenant_id, code) do nothing;

    insert into number_series (tenant_id, branch_id, doc_type, prefix, next_number, padding, reset_rule) values
      (p_tenant,v_branch,'po','PO-',1,5,'yearly'),
      (p_tenant,v_branch,'grn','GRN-',1,5,'yearly'),
      (p_tenant,v_branch,'pi','PI-',1,5,'yearly'),
      (p_tenant,v_branch,'pr','PR-',1,5,'yearly'),
      (p_tenant,v_branch,'invoice','INV-',1,5,'yearly'),
      (p_tenant,v_branch,'order','SO-',1,5,'yearly'),
      (p_tenant,v_branch,'sales_return','SR-',1,5,'yearly'),
      (p_tenant,v_branch,'credit_note','CN-',1,5,'yearly'),
      (p_tenant,v_branch,'debit_note','DN-',1,5,'yearly'),
      (p_tenant,v_branch,'receipt','RCP-',1,5,'yearly'),
      (p_tenant,v_branch,'claim','CLM-',1,5,'yearly'),
      (p_tenant,v_branch,'journal','JV-',1,5,'yearly'),
      (p_tenant,v_branch,'expense','EXP-',1,5,'yearly'),
      (p_tenant,v_branch,'transfer','TRF-',1,5,'yearly'),
      (p_tenant,v_branch,'adjustment','ADJ-',1,5,'yearly'),
      (p_tenant,v_branch,'count','CNT-',1,5,'yearly'),
      (p_tenant,v_branch,'trip','TRIP-',1,5,'yearly'),
      (p_tenant,v_branch,'payment','PAY-',1,5,'yearly')
    on conflict (tenant_id, branch_id, doc_type) do nothing;

    insert into bank_accounts (tenant_id, branch_id, code, name, type, gl_account_id)
    select p_tenant, v_branch, 'CASH', 'Cash Counter', 'cash', id
    from ledger_accounts where tenant_id = p_tenant and code = '1000'
    on conflict (tenant_id, code) do nothing;
  end if;

  insert into settings (tenant_id, key, value) values
    (p_tenant, 'core', '{"currency":"PKR","currency_precision":2,"fiscal_year_start_month":7,"credit_mode":"warn","negative_stock":false,"backdating_days":7,"valuation_method":"fifo","expiry_alert_days":[30,60,90],"invoice_rounding":"line","further_tax_enabled":false,"payment_terms_days":0,"working_days":[1,2,3,4,5,6],"features":{"company_portal":false}}'::jsonb)
  on conflict (tenant_id, key) do nothing;

  v_year_start := make_date(
    case when extract(month from current_date) >= 7 then extract(year from current_date)::int else extract(year from current_date)::int - 1 end,
    7, 1);
  insert into accounting_periods (tenant_id, period_start, period_end, status)
  values (p_tenant, v_year_start, (v_year_start + interval '1 year - 1 day')::date, 'open')
  on conflict (tenant_id, period_start, period_end) do nothing;
end $$;
