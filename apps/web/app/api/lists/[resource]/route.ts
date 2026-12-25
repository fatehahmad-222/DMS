import { cookies } from 'next/headers';
import { authenticateToken, SESSION_COOKIE, withTenantClient } from '@/lib/auth';
import { denyPermission, parseListQuery, searchParamsToObject } from '@/lib/api-helpers';

interface ResourceConfig {
  scope: 'tenant' | 'platform' | 'retailer';
  select: string;
  from: string;
  baseWhere?: string;
  groupBy?: string;
  search?: string[];
  order: string;
  map: (row: any) => Record<string, unknown>;
}

const resources: Record<string, ResourceConfig> = {
  'sales-returns': {
    scope: 'tenant',
    select: 'sr.id, sr.return_no, sr.return_date, sr.return_type, sr.status, sr.total::text, sr.notes, r.name as retailer_name',
    from: 'sales_returns sr left join retailers r on r.id = sr.retailer_id',
    search: ['sr.return_no', 'r.name', 'r.code'],
    order: 'sr.return_date desc, sr.created_at desc',
    map: (row) => ({
      id: row.id, returnNo: row.return_no, returnDate: row.return_date, retailerName: row.retailer_name ?? '—',
      returnType: row.return_type ?? '—', status: row.status, total: Number(row.total ?? 0),
    }),
  },
  schemes: {
    scope: 'tenant',
    select: 's.id, s.code, s.name, s.scheme_type, s.funding_source, s.start_date, s.end_date, s.status, s.budget_amount::text, s.used_amount::text, co.name as company_name',
    from: 'schemes s left join companies co on co.id = s.company_id',
    search: ['s.code', 's.name', 'co.name'],
    order: 's.end_date desc nulls last, s.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name, companyName: row.company_name ?? '—',
      schemeType: row.scheme_type, fundingSource: row.funding_source ?? '—',
      startDate: row.start_date, endDate: row.end_date, status: row.status,
      budgetAmount: Number(row.budget_amount ?? 0), usedAmount: Number(row.used_amount ?? 0),
    }),
  },
  'purchase-orders': {
    scope: 'tenant',
    select: 'po.id, po.po_no, po.order_date, po.expected_date, po.status, po.total::text, co.name as company_name, su.name as supplier_name',
    from: 'purchase_orders po left join companies co on co.id = po.company_id left join suppliers su on su.id = po.supplier_id',
    search: ['po.po_no', 'co.name', 'su.name'],
    order: 'po.order_date desc, po.created_at desc',
    map: (row) => ({
      id: row.id, poNo: row.po_no, orderDate: row.order_date, expectedDate: row.expected_date,
      companyName: row.company_name ?? '—', supplierName: row.supplier_name ?? '—',
      status: row.status, total: Number(row.total ?? 0),
    }),
  },
  'goods-receipts': {
    scope: 'tenant',
    select: 'g.id, g.grn_no, g.receipt_date, g.status, g.total::text, co.name as company_name, su.name as supplier_name',
    from: 'grns g left join companies co on co.id = g.company_id left join suppliers su on su.id = g.supplier_id',
    search: ['g.grn_no', 'co.name', 'su.name'],
    order: 'g.receipt_date desc, g.created_at desc',
    map: (row) => ({
      id: row.id, grnNo: row.grn_no, receiptDate: row.receipt_date,
      companyName: row.company_name ?? '—', supplierName: row.supplier_name ?? '—',
      status: row.status, total: Number(row.total ?? 0),
    }),
  },
  'purchase-invoices': {
    scope: 'tenant',
    select: 'pi.id, pi.invoice_no, pi.supplier_invoice_no, pi.invoice_date, pi.due_date, pi.status, pi.total::text, pi.paid_amount::text, pi.balance::text, su.name as supplier_name',
    from: 'purchase_invoices pi left join suppliers su on su.id = pi.supplier_id',
    search: ['pi.invoice_no', 'pi.supplier_invoice_no', 'su.name'],
    order: 'pi.invoice_date desc, pi.created_at desc',
    map: (row) => ({
      id: row.id, invoiceNo: row.invoice_no, supplierInvoiceNo: row.supplier_invoice_no ?? '—',
      invoiceDate: row.invoice_date, dueDate: row.due_date, supplierName: row.supplier_name ?? '—',
      status: row.status, total: Number(row.total ?? 0), paidAmount: Number(row.paid_amount ?? 0),
      balance: Number(row.balance ?? 0),
    }),
  },
  stock: {
    scope: 'tenant',
    select: "(p.id::text || '-' || w.id::text) as id, p.id as product_id, w.id as warehouse_id, p.code as product_code, p.name as product_name, w.name as warehouse_name, sum(sb.qty)::text as qty, sum(sb.reserved_qty)::text as reserved_qty, sum(sb.qty - sb.reserved_qty)::text as available, case when sum(sb.qty) > 0 then (sum(sb.qty * sb.avg_cost) / sum(sb.qty))::text else '0' end as avg_cost, sum(sb.qty * sb.avg_cost)::text as stock_value",
    from: 'stock_balances sb join products p on p.id = sb.product_id join warehouses w on w.id = sb.warehouse_id',
    groupBy: 'p.id, p.code, p.name, w.id, w.name',
    search: ['p.code', 'p.name', 'w.name'],
    order: 'p.name asc, w.name asc',
    map: (row) => ({
      id: row.id, productId: row.product_id, warehouseId: row.warehouse_id,
      productCode: row.product_code, productName: row.product_name,
      warehouseName: row.warehouse_name, qty: Number(row.qty ?? 0),
      reservedQty: Number(row.reserved_qty ?? 0), available: Number(row.available ?? 0),
      avgCost: Number(row.avg_cost ?? 0), stockValue: Number(row.stock_value ?? 0),
    }),
  },
  warehouses: {
    scope: 'tenant',
    select: 'w.id, w.code, w.name, w.type, w.is_active, b.name as branch_name',
    from: 'warehouses w left join branches b on b.id = w.branch_id',
    baseWhere: 'w.deleted_at is null',
    search: ['w.code', 'w.name', 'b.name'],
    order: 'w.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name, type: row.type ?? '—',
      branchName: row.branch_name ?? '—', status: row.is_active ? 'Active' : 'Inactive',
    }),
  },
  adjustments: {
    scope: 'tenant',
    select: 'sa.id, sa.adjustment_no, sa.adjustment_date, sa.adjustment_type, sa.status, sa.total_value::text, sa.notes, w.name as warehouse_name',
    from: 'stock_adjustments sa left join warehouses w on w.id = sa.warehouse_id',
    search: ['sa.adjustment_no', 'sa.adjustment_type', 'w.name'],
    order: 'sa.adjustment_date desc, sa.created_at desc',
    map: (row) => ({
      id: row.id, adjustmentNo: row.adjustment_no, adjustmentDate: row.adjustment_date,
      adjustmentType: row.adjustment_type ?? '—', warehouseName: row.warehouse_name ?? '—',
      status: row.status, totalValue: Number(row.total_value ?? 0),
    }),
  },
  receivables: {
    scope: 'tenant',
    select: 'i.id, i.invoice_no, i.invoice_date, i.due_date, i.status, i.total::text, i.paid_amount::text, i.balance::text, r.name as retailer_name, r.code as retailer_code',
    from: 'invoices i left join retailers r on r.id = i.retailer_id',
    baseWhere: "i.balance > 0 and i.status <> 'cancelled'",
    search: ['i.invoice_no', 'r.name', 'r.code'],
    order: 'i.due_date asc, i.invoice_no asc',
    map: (row) => ({
      id: row.id, invoiceNo: row.invoice_no, retailerName: row.retailer_name ?? '—',
      invoiceDate: row.invoice_date, dueDate: row.due_date, status: row.status,
      total: Number(row.total ?? 0), paidAmount: Number(row.paid_amount ?? 0), balance: Number(row.balance ?? 0),
    }),
  },
  payables: {
    scope: 'tenant',
    select: 'pi.id, pi.invoice_no, pi.invoice_date, pi.due_date, pi.status, pi.total::text, pi.paid_amount::text, pi.balance::text, su.name as supplier_name',
    from: 'purchase_invoices pi left join suppliers su on su.id = pi.supplier_id',
    baseWhere: "pi.balance > 0 and pi.status <> 'cancelled'",
    search: ['pi.invoice_no', 'su.name'],
    order: 'pi.due_date asc, pi.invoice_no asc',
    map: (row) => ({
      id: row.id, invoiceNo: row.invoice_no, supplierName: row.supplier_name ?? '—',
      invoiceDate: row.invoice_date, dueDate: row.due_date, status: row.status,
      total: Number(row.total ?? 0), paidAmount: Number(row.paid_amount ?? 0), balance: Number(row.balance ?? 0),
    }),
  },
  journal: {
    scope: 'tenant',
    select: 'je.id, je.entry_no, je.entry_date, je.memo, je.source_type, je.status, je.total_debit::text, je.total_credit::text',
    from: 'journal_entries je',
    search: ['je.entry_no', 'je.memo', 'je.source_type'],
    order: 'je.entry_date desc, je.entry_no desc',
    map: (row) => ({
      id: row.id, entryNo: row.entry_no, entryDate: row.entry_date, memo: row.memo ?? '—',
      sourceType: row.source_type ?? '—', status: row.status,
      totalDebit: Number(row.total_debit ?? 0), totalCredit: Number(row.total_credit ?? 0),
    }),
  },
  claims: {
    scope: 'tenant',
    select: 'c.id, c.claim_no, c.claim_date, c.claim_type, c.status, c.subtotal::text, c.approved_amount::text, c.settled_amount::text, c.deadline_date, co.name as company_name',
    from: 'claims c left join companies co on co.id = c.company_id',
    search: ['c.claim_no', 'co.name', 'c.claim_type'],
    order: 'c.claim_date desc, c.created_at desc',
    map: (row) => ({
      id: row.id, claimNo: row.claim_no, companyName: row.company_name ?? '—',
      claimType: row.claim_type ?? '—', claimDate: row.claim_date, deadlineDate: row.deadline_date,
      status: row.status, subtotal: Number(row.subtotal ?? 0),
      approvedAmount: Number(row.approved_amount ?? 0), settledAmount: Number(row.settled_amount ?? 0),
    }),
  },
  companies: {
    scope: 'tenant',
    select: 'co.id, co.code, co.name, co.short_name, co.city, co.phone, co.payment_terms_days, co.balance::text, co.status',
    from: 'companies co',
    baseWhere: 'co.deleted_at is null',
    search: ['co.code', 'co.name', 'co.city'],
    order: 'co.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name, shortName: row.short_name ?? '—',
      city: row.city ?? '—', phone: row.phone ?? '—', paymentTermsDays: row.payment_terms_days ?? 0,
      balance: Number(row.balance ?? 0), status: row.status,
    }),
  },
  suppliers: {
    scope: 'tenant',
    select: 'su.id, su.code, su.name, su.contact_person, su.phone, su.payment_terms_days, su.balance::text, su.status',
    from: 'suppliers su',
    baseWhere: 'su.deleted_at is null',
    search: ['su.code', 'su.name', 'su.contact_person', 'su.phone'],
    order: 'su.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name, contactPerson: row.contact_person ?? '—',
      phone: row.phone ?? '—', paymentTermsDays: row.payment_terms_days ?? 0,
      balance: Number(row.balance ?? 0), status: row.status,
    }),
  },
  staff: {
    scope: 'tenant',
    select: 'st.id, st.code, st.full_name, st.designation, st.role_type, st.phone, st.email, st.is_active',
    from: 'staff st',
    baseWhere: 'st.deleted_at is null',
    search: ['st.code', 'st.full_name', 'st.designation', 'st.email'],
    order: 'st.full_name asc',
    map: (row) => ({
      id: row.id, code: row.code, fullName: row.full_name, designation: row.designation ?? '—',
      roleType: row.role_type ?? '—', phone: row.phone ?? '—', email: row.email ?? '—',
      status: row.is_active ? 'Active' : 'Inactive',
    }),
  },
  'price-lists': {
    scope: 'tenant',
    select: 'pl.id, pl.code, pl.name, pl.outlet_class, pl.valid_from, pl.valid_to, pl.version, pl.status, co.name as company_name',
    from: 'price_lists pl left join companies co on co.id = pl.company_id',
    baseWhere: 'pl.deleted_at is null',
    search: ['pl.code', 'pl.name', 'co.name'],
    order: 'pl.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name, companyName: row.company_name ?? '—',
      outletClass: row.outlet_class ?? 'All', validFrom: row.valid_from, validTo: row.valid_to,
      version: row.version ?? 1, status: row.status,
    }),
  },
  targets: {
    scope: 'tenant',
    select: 't.id, t.name, t.period_start, t.period_end, t.scope_type, t.target_type, t.target_value::text, t.achieved_value::text',
    from: 'targets t',
    search: ['t.name', 't.target_type', 't.scope_type'],
    order: 't.period_start desc, t.name asc',
    map: (row) => {
      const target = Number(row.target_value ?? 0);
      const achieved = Number(row.achieved_value ?? 0);
      return {
        id: row.id, name: row.name, periodStart: row.period_start, periodEnd: row.period_end,
        scopeType: row.scope_type ?? '—', targetType: row.target_type ?? '—',
        targetValue: target, achievedValue: achieved,
        achievementPct: target > 0 ? Math.round((achieved / target) * 10000) / 100 : 0,
      };
    },
  },
  audit: {
    scope: 'tenant',
    select: 'al.id, al.action, al.entity_type, al.created_at, al.ip, u.full_name as user_name',
    from: 'audit_logs al left join users u on u.id = al.user_id',
    search: ['al.action', 'al.entity_type', 'u.full_name'],
    order: 'al.created_at desc',
    map: (row) => ({
      id: row.id, action: row.action, entityType: row.entity_type ?? '—',
      userName: row.user_name ?? '—', ip: row.ip ?? '—', createdAt: row.created_at,
    }),
  },
  approvals: {
    scope: 'tenant',
    select: 'ar.id, ar.title, ar.entity_type, ar.status, ar.created_at, u.full_name as requested_by_name',
    from: 'approval_requests ar left join users u on u.id = ar.requested_by',
    search: ['ar.title', 'ar.entity_type', 'u.full_name'],
    order: 'ar.created_at desc',
    map: (row) => ({
      id: row.id, title: row.title, entityType: row.entity_type,
      requestedByName: row.requested_by_name ?? '—', status: row.status, createdAt: row.created_at,
    }),
  },
  users: {
    scope: 'tenant',
    select: "u.id, u.full_name, u.email, u.phone, u.status, u.is_platform_admin, u.last_login_at, (select string_agg(r.name, ', ' order by r.name) from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id) as roles",
    from: 'users u',
    baseWhere: 'u.deleted_at is null',
    search: ['u.full_name', 'u.email', 'u.phone'],
    order: 'u.full_name asc',
    map: (row) => ({
      id: row.id, fullName: row.full_name, email: row.email, phone: row.phone ?? '—',
      roles: row.roles ?? '—', status: row.status, lastLoginAt: row.last_login_at,
    }),
  },
  plans: {
    scope: 'platform',
    select: 'p.id, p.code, p.name, p.price_monthly::text, p.currency, p.is_active, p.sort_order',
    from: 'plans p',
    search: ['p.code', 'p.name'],
    order: 'p.sort_order asc, p.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name,
      priceMonthly: Number(row.price_monthly ?? 0), currency: row.currency ?? 'PKR',
      status: row.is_active ? 'Active' : 'Inactive',
    }),
  },
  support: {
    scope: 'platform',
    select: 'c.id, c.subject, c.description, c.status, c.created_at, t.name as tenant_name, r.name as retailer_name',
    from: 'complaints c left join tenants t on t.id = c.tenant_id left join retailers r on r.id = c.retailer_id',
    search: ['c.subject', 't.name', 'r.name'],
    order: 'c.created_at desc',
    map: (row) => ({
      id: row.id, subject: row.subject, tenantName: row.tenant_name ?? '—',
      retailerName: row.retailer_name ?? '—', status: row.status, createdAt: row.created_at,
    }),
  },
  'portal-orders': {
    scope: 'retailer',
    select: 'o.id, o.order_no, o.order_date, o.status, o.credit_status, o.total::text',
    from: 'sales_orders o',
    search: ['o.order_no', 'o.status'],
    order: 'o.order_date desc, o.created_at desc',
    map: (row) => ({
      id: row.id, orderNo: row.order_no, orderDate: row.order_date,
      status: row.status, creditStatus: row.credit_status ?? '—', total: Number(row.total ?? 0),
    }),
  },
  'portal-catalog': {
    scope: 'retailer',
    select: 'p.id, p.code, p.name, p.pack_size, p.trade_price::text, p.mrp::text, p.status, c.name as category_name',
    from: 'products p left join categories c on c.id = p.category_id',
    baseWhere: 'p.deleted_at is null',
    search: ['p.code', 'p.name', 'c.name'],
    order: 'p.name asc',
    map: (row) => ({
      id: row.id, code: row.code, name: row.name, categoryName: row.category_name ?? '—',
      packSize: Number(row.pack_size ?? 1), tradePrice: Number(row.trade_price ?? 0),
      mrp: Number(row.mrp ?? 0), status: row.status,
    }),
  },
};

