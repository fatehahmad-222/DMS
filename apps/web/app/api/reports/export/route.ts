import { denyPermission, tenantApi } from '@/lib/api-helpers';

function csvEscape(v: unknown){ const s = v===null||v===undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s; }
function toCsv(rows: Record<string,any>[]){ if(!rows.length) return 'empty\n'; const cols=Object.keys(rows[0]); return [cols.join(','), ...rows.map(r=>cols.map(c=>csvEscape(r[c])).join(','))].join('\n'); }

const REPORTS: Record<string,{permission:string; label:string; sql:string}> = {
  stock: { permission:'report:view', label:'stock-on-hand', sql:`select w.name as warehouse, p.code as product_code, p.name as product_name, b.qty::text as on_hand, b.reserved_qty::text as reserved, b.avg_cost::text, b.updated_at as last_movement_at
    from stock_balances b join warehouses w on w.id=b.warehouse_id join products p on p.id=b.product_id where b.tenant_id=$1 order by w.name, p.name` },
  sales: { permission:'report:view', label:'sales-invoices', sql:`select i.invoice_no, i.invoice_date, i.status, r.name as retailer_name, i.subtotal::text, i.discount_amount::text, i.tax_amount::text, i.total::text, i.balance::text
    from invoices i left join retailers r on r.id=i.retailer_id where i.tenant_id=$1 order by i.invoice_date desc, i.invoice_no desc` },
  collections: { permission:'report:view', label:'collections', sql:`select pr.receipt_no, pr.receipt_date, pr.status, r.name as retailer_name, pr.payment_method, pr.amount::text, pr.unallocated_amount::text, pr.reference_no
    from receipts pr left join retailers r on r.id=pr.retailer_id where pr.tenant_id=$1 order by pr.receipt_date desc` },
  receivables: { permission:'report:view', label:'receivables-aging', sql:`select r.code as retailer_code, r.name as retailer_name, r.balance::text, r.credit_limit::text, r.credit_days,
    coalesce(sum(case when i.invoice_date >= current_date - interval '30 days' then i.balance else 0 end),0)::text as bucket_0_30,
    coalesce(sum(case when i.invoice_date < current_date - interval '30 days' and i.invoice_date >= current_date - interval '60 days' then i.balance else 0 end),0)::text as bucket_31_60,
    coalesce(sum(case when i.invoice_date < current_date - interval '60 days' then i.balance else 0 end),0)::text as bucket_61_plus
    from retailers r left join invoices i on i.retailer_id=r.id and i.tenant_id=r.tenant_id and i.balance > 0
    where r.tenant_id=$1 and r.deleted_at is null group by r.id,r.code,r.name,r.balance,r.credit_limit,r.credit_days order by r.balance desc` },
  returns: { permission:'report:view', label:'sales-returns', sql:`select sr.return_no, sr.return_date, sr.status, r.name as retailer_name, i.invoice_no, sr.subtotal::text
    from sales_returns sr left join retailers r on r.id=sr.retailer_id left join invoices i on i.id=sr.invoice_id where sr.tenant_id=$1 order by sr.return_date desc` },
  adjustments: { permission:'report:view', label:'stock-adjustments', sql:`select sa.adjustment_no, sa.adjustment_date, sa.status, w.name as warehouse, sa.adjustment_type, sa.notes
    from stock_adjustments sa left join warehouses w on w.id=sa.warehouse_id where sa.tenant_id=$1 order by sa.adjustment_date desc` },
  claims: { permission:'report:view', label:'claims', sql:`select c.claim_no, c.claim_date, c.status, c.claim_type, co.name as company_name, c.subtotal::text, c.approved_amount::text, c.settled_amount::text, c.deadline_date
    from claims c left join companies co on co.id=c.company_id where c.tenant_id=$1 order by c.claim_date desc` },
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get('report') ?? '';
  const report = REPORTS[key];
  if (!report) return Response.json({ error: { code: 'VALIDATION_ERROR', message: 'Unknown report' } }, { status: 400 });
  return tenantApi(async (client, { tenantId, permissions }) => {
    const denied = denyPermission(permissions, report.permission);
    if (denied) return denied;
    const res = await client.query(report.sql, [tenantId]);
    const body = toCsv(res.rows as Record<string, any>[]);
    return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${report.label}.csv"` } });
  });
}
