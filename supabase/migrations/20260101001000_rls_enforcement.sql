-- Dedicated non-superuser API role so Row Level Security is actually enforced.
-- The Fastify API should connect as this role and SET app.tenant_id /
-- app.platform_admin per request; superusers (postgres) bypass RLS.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'dms_api') then
    create role dms_api login password 'CHANGE_ME' nobypassrls;
  end if;
end $$;

grant usage on schema public to dms_api;
grant select, insert, update, delete on all tables in schema public to dms_api;
grant usage, select on all sequences in schema public to dms_api;

alter default privileges in schema public
  grant select, insert, update, delete on tables to dms_api;
alter default privileges in schema public
  grant usage, select on sequences to dms_api;

comment on role dms_api is 'DMS API role. RLS policies (see 000800_rls_indexes) enforce tenant_id isolation via current_tenant_id() / is_platform_admin(). Set app.tenant_id and app.platform_admin GUCs per request.';