const retailerColumn: Record<string, string> = {
  'portal-orders': 'o.retailer_id',
};

const resourcePermissions: Record<string, string> = {
  'sales-returns': 'sale:view',
  schemes: 'scheme:view',
  'purchase-orders': 'purchase:view',
  'goods-receipts': 'purchase:view',
  'purchase-invoices': 'purchase:view',
  stock: 'inventory:view',
  warehouses: 'warehouse:view',
  adjustments: 'inventory:view',
  receivables: 'collection:view',
  payables: 'accounting:view',
  journal: 'accounting:view',
  claims: 'claim:view',
  companies: 'company:view',
  staff: 'staff:view',
  'price-lists': 'product:view',
  targets: 'target:view',
  audit: 'audit:view',
  approvals: 'approval:act',
  users: 'user:view',
  plans: 'platform:manage',
  support: 'platform:manage',
  'portal-orders': 'portal:order',
  'portal-catalog': 'portal:order',
  suppliers: 'supplier:view',
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  const { resource } = await params;
  const config = resources[resource];
  if (!config) {
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Unknown list resource' } }, { status: 404 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } }, { status: 401 });
  }

  try {
    const { user } = await authenticateToken(token);
    if (config.scope === 'platform' && !user.isPlatformAdmin) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'Platform admin required' } }, { status: 403 });
    }
    const tenantId = user.tenantId;
    if (config.scope !== 'platform' && !tenantId) {
      return Response.json({ error: { code: 'FORBIDDEN', message: 'An organization context is required' } }, { status: 403 });
    }
    const denied = denyPermission(user.permissions, resourcePermissions[resource] ?? []);
    if (denied) return denied;

    const q = parseListQuery(searchParamsToObject(request));
    return await withTenantClient(
      {
        tenantId: config.scope === 'platform' ? null : tenantId,
        platformAdmin: user.isPlatformAdmin,
      },
      async (client) => {
        const values: unknown[] = [];
        const conditions: string[] = [];

        if (config.scope !== 'platform') {
          values.push(tenantId);
          const tokens = config.from.trim().split(/\s+/);
          const alias = tokens.length > 1 && !['left', 'join', 'inner'].includes(tokens[1]) ? tokens[1] : tokens[0];
          conditions.push(`${alias}.tenant_id = $${values.length}`);
        }
        if (config.scope === 'retailer') {
          if (!user.retailerId) {
            return Response.json({ error: { code: 'FORBIDDEN', message: 'Retailer access required' } }, { status: 403 });
          }
          const filterColumn = retailerColumn[resource];
          if (filterColumn) {
            values.push(user.retailerId);
            conditions.push(`${filterColumn} = $${values.length}`);
          }
        }
        if (config.baseWhere) conditions.push(config.baseWhere);
        if (q.search && config.search?.length) {
          values.push(`%${q.search}%`);
          const placeholder = `$${values.length}`;
          conditions.push(`(${config.search.map((column) => `${column} ilike ${placeholder}`).join(' or ')})`);
        }
        const where = conditions.length ? `where ${conditions.join(' and ')}` : '';

        const count = await client.query<{ total: number }>(
          `select count(*)::int as total from ${config.from} ${where}`,
          values,
        );
        const groupBy = config.groupBy ? `group by ${config.groupBy}` : '';
        const rows = await client.query(
          `select ${config.select} from ${config.from} ${where} ${groupBy}
           order by ${config.order}
           limit $${values.length + 1} offset $${values.length + 2}`,
          [...values, q.pageSize, q.offset],
        );

        return Response.json({
          data: rows.rows.map(config.map),
          meta: { page: q.page, pageSize: q.pageSize, total: count.rows[0]?.total ?? 0 },
        });
      },
    );
  } catch (e) {
    console.error(`[lists:${resource}] failed`, e);
    return Response.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, { status: 500 });
  }
}
