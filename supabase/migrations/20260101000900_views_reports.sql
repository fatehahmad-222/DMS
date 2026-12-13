-- Reporting views, aging helpers and summary materialized views.
create or replace view v_stock_available with (security_invoker = true) as
select sb.tenant_id, sb.warehouse_id, w.name as warehouse_name, w.type as warehouse_type,
       sb.product_id, p.code as product_code, p.name as product_name, p.company_id,
       sb.batch_id, b.batch_no, b.expiry_date,
       sb.qty, sb.reserved_qty, (sb.qty - sb.reserved_qty) as available_qty, sb.avg_cost,
       (sb.qty * sb.avg_cost) as stock_value
from stock_balances sb
join warehouses w on w.id = sb.warehouse_id
join products p on p.id = sb.product_id
left join product_batches b on b.id = sb.batch_id;

create or replace view v_retailer_outstanding with (security_invoker = true) as
select i.tenant_id, i.retailer_id, r.code as retailer_code, r.name as retailer_name,
       r.route_id, r.assigned_staff_id,
       count(*) filter (where i.balance > 0) as open_invoices,
       coalesce(sum(i.balance) filter (where i.status = 'posted'), 0) as outstanding,
       coalesce(sum(i.balance) filter (where i.status = 'posted' and i.due_date < current_date), 0) as overdue,
       min(i.due_date) filter (where i.balance > 0) as oldest_due_date
from invoices i
join retailers r on r.id = i.retailer_id
where i.status = 'posted'
group by i.tenant_id, i.retailer_id, r.code, r.name, r.route_id, r.assigned_staff_id;

create or replace function ar_aging(p_tenant uuid, p_as_of date default current_date)
returns table (
  retailer_id uuid, retailer_code text, retailer_name text, route_id uuid,
  current_amount numeric, bucket_1_30 numeric, bucket_31_60 numeric, bucket_61_90 numeric, bucket_90_plus numeric, total numeric
)
language sql stable security invoker as $$
  select r.id, r.code, r.name, r.route_id,
    coalesce(sum(i.balance) filter (where p_as_of - i.due_date <= 0), 0) as current_amount,
    coalesce(sum(i.balance) filter (where p_as_of - i.due_date between 1 and 30), 0) as bucket_1_30,
    coalesce(sum(i.balance) filter (where p_as_of - i.due_date between 31 and 60), 0) as bucket_31_60,
    coalesce(sum(i.balance) filter (where p_as_of - i.due_date between 61 and 90), 0) as bucket_61_90,
    coalesce(sum(i.balance) filter (where p_as_of - i.due_date > 90), 0) as bucket_90_plus,
    coalesce(sum(i.balance), 0) as total
  from retailers r
  join invoices i on i.retailer_id = r.id and i.tenant_id = r.tenant_id
  where r.tenant_id = p_tenant and r.deleted_at is null and i.status = 'posted' and i.balance > 0
  group by r.id, r.code, r.name, r.route_id
  having coalesce(sum(i.balance), 0) <> 0
$$;

create or replace function company_aging(p_tenant uuid, p_as_of date default current_date)
returns table (
  company_id uuid, company_name text,
  current_amount numeric, bucket_1_30 numeric, bucket_31_60 numeric, bucket_61_90 numeric, bucket_90_plus numeric, total numeric
)
language sql stable security invoker as $$
  select c.id, c.name,
    coalesce(sum(pi.balance) filter (where p_as_of - pi.due_date <= 0), 0),
    coalesce(sum(pi.balance) filter (where p_as_of - pi.due_date between 1 and 30), 0),
    coalesce(sum(pi.balance) filter (where p_as_of - pi.due_date between 31 and 60), 0),
    coalesce(sum(pi.balance) filter (where p_as_of - pi.due_date between 61 and 90), 0),
    coalesce(sum(pi.balance) filter (where p_as_of - pi.due_date > 90), 0),
    coalesce(sum(pi.balance), 0)
  from companies c
  join purchase_invoices pi on pi.company_id = c.id and pi.tenant_id = c.tenant_id
  where c.tenant_id = p_tenant and pi.status in ('posted','partially_paid') and pi.balance > 0
  group by c.id, c.name
  having coalesce(sum(pi.balance), 0) <> 0
$$;

create materialized view if not exists mv_daily_sales as
select
  i.tenant_id, i.invoice_date as sale_date, i.branch_id,
  p.company_id, i.route_id, i.salesman_staff_id,
  count(distinct i.id) as invoice_count,
  coalesce(sum(il.qty_base), 0) as qty,
  coalesce(sum(il.line_total), 0) as gross_sales,
  coalesce(sum(il.discount_amount + il.scheme_discount), 0) as discounts,
  coalesce(sum(il.tax_amount), 0) as tax_amount,
  coalesce(sum(il.cost_total), 0) as cost_total,
  coalesce(sum(il.line_total - il.tax_amount - il.cost_total), 0) as gross_profit
from invoices i
join invoice_lines il on il.invoice_id = i.id
join products p on p.id = il.product_id
where i.status in ('posted','partially_returned','returned')
group by i.tenant_id, i.invoice_date, i.branch_id, p.company_id, i.route_id, i.salesman_staff_id
with no data;
create unique index if not exists ux_mv_daily_sales on mv_daily_sales
  (tenant_id, sale_date, branch_id, company_id, route_id, salesman_staff_id);

create materialized view if not exists mv_daily_product_sales as
select
  i.tenant_id, i.invoice_date as sale_date, p.company_id, p.id as product_id,
  coalesce(sum(il.qty_base), 0) as qty,
  coalesce(sum(il.line_total), 0) as sales_value,
  coalesce(sum(il.cost_total), 0) as cost_value,
  coalesce(sum(il.discount_amount + il.scheme_discount), 0) as discounts
from invoices i
join invoice_lines il on il.invoice_id = i.id
join products p on p.id = il.product_id
where i.status in ('posted','partially_returned','returned')
group by i.tenant_id, i.invoice_date, p.company_id, p.id
with no data;
create unique index if not exists ux_mv_daily_product_sales on mv_daily_product_sales
  (tenant_id, sale_date, product_id);

create or replace function refresh_sales_summaries() returns void
language plpgsql as $$
begin
  begin
    refresh materialized view concurrently mv_daily_sales;
  exception when others then
    refresh materialized view mv_daily_sales;
  end;
  begin
    refresh materialized view concurrently mv_daily_product_sales;
  exception when others then
    refresh materialized view mv_daily_product_sales;
  end;
end $$;

create or replace view v_open_receivables with (security_invoker = true) as
select i.tenant_id, i.id as invoice_id, i.invoice_no, i.invoice_date, i.due_date, i.retailer_id,
  r.name as retailer_name, i.route_id, i.salesman_staff_id, i.total, i.paid_amount, i.credit_note_amount, i.balance,
  case when i.due_date is null or i.due_date >= current_date then 0 else current_date - i.due_date end as days_overdue
from invoices i
join retailers r on r.id = i.retailer_id
where i.status <> 'draft' and i.status <> 'cancelled' and i.balance > 0;

create or replace view v_claim_status_summary with (security_invoker = true) as
select c.tenant_id, c.company_id, co.name as company_name, c.status, c.claim_type,
  count(*) as claims, coalesce(sum(c.subtotal),0) as claimed, coalesce(sum(c.approved_amount),0) as approved,
  coalesce(sum(c.settled_amount),0) as settled
from claims c
join companies co on co.id = c.company_id
group by c.tenant_id, c.company_id, co.name, c.status, c.claim_type;
