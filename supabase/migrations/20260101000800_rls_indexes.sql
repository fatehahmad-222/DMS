-- Row level security, updated_at triggers and automatic FK indexes.
alter table tenants enable row level security;
drop policy if exists tenant_self on tenants;
create policy tenant_self on tenants
  using (id = current_tenant_id() or is_platform_admin())
  with check (id = current_tenant_id() or is_platform_admin());

alter table users enable row level security;
drop policy if exists users_tenant on users;
create policy users_tenant on users
  using (tenant_id = current_tenant_id() or id = current_user_id() or is_platform_admin())
  with check (tenant_id = current_tenant_id() or is_platform_admin());

alter table roles enable row level security;
drop policy if exists roles_tenant on roles;
create policy roles_tenant on roles
  using (tenant_id is null or tenant_id = current_tenant_id() or is_platform_admin())
  with check (tenant_id = current_tenant_id() or is_platform_admin());

alter table role_permissions enable row level security;
drop policy if exists role_permissions_tenant on role_permissions;
create policy role_permissions_tenant on role_permissions
  using (exists (
    select 1 from roles r
    where r.id = role_permissions.role_id
      and (r.tenant_id is null or r.tenant_id = current_tenant_id() or is_platform_admin())
  ))
  with check (exists (
    select 1 from roles r
    where r.id = role_permissions.role_id
      and (r.tenant_id = current_tenant_id() or is_platform_admin())
  ));

alter table permissions enable row level security;
drop policy if exists permissions_read on permissions;
create policy permissions_read on permissions
  using (current_user_id() is not null or current_tenant_id() is not null or is_platform_admin());

alter table plans enable row level security;
drop policy if exists plans_read on plans;
create policy plans_read on plans
  using (current_user_id() is not null or current_tenant_id() is not null or is_platform_admin());

alter table global_templates enable row level security;
drop policy if exists global_templates_platform on global_templates;
create policy global_templates_platform on global_templates
  using (is_platform_admin())
  with check (is_platform_admin());

alter table announcements enable row level security;
drop policy if exists announcements_read on announcements;
create policy announcements_read on announcements
  using (published_at is not null and (expires_at is null or expires_at > now()) or is_platform_admin());

alter table auth_attempts enable row level security;

do $$
declare t record;
begin
  for t in
    select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r','p')
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema = 'public' and col.table_name = c.relname and col.column_name = 'tenant_id'
      )
      and c.relname not in ('tenants','users','roles','role_permissions','permissions','plans','global_templates','announcements','auth_attempts')
  loop
    execute format('alter table public.%I enable row level security', t.table_name);
    execute format('drop policy if exists tenant_isolation on public.%I', t.table_name);
    execute format(
      'create policy tenant_isolation on public.%I using (tenant_id = current_tenant_id() or is_platform_admin()) with check (tenant_id = current_tenant_id() or is_platform_admin())',
      t.table_name
    );
  end loop;
end $$;

-- Direct PostgREST access is not used: all traffic goes through the Fastify API.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
    revoke all on all sequences in schema public from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on all tables in schema public from authenticated;
    revoke all on all sequences in schema public from authenticated;
  end if;
end $$;

-- updated_at triggers for every table that has the column.
do $$
declare t record; v_trigger text;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname <> 'stock_movements'
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema = 'public' and col.table_name = c.relname and col.column_name = 'updated_at'
      )
  loop
    v_trigger := 'trg_' || substr(md5(t.relname), 1, 20) || '_updated';
    execute format('drop trigger if exists %I on public.%I', v_trigger, t.relname);
    execute format('create trigger %I before update on public.%I for each row execute function set_updated_at()', v_trigger, t.relname);
  end loop;
end $$;

-- Index every foreign key (tenant_id first when available).
do $$
declare r record; v_index text; v_prefix text;
begin
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    join lateral unnest(c.conkey) as k(attnum) on true
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f' and n.nspname = 'public'
  loop
    v_index := 'ix_fk_' || substr(md5(r.tbl || '.' || r.col), 1, 24);
    if exists (
      select 1 from information_schema.columns col
      where col.table_schema = 'public' and col.table_name = replace(r.tbl, 'public.', '') and col.column_name = 'tenant_id'
    ) then
      v_prefix := 'tenant_id, ' || quote_ident(r.col);
    else
      v_prefix := quote_ident(r.col);
    end if;
    begin
      execute format('create index if not exists %I on %s (%s)', v_index, r.tbl, v_prefix);
    exception when duplicate_table then null;
    end;
  end loop;
end $$;

-- Hot-path partial and composite indexes.
create index if not exists ix_invoices_open on invoices(tenant_id, retailer_id, due_date) where status = 'posted' and balance > 0;
create index if not exists ix_retailers_active on retailers(tenant_id, code) where deleted_at is null and status = 'active';
create index if not exists ix_products_active on products(tenant_id, code) where deleted_at is null and status = 'active';
create index if not exists ix_journal_lines_company on journal_lines(tenant_id, company_id, created_at) where company_id is not null;
create index if not exists ix_journal_lines_salesman on journal_lines(tenant_id, salesman_staff_id, created_at) where salesman_staff_id is not null;
