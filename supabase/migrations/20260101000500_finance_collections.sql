-- Chart of accounts, double-entry ledger, receipts, cheques, payments, expenses and day close.
create table ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  account_type text not null check (account_type in ('asset','liability','equity','income','expense')),
  parent_id uuid references ledger_accounts(id),
  normal_balance text not null default 'debit' check (normal_balance in ('debit','credit')),
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

alter table bank_accounts drop constraint if exists bank_accounts_gl_fk;
alter table bank_accounts add constraint bank_accounts_gl_fk foreign key (gl_account_id) references ledger_accounts(id);
alter table expense_heads drop constraint if exists expense_heads_gl_fk;
alter table expense_heads add constraint expense_heads_gl_fk foreign key (gl_account_id) references ledger_accounts(id);

create table journal_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  entry_no text not null,
  entry_date date not null default current_date,
  memo text,
  source_type text,
  source_id uuid,
  status text not null default 'posted' check (status in ('draft','posted','reversed')),
  reversal_of_id uuid references journal_entries(id),
  total_debit numeric(18,4) not null default 0,
  total_credit numeric(18,4) not null default 0,
  posted_by uuid,
  posted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, entry_no)
);
create index ix_journal_entries_date on journal_entries(tenant_id, entry_date);
create index ix_journal_entries_source on journal_entries(source_type, source_id);

create table journal_lines (
  id uuid not null default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  journal_entry_id uuid not null references journal_entries(id) on delete cascade,
  account_id uuid not null references ledger_accounts(id),
  debit numeric(18,4) not null default 0 check (debit >= 0),
  credit numeric(18,4) not null default 0 check (credit >= 0),
  description text,
  party_type text check (party_type in ('retailer','company','supplier','staff','bank')),
  party_id uuid,
  company_id uuid references companies(id),
  route_id uuid references routes(id),
  salesman_staff_id uuid references staff(id),
  cost_center text,
  created_at timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);
create table journal_lines_default partition of journal_lines default;
create index ix_journal_lines_entry on journal_lines(journal_entry_id);
create index ix_journal_lines_account on journal_lines(tenant_id, account_id, created_at);
create index ix_journal_lines_party on journal_lines(tenant_id, party_type, party_id);

create table party_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  party_type text not null check (party_type in ('retailer','company','supplier')),
  party_id uuid not null,
  branch_id uuid references branches(id),
  entry_date date not null default current_date,
  doc_type text not null,
  doc_id uuid,
  description text,
  debit numeric(18,4) not null default 0,
  credit numeric(18,4) not null default 0,
  company_id uuid references companies(id),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index ix_party_ledger_party on party_ledger_entries(tenant_id, party_type, party_id, entry_date);
create index ix_party_ledger_doc on party_ledger_entries(doc_type, doc_id);

create table accounting_periods (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  status text not null default 'open' check (status in ('open','closed','locked')),
  closed_by uuid,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, period_start, period_end)
);

create table expense_vouchers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  expense_no text not null,
  expense_date date not null default current_date,
  expense_head_id uuid not null references expense_heads(id),
  payment_account_id uuid references bank_accounts(id),
  payee text,
  amount numeric(18,4) not null default 0,
  tax_amount numeric(18,4) not null default 0,
  total numeric(18,4) not null default 0,
  reference text,
  notes text,
  status text not null default 'draft' check (status in ('draft','pending_approval','posted','paid','cancelled')),
  journal_entry_id uuid,
  attachment_file_id uuid references files(id),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, expense_no)
);

create table receipts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  retailer_id uuid not null references retailers(id),
  route_id uuid references routes(id),
  salesman_staff_id uuid references staff(id),
  receipt_no text not null,
  receipt_date date not null default current_date,
  payment_method text not null default 'cash' check (payment_method in ('cash','cheque','bank','wallet')),
  bank_account_id uuid references bank_accounts(id),
  amount numeric(18,4) not null check (amount > 0),
  allocated_amount numeric(18,4) not null default 0,
  unallocated_amount numeric(18,4) not null default 0,
  cheque_id uuid,
  reference_no text,
  notes text,
  status text not null default 'posted' check (status in ('draft','posted','cancelled')),
  source text not null default 'office' check (source in ('office','field','van','portal')),
  journal_entry_id uuid,
  posted_by uuid,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, receipt_no)
);
create index ix_receipts_retailer on receipts(tenant_id, retailer_id, receipt_date);

create table receipt_allocations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  receipt_id uuid not null references receipts(id) on delete cascade,
  invoice_id uuid not null references invoices(id),
  amount numeric(18,4) not null check (amount > 0),
  allocation_type text not null default 'fifo' check (allocation_type in ('fifo','manual','on_account')),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index ix_receipt_allocations_invoice on receipt_allocations(invoice_id);

