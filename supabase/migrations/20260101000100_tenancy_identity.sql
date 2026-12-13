-- Tenants, branches, users, roles, teams, territory and routes.
create table tenants (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  legal_name text,
  ntn text,
  strn text,
  email text,
  phone text,
  address text,
  city text,
  country text not null default 'PK',
  currency text not null default 'PKR',
  locale text not null default 'en',
  timezone text not null default 'Asia/Karachi',
  status text not null default 'trial' check (status in ('trial','active','suspended','cancelled')),
  plan_id uuid references plans(id),
  trial_ends_at timestamptz,
  settings jsonb not null default '{}'::jsonb,
  branding jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  plan_id uuid not null references plans(id),
  status text not null default 'trialing' check (status in ('trialing','active','past_due','cancelled')),
  current_period_start date not null default current_date,
  current_period_end date,
  amount numeric(18,4) not null default 0,
  currency text not null default 'PKR',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table usage_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  metric text not null,
  quantity numeric(18,4) not null default 1,
  recorded_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index ix_usage_events_tenant_metric on usage_events(tenant_id, metric, recorded_at);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all','tenants','staff','platform')),
  published_at timestamptz,
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  address text,
  phone text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);
create unique index ux_branches_one_default on branches(tenant_id) where is_default and deleted_at is null;

create table warehouses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid not null references branches(id),
  code text not null,
  name text not null,
  type text not null default 'main' check (type in ('main','secondary','van','quarantine')),
  vehicle_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table bins (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  warehouse_id uuid not null references warehouses(id) on delete cascade,
  code text not null,
  name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, warehouse_id, code)
);

create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,
  auth_user_id uuid unique,
  email text not null,
  phone text,
  full_name text not null,
  password_hash text,
  avatar_url text,
  locale text not null default 'en',
  is_platform_admin boolean not null default false,
  must_change_password boolean not null default false,
  totp_secret text,
  totp_enabled boolean not null default false,
  status text not null default 'active' check (status in ('invited','active','disabled')),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create unique index ux_users_email_lower on users(lower(email)) where deleted_at is null;
create index ix_users_tenant on users(tenant_id);

create table user_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  tenant_id uuid references tenants(id) on delete cascade,
  cnic_encrypted bytea,
  cnic_last4 text,
  date_of_birth date,
  address text,
  emergency_contact text,
  designation text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);

create table user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  tenant_id uuid references tenants(id) on delete cascade,
  token_hash text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index ix_user_sessions_user on user_sessions(user_id, created_at);

create table roles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  is_system boolean not null default false,
  is_editable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (tenant_id, code)
);
create unique index ux_roles_system_code on roles(code) where tenant_id is null;

create table role_permissions (
  role_id uuid not null references roles(id) on delete cascade,
  permission_code text not null references permissions(code) on delete cascade,
  primary key (role_id, permission_code)
);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role_id uuid not null references roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (user_id, role_id)
);
create index ix_user_roles_tenant_user on user_roles(tenant_id, user_id);

create table user_scopes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  scope_type text not null check (scope_type in ('branch','route','team','warehouse')),
  scope_id uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (user_id, scope_type, scope_id)
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  parent_id uuid references teams(id),
  leader_staff_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);

create table staff (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references users(id),
  branch_id uuid references branches(id),
  team_id uuid references teams(id),
  reports_to_id uuid references staff(id),
  code text not null,
  full_name text not null,
  designation text,
  role_type text not null default 'order_booker'
    check (role_type in ('manager','supervisor','order_booker','van_salesman','delivery_man','recovery_officer','accountant','store_keeper','other')),
  phone text,
  cnic text,
  email text,
  join_date date,
  salary_plan jsonb not null default '{}'::jsonb,
  commission_plan_id uuid,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table areas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  city text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table towns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  area_id uuid references areas(id),
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table routes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  town_id uuid references towns(id),
  salesman_staff_id uuid references staff(id),
  code text not null,
  name text not null,
  visit_days int[] not null default '{1,2,3,4,5,6}',
  visit_frequency text not null default 'weekly' check (visit_frequency in ('daily','weekly','biweekly','monthly')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (tenant_id, code)
);

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  branch_id uuid references branches(id),
  code text not null,
  registration text,
  type text not null default 'van',
  capacity numeric(18,4),
  driver_staff_id uuid references staff(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (tenant_id, code)
);

alter table warehouses drop constraint if exists warehouses_vehicle_fk;
alter table warehouses add constraint warehouses_vehicle_fk foreign key (vehicle_id) references vehicles(id);
alter table teams drop constraint if exists teams_leader_fk;
alter table teams add constraint teams_leader_fk foreign key (leader_staff_id) references staff(id);
alter table staff drop constraint if exists staff_commission_plan_fk;

create table user_invites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  email text not null,
  role_id uuid references roles(id),
  token_hash text not null,
  invited_by uuid references users(id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