create table cheques (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  retailer_id uuid not null references retailers(id),
  receipt_id uuid references receipts(id),
  cheque_no text not null,
  bank_name text,
  bank_branch text,
  amount numeric(18,4) not null check (amount > 0),
  cheque_date date not null,
  due_date date,
  status text not null default 'received'
    check (status in ('received','deposited','cleared','bounced','cancelled','replaced')),
  deposited_at timestamptz,
  cleared_at timestamptz,
  bounced_at timestamptz,
  bounce_reason text,
  penalty_amount numeric(18,4) not null default 0,
  bank_account_id uuid references bank_accounts(id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);
create index ix_cheques_retailer on cheques(tenant_id, retailer_id, status);
alter table receipts drop constraint if exists receipts_cheque_fk;
alter table receipts add constraint receipts_cheque_fk foreign key (cheque_id) references cheques(id);

create table write_offs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id),
  invoice_id uuid references invoices(id),
  amount numeric(18,4) not null check (amount > 0),
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','posted')),
  approved_by uuid,
  approved_at timestamptz,
  journal_entry_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

create table promised_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  retailer_id uuid not null references retailers(id),
  staff_id uuid references staff(id),
  promise_date date not null default current_date,
  due_date date not null,
  amount numeric(18,4) not null default 0,
  status text not null default 'open' check (status in ('open','kept','broken','cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

create table party_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  party_type text not null check (party_type in ('company','supplier')),
  party_id uuid not null,
  payment_no text not null,
  payment_date date not null default current_date,
  payment_method text not null default 'bank' check (payment_method in ('cash','cheque','bank','adjustment')),
  bank_account_id uuid references bank_accounts(id),
  amount numeric(18,4) not null check (amount > 0),
  reference_no text,
  notes text,
  status text not null default 'posted' check (status in ('draft','posted','cancelled')),
  journal_entry_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, payment_no)
);

create table payment_allocations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  payment_id uuid not null references party_payments(id) on delete cascade,
  purchase_invoice_id uuid not null references purchase_invoices(id),
  amount numeric(18,4) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table day_closings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  closing_date date not null default current_date,
  closing_type text not null default 'salesman' check (closing_type in ('salesman','van','cashier')),
  staff_id uuid references staff(id),
  warehouse_id uuid references warehouses(id),
  opening_cash numeric(18,4) not null default 0,
  cash_expected numeric(18,4) not null default 0,
  cash_counted numeric(18,4) not null default 0,
  cheques_total numeric(18,4) not null default 0,
  collections_total numeric(18,4) not null default 0,
  returns_total numeric(18,4) not null default 0,
  stock_loaded numeric(18,4) not null default 0,
  stock_sold numeric(18,4) not null default 0,
  stock_returned numeric(18,4) not null default 0,
  stock_on_hand numeric(18,4) not null default 0,
  variance_amount numeric(18,4) not null default 0,
  variance_reason text,
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected')),
  details jsonb not null default '{}'::jsonb,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, closing_date, closing_type, staff_id)
);

create table bank_reconciliations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  bank_account_id uuid not null references bank_accounts(id),
  statement_date date not null,
  statement_balance numeric(18,4) not null default 0,
  book_balance numeric(18,4) not null default 0,
  difference numeric(18,4) not null default 0,
  status text not null default 'draft' check (status in ('draft','completed')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

create table bank_reconciliation_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  reconciliation_id uuid not null references bank_reconciliations(id) on delete cascade,
  journal_line_id uuid,
  description text,
  amount numeric(18,4) not null default 0,
  is_cleared boolean not null default false,
  created_at timestamptz not null default now()
);

alter table purchase_invoices drop constraint if exists purchase_invoices_journal_fk;
alter table purchase_invoices add constraint purchase_invoices_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table invoices drop constraint if exists invoices_journal_fk;
alter table invoices add constraint invoices_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table credit_notes drop constraint if exists credit_notes_journal_fk;
alter table credit_notes add constraint credit_notes_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table debit_notes drop constraint if exists debit_notes_journal_fk;
alter table debit_notes add constraint debit_notes_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table purchase_returns drop constraint if exists purchase_returns_journal_fk;
alter table purchase_returns add constraint purchase_returns_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table receipts drop constraint if exists receipts_journal_fk;
alter table receipts add constraint receipts_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table party_payments drop constraint if exists party_payments_journal_fk;
alter table party_payments add constraint party_payments_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table expense_vouchers drop constraint if exists expense_vouchers_journal_fk;
alter table expense_vouchers add constraint expense_vouchers_journal_fk foreign key (journal_entry_id) references journal_entries(id);
alter table write_offs drop constraint if exists write_offs_journal_fk;
alter table write_offs add constraint write_offs_journal_fk foreign key (journal_entry_id) references journal_entries(id);
