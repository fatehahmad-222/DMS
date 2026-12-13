import { evaluateSchemes, computeIncentive, type CartLine, type SchemeDefinition } from '@dms/shared';
import type { Client } from 'pg';
import { hashPassword } from '../password.js';
import {
  addDays, dayOfWeek, eachDate, insertRows, monthEnd, monthKey, roundTo,
  SeededRandom, timestamp, uuidFor, type Row,
} from '../seed-support.js';

const TENANT_ID = uuidFor('tenant');
const START = '2026-09-01';
const END = '2026-12-12';
const AS_OF = '2026-12-13';
const OPENING_DATE = '2026-08-31';
const PASSWORD = 'Demo@12345';

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
const round4 = (value: number): number => Math.round((value + Number.EPSILON) * 10000) / 10000;

interface Ref { id: string; code: string; name: string }

interface ProductRec {
  id: string; code: string; name: string; companyId: string; companyIndex: number;
  brandId: string; categoryId: string; taxGroupId: string; taxRate: number;
  mrp: number; tradePrice: number; purchasePrice: number; packSize: number;
  trackBatch: boolean; goodBatchId: string | null; goodBatchNo: string | null;
  goodExpiry: string | null; expiredBatchId: string | null; expiredBatchNo: string | null;
}

interface RetailerRec {
  id: string; code: string; name: string; routeId: string; routeIndex: number;
  outletClass: string; channelId: string; creditDays: number; creditLimit: number;
  priceListId: string; staffId: string; portalUserId: string | null;
  balance: number; invoices: InvoiceRec[];
}

interface StaffRec {
  id: string; code: string; fullName: string; roleType: string;
  userId: string | null; teamId: string | null; reportsToId: string | null;
  commissionPlanId: string | null;
}

interface RouteRec {
  id: string; code: string; name: string; staffId: string; visitDays: number[];
  townId: string; retailerIds: string[];
}

interface CompanyRec {
  id: string; code: string; name: string; supplierId: string;
  paymentTermsDays: number; claimDeadlineDays: number; balance: number;
}

interface InvoiceLineRec {
  id: string; productId: string; uom: string; qty: number; qtyBase: number;
  unitPrice: number; discountPct: number; discountAmount: number; schemeDiscount: number;
  taxRate: number; taxAmount: number; lineTotal: number; costPrice: number;
  costTotal: number; batchId: string | null;
}

interface InvoiceRec {
  id: string; invoiceNo: string; invoiceDate: string; dueDate: string;
  retailerId: string; routeId: string; staffId: string; priceListId: string;
  source: string; subtotal: number; discountAmount: number; schemeDiscount: number;
  taxAmount: number; freightAmount: number; total: number; paidAmount: number;
  creditNoteAmount: number; balance: number; costTotal: number; journalEntryId: string;
  deliveryStatus: string; status: string; lines: InvoiceLineRec[];
  tripId: string | null; createdAt: string;
}

type JournalLine = {
  account: string; debit?: number; credit?: number; description: string;
  partyType?: string | null; partyId?: string | null; companyId?: string | null;
  routeId?: string | null; staffId?: string | null;
};

export async function seedDemo(client: Client): Promise<{ message: string; counts: Record<string, number> }> {
  const rng = new SeededRandom(0x51ee7);
  const counts: Record<string, number> = {};
  await client.query('begin');
  try {
    const existing = await client.query<{ count: string }>("select count(*)::text as count from tenants where code = 'DEMO'");
    if (existing.rows[0]?.count !== '0') {
      await client.query('rollback');
      return { message: 'demo tenant already present', counts };
    }

    const plan = (await client.query<{ id: string }>("select id from plans where code = 'growth'")).rows[0]!;

    await client.query(
      `insert into tenants (id, code, name, legal_name, ntn, strn, email, phone, address, city, status, plan_id, trial_ends_at, settings, branding)
       values ($1,'DEMO','Fateh Distributors (Pvt) Ltd','Fateh Distributors Private Limited','1234567-8','3277876123456',
               'admin@fatehdist.demo','+92-42-35761234','12-B, Gulberg III','Lahore','active',$2,'2027-01-31',$3,$4)`,
      [
        TENANT_ID,
        plan.id,
        JSON.stringify({
          currency: 'PKR', fiscal_year_start_month: 7, credit_mode: 'warn', negative_stock: false,
          backdating_days: 7, valuation_method: 'fifo', invoice_rounding: 'line',
          further_tax_enabled: false, payment_terms_days: 0,
          features: { company_portal: true, field_app: true, retailer_portal: true },
        }),
        JSON.stringify({ primary: '#0f766e', accent: '#f59e0b' }),
      ],
    );
    await client.query('select provision_tenant($1)', [TENANT_ID]);

    const queryRefs = async (table: string): Promise<Map<string, Ref>> => {
      const result = await client.query<Ref>(`select id, code, name from ${table} where tenant_id = $1`, [TENANT_ID]);
      return new Map(result.rows.map((row) => [row.code, row]));
    };
    const roles = await queryRefs('roles');
    const accounts = await queryRefs('ledger_accounts');
    const taxGroups = await queryRefs('tax_groups');
    const channels = await queryRefs('channels');
    const reasons = await queryRefs('reasons');
    const expenseHeads = await queryRefs('expense_heads');

    const branch = (await client.query<{ id: string }>("select id from branches where tenant_id = $1 and code = 'HO'", [TENANT_ID])).rows[0]!;
    const warehouse = (await client.query<{ id: string }>("select id from warehouses where tenant_id = $1 and code = 'MAIN'", [TENANT_ID])).rows[0]!;
    const numberSeries = new Map(
      (await client.query<{ doc_type: string; prefix: string; next_number: number; padding: number }>(
        'select doc_type, prefix, next_number, padding from number_series where tenant_id = $1', [TENANT_ID],
      )).rows.map((row) => [row.doc_type, { ...row }]),
    );
    const nextNo = (docType: string): string => {
      const series = numberSeries.get(docType);
      if (!series) throw new Error(`Number series ${docType} is missing`);
      const value = `${series.prefix}${String(series.next_number).padStart(series.padding, '0')}`;
      series.next_number += 1;
      return value;
    };

    const userIdByKey = new Map<string, string>();
    const userRows: Row[] = [];
    const userRoleRows: Row[] = [];
    const userDefs = [
      { key: 'owner', email: 'owner@demo.dms', name: 'Ayesha Khan', role: 'owner' },
      { key: 'gm', email: 'gm@demo.dms', name: 'Imran Malik', role: 'gm' },
      { key: 'accountant', email: 'accounts@demo.dms', name: 'Nadia Siddiqui', role: 'accountant' },
      { key: 'store', email: 'store@demo.dms', name: 'Rashid Ali', role: 'store_keeper' },
      { key: 'supervisor', email: 'supervisor@demo.dms', name: 'Faisal Mehmood', role: 'sales_supervisor' },
      { key: 'booker1', email: 'booker1@demo.dms', name: 'Zubair Ahmed', role: 'order_booker' },
      { key: 'booker2', email: 'booker2@demo.dms', name: 'Hamza Riaz', role: 'order_booker' },
      { key: 'delivery', email: 'delivery@demo.dms', name: 'Bilal Hussain', role: 'delivery_man' },
      { key: 'recovery', email: 'recovery@demo.dms', name: 'Salman Yousaf', role: 'recovery_officer' },
      { key: 'auditor', email: 'auditor@demo.dms', name: 'Mariam Tariq', role: 'auditor' },
      { key: 'retailer', email: 'retailer@demo.dms', name: 'Al-Madina Store', role: 'retailer' },
    ];
    for (const def of userDefs) {
      const id = uuidFor(`user-${def.key}`);
      userIdByKey.set(def.key, id);
      const salt = uuidFor(`salt-${def.key}`).replace(/-/g, '').slice(0, 32);
      userRows.push({
        id, tenant_id: TENANT_ID, email: def.email, full_name: def.name,
        password_hash: hashPassword(PASSWORD, salt), locale: 'en', status: 'active',
        is_platform_admin: false, must_change_password: false,
      });
      const role = roles.get(def.role)!;
      userRoleRows.push({ tenant_id: TENANT_ID, user_id: id, role_id: role.id, created_by: userIdByKey.get('owner') });
    }
    userRows.push({
      id: uuidFor('user-platform'), tenant_id: null, email: 'platform@demo.dms',
      full_name: 'Platform Support',
      password_hash: hashPassword(PASSWORD, uuidFor('salt-platform').replace(/-/g, '').slice(0, 32)),
      locale: 'en', status: 'active', is_platform_admin: true, must_change_password: false,
    });

    const managerId = uuidFor('staff-manager');
    const accountantStaffId = uuidFor('staff-accountant');
    const storeStaffId = uuidFor('staff-store');
    const supervisorA = uuidFor('staff-supervisor-a');
    const supervisorB = uuidFor('staff-supervisor-b');
    const bookerIds = [1, 2, 3, 4, 5].map((index) => uuidFor(`staff-booker-${index}`));
    const deliveryStaffId = uuidFor('staff-delivery');
    const recoveryStaffId = uuidFor('staff-recovery');
    const teamNorth = uuidFor('team-north');
    const teamSouth = uuidFor('team-south');

    const staffRecs: StaffRec[] = [
      { id: managerId, code: 'EMP-001', fullName: 'Imran Malik', roleType: 'manager', userId: userIdByKey.get('gm')!, teamId: null, reportsToId: null, commissionPlanId: null },
      { id: accountantStaffId, code: 'EMP-002', fullName: 'Nadia Siddiqui', roleType: 'accountant', userId: userIdByKey.get('accountant')!, teamId: null, reportsToId: managerId, commissionPlanId: null },
      { id: storeStaffId, code: 'EMP-003', fullName: 'Rashid Ali', roleType: 'store_keeper', userId: userIdByKey.get('store')!, teamId: null, reportsToId: managerId, commissionPlanId: null },
      { id: supervisorA, code: 'EMP-004', fullName: 'Faisal Mehmood', roleType: 'supervisor', userId: userIdByKey.get('supervisor')!, teamId: teamNorth, reportsToId: managerId, commissionPlanId: null },
      { id: supervisorB, code: 'EMP-005', fullName: 'Sana Javed', roleType: 'supervisor', userId: null, teamId: teamSouth, reportsToId: managerId, commissionPlanId: null },
      ...bookerIds.map((id, index) => ({
        id, code: `EMP-0${6 + index}`,
        fullName: ['Zubair Ahmed', 'Hamza Riaz', 'Usman Ghani', 'Tariq Jameel', 'Adnan Qureshi'][index]!,
        roleType: 'order_booker',
        userId: index === 0 ? userIdByKey.get('booker1')! : index === 1 ? userIdByKey.get('booker2')! : null,
        teamId: index < 3 ? teamNorth : teamSouth,
        reportsToId: index < 3 ? supervisorA : supervisorB,
        commissionPlanId: null,
      })),
      { id: deliveryStaffId, code: 'EMP-011', fullName: 'Bilal Hussain', roleType: 'delivery_man', userId: userIdByKey.get('delivery')!, teamId: teamSouth, reportsToId: supervisorB, commissionPlanId: null },
      { id: recoveryStaffId, code: 'EMP-012', fullName: 'Salman Yousaf', roleType: 'recovery_officer', userId: userIdByKey.get('recovery')!, teamId: teamSouth, reportsToId: managerId, commissionPlanId: null },
    ];
    const staffRows: Row[] = staffRecs.map((staff, index) => ({
      id: staff.id, tenant_id: TENANT_ID, user_id: staff.userId, branch_id: branch.id,
      team_id: staff.teamId, reports_to_id: staff.reportsToId, code: staff.code,
      full_name: staff.fullName, designation: staff.roleType.replace(/_/g, ' '),
      role_type: staff.roleType,
      phone: `03${rng.int(10, 49)}-${rng.int(1000000, 9999999)}`,
      cnic: `35202-${String(rng.int(1000000, 9999999))}-${index % 9 + 1}`,
      join_date: addDays(START, -rng.int(180, 1200)),
      is_active: true, created_by: userIdByKey.get('owner'),
    }));
    const teamRows: Row[] = [
      { id: teamNorth, tenant_id: TENANT_ID, name: 'North Lahore Sales Team', leader_staff_id: supervisorA, is_active: true },
      { id: teamSouth, tenant_id: TENANT_ID, name: 'South Lahore Sales Team', leader_staff_id: supervisorB, is_active: true },
    ];

    const areaNames = ['Gulberg', 'Johar Town', 'DHA', 'Model Town', 'Cantt', 'Walled City'];
    const townNames = [
      'Gulberg III', 'Garden Town', 'Johar Town', 'Wapda Town', 'DHA Phase 5', 'DHA Phase 8',
      'Model Town', 'Faisal Town', 'Cantt Bazaar', 'Shadman', 'Iqbal Town', 'Raiwind',
    ];
    const areaRows: Row[] = areaNames.map((name, index) => ({
      id: uuidFor(`area-${index}`), tenant_id: TENANT_ID,
      code: `AR-${String(index + 1).padStart(2, '0')}`, name, city: 'Lahore',
    }));
    const townRows: Row[] = townNames.map((name, index) => ({
      id: uuidFor(`town-${index}`), tenant_id: TENANT_ID,
      area_id: uuidFor(`area-${Math.floor(index / 2)}`),
      code: `TW-${String(index + 1).padStart(2, '0')}`, name,
    }));

    const vehicleRows: Row[] = [
      { id: uuidFor('vehicle-1'), tenant_id: TENANT_ID, branch_id: branch.id, code: 'VAN-01', registration: 'LEB-2345', type: 'van', capacity: 1200, driver_staff_id: deliveryStaffId, is_active: true },
      { id: uuidFor('vehicle-2'), tenant_id: TENANT_ID, branch_id: branch.id, code: 'VAN-02', registration: 'LEB-8891', type: 'van', capacity: 1200, driver_staff_id: deliveryStaffId, is_active: true },
      { id: uuidFor('vehicle-3'), tenant_id: TENANT_ID, branch_id: branch.id, code: 'TRUCK-01', registration: 'TKB-1122', type: 'truck', capacity: 6000, driver_staff_id: deliveryStaffId, is_active: true },
    ];

    const routeNames = [
      'Gulberg Main', 'Garden Town', 'Johar Town A', 'Johar Town B', 'Wapda Town',
      'DHA Phase 5', 'DHA Phase 8', 'Model Town', 'Faisal Town', 'Cantt Market',
      'Shadman', 'Iqbal Town', 'Raiwind Road', 'Township', 'Green Town',
    ];
    const visitPatterns = [[1, 4], [2, 5], [3, 6], [1, 5], [2, 6], [3, 4]];
    const routeRecs: RouteRec[] = routeNames.map((name, index) => ({
      id: uuidFor(`route-${index}`), code: `RT-${String(index + 1).padStart(2, '0')}`,
      name, staffId: bookerIds[index % bookerIds.length]!,
      visitDays: visitPatterns[index % visitPatterns.length]!,
      townId: uuidFor(`town-${index % townNames.length}`), retailerIds: [],
    }));
    const routeRows: Row[] = routeRecs.map((route) => ({
      id: route.id, tenant_id: TENANT_ID, branch_id: branch.id, town_id: route.townId,
      salesman_staff_id: route.staffId, code: route.code, name: `${route.name} Route`,
      visit_days: route.visitDays, visit_frequency: 'weekly', is_active: true,
      created_by: userIdByKey.get('owner'),
    }));
    const vanWarehouseRows: Row[] = [
      { id: uuidFor('warehouse-van-1'), tenant_id: TENANT_ID, branch_id: branch.id, code: 'VAN-01-WH', name: 'Van 1 Stock', type: 'van', vehicle_id: uuidFor('vehicle-1'), is_active: true },
      { id: uuidFor('warehouse-van-2'), tenant_id: TENANT_ID, branch_id: branch.id, code: 'VAN-02-WH', name: 'Van 2 Stock', type: 'van', vehicle_id: uuidFor('vehicle-2'), is_active: true },
    ];

    const companyDefs = [
      { code: 'UNL', name: 'Unilever Pakistan', short: 'Unilever', terms: 15, claimDays: 30, city: 'Karachi' },
      { code: 'NES', name: 'Nestle Pakistan', short: 'Nestle', terms: 30, claimDays: 45, city: 'Lahore' },
      { code: 'PEP', name: 'PepsiCo Pakistan', short: 'PepsiCo', terms: 15, claimDays: 30, city: 'Lahore' },
      { code: 'NAT', name: 'National Foods', short: 'National', terms: 45, claimDays: 60, city: 'Karachi' },
    ];
    const companyRows: Row[] = [];
    const supplierRows: Row[] = [];
    const companyRecs: CompanyRec[] = [];
    for (const [index, company] of companyDefs.entries()) {
      const id = uuidFor(`company-${index}`);
      const supplierId = uuidFor(`supplier-${index}`);
      companyRows.push({
        id, tenant_id: TENANT_ID, code: company.code, name: company.name,
        short_name: company.short,
        contact_person: ['Junaid Iqbal', 'Sadaf Noor', 'Kashif Raza', 'Areeba Shah'][index],
        phone: `021-${rng.int(1000000, 9999999)}`,
        email: `accounts@${company.code.toLowerCase()}.demo`,
        ntn: `${rng.int(1000000, 9999999)}-${index % 9 + 1}`,
        strn: `32${rng.int(10000000, 99999999)}`,
        address: `${rng.int(10, 200)} Industrial Area`, city: company.city,
        territory: 'Central', payment_terms_days: company.terms,
        claim_deadline_days: company.claimDays,
        bank_details: JSON.stringify({ bank: 'HBL', account: `PK36HABB0000${rng.int(100000000, 999999999)}` }),
        status: 'active',
      });
      supplierRows.push({
        id: supplierId, tenant_id: TENANT_ID, code: `SUP-${company.code}`,
        name: `${company.name} - Supplies`, contact_person: 'Company Accounts',
        phone: `021-${rng.int(1000000, 9999999)}`, payment_terms_days: company.terms, status: 'active',
      });
      companyRecs.push({
        id, code: company.code, name: company.name, supplierId,
        paymentTermsDays: company.terms, claimDeadlineDays: company.claimDays, balance: 0,
      });
    }

    const categoryNames: Array<[string, string]> = [
      ['HC', 'Hair Care'], ['PC', 'Personal Care'], ['BV', 'Beverages'], ['SN', 'Snacks'],
      ['FD', 'Foods'], ['SP', 'Spices'], ['JM', 'Jams'], ['TE', 'Tea'], ['DY', 'Dairy'],
      ['CF', 'Confectionery'], ['HH', 'Household'], ['OT', 'Other'],
    ];
    const categoryRows: Row[] = categoryNames.map(([code, name]) => ({
      id: uuidFor(`category-${code}`), tenant_id: TENANT_ID, code, name,
    }));
    const categoryId = new Map(categoryRows.map((row) => [row.code as string, row.id as string]));

    const brandDefs = [
      { code: 'SUN', name: 'Sunsilk', urdu: 'Sun Silk', company: 0, category: 'HC', forms: ['Shampoo', 'Conditioner', 'Hair Oil', 'Styling Gel'] },
      { code: 'LIF', name: 'Lifebuoy', urdu: 'Lifebuoy', company: 0, category: 'PC', forms: ['Soap', 'Hand Wash', 'Face Wash', 'Shower Gel'] },
      { code: 'NESC', name: 'Nescafe', urdu: 'Nescafe', company: 1, category: 'TE', forms: ['Classic Coffee', 'Gold Coffee', 'Latte', '3 in 1'] },
      { code: 'MAG', name: 'Maggi', urdu: 'Maggi', company: 1, category: 'FD', forms: ['Noodles', 'Masala', 'Sauce', 'Soup'] },
      { code: 'PEP', name: 'Pepsi', urdu: 'Pepsi', company: 2, category: 'BV', forms: ['Cola', 'Diet Cola', 'Mango', 'Lemon'] },
      { code: 'LAY', name: 'Lays', urdu: 'Lays', company: 2, category: 'SN', forms: ['Masala Chips', 'Salt Chips', 'Cream Onion', 'Chilli Chips'] },
      { code: 'NAT', name: 'National', urdu: 'National', company: 3, category: 'SP', forms: ['Chilli Powder', 'Turmeric', 'Garam Masala', 'Cumin'] },
      { code: 'NATJ', name: 'National Jams', urdu: 'National Jams', company: 3, category: 'JM', forms: ['Mixed Fruit Jam', 'Mango Jam', 'Strawberry Jam', 'Orange Marmalade'] },
    ];
    const brandRows: Row[] = brandDefs.map((brand) => ({
      id: uuidFor(`brand-${brand.code}`), tenant_id: TENANT_ID,
      company_id: uuidFor(`company-${brand.company}`), code: `BR-${brand.code}`,
      name: brand.name, is_active: true,
    }));

    const sizes = ['70ml', '100ml', '120ml', '150ml', '175ml', '200ml', '250ml', '300g', '400g', '500g', '750ml', '1kg'];
    const productRows: Row[] = [];
    const batchRows: Row[] = [];
    const uomRows: Row[] = [];
    const productRecs: ProductRec[] = [];
    const productsByCompany = new Map<string, ProductRec[]>();
    for (const [companyIndex, company] of companyRecs.entries()) {
      const brands = brandDefs.filter((brand) => brand.company === companyIndex);
      const localProducts: ProductRec[] = [];
      for (let index = 0; index < 30; index += 1) {
        const brand = brands[index % brands.length]!;
        const form = brand.forms[index % brand.forms.length]!;
        const size = sizes[(index + companyIndex) % sizes.length]!;
        const code = `${company.code}-${String(index + 1).padStart(3, '0')}`;
        const id = uuidFor(`product-${code}`);
        const categoryIndex = categoryNames.findIndex(([cat]) => cat === brand.category);
        const baseMrp = [420, 300, 160, 120, 280, 210, 320, 650, 380, 90, 260, 200][categoryIndex] ?? 250;
        const mrp = roundTo(baseMrp * rng.float(0.75, 1.6) + (index % 5) * 10, 5);
        const tradePrice = round2(mrp * rng.float(0.84, 0.92));
        const purchasePrice = round2(tradePrice * rng.float(0.8, 0.87));
        const packSize = [12, 24, 6, 12][index % 4]!;
        const taxCode = index % 17 === 0 ? 'GST0' : index % 19 === 0 ? 'EXEMPT' : index % 23 === 0 ? 'FED16' : 'GST18';
        const taxRate = taxCode === 'GST18' ? 18 : taxCode === 'FED16' ? 16 : 0;
        const trackBatch = index % 6 === 0 || index % 23 === 0;
        const goodBatchId = trackBatch ? uuidFor(`batch-good-${code}`) : null;
        const goodBatchNo = trackBatch ? `B-${code}-A` : null;
        const goodExpiry = trackBatch ? (index % 13 === 0 ? addDays(AS_OF, rng.int(20, 70)) : addDays(START, rng.int(120, 300))) : null;
        const expiredBatchId = index % 23 === 0 ? uuidFor(`batch-expired-${code}`) : null;
        const expiredBatchNo = expiredBatchId ? `B-${code}-EXP` : null;
        const product: ProductRec = {
          id, code, name: `${brand.name} ${form} ${size}`, companyId: company.id, companyIndex,
          brandId: uuidFor(`brand-${brand.code}`), categoryId: categoryId.get(brand.category)!,
          taxGroupId: taxGroups.get(taxCode)!.id, taxRate, mrp, tradePrice, purchasePrice,
          packSize, trackBatch, goodBatchId, goodBatchNo, goodExpiry, expiredBatchId, expiredBatchNo,
        };
        productRecs.push(product);
        localProducts.push(product);
        productRows.push({
          id, tenant_id: TENANT_ID, company_id: company.id, brand_id: product.brandId,
          category_id: product.categoryId, tax_group_id: product.taxGroupId, code,
          name: product.name, name_ur: `${brand.urdu} ${brand.category} ${size}`,
          barcode: `8964${String(100000000 + companyIndex * 1000 + index).padStart(9, '0')}`,
          base_uom: 'PCS', pack_size: packSize, mrp, purchase_price: purchasePrice,
          trade_price: tradePrice, retailer_margin_pct: round2(rng.float(5, 14)),
          track_batch: trackBatch, track_expiry: trackBatch,
          shelf_life_days: trackBatch ? 365 : null,
          min_stock: packSize * 20, reorder_level: packSize * 40, max_stock: packSize * 800,
          status: 'active', metadata: JSON.stringify({ demo: true }),
        });
        uomRows.push({
          id: uuidFor(`uom-${code}-ctn`), tenant_id: TENANT_ID, product_id: id,
          name: 'CTN', factor: packSize, sale_price: round2(tradePrice * packSize),
          is_default_sale: true,
        });
        if (trackBatch) {
          batchRows.push({
            id: goodBatchId, tenant_id: TENANT_ID, product_id: id, batch_no: goodBatchNo,
            mfg_date: addDays(START, -rng.int(20, 150)), expiry_date: goodExpiry,
            cost_price: purchasePrice, status: 'active',
          });
        }
        if (expiredBatchId) {
          batchRows.push({
            id: expiredBatchId, tenant_id: TENANT_ID, product_id: id, batch_no: expiredBatchNo,
            mfg_date: addDays(AS_OF, -rng.int(230, 400)), expiry_date: '2026-10-15',
            cost_price: purchasePrice, status: 'expired',
          });
        }
      }
      productsByCompany.set(company.id, localProducts);
    }

    const priceListDefs = [
      { code: 'GEN', name: 'General Price List', outletClass: null as string | null, routeId: null as string | null, factor: 1 },
      { code: 'CLASS-A', name: 'Class A Outlets', outletClass: 'A', routeId: null as string | null, factor: 0.98 },
      { code: 'ROUTE-01', name: 'Gulberg Route Special', outletClass: null as string | null, routeId: routeRecs[0]!.id, factor: 0.985 },
    ];
    const priceListRows: Row[] = [];
    const priceListItems: Row[] = [];
    const priceListIdByCode = new Map<string, string>();
    for (const def of priceListDefs) {
      const id = uuidFor(`price-list-${def.code}`);
      priceListIdByCode.set(def.code, id);
      priceListRows.push({
        id, tenant_id: TENANT_ID, code: def.code, name: def.name,
        outlet_class: def.outletClass, route_id: def.routeId,
        valid_from: START, status: 'active', created_by: userIdByKey.get('owner'),
      });
      for (const product of productRecs) {
        priceListItems.push({
          id: uuidFor(`price-item-${def.code}-${product.code}`),
          tenant_id: TENANT_ID, price_list_id: id, product_id: product.id, uom: 'CTN',
          price: round2(product.tradePrice * product.packSize * def.factor),
          min_price: round2(product.tradePrice * product.packSize * def.factor * 0.9),
          max_discount_pct: 8,
        });
      }
    }
    const generalPriceListId = priceListIdByCode.get('GEN')!;

    const schemeDefs: SchemeDefinition[] = [];
    const schemeRows: Row[] = [];
    const schemeRuleRows: Row[] = [];
    const addScheme = (
      code: string, name: string, company: CompanyRec, schemeType: SchemeDefinition['schemeType'],
      fundingSource: SchemeDefinition['fundingSource'], companySharePct: number, description: string,
      rules: Array<Omit<SchemeDefinition['rules'][number], 'id'> & { id?: string }>,
      conditions: SchemeDefinition['conditions'] = {},
    ): SchemeDefinition => {
      const id = uuidFor(`scheme-${code}`);
      const builtRules = rules.map((rule, index) => ({ ...rule, id: rule.id ?? uuidFor(`scheme-rule-${code}-${index}`) }));
      schemeRows.push({
        id, tenant_id: TENANT_ID, company_id: company.id, code, name, description,
        scheme_type: schemeType, funding_source: fundingSource, company_share_pct: companySharePct,
        priority: schemeType === 'cash' ? 20 : 100, stackable: schemeType !== 'cash',
        apply_discount: true, start_date: START, end_date: '2026-12-31',
        conditions: JSON.stringify(conditions), status: 'active',
        created_by: userIdByKey.get('owner'),
      });
      for (const rule of builtRules) {
        schemeRuleRows.push({
          id: rule.id, tenant_id: TENANT_ID, scheme_id: id, rule_type: rule.ruleType,
          product_id: rule.productId ?? null, brand_id: rule.brandId ?? null,
          category_id: rule.categoryId ?? null, min_qty: rule.minQty ?? null,
          max_qty: rule.maxQty ?? null, min_value: rule.minValue ?? null, uom: rule.uom ?? null,
          benefit_type: rule.benefitType ?? null, benefit_value: rule.benefitValue ?? null,
          free_product_id: rule.freeProductId ?? null, free_qty: rule.freeQty ?? null,
          slab_order: rule.slabOrder ?? 0,
        });
      }
      const definition: SchemeDefinition = {
        id, code, name, companyId: company.id, schemeType, fundingSource,
        companySharePct, priority: schemeType === 'cash' ? 20 : 100,
        stackable: schemeType !== 'cash', applyDiscount: true,
        startDate: START, endDate: '2026-12-31', status: 'active',
        conditions, rules: builtRules,
      };
      schemeDefs.push(definition);
      return definition;
    };

    const unl = companyRecs[0]!;
    const nes = companyRecs[1]!;
    const pep = companyRecs[2]!;
    const nat = companyRecs[3]!;
    addScheme('UNL-5', 'Unilever 5% Trade Offer', unl, 'percent', 'company', 100,
      'Company-funded 5% trade discount on Unilever lines',
      [{ ruleType: 'benefit', benefitType: 'percent', benefitValue: 5 }],
      { companyIds: [unl.id] });
    addScheme('NES-2', 'Nestle 2% Volume Offer', nes, 'percent', 'company', 100,
      'Company-funded 2% volume discount on Nestle lines',
      [{ ruleType: 'benefit', benefitType: 'percent', benefitValue: 2 }],
      { companyIds: [nes.id] });
    const freeGoodsProduct = productsByCompany.get(nes.id)![0]!;
    addScheme('NES-FG', 'Nestle Buy 5 Get 1', nes, 'free_goods', 'company', 100,
      'Buy five Nestle units, get one Nescafe unit free',
      [
        { ruleType: 'qualify', minQty: 5 },
        { ruleType: 'benefit', benefitType: 'free_qty', minQty: 5, freeQty: 1, freeProductId: freeGoodsProduct.id },
      ],
      { companyIds: [nes.id] });
    addScheme('PEP-3', 'PepsiCo Trade Discount', pep, 'trade', 'company', 100,
      'Trade discount for Class A and B outlets on PepsiCo lines',
      [{ ruleType: 'benefit', benefitType: 'percent', benefitValue: 3 }],
      { companyIds: [pep.id], outletClasses: ['A', 'B'] });
    addScheme('PEP-CASH', 'PepsiCo Cash Discount', pep, 'cash', 'distributor', 0,
      'Distributor-funded 2% cash discount on PepsiCo lines',
      [{ ruleType: 'benefit', benefitType: 'percent', benefitValue: 2 }],
      { companyIds: [pep.id] });
    addScheme('NAT-SLAB', 'National Foods Value Slabs', nat, 'slab', 'company', 100,
      '2% above Rs 3,000 and 4% above Rs 12,000 of National Foods lines',
      [
        { ruleType: 'benefit', benefitType: 'percent', benefitValue: 2, minValue: 3000, slabOrder: 1 },
        { ruleType: 'benefit', benefitType: 'percent', benefitValue: 4, minValue: 12000, slabOrder: 2 },
      ],
      { companyIds: [nat.id] });

    const incentivePlanId = uuidFor('incentive-plan-booker');
    const incentivePlanRows: Row[] = [{
      id: incentivePlanId, tenant_id: TENANT_ID, code: 'BOOKER-SLAB',
      name: 'Order Booker Monthly Slab', plan_type: 'slab',
      config: JSON.stringify({
        slabs: [
          { min: 0, max: 1500000, percent: 0.2 },
          { min: 1500000, max: 3000000, percent: 0.5 },
          { min: 3000000, percent: 0.8 },
        ],
      }),
      effective_from: START, is_active: true, created_by: userIdByKey.get('owner'),
    }];
    for (const staff of staffRecs) {
      if (staff.roleType === 'order_booker') staff.commissionPlanId = incentivePlanId;
    }

    const targetRows: Row[] = [];
    const monthStarts = ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'];
    for (const [companyIndex, company] of companyRecs.entries()) {
      for (const [monthIndex, periodStart] of monthStarts.entries()) {
        const periodEnd = monthEnd(periodStart);
        const base = [3200000, 2400000, 2800000, 1600000][companyIndex]!;
        const seasonal = [1, 1.08, 1.12, 0.92][monthIndex]!;
        targetRows.push({
          id: uuidFor(`target-company-${company.code}-${monthIndex}`), tenant_id: TENANT_ID,
          name: `${company.code} monthly value target - ${monthKey(periodStart)}`, period_start: periodStart,
          period_end: periodEnd, scope_type: 'company', scope_id: company.id, target_type: 'value',
          target_value: round2(base * seasonal),
          weekly_phasing: JSON.stringify([0.22, 0.24, 0.27, 0.27]),
          created_by: userIdByKey.get('gm'),
        });
      }
    }
    for (const [bookerIndex, staff] of staffRecs.filter((s) => s.roleType === 'order_booker').entries()) {
      for (const [monthIndex, periodStart] of monthStarts.entries()) {
        targetRows.push({
          id: uuidFor(`target-booker-${bookerIndex}-${monthIndex}`), tenant_id: TENANT_ID,
          name: `${staff.fullName} monthly sales target - ${monthKey(periodStart)}`,
          period_start: periodStart, period_end: monthEnd(periodStart),
          scope_type: 'salesman', scope_id: staff.id, target_type: 'value',
          target_value: round2([1900000, 1750000, 1600000, 1450000, 1300000][bookerIndex]! * (1 + monthIndex * 0.03)),
          weekly_phasing: JSON.stringify([0.22, 0.24, 0.27, 0.27]),
          created_by: userIdByKey.get('gm'),
        });
      }
    }

    const retailerRows: Row[] = [];
    const retailerContactRows: Row[] = [];
    const routeOutletRows: Row[] = [];
    const retailerRecs: RetailerRec[] = [];
    const retailerPrefixes = [
      'Al-Madina', 'Bismillah', 'New Rizwan', 'Al-Noor', 'Faisal', 'Bilal', 'Hassan', 'Gulberg',
      'City', 'Super', 'Metro', 'Saddar', 'Ittefaq', 'Rehmat', 'Noor', 'Shalimar', 'Ravi', 'Canal',
      'Garden', 'Township', 'Green', 'Royal', 'Star', 'Pak', 'Madina', 'Al-Falah', 'Al-Habib',
      'Punjab', 'Karachi', 'Lahore', 'Model', 'Shadman', 'DHA', 'Askari', 'Bahria', 'Cantt',
      'Falettis', 'Liberty', 'Gulshan', 'Iqbal',
    ];
    const retailerSuffixes = ['Store', 'Mart', 'Traders', 'General Store', 'Super Store', 'Cash & Carry', 'Kiryana Store', 'Departmental Store'];
    const channelCodes = ['GT', 'GT', 'GT', 'WS', 'PH', 'MT'];
    for (let index = 0; index < 400; index += 1) {
      const route = routeRecs[index % routeRecs.length]!;
      const code = `RET-${String(index + 1).padStart(4, '0')}`;
      const id = uuidFor(`retailer-${code}`);
      const name = `${retailerPrefixes[index % retailerPrefixes.length]} ${retailerSuffixes[(index + route.name.length) % retailerSuffixes.length]}`;
      const outletClass = index % 11 === 0 ? 'A' : index % 4 === 0 ? 'B' : 'C';
      const channel = channels.get(channelCodes[index % channelCodes.length]!)!;
      const creditDays = index % 5 === 0 ? 30 : index % 3 === 0 ? 15 : 7;
      const creditLimit = round2([150000, 250000, 400000, 600000][index % 4]! * (outletClass === 'A' ? 1.5 : 1));
      const priceListId = outletClass === 'A' ? priceListIdByCode.get('CLASS-A')!
        : route.code === routeRecs[0]!.code ? priceListIdByCode.get('ROUTE-01')!
          : generalPriceListId;
      const portalUserId = index === 0 ? userIdByKey.get('retailer')! : null;
      const status = index % 37 === 0 ? 'blocked' : 'active';
      retailerRows.push({
        id, tenant_id: TENANT_ID, code, name,
        owner_name: ['Muhammad Aslam', 'Ali Raza', 'Naveed Anwar', 'Shahid Iqbal', 'Khalid Mehmood'][index % 5],
        phone: `03${rng.int(10, 49)}-${rng.int(1000000, 9999999)}`,
        email: index % 9 === 0 ? `store${index + 1}@retail.demo` : null,
        address: `${rng.int(1, 500)}-${['A','B','C'][index % 3]}, ${route.name}, Lahore`,
        area_id: townRows[index % townRows.length]!.area_id,
        town_id: route.townId, channel_id: channel.id, outlet_class: outletClass,
        outlet_type: channelCodes[index % channelCodes.length] === 'MT' ? 'supermarket' : 'kiryana',
        route_id: route.id, price_list_id: priceListId,
        assigned_staff_id: route.staffId,
        portal_user_id: portalUserId, credit_limit: status === 'blocked' ? 0 : creditLimit,
        credit_days: creditDays, opening_balance: 0, balance: 0, status,
        notes: index % 29 === 0 ? 'Priority outlet for new launches' : null,
        created_by: userIdByKey.get('owner'),
      });
      route.retailerIds.push(id);
      retailerContactRows.push({
        id: uuidFor(`retailer-contact-${code}`), tenant_id: TENANT_ID, retailer_id: id,
        name: retailerRows[retailerRows.length - 1]!.owner_name!,
        phone: retailerRows[retailerRows.length - 1]!.phone,
        designation: 'Owner', is_primary: true,
      });
      routeOutletRows.push({
        id: uuidFor(`route-outlet-${code}`), tenant_id: TENANT_ID, route_id: route.id,
        retailer_id: id, seq: route.retailerIds.length, is_active: true,
      });
      retailerRecs.push({
        id, code, name, routeId: route.id, routeIndex: index % routeRecs.length,
        outletClass, channelId: channel.id, creditDays, creditLimit,
        priceListId, staffId: route.staffId, portalUserId,
        balance: 0, invoices: [],
      });
    }

    const accountId = (code: string): string => {
      const account = accounts.get(code);
      if (!account) throw new Error(`Ledger account ${code} is missing`);
      return account.id;
    };
    const journalRows: Row[] = [];
    const journalLineRows: Row[] = [];
    const createJournal = (
      entryDate: string, memo: string, sourceType: string, sourceId: string, lines: JournalLine[],
      createdBy = userIdByKey.get('owner'),
    ): string => {
      const id = uuidFor(`journal-${sourceType}-${sourceId}`);
      let totalDebit = 0;
      let totalCredit = 0;
      for (const line of lines) {
        totalDebit += line.debit ?? 0;
        totalCredit += line.credit ?? 0;
        journalLineRows.push({
          id: uuidFor(`journal-line-${sourceType}-${sourceId}-${accountId(line.account)}-${journalLineRows.length}`),
          tenant_id: TENANT_ID, journal_entry_id: id, account_id: accountId(line.account),
          debit: round2(line.debit ?? 0), credit: round2(line.credit ?? 0),
          description: line.description, party_type: line.partyType ?? null,
          party_id: line.partyId ?? null, company_id: line.companyId ?? null,
          route_id: line.routeId ?? null, salesman_staff_id: line.staffId ?? null,
        });
      }
      const debit = round2(totalDebit);
      const credit = round2(totalCredit);
      if (Math.abs(debit - credit) > 0.02) {
        throw new Error(`Journal ${sourceType}/${sourceId} is unbalanced: ${debit} vs ${credit}`);
      }
      journalRows.push({
        id, tenant_id: TENANT_ID, branch_id: branch.id, entry_no: nextNo('journal'),
        entry_date: entryDate, memo, source_type: sourceType, source_id: sourceId,
        status: 'posted', total_debit: debit, total_credit: credit,
        posted_by: createdBy, posted_at: timestamp(entryDate, 18),
        created_by: createdBy,
      });
      return id;
    };

    interface StockKeyState {
      warehouseId: string; product: ProductRec; batchId: string | null;
      qty: number; value: number;
    }
    const stockMoves: Row[] = [];
    const stockState = new Map<string, StockKeyState>();
    const stockKey = (warehouseId: string, productId: string, batchId: string | null): string =>
      `${warehouseId}|${productId}|${batchId ?? 'none'}`;
    const addStockMove = (
      warehouseId: string, product: ProductRec, batchId: string | null, qtyBase: number,
      unitCost: number, movementType: string, refType: string, refId: string, movementDate: string,
      notes?: string,
    ): void => {
      const value = round2(qtyBase * unitCost);
      stockMoves.push({
        id: uuidFor(`stock-${movementType}-${refType}-${refId}-${product.id}-${batchId ?? 'none'}-${stockMoves.length}`),
        tenant_id: TENANT_ID, branch_id: branch.id, warehouse_id: warehouseId,
        product_id: product.id, batch_id: batchId, movement_type: movementType,
        qty_base: round2(qtyBase), unit_cost: unitCost, value, ref_type: refType,
        ref_id: refId, movement_date: movementDate, notes: notes ?? null,
        created_by: userIdByKey.get('store'),
      });
      const key = stockKey(warehouseId, product.id, batchId);
      const state = stockState.get(key) ?? { warehouseId, product, batchId, qty: 0, value: 0 };
      state.qty = round2(state.qty + qtyBase);
      state.value = round2(state.value + value);
      if (state.qty < 0) throw new Error(`Negative stock for ${product.code} at ${movementType}`);
      stockState.set(key, state);
    };
    const stockAvailable = (product: ProductRec, warehouseId: string): number => {
      let qty = 0;
      for (const state of stockState.values()) {
        if (state.warehouseId === warehouseId && state.product.id === product.id) qty += state.qty;
      }
      return round2(qty);
    };
    const stockAvailableForSale = (product: ProductRec, warehouseId: string): number => {
      if (!product.trackBatch || !product.goodBatchId) return stockAvailable(product, warehouseId);
      const state = stockState.get(stockKey(warehouseId, product.id, product.goodBatchId));
      return round2(state?.qty ?? 0);
    };

    const openingJournalLines: JournalLine[] = [];
    let openingValue = 0;
    for (const product of productRecs) {
      const baseQty = product.packSize * rng.int(70, 190);
      const batchId = product.trackBatch ? product.goodBatchId : null;
      addStockMove(warehouse.id, product, batchId, baseQty, product.purchasePrice, 'opening', 'opening', uuidFor('opening'), OPENING_DATE);
      openingValue += round2(baseQty * product.purchasePrice);
      if (product.expiredBatchId) {
        addStockMove(warehouse.id, product, product.expiredBatchId, 48, product.purchasePrice, 'opening', 'opening', uuidFor('opening'), OPENING_DATE);
        openingValue += round2(48 * product.purchasePrice);
      }
    }
    openingJournalLines.push(
      { account: '1200', debit: round2(openingValue), description: 'Opening inventory' },
      { account: '3000', credit: round2(openingValue), description: 'Opening capital' },
    );
    createJournal(OPENING_DATE, 'Opening stock and capital', 'opening', uuidFor('opening'), openingJournalLines);

    const purchaseInvoiceRows: Row[] = [];
    const purchaseLineRows: Row[] = [];
    const purchasePaymentRows: Row[] = [];
    const paymentAllocationRows: Row[] = [];
    const partyLedgerRows: Row[] = [];
    const purchaseDates = ['2026-09-05', '2026-10-06', '2026-11-06', '2026-12-04'];
    for (const [companyIndex, company] of companyRecs.entries()) {
      const products = productsByCompany.get(company.id)!;
      for (const [monthIndex, purchaseDate] of purchaseDates.entries()) {
        const invoiceId = uuidFor(`purchase-invoice-${company.code}-${monthIndex}`);
        const invoiceNo = nextNo('pi');
        const dueDate = addDays(purchaseDate, company.paymentTermsDays);
        const selected = rng.shuffle(products).slice(0, 18);
        let subtotal = 0;
        let taxTotal = 0;
        for (const product of selected) {
          const qtyCtn = rng.int(30, 110);
          const qtyBase = qtyCtn * product.packSize;
          const unitCost = product.purchasePrice;
          const lineTotal = round2(qtyCtn * product.packSize * unitCost);
          const taxAmount = round2(lineTotal * product.taxRate / 100);
          subtotal += lineTotal;
          taxTotal += taxAmount;
          purchaseLineRows.push({
            id: uuidFor(`purchase-line-${invoiceId}-${product.code}`),
            tenant_id: TENANT_ID, purchase_invoice_id: invoiceId, product_id: product.id,
            qty: qtyCtn, unit_cost: unitCost, tax_rate: product.taxRate,
            tax_amount: taxAmount, line_total: lineTotal,
          });
          const batchId = product.trackBatch ? product.goodBatchId : null;
          addStockMove(warehouse.id, product, batchId, qtyBase, unitCost, 'purchase', 'purchase_invoice', invoiceId, purchaseDate);
        }
        const total = round2(subtotal + taxTotal);
        const journalEntryId = createJournal(
          purchaseDate, `Purchase ${invoiceNo} - ${company.name}`, 'purchase_invoice', invoiceId,
          [
            { account: '1200', debit: round2(subtotal), description: 'Inventory received', companyId: company.id },
            { account: '1300', debit: round2(taxTotal), description: 'Input sales tax', companyId: company.id },
            { account: '2000', credit: total, description: `Payable to ${company.name}`, partyType: 'company', partyId: company.id, companyId: company.id },
          ],
        );
        const payShare = ([1, 0.7, 0.45, 0.25][monthIndex] ?? 0.5);
        const paidAmount = round2(total * payShare);
        const balance = round2(total - paidAmount);
        purchaseInvoiceRows.push({
          id: invoiceId, tenant_id: TENANT_ID, branch_id: branch.id, company_id: company.id,
          supplier_id: company.supplierId, invoice_no: invoiceNo,
          supplier_invoice_no: `${company.code}/INV/${monthIndex + 1}/${String(rng.int(1000, 9999))}`,
          invoice_date: purchaseDate, due_date: dueDate,
          status: balance <= 0.01 ? 'paid' : paidAmount > 0 ? 'partially_paid' : 'posted',
          subtotal: round2(subtotal), tax_amount: round2(taxTotal), total,
          paid_amount: paidAmount, balance, journal_entry_id: journalEntryId,
          posted_by: userIdByKey.get('accountant'), posted_at: timestamp(purchaseDate, 15),
          created_by: userIdByKey.get('accountant'),
        });
        partyLedgerRows.push({
          id: uuidFor(`party-ledger-purchase-${invoiceId}`), tenant_id: TENANT_ID,
          party_type: 'company', party_id: company.id, branch_id: branch.id,
          entry_date: purchaseDate, doc_type: 'purchase_invoice', doc_id: invoiceId,
          description: `Purchase ${invoiceNo}`, debit: 0, credit: total, company_id: company.id,
        });
        company.balance = round2(company.balance + total);
        if (paidAmount > 0) {
          const paymentDate = addDays(purchaseDate, Math.min(10, company.paymentTermsDays));
          const paymentId = uuidFor(`party-payment-${invoiceId}`);
          const paymentNo = nextNo('payment');
          const paymentJournalId = createJournal(
            paymentDate, `Payment ${paymentNo} - ${company.name}`, 'party_payment', paymentId,
            [
              { account: '2000', debit: paidAmount, description: `Payment to ${company.name}`, partyType: 'company', partyId: company.id, companyId: company.id },
              { account: '1010', credit: paidAmount, description: `Bank payment ${paymentNo}`, partyType: 'company', partyId: company.id, companyId: company.id },
            ],
          );
          purchasePaymentRows.push({
            id: paymentId, tenant_id: TENANT_ID, branch_id: branch.id, party_type: 'company',
            party_id: company.id, payment_no: paymentNo, payment_date: paymentDate,
            payment_method: 'bank', amount: paidAmount, status: 'posted',
            journal_entry_id: paymentJournalId, created_by: userIdByKey.get('accountant'),
          });
          paymentAllocationRows.push({
            id: uuidFor(`payment-allocation-${invoiceId}`), tenant_id: TENANT_ID,
            payment_id: paymentId, purchase_invoice_id: invoiceId, amount: paidAmount,
          });
          partyLedgerRows.push({
            id: uuidFor(`party-ledger-payment-${invoiceId}`), tenant_id: TENANT_ID,
            party_type: 'company', party_id: company.id, branch_id: branch.id,
            entry_date: paymentDate, doc_type: 'party_payment', doc_id: paymentId,
            description: `Payment ${paymentNo}`, debit: paidAmount, credit: 0, company_id: company.id,
          });
          company.balance = round2(company.balance - paidAmount);
        }
      }
    }

    const retailerById = new Map(retailerRecs.map((retailer) => [retailer.id, retailer]));
    const productById = new Map(productRecs.map((product) => [product.id, product]));
    const priceFactor = new Map<string, number>([
      [generalPriceListId, 1],
      [priceListIdByCode.get('CLASS-A')!, 0.98],
      [priceListIdByCode.get('ROUTE-01')!, 0.985],
    ]);
    const invoiceRows: Row[] = [];
    const invoiceLineRows: Row[] = [];
    const invoiceLineBatchRows: Row[] = [];
    const invoiceSchemeRows: Row[] = [];
    const schemeBenefitRows: Row[] = [];
    const salesOrderRows: Row[] = [];
    const salesOrderLineRows: Row[] = [];
    const orderInvoiceUpdates: Array<{ orderId: string; invoiceId: string }> = [];
    const companySales = new Map<string, number>();
    const staffSales = new Map<string, number>();
    const dates = eachDate(START, END).filter((date) => dayOfWeek(date) !== 0);
    let invoiceCounter = 0;
    for (const [dayIndex, invoiceDate] of dates.entries()) {
      const dow = dayOfWeek(invoiceDate);
      for (const [routeIndex, route] of routeRecs.entries()) {
        if (!route.visitDays.includes(dow)) continue;
        const candidates = route.retailerIds;
        const count = 2 + (rng.chance(0.3) ? 1 : 0);
        const offset = (dayIndex * 7 + routeIndex * 3) % candidates.length;
        const usedRetailers = new Set<string>();
        for (let visitIndex = 0; visitIndex < count; visitIndex += 1) {
          const retailerId = candidates[(offset + visitIndex * 5) % candidates.length]!;
          if (usedRetailers.has(retailerId)) continue;
          usedRetailers.add(retailerId);
          const retailer = retailerById.get(retailerId)!;
          if (retailer.outletClass === 'C' && rng.chance(0.18)) continue;
          invoiceCounter += 1;
          const invoiceId = uuidFor(`invoice-${invoiceDate}-${retailer.code}-${invoiceCounter}`);
          const invoiceNo = nextNo('invoice');
          const focalCompany = companyRecs[(dayIndex + routeIndex) % companyRecs.length]!;
          const focalProducts = rng.shuffle(productsByCompany.get(focalCompany.id)!).slice(0, rng.int(2, 4));
          const extras = rng.shuffle(productRecs).slice(0, rng.int(1, 3));
          const chosen = [...focalProducts, ...extras];
          const seen = new Set<string>();
          const cartLines: CartLine[] = [];
          const lineMeta = new Map<string, {
            product: ProductRec; qty: number; qtyBase: number; unitPrice: number;
            gross: number; discountPct: number; discountAmount: number; lineId: string;
          }>();
          let lineIndex = 0;
          for (const product of chosen) {
            if (seen.has(product.id)) continue;
            seen.add(product.id);
            const maxCtn = Math.floor(stockAvailableForSale(product, warehouse.id) / product.packSize);
            if (maxCtn < 1) continue;
            const desired = product.companyId === focalCompany.id ? rng.int(2, 5) : rng.int(1, 3);
            const qty = Math.min(desired, maxCtn);
            if (qty < 1) continue;
            const factor = priceFactor.get(retailer.priceListId) ?? 1;
            const unitPrice = round2(product.tradePrice * product.packSize * factor);
            const gross = round2(unitPrice * qty);
            const discountPct = rng.chance(0.18) ? rng.pick([1, 2, 3]) : 0;
            const discountAmount = round2(gross * discountPct / 100);
            const lineId = uuidFor(`invoice-line-${invoiceId}-${product.code}-${lineIndex}`);
            lineIndex += 1;
            cartLines.push({
              lineId, productId: product.id, brandId: product.brandId, categoryId: product.categoryId,
              companyId: product.companyId, qty, unitPrice, lineTotal: gross, uom: 'CTN',
            });
            lineMeta.set(lineId, {
              product, qty, qtyBase: qty * product.packSize, unitPrice, gross, discountPct,
              discountAmount, lineId,
            });
          }
          if (cartLines.length < 2) continue;
          const invoiceSubtotal = round2(cartLines.reduce((sum, line) => sum + Number(line.lineTotal), 0));
          const schemeResult = evaluateSchemes(schemeDefs, cartLines, {
            date: invoiceDate, retailerId: retailer.id, routeId: route.id,
            channelId: retailer.channelId, outletClass: retailer.outletClass,
            invoiceSubtotal, productPrices: Object.fromEntries(productRecs.map((product) => [product.id, product.tradePrice * product.packSize])),
          });
          const manualDiscount = round2([...lineMeta.values()].reduce((sum, meta) => sum + meta.discountAmount, 0));
          let appliedSchemeTotal = 0;
          let grossTotal = 0;
          let taxTotal = 0;
          let costTotal = 0;
          let netTotal = 0;
          for (const cartLine of cartLines) {
            const meta = lineMeta.get(cartLine.lineId)!;
            const benefits = schemeResult.lineBenefits[cartLine.lineId] ?? [];
            const rawScheme = benefits
              .filter((benefit) => benefit.benefitType !== 'free_qty')
              .reduce((sum, benefit) => sum + Number(benefit.benefitAmount), 0);
            const allowedScheme = Math.max(0, meta.gross - meta.discountAmount);
            const appliedScheme = round2(Math.min(rawScheme, allowedScheme));
            appliedSchemeTotal += appliedScheme;
            const scale = rawScheme > 0 ? appliedScheme / rawScheme : 0;
            const net = round2(meta.gross - meta.discountAmount - appliedScheme);
            const tax = round2(net * meta.product.taxRate / 100);
            const lineTotal = round2(net + tax);
            const cost = round2(meta.qtyBase * meta.product.purchasePrice);
            grossTotal += meta.gross;
            taxTotal += tax;
            costTotal += cost;
            netTotal += lineTotal;
            invoiceLineRows.push({
              id: meta.lineId, tenant_id: TENANT_ID, invoice_id: invoiceId, product_id: meta.product.id,
              uom: 'CTN', qty: meta.qty, qty_base: meta.qtyBase, returned_qty: 0, unit_price: meta.unitPrice,
              discount_pct: meta.discountPct, discount_amount: meta.discountAmount,
              scheme_discount: appliedScheme, tax_rate: meta.product.taxRate,
              tax_amount: tax, line_total: lineTotal, cost_price: meta.product.purchasePrice,
              cost_total: cost,
              price_explanation: JSON.stringify({ priceListId: retailer.priceListId, schemeDiscount: appliedScheme, manualDiscount: meta.discountAmount }),
            });
            for (const benefit of benefits) {
              const scaled = benefit.benefitType === 'free_qty' ? Number(benefit.benefitAmount) : round2(Number(benefit.benefitAmount) * scale);
              const scaledClaim = benefit.benefitType === 'free_qty' ? Number(benefit.claimAmount) : round2(Number(benefit.claimAmount) * scale);
              invoiceSchemeRows.push({
                id: uuidFor(`invoice-scheme-${invoiceId}-${benefit.schemeId}-${meta.product.code}-${invoiceSchemeRows.length}`),
                tenant_id: TENANT_ID, invoice_id: invoiceId, invoice_line_id: meta.lineId,
                scheme_id: benefit.schemeId, company_id: meta.product.companyId,
                scheme_name: benefit.schemeName, benefit_type: benefit.benefitType,
                benefit_amount: scaled, benefit_qty: Number(benefit.freeQty ?? 0),
                funding_source: benefit.fundingSource,
                company_share_pct: Number(benefit.companySharePct),
                claim_amount: scaledClaim, explanation: JSON.stringify(benefit.explanation),
              });
              schemeBenefitRows.push({
                id: uuidFor(`scheme-benefit-${invoiceId}-${benefit.schemeId}-${meta.product.code}-${schemeBenefitRows.length}`),
                tenant_id: TENANT_ID, scheme_id: benefit.schemeId, invoice_id: invoiceId,
                invoice_line_id: meta.lineId, retailer_id: retailer.id,
                company_id: meta.product.companyId, benefit_date: invoiceDate,
                benefit_amount: scaled, benefit_qty: Number(benefit.freeQty ?? 0),
                funding_source: benefit.fundingSource, claim_amount: scaledClaim,
              });
            }
            const batchId = meta.product.trackBatch ? meta.product.goodBatchId : null;
            addStockMove(warehouse.id, meta.product, batchId, -meta.qtyBase, meta.product.purchasePrice, 'sale', 'invoice', invoiceId, invoiceDate);
            if (batchId) {
              invoiceLineBatchRows.push({
                id: uuidFor(`invoice-line-batch-${meta.lineId}`), tenant_id: TENANT_ID,
                invoice_line_id: meta.lineId, batch_id: batchId, qty: meta.qtyBase,
                unit_cost: meta.product.purchasePrice,
              });
            }
          }
          const freeLineIds: string[] = [];
          for (const goods of schemeResult.freeGoods) {
            const product = productById.get(goods.productId);
            if (!product) continue;
            const availableCtn = Math.floor(stockAvailableForSale(product, warehouse.id) / product.packSize);
            const freeQty = Math.min(Math.floor(Number(goods.qty)), availableCtn);
            if (freeQty <= 0) continue;
            const freeLineId = uuidFor(`invoice-line-free-${invoiceId}-${product.code}-${freeLineIds.length}`);
            freeLineIds.push(freeLineId);
            const qtyBase = freeQty * product.packSize;
            const cost = round2(qtyBase * product.purchasePrice);
            costTotal += cost;
            invoiceLineRows.push({
              id: freeLineId, tenant_id: TENANT_ID, invoice_id: invoiceId, product_id: product.id,
              uom: 'CTN', qty: freeQty, qty_base: qtyBase, returned_qty: 0, unit_price: 0,
              discount_pct: 0, discount_amount: 0, scheme_discount: 0,
              tax_rate: 0, tax_amount: 0, line_total: 0,
              cost_price: product.purchasePrice, cost_total: cost,
              price_explanation: JSON.stringify({ freeGoods: true, schemeId: goods.schemeId }),
            });
            invoiceSchemeRows.push({
              id: uuidFor(`invoice-scheme-free-${invoiceId}-${product.code}`), tenant_id: TENANT_ID,
              invoice_id: invoiceId, invoice_line_id: goods.lineId ?? cartLines[0]!.lineId,
              scheme_id: goods.schemeId, company_id: product.companyId,
              scheme_name: 'Free goods', benefit_type: 'free_qty', benefit_amount: 0,
              benefit_qty: freeQty, funding_source: 'company', company_share_pct: 100,
              claim_amount: 0, explanation: JSON.stringify({ freeProductId: product.id }),
            });
            const batchId = product.trackBatch ? product.goodBatchId : null;
            addStockMove(warehouse.id, product, batchId, -qtyBase, product.purchasePrice, 'sale', 'invoice', invoiceId, invoiceDate);
            if (batchId) {
              invoiceLineBatchRows.push({
                id: uuidFor(`invoice-line-batch-free-${freeLineId}`), tenant_id: TENANT_ID,
                invoice_line_id: freeLineId, batch_id: batchId, qty: qtyBase,
                unit_cost: product.purchasePrice,
              });
            }
          }
          const total = round2(netTotal);
          const journalEntryId = createJournal(
            invoiceDate, `Sales invoice ${invoiceNo} - ${retailer.name}`, 'invoice', invoiceId,
            [
              { account: '1100', debit: total, description: `Receivable ${invoiceNo}`, partyType: 'retailer', partyId: retailer.id, routeId: route.id, staffId: route.staffId },
              { account: '4010', debit: round2(manualDiscount + appliedSchemeTotal), description: 'Trade and scheme discounts', companyId: focalCompany.id, routeId: route.id, staffId: route.staffId },
              { account: '4000', credit: round2(grossTotal), description: 'Sales', companyId: focalCompany.id, routeId: route.id, staffId: route.staffId },
              { account: '2100', credit: round2(taxTotal), description: 'Output sales tax', routeId: route.id, staffId: route.staffId },
              { account: '5000', debit: round2(costTotal), description: 'Cost of goods sold', routeId: route.id, staffId: route.staffId },
              { account: '1200', credit: round2(costTotal), description: 'Inventory issued', routeId: route.id, staffId: route.staffId },
            ],
            userIdByKey.get('booker1'),
          );
          const deliveryStatus = invoiceDate <= addDays(AS_OF, -4)
            ? (rng.chance(0.03) ? 'failed' : 'delivered')
            : rng.chance(0.5) ? 'out_for_delivery' : 'pending';
          const source = rng.pick(['office', 'office', 'field', 'field', 'van']);
          const isOrder = invoiceCounter % 7 === 0;
          const orderId = isOrder ? uuidFor(`sales-order-${invoiceId}`) : null;
          if (orderId) {
            const orderNo = nextNo('order');
            salesOrderRows.push({
              id: orderId, tenant_id: TENANT_ID, branch_id: branch.id, warehouse_id: warehouse.id,
              retailer_id: retailer.id, route_id: route.id, salesman_staff_id: route.staffId,
              order_no: orderNo, order_date: invoiceDate, source: source === 'van' ? 'field' : source,
              price_list_id: retailer.priceListId, status: 'invoiced',
              subtotal: round2(grossTotal), discount_amount: round2(manualDiscount),
              scheme_discount: round2(appliedSchemeTotal), tax_amount: round2(taxTotal),
              total, credit_status: 'ok', submitted_at: timestamp(invoiceDate, 9),
              approved_by: userIdByKey.get('supervisor'), approved_at: timestamp(invoiceDate, 10),
              created_by: route.staffId,
            });
            for (const line of invoiceLineRows.filter((row) => row.invoice_id === invoiceId)) {
              salesOrderLineRows.push({
                id: uuidFor(`sales-order-line-${orderId}-${line.id}`), tenant_id: TENANT_ID,
                sales_order_id: orderId, product_id: line.product_id, uom: line.uom,
                qty: line.qty, qty_base: line.qty_base, unit_price: line.unit_price,
                discount_pct: line.discount_pct, discount_amount: line.discount_amount,
                scheme_discount: line.scheme_discount, tax_rate: line.tax_rate,
                tax_amount: line.tax_amount, line_total: line.line_total,
              });
            }
            orderInvoiceUpdates.push({ orderId, invoiceId });
          }
          invoiceRows.push({
            id: invoiceId, tenant_id: TENANT_ID, branch_id: branch.id, warehouse_id: warehouse.id,
            retailer_id: retailer.id, route_id: route.id, salesman_staff_id: route.staffId,
            sales_order_id: orderId, price_list_id: retailer.priceListId, invoice_no: invoiceNo,
            invoice_date: invoiceDate, due_date: addDays(invoiceDate, retailer.creditDays),
            status: 'posted', delivery_status: deliveryStatus, source,
            subtotal: round2(grossTotal), discount_amount: round2(manualDiscount),
            scheme_discount: round2(appliedSchemeTotal), tax_amount: round2(taxTotal),
            total, paid_amount: 0, credit_note_amount: 0, balance: total,
            cost_total: round2(costTotal), journal_entry_id: journalEntryId,
            posted_by: userIdByKey.get('booker1'), posted_at: timestamp(invoiceDate, 17),
            created_by: route.staffId,
          });
          partyLedgerRows.push({
            id: uuidFor(`party-ledger-invoice-${invoiceId}`), tenant_id: TENANT_ID,
            party_type: 'retailer', party_id: retailer.id, branch_id: branch.id,
            entry_date: invoiceDate, doc_type: 'invoice', doc_id: invoiceId,
            description: `Invoice ${invoiceNo}`, debit: total, credit: 0, company_id: focalCompany.id,
          });
          retailer.balance = round2(retailer.balance + total);
          retailer.invoices.push({
            id: invoiceId, invoiceNo, invoiceDate, dueDate: addDays(invoiceDate, retailer.creditDays),
            retailerId: retailer.id, routeId: route.id, staffId: route.staffId,
            priceListId: retailer.priceListId, source, subtotal: round2(grossTotal),
            discountAmount: round2(manualDiscount), schemeDiscount: round2(appliedSchemeTotal),
            taxAmount: round2(taxTotal), freightAmount: 0, total, paidAmount: 0,
            creditNoteAmount: 0, balance: total, costTotal: round2(costTotal),
            journalEntryId, deliveryStatus, status: 'posted', lines: [],
            tripId: null, createdAt: timestamp(invoiceDate, 17),
          });
          companySales.set(focalCompany.id, round2((companySales.get(focalCompany.id) ?? 0) + total));
          staffSales.set(route.staffId, round2((staffSales.get(route.staffId) ?? 0) + total));
        }
      }
    }

    const cashAccount = (await client.query<{ id: string }>(
      "select id from bank_accounts where tenant_id = $1 and code = 'CASH'", [TENANT_ID],
    )).rows[0]!;
    const invoiceRowById = new Map(invoiceRows.map((row) => [row.id as string, row]));
    const receiptRows: Row[] = [];
    const allocationRows: Row[] = [];
    const chequeRows: Row[] = [];
    const receiptChequeUpdates: Array<{ receiptId: string; chequeId: string }> = [];
    for (const retailer of retailerRecs) {
      if (retailer.balance <= 0.01 || !rng.chance(0.86)) continue;
      const openInvoices = retailer.invoices
        .filter((invoice) => invoice.balance > 0.01)
        .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
      if (!openInvoices.length) continue;
      const receiptDate = addDays(AS_OF, -rng.int(0, 28));
      const eligibleInvoices = openInvoices.filter((invoice) => invoice.invoiceDate <= receiptDate);
      if (!eligibleInvoices.length) continue;
      const amount = round2(Math.max(200, retailer.balance * rng.float(0.35, 0.95)));
      const receiptId = uuidFor(`receipt-${retailer.code}-${receiptDate}`);
      const receiptNo = nextNo('receipt');
      let remaining = amount;
      for (const invoice of eligibleInvoices) {
        if (remaining <= 0.01) break;
        const allocated = round2(Math.min(invoice.balance, remaining));
        if (allocated <= 0) continue;
        remaining = round2(remaining - allocated);
        invoice.paidAmount = round2(invoice.paidAmount + allocated);
        invoice.balance = round2(invoice.balance - allocated);
        const invoiceRow = invoiceRowById.get(invoice.id)!;
        invoiceRow.paid_amount = invoice.paidAmount;
        invoiceRow.balance = invoice.balance;
        allocationRows.push({
          id: uuidFor(`receipt-allocation-${receiptId}-${invoice.id}`), tenant_id: TENANT_ID,
          receipt_id: receiptId, invoice_id: invoice.id, amount: allocated,
          allocation_type: 'fifo', created_by: userIdByKey.get('accountant'),
        });
      }
      const allocatedAmount = round2(amount - remaining);
      if (allocatedAmount <= 0) continue;
      const method = rng.pick(['cash', 'cash', 'cash', 'bank', 'bank', 'cheque']);
      const journalEntryId = createJournal(
        receiptDate, `Collection ${receiptNo} - ${retailer.name}`, 'receipt', receiptId,
        [
          { account: method === 'cash' ? '1000' : '1010', debit: amount, description: `Receipt ${receiptNo}`, partyType: 'retailer', partyId: retailer.id, routeId: retailer.routeId, staffId: retailer.staffId },
          { account: '1100', credit: amount, description: `Receivable settlement ${receiptNo}`, partyType: 'retailer', partyId: retailer.id, routeId: retailer.routeId, staffId: retailer.staffId },
        ],
        userIdByKey.get('accountant'),
      );
      receiptRows.push({
        id: receiptId, tenant_id: TENANT_ID, branch_id: branch.id, retailer_id: retailer.id,
        route_id: retailer.routeId, salesman_staff_id: retailer.staffId, receipt_no: receiptNo,
        receipt_date: receiptDate, payment_method: method,
        bank_account_id: method === 'cash' ? cashAccount.id : null,
        amount, allocated_amount: allocatedAmount, unallocated_amount: round2(amount - allocatedAmount),
        status: 'posted', source: rng.pick(['office', 'office', 'field', 'van']),
        journal_entry_id: journalEntryId, posted_by: userIdByKey.get('accountant'),
        posted_at: timestamp(receiptDate, 16), created_by: userIdByKey.get('accountant'),
      });
      partyLedgerRows.push({
        id: uuidFor(`party-ledger-receipt-${receiptId}`), tenant_id: TENANT_ID,
        party_type: 'retailer', party_id: retailer.id, branch_id: branch.id,
        entry_date: receiptDate, doc_type: 'receipt', doc_id: receiptId,
        description: `Receipt ${receiptNo}`, debit: 0, credit: amount,
      });
      retailer.balance = round2(retailer.balance - allocatedAmount);
      if (method === 'cheque') {
        const chequeId = uuidFor(`cheque-${receiptId}`);
        const cleared = receiptDate < addDays(AS_OF, -5);
        chequeRows.push({
          id: chequeId, tenant_id: TENANT_ID, branch_id: branch.id, retailer_id: retailer.id,
          receipt_id: receiptId, cheque_no: `CHQ-${rng.int(100000, 999999)}`,
          bank_name: rng.pick(['HBL', 'UBL', 'MCB', 'Meezan Bank', 'Bank Alfalah']),
          bank_branch: `${rng.pick(['Gulberg', 'Johar Town', 'DHA', 'Cantt'])} Branch`,
          amount: allocatedAmount, cheque_date: receiptDate,
          due_date: addDays(receiptDate, 2),
          status: cleared ? 'cleared' : 'deposited',
          deposited_at: timestamp(receiptDate, 17),
          cleared_at: cleared ? timestamp(addDays(receiptDate, 2), 12) : null,
          created_by: userIdByKey.get('accountant'),
        });
        receiptChequeUpdates.push({ receiptId, chequeId });
      }
    }

    const salesReturnRows: Row[] = [];
    const salesReturnLineRows: Row[] = [];
    const creditNoteRows: Row[] = [];
    const creditNoteLineRows: Row[] = [];
    const returnCandidates = rng.shuffle(retailerRecs.flatMap((retailer) => retailer.invoices))
      .filter((invoice) => invoice.balance > 100 && invoice.invoiceDate <= addDays(AS_OF, -4))
      .slice(0, 24);
    for (const invoice of returnCandidates) {
      const lines = invoiceLineRows.filter((row) => row.invoice_id === invoice.id);
      if (!lines.length) continue;
      const returnDate = addDays(AS_OF, -rng.int(1, 35));
      if (returnDate < invoice.invoiceDate) continue;
      const returnType = rng.chance(0.12) ? 'expired' : rng.chance(0.18) ? 'damaged' : 'good';
      const returnId = uuidFor(`sales-return-${invoice.id}`);
      const returnNo = nextNo('sales_return');
      const creditNoteId = uuidFor(`credit-note-${invoice.id}`);
      const creditNoteNo = nextNo('credit_note');
      let returnSubtotal = 0;
      let returnTax = 0;
      let returnTotal = 0;
      let returnCost = 0;
      const returnLines = lines.filter(() => rng.chance(0.6)).slice(0, 2);
      if (!returnLines.length) continue;
      for (const line of returnLines) {
        const qty = Math.max(1, Math.floor(Number(line.qty) * rng.float(0.1, 0.35)));
        const unitPrice = Number(line.unit_price);
        const lineTracking = productById.get(line.product_id as string)!;
        const cost = round2(qty * lineTracking.packSize * Number(line.cost_price));
        const gross = round2(qty * unitPrice);
        const tax = round2(Number(line.tax_amount) * (qty / Number(line.qty)));
        const lineTotal = gross;
        returnSubtotal += round2(lineTotal - tax);
        returnTax += tax;
        returnTotal += lineTotal;
        returnCost += cost;
        salesReturnLineRows.push({
          id: uuidFor(`sales-return-line-${returnId}-${line.id}`), tenant_id: TENANT_ID,
          sales_return_id: returnId, invoice_line_id: line.id, product_id: line.product_id,
          batch_id: lineTracking.trackBatch ? lineTracking.goodBatchId : null,
          qty, unit_price: unitPrice, tax_amount: tax, line_total: lineTotal,
          condition: returnType,
        });
        creditNoteLineRows.push({
          id: uuidFor(`credit-note-line-${creditNoteId}-${line.id}`), tenant_id: TENANT_ID,
          credit_note_id: creditNoteId, invoice_line_id: line.id, product_id: line.product_id,
          qty, unit_price: unitPrice, tax_amount: tax, line_total: lineTotal,
        });
        line.returned_qty = round2(Number(line.returned_qty ?? 0) + qty);
        addStockMove(
          warehouse.id, lineTracking,
          lineTracking.trackBatch ? lineTracking.goodBatchId : null,
          qty * lineTracking.packSize, cost / (qty * lineTracking.packSize),
          'sale_return', 'sales_return', returnId, returnDate,
        );
      }
      const reasonCode = returnType === 'expired' ? 'RET-EXPIRED' : returnType === 'damaged' ? 'RET-DAMAGED' : 'RET-GOOD';
      const journalEntryId = createJournal(
        returnDate, `Sales return ${returnNo} - ${invoice.invoiceNo}`, 'sales_return', returnId,
        [
          { account: '4010', debit: round2(returnTotal - returnTax), description: 'Sales return', routeId: invoice.routeId, staffId: invoice.staffId },
          { account: '2100', debit: round2(returnTax), description: 'Output tax reversal', routeId: invoice.routeId, staffId: invoice.staffId },
          { account: '1100', credit: round2(returnTotal), description: `Credit ${creditNoteNo}`, partyType: 'retailer', partyId: invoice.retailerId },
          { account: '1200', debit: round2(returnCost), description: 'Inventory returned', companyId: productById.get(returnLines[0]!.product_id as string)?.companyId },
          { account: '5000', credit: round2(returnCost), description: 'COGS reversal', companyId: productById.get(returnLines[0]!.product_id as string)?.companyId },
        ],
        userIdByKey.get('accountant'),
      );
      salesReturnRows.push({
        id: returnId, tenant_id: TENANT_ID, branch_id: branch.id, warehouse_id: warehouse.id,
        retailer_id: invoice.retailerId, invoice_id: invoice.id, return_no: returnNo,
        return_date: returnDate, return_type: returnType, reason_id: reasons.get(reasonCode)?.id,
        status: 'posted', subtotal: round2(returnSubtotal), tax_amount: round2(returnTax),
        total: round2(returnTotal), credit_note_id: null,
        approved_by: userIdByKey.get('gm'), approved_at: timestamp(returnDate, 11),
        posted_by: userIdByKey.get('accountant'), posted_at: timestamp(returnDate, 12),
        created_by: userIdByKey.get('accountant'),
      });
      creditNoteRows.push({
        id: creditNoteId, tenant_id: TENANT_ID, branch_id: branch.id, retailer_id: invoice.retailerId,
        invoice_id: invoice.id, sales_return_id: returnId, credit_note_no: creditNoteNo,
        credit_note_date: returnDate, reason_id: reasons.get(reasonCode)?.id, status: 'posted',
        subtotal: round2(returnSubtotal), tax_amount: round2(returnTax), total: round2(returnTotal),
        journal_entry_id: journalEntryId, posted_by: userIdByKey.get('accountant'),
        posted_at: timestamp(returnDate, 12), created_by: userIdByKey.get('accountant'),
      });
      invoice.creditNoteAmount = round2(invoice.creditNoteAmount + returnTotal);
      invoice.balance = round2(Math.max(0, invoice.balance - returnTotal));
      const invoiceRow = invoiceRowById.get(invoice.id)!;
      invoiceRow.credit_note_amount = invoice.creditNoteAmount;
      invoiceRow.balance = invoice.balance;
      invoiceRow.status = invoice.balance <= 0.01 ? 'returned' : 'partially_returned';
      const retailer = retailerById.get(invoice.retailerId)!;
      retailer.balance = round2(Math.max(0, retailer.balance - returnTotal));
      partyLedgerRows.push({
        id: uuidFor(`party-ledger-return-${returnId}`), tenant_id: TENANT_ID,
        party_type: 'retailer', party_id: invoice.retailerId, branch_id: branch.id,
        entry_date: returnDate, doc_type: 'credit_note', doc_id: creditNoteId,
        description: `Credit note ${creditNoteNo}`, debit: 0, credit: round2(returnTotal),
      });
    }

    const claimRows: Row[] = [];
    const claimLineRows: Row[] = [];
    const claimSettlementRows: Row[] = [];
    const schemeBenefitsByCompanyMonth = new Map<string, Row[]>();
    for (const benefit of schemeBenefitRows) {
      const benefitCompany = benefit.company_id as string;
      const benefitMonth = monthKey(benefit.benefit_date as string);
      const key = `${benefitCompany}|${benefitMonth}`;
      schemeBenefitsByCompanyMonth.set(key, [...(schemeBenefitsByCompanyMonth.get(key) ?? []), benefit]);
    }
    const claimStatusForMonth = (period: string): { status: string; approvedRatio: number; settled: boolean } => {
      if (period === '2026-09') return { status: 'settled', approvedRatio: 1, settled: true };
      if (period === '2026-10') return { status: 'approved', approvedRatio: 1, settled: false };
      if (period === '2026-11') return { status: 'under_review', approvedRatio: 0.65, settled: false };
      return { status: 'draft', approvedRatio: 0, settled: false };
    };
    for (const [companyIndex, company] of companyRecs.entries()) {
      for (const periodStart of monthStarts) {
        const periodKey = monthKey(periodStart);
        const benefits = (schemeBenefitsByCompanyMonth.get(`${company.id}|${periodKey}`) ?? [])
          .filter((benefit) => Number(benefit.claim_amount) > 0);
        if (!benefits.length) continue;
        const subtotal = round2(benefits.reduce((sum, benefit) => sum + Number(benefit.claim_amount), 0));
        if (subtotal <= 0) continue;
        const state = claimStatusForMonth(periodKey);
        const claimId = uuidFor(`claim-scheme-${company.code}-${periodKey}`);
        const claimNo = nextNo('claim');
        const periodEnd = monthEnd(periodStart);
        const approvedAmount = round2(subtotal * state.approvedRatio);
        const settledAmount = state.settled ? approvedAmount : 0;
        claimRows.push({
          id: claimId, tenant_id: TENANT_ID, company_id: company.id, claim_no: claimNo,
          claim_type: 'scheme', claim_date: addDays(periodEnd, 2), period_start: periodStart,
          period_end: periodEnd, status: state.status, subtotal,
          approved_amount: approvedAmount, settled_amount: settledAmount,
          deadline_date: addDays(periodEnd, company.claimDeadlineDays),
          description: `${company.name} scheme claim for ${periodKey}`,
          submitted_at: timestamp(addDays(periodEnd, 2), 10), submitted_by: userIdByKey.get('accountant'),
          resolved_at: state.status === 'settled' || state.status === 'approved' ? timestamp(addDays(periodEnd, 10), 15) : null,
          created_by: userIdByKey.get('accountant'),
        });
        for (const benefit of benefits) {
          benefit.claim_id = claimId;
          claimLineRows.push({
            id: uuidFor(`claim-line-${claimId}-${benefit.id}`), tenant_id: TENANT_ID,
            claim_id: claimId, product_id: null, invoice_id: benefit.invoice_id,
            invoice_line_id: benefit.invoice_line_id, source_type: 'scheme_benefit',
            source_id: benefit.id, description: `Scheme claim ${String(benefit.scheme_id)}`,
            qty: benefit.benefit_qty, amount: Number(benefit.claim_amount),
            approved_amount: round2(Number(benefit.claim_amount) * state.approvedRatio),
          });
        }
        if (approvedAmount > 0) {
          createJournal(
            addDays(periodEnd, 3), `Scheme claim accrual ${claimNo}`, 'claim', claimId,
            [
              { account: '1110', debit: approvedAmount, description: `Claim receivable ${claimNo}`, partyType: 'company', partyId: company.id, companyId: company.id },
              { account: '4010', credit: approvedAmount, description: `Scheme claim ${claimNo}`, companyId: company.id },
            ],
            userIdByKey.get('accountant'),
          );
          if (state.settled) {
            const settlementId = uuidFor(`claim-settlement-${claimId}`);
            const settlementJournalId = createJournal(
              addDays(periodEnd, 12), `Claim settlement ${claimNo}`, 'claim_settlement', settlementId,
              [
                { account: '1010', debit: settledAmount, description: `Bank settlement ${claimNo}`, partyType: 'company', partyId: company.id, companyId: company.id },
                { account: '1110', credit: settledAmount, description: `Claim settled ${claimNo}`, partyType: 'company', partyId: company.id, companyId: company.id },
              ],
              userIdByKey.get('accountant'),
            );
            claimSettlementRows.push({
              id: settlementId, tenant_id: TENANT_ID, claim_id: claimId,
              settlement_date: addDays(periodEnd, 12), settlement_type: 'payment',
              amount: settledAmount, reference: `BANK/${periodKey}/${company.code}`,
              journal_entry_id: settlementJournalId, created_by: userIdByKey.get('accountant'),
            });
          }
          company.balance = round2(company.balance - approvedAmount);
        }
      }
    }
    for (const [companyIndex, company] of companyRecs.entries()) {
      const products = productsByCompany.get(company.id)!;
      const claimId = uuidFor(`claim-damage-${company.code}`);
      const claimNo = nextNo('claim');
      const total = round2(rng.int(18000, 65000));
      const status = companyIndex === 0 ? 'under_review' : companyIndex === 1 ? 'submitted' : 'draft';
      claimRows.push({
        id: claimId, tenant_id: TENANT_ID, company_id: company.id, claim_no: claimNo,
        claim_type: 'damage_expiry', claim_date: '2026-12-08', period_start: '2026-11-01',
        period_end: '2026-11-30', status, subtotal: total, approved_amount: 0,
        settled_amount: 0, deadline_date: addDays('2026-11-30', company.claimDeadlineDays),
        description: `Damaged and expired stock claim - ${company.name}`,
        submitted_at: status !== 'draft' ? timestamp('2026-12-08', 11) : null,
        submitted_by: status !== 'draft' ? userIdByKey.get('accountant') : null,
        created_by: userIdByKey.get('accountant'),
      });
      claimLineRows.push({
        id: uuidFor(`claim-line-damage-${company.code}`), tenant_id: TENANT_ID, claim_id: claimId,
        product_id: rng.pick(products).id, source_type: 'stock_adjustment', description: 'Expired stock write-off',
        qty: 30, amount: total, approved_amount: 0,
      });
    }

    const invoiceRecById = new Map(retailerRecs.flatMap((retailer) => retailer.invoices).map((invoice) => [invoice.id, invoice]));
    const expenseRows: Row[] = [];
    const expenseHeadAccounts: Record<string, string> = {
      FUEL: '5130', SALARY: '5100', RENT: '5110', UTIL: '5120', MKT: '5140', OTHER: '5900',
    };
    const expenseDates = ['2026-09-28', '2026-10-29', '2026-11-28', '2026-12-10'];
    for (const [monthIndex, expenseDate] of expenseDates.entries()) {
      for (const [headCode, glCode] of Object.entries(expenseHeadAccounts)) {
        const head = expenseHeads.get(headCode);
        if (!head) continue;
        const amount = round2([42000, 315000, 85000, 48000, 66000, 27000][Object.keys(expenseHeadAccounts).indexOf(headCode)]! * rng.float(0.85, 1.15));
        const expenseId = uuidFor(`expense-${headCode}-${monthIndex}`);
        const expenseNo = nextNo('expense');
        const journalEntryId = createJournal(
          expenseDate, `Expense ${expenseNo} - ${head.name}`, 'expense', expenseId,
          [
            { account: glCode, debit: amount, description: head.name },
            { account: '1000', credit: amount, description: `Cash paid ${expenseNo}` },
          ],
          userIdByKey.get('accountant'),
        );
        expenseRows.push({
          id: expenseId, tenant_id: TENANT_ID, branch_id: branch.id, expense_no: expenseNo,
          expense_date: expenseDate, expense_head_id: head.id, payment_account_id: cashAccount.id,
          payee: ['Shell Fuel Station', 'Payroll', 'Property Owner', 'LESCO', 'Ad Agency', 'Office Vendor'][Object.keys(expenseHeadAccounts).indexOf(headCode)],
          amount, tax_amount: 0, total: amount, reference: `EXP/${monthKey(expenseDate)}/${headCode}`,
          status: 'paid', journal_entry_id: journalEntryId,
          approved_by: userIdByKey.get('owner'), approved_at: timestamp(expenseDate, 9),
          created_by: userIdByKey.get('accountant'),
        });
      }
    }

    const stockAdjustmentRows: Row[] = [];
    const stockAdjustmentLineRows: Row[] = [];
    const expiredProducts = productRecs.filter((product) => product.expiredBatchId).slice(0, 6);
    if (expiredProducts.length) {
      const adjustmentId = uuidFor('stock-adjustment-expired');
      const adjustmentNo = nextNo('adjustment');
      let value = 0;
      for (const product of expiredProducts) {
        const qty = 30;
        const lineValue = round2(qty * product.purchasePrice);
        value += lineValue;
        stockAdjustmentLineRows.push({
          id: uuidFor(`stock-adjustment-line-expired-${product.code}`), tenant_id: TENANT_ID,
          stock_adjustment_id: adjustmentId, product_id: product.id, batch_id: product.expiredBatchId,
          qty_delta: -qty, unit_cost: product.purchasePrice, reason_id: reasons.get('RET-EXPIRED')?.id,
        });
        addStockMove(warehouse.id, product, product.expiredBatchId, -qty, product.purchasePrice, 'writeoff', 'stock_adjustment', adjustmentId, '2026-11-20');
      }
      const journalEntryId = createJournal(
        '2026-11-20', `Expired stock write-off ${adjustmentNo}`, 'stock_adjustment', adjustmentId,
        [
          { account: '4900', debit: round2(value), description: 'Expired stock write-off' },
          { account: '1200', credit: round2(value), description: 'Expired inventory removed' },
        ],
        userIdByKey.get('store'),
      );
      stockAdjustmentRows.push({
        id: adjustmentId, tenant_id: TENANT_ID, branch_id: branch.id, warehouse_id: warehouse.id,
        adjustment_no: adjustmentNo, adjustment_date: '2026-11-20', adjustment_type: 'expiry',
        reason_id: reasons.get('RET-EXPIRED')?.id, status: 'posted', total_value: round2(value),
        notes: 'Expired batches removed from saleable stock', approved_by: userIdByKey.get('gm'),
        approved_at: timestamp('2026-11-20', 9), posted_by: userIdByKey.get('store'),
        posted_at: timestamp('2026-11-20', 10), created_by: userIdByKey.get('store'),
      });
    }
    const damagedProducts = rng.shuffle(productRecs).slice(0, 5);
    const damageAdjustmentId = uuidFor('stock-adjustment-damage');
    const damageAdjustmentNo = nextNo('adjustment');
    let damageValue = 0;
    for (const product of damagedProducts) {
      const qty = rng.int(2, 8);
      damageValue += round2(qty * product.purchasePrice);
      stockAdjustmentLineRows.push({
        id: uuidFor(`stock-adjustment-line-damage-${product.code}`), tenant_id: TENANT_ID,
        stock_adjustment_id: damageAdjustmentId, product_id: product.id,
        batch_id: product.trackBatch ? product.goodBatchId : null,
        qty_delta: -qty, unit_cost: product.purchasePrice, reason_id: reasons.get('RET-DAMAGED')?.id,
      });
      addStockMove(warehouse.id, product, product.trackBatch ? product.goodBatchId : null, -qty, product.purchasePrice, 'adjustment', 'stock_adjustment', damageAdjustmentId, '2026-12-05');
    }
    createJournal(
      '2026-12-05', `Damaged stock adjustment ${damageAdjustmentNo}`, 'stock_adjustment', damageAdjustmentId,
      [
        { account: '4900', debit: round2(damageValue), description: 'Damaged stock write-off' },
        { account: '1200', credit: round2(damageValue), description: 'Damaged inventory removed' },
      ],
      userIdByKey.get('store'),
    );
    stockAdjustmentRows.push({
      id: damageAdjustmentId, tenant_id: TENANT_ID, branch_id: branch.id, warehouse_id: warehouse.id,
      adjustment_no: damageAdjustmentNo, adjustment_date: '2026-12-05', adjustment_type: 'damage',
      reason_id: reasons.get('RET-DAMAGED')?.id, status: 'posted', total_value: round2(damageValue),
      notes: 'Damaged cartons found during warehouse handling', approved_by: userIdByKey.get('gm'),
      approved_at: timestamp('2026-12-05', 9), posted_by: userIdByKey.get('store'),
      posted_at: timestamp('2026-12-05', 10), created_by: userIdByKey.get('store'),
    });

    const writeOffRows: Row[] = [];
    const writeOffCandidates = retailerRecs.filter((retailer) => retailer.balance > 1000).slice(0, 2);
    for (const [index, retailer] of writeOffCandidates.entries()) {
      const amount = round2(Math.min(retailer.balance, rng.int(1500, 8000)));
      const writeOffId = uuidFor(`write-off-${retailer.code}`);
      const journalEntryId = createJournal(
        '2026-12-08', `Bad debt write-off ${retailer.code}`, 'write_off', writeOffId,
        [
          { account: '5150', debit: amount, description: `Bad debt ${retailer.code}`, partyType: 'retailer', partyId: retailer.id },
          { account: '1100', credit: amount, description: 'Receivable written off', partyType: 'retailer', partyId: retailer.id },
        ],
        userIdByKey.get('accountant'),
      );
      const openInvoice = retailer.invoices.find((invoice) => invoice.balance > 0);
      writeOffRows.push({
        id: writeOffId, tenant_id: TENANT_ID, retailer_id: retailer.id,
        invoice_id: openInvoice?.id ?? null, amount, reason: 'Owner approved bad debt write-off',
        status: 'posted', approved_by: userIdByKey.get('owner'),
        approved_at: timestamp('2026-12-08', 10), journal_entry_id: journalEntryId,
        created_by: userIdByKey.get('recovery'),
      });
      retailer.balance = round2(Math.max(0, retailer.balance - amount));
      if (openInvoice) openInvoice.balance = round2(Math.max(0, openInvoice.balance - amount));
      const invoiceRow = openInvoice ? invoiceRowById.get(openInvoice.id) : null;
      if (invoiceRow) invoiceRow.balance = openInvoice!.balance;
    }

    const visitRows: Row[] = [];
    const visitActivityRows: Row[] = [];
    invoiceRows.forEach((invoiceRow, index) => {
      const invoice = invoiceRecById.get(invoiceRow.id as string);
      if (!invoice) return;
      if (index % 9 === 0) {
        const visitId = uuidFor(`visit-missed-${invoice.id}`);
        visitRows.push({
          id: visitId, tenant_id: TENANT_ID, branch_id: branch.id, route_id: invoice.routeId,
          retailer_id: invoice.retailerId, staff_id: invoice.staffId, visit_date: invoice.invoiceDate,
          status: 'missed', is_planned: true, sales_value: 0, collected_amount: 0,
          notes: 'Outlet closed when salesman reached', reason_id: reasons.get('NONVISIT')?.id,
          created_by: invoice.staffId,
        });
      } else if (index % 2 === 0) {
        const visitId = uuidFor(`visit-${invoice.id}`);
        const checkInMinute = rng.int(10, 50);
        visitRows.push({
          id: visitId, tenant_id: TENANT_ID, branch_id: branch.id, route_id: invoice.routeId,
          retailer_id: invoice.retailerId, staff_id: invoice.staffId, visit_date: invoice.invoiceDate,
          status: 'completed', is_planned: true, check_in_at: timestamp(invoice.invoiceDate, 10, checkInMinute),
          check_out_at: timestamp(invoice.invoiceDate, 10, checkInMinute + rng.int(8, 25)),
          duration_seconds: rng.int(600, 1800), order_id: invoiceRow.sales_order_id as string | null,
          sales_value: invoice.total, collected_amount: rng.chance(0.3) ? round2(invoice.total * 0.2) : 0,
          notes: 'Order booked and merchandising checked', created_by: invoice.staffId,
        });
        visitActivityRows.push({
          id: uuidFor(`visit-activity-order-${invoice.id}`), tenant_id: TENANT_ID, visit_id: visitId,
          activity_type: 'order', ref_type: invoiceRow.sales_order_id ? 'sales_order' : 'invoice',
          ref_id: (invoiceRow.sales_order_id ?? invoice.id) as string,
          notes: `Invoice ${invoice.invoiceNo}`, metadata: JSON.stringify({}), created_by: invoice.staffId,
        });
        if (index % 10 === 0) {
          visitActivityRows.push({
            id: uuidFor(`visit-activity-audit-${invoice.id}`), tenant_id: TENANT_ID, visit_id: visitId,
            activity_type: 'audit', notes: 'Shelf share and planogram audit completed',
            metadata: JSON.stringify({ shelfShare: rng.int(18, 55), competitor: rng.pick(['Unilever', 'Nestle', 'PepsiCo']) }),
            created_by: invoice.staffId,
          });
        }
      }
    });

    const tripRows: Row[] = [];
    const tripInvoiceRows: Row[] = [];
    const deliveryProofRows: Row[] = [];
    const deliveryAttemptRows: Row[] = [];
    for (let dayOffset = 0; dayOffset <= 24; dayOffset += 1) {
      const tripDate = addDays(AS_OF, -dayOffset);
      for (const [routeIndex, route] of routeRecs.entries()) {
        if (dayOffset % 3 !== routeIndex % 3) continue;
        const candidates = invoiceRows.filter((row) => row.route_id === route.id && row.invoice_date === tripDate);
        if (candidates.length < 2) continue;
        const tripId = uuidFor(`delivery-trip-${tripDate}-${route.id}`);
        const tripNo = nextNo('trip');
        const tripInvoices = candidates.slice(0, 6);
        let tripAmount = 0;
        let cashCollected = 0;
        for (const [invoiceIndex, invoiceRow] of tripInvoices.entries()) {
          const invoice = invoiceRecById.get(invoiceRow.id as string)!;
          tripAmount += Number(invoiceRow.total);
          if (rng.chance(0.25)) cashCollected += round2(Number(invoiceRow.total) * 0.3);
          invoice.tripId = tripId;
          invoiceRow.trip_id = tripId;
          tripInvoiceRows.push({
            id: uuidFor(`trip-invoice-${tripId}-${invoice.id}`), tenant_id: TENANT_ID,
            trip_id: tripId, invoice_id: invoice.id, delivery_status: rng.chance(0.05) ? 'failed' : 'delivered',
            delivered_at: timestamp(tripDate, 13 + (invoiceIndex % 4), 10),
            notes: null,
          });
          if (invoiceIndex % 2 === 0) {
            const proofId = uuidFor(`delivery-proof-${tripId}-${invoice.id}`);
            deliveryProofRows.push({
              id: proofId, tenant_id: TENANT_ID, trip_id: tripId, invoice_id: invoice.id,
              proof_type: 'signature', received_by_name: retailerById.get(invoice.retailerId)?.name,
              notes: 'Signed by outlet owner', created_by: deliveryStaffId,
            });
            deliveryAttemptRows.push({
              id: uuidFor(`delivery-attempt-${tripId}-${invoice.id}`), tenant_id: TENANT_ID,
              trip_id: tripId, invoice_id: invoice.id, attempt_no: 1, status: 'delivered',
              proof_id: proofId, attempted_by: userIdByKey.get('delivery'),
              attempted_at: timestamp(tripDate, 14),
            });
          }
        }
        tripRows.push({
          id: tripId, tenant_id: TENANT_ID, branch_id: branch.id, route_id: route.id,
          vehicle_id: uuidFor(`vehicle-${(routeIndex % 3) + 1}`), delivery_staff_id: deliveryStaffId,
          salesman_staff_id: route.staffId, trip_no: tripNo, trip_date: tripDate,
          status: 'completed', total_invoices: tripInvoices.length, total_amount: round2(tripAmount),
          cash_collected: round2(cashCollected), notes: 'Delivery trip closed by dispatch',
          started_at: timestamp(tripDate, 9), completed_at: timestamp(tripDate, 18),
          created_by: userIdByKey.get('store'),
        });
      }
    }

    const complaintRows: Row[] = [];
    const taskRows: Row[] = [];
    const promisedPaymentRows: Row[] = [];
    const recoveryActionRows: Row[] = [];
    const complaintSubjects = [
      'Short delivery reported', 'Expired stock received', 'Invoice copy requested',
      'Scheme discount not applied', 'Damaged cartons delivered', 'Credit note pending',
      'Delivery arrived late', 'Price mismatch on invoice', 'Empty bottle exchange pending',
      'Salesman did not visit',
    ];
    for (let index = 0; index < 24; index += 1) {
      const retailer = retailerRecs[rng.int(0, retailerRecs.length - 1)]!;
      const status = ['open', 'in_progress', 'resolved', 'closed'][index % 4]!;
      complaintRows.push({
        id: uuidFor(`complaint-${index}`), tenant_id: TENANT_ID, retailer_id: retailer.id,
        subject: complaintSubjects[index % complaintSubjects.length]!,
        description: 'Reported by retailer during route visit; verified by supervisor.',
        status, resolution: status === 'resolved' || status === 'closed' ? 'Resolved and communicated to retailer' : null,
        assigned_to: index % 2 === 0 ? userIdByKey.get('supervisor') : userIdByKey.get('gm'),
        created_by: userIdByKey.get('booker1'),
        resolved_at: status === 'resolved' || status === 'closed' ? timestamp(addDays(AS_OF, -rng.int(1, 18)), 16) : null,
      });
    }
    const taskTitles = [
      'Recover cheque from Al-Madina Store', 'Verify expired stock claim', 'Approve October scheme claim',
      'Follow up on blocked outlet', 'Print tax invoices for December', 'Reconcile bank deposit',
      'Confirm new outlet opening', 'Review slow-moving SKUs', 'Plan December trade promotion',
      'Visit top ten outlets with GM',
    ];
    for (let index = 0; index < 20; index += 1) {
      const status = ['open', 'in_progress', 'done'][index % 3]!;
      taskRows.push({
        id: uuidFor(`task-${index}`), tenant_id: TENANT_ID, title: taskTitles[index % taskTitles.length]!,
        description: 'Demo task generated for operations workflow.',
        assigned_to_staff_id: staffRecs[(index % 5) + 3]!.id, due_date: addDays(AS_OF, rng.int(-4, 12)),
        priority: ['normal', 'high', 'urgent'][index % 3]!, status,
        completed_at: status === 'done' ? timestamp(addDays(AS_OF, -rng.int(1, 5)), 17) : null,
        created_by: userIdByKey.get('gm'),
      });
    }
    for (let index = 0; index < 30; index += 1) {
      const retailer = retailerRecs[rng.int(0, retailerRecs.length - 1)]!;
      const status = ['open', 'open', 'kept', 'broken'][index % 4]!;
      promisedPaymentRows.push({
        id: uuidFor(`promise-${index}`), tenant_id: TENANT_ID, retailer_id: retailer.id,
        staff_id: recoveryStaffId, promise_date: addDays(AS_OF, -rng.int(2, 40)),
        due_date: addDays(AS_OF, rng.int(-15, 10)), amount: round2(rng.int(2000, 35000)),
        status, notes: status === 'broken' ? 'Retailer requested more time' : 'Verbal commitment from owner',
        created_by: userIdByKey.get('recovery'),
      });
    }
    for (let index = 0; index < 20; index += 1) {
      const retailer = retailerRecs[rng.int(0, retailerRecs.length - 1)]!;
      recoveryActionRows.push({
        id: uuidFor(`recovery-action-${index}`), tenant_id: TENANT_ID, retailer_id: retailer.id,
        staff_id: recoveryStaffId, action_date: addDays(AS_OF, -rng.int(1, 30)),
        action_type: rng.pick(['call', 'visit', 'sms', 'whatsapp', 'notice']),
        outcome: rng.pick(['Promised payment', 'No answer', 'Cheque requested', 'Dispute resolved', 'Partial payment received']),
        promised_amount: rng.chance(0.5) ? round2(rng.int(5000, 50000)) : null,
        promised_date: rng.chance(0.5) ? addDays(AS_OF, rng.int(1, 15)) : null,
        notes: 'Recovery follow-up recorded by recovery officer', created_by: userIdByKey.get('recovery'),
      });
    }

    const dayClosingRows: Row[] = [];
    for (const [staffIndex, staff] of staffRecs.filter((s) => s.roleType === 'order_booker').entries()) {
      for (const [monthIndex, periodStart] of monthStarts.slice(0, 3).entries()) {
        const closingDate = monthEnd(periodStart);
        const expected = round2((staffSales.get(staff.id) ?? 0) / 8 + rng.int(1000, 5000));
        const counted = round2(expected - rng.int(-800, 1200));
        dayClosingRows.push({
          id: uuidFor(`day-closing-${staff.id}-${monthIndex}`), tenant_id: TENANT_ID,
          branch_id: branch.id, closing_date: closingDate, closing_type: 'salesman',
          staff_id: staff.id, opening_cash: 2000, cash_expected: expected, cash_counted: counted,
          cheques_total: round2(rng.int(10000, 60000)), collections_total: expected,
          returns_total: round2(rng.int(0, 12000)), stock_loaded: round2(rng.int(50000, 150000)),
          stock_sold: round2(rng.int(30000, 120000)), stock_returned: round2(rng.int(1000, 9000)),
          stock_on_hand: round2(rng.int(10000, 50000)), variance_amount: round2(counted - expected),
          variance_reason: Math.abs(counted - expected) > 500 ? 'Cash short by salesman' : null,
          status: monthIndex < 2 ? 'approved' : 'submitted',
          approved_by: monthIndex < 2 ? userIdByKey.get('gm') : null,
          approved_at: monthIndex < 2 ? timestamp(closingDate, 19) : null,
          details: JSON.stringify({ routeCount: 3, demo: true }), created_by: staff.userId ?? userIdByKey.get('booker1'),
        });
      }
    }

    const portalProofRows: Row[] = [];
    for (let index = 0; index < 8; index += 1) {
      const retailer = retailerRecs.filter((r) => r.portalUserId)[0] ?? retailerRecs[index]!;
      portalProofRows.push({
        id: uuidFor(`portal-proof-${index}`), tenant_id: TENANT_ID, retailer_id: retailer.id,
        amount: round2(rng.int(3000, 40000)), reference_no: `IBFT-${rng.int(100000, 999999)}`,
        status: ['pending', 'accepted', 'rejected'][index % 3]!,
        notes: index % 3 === 2 ? 'Screenshot is not readable' : 'Retailer uploaded bank transfer screenshot',
        reviewed_by: index % 3 === 0 ? null : userIdByKey.get('accountant'),
        reviewed_at: index % 3 === 0 ? null : timestamp(addDays(AS_OF, -rng.int(1, 10)), 14),
      });
    }
    const surveyId = uuidFor('survey-shelf-audit');
    const surveyRows: Row[] = [{
      id: surveyId, tenant_id: TENANT_ID, code: 'SURV-01', name: 'Monthly Shelf Availability Audit',
      questions: JSON.stringify([
        { key: 'shelf_share', label: 'Estimated shelf share %', type: 'number' },
        { key: 'oos_skus', label: 'Out of stock SKUs', type: 'number' },
        { key: 'competitor', label: 'Strongest competitor', type: 'text' },
      ]),
      is_active: true,
    }];
    const surveyResponseRows: Row[] = [];
    for (let index = 0; index < 12; index += 1) {
      const visit = visitRows[index * 3];
      if (!visit) continue;
      surveyResponseRows.push({
        id: uuidFor(`survey-response-${index}`), tenant_id: TENANT_ID, survey_id: surveyId,
        visit_id: visit.id, retailer_id: visit.retailer_id, staff_id: visit.staff_id,
        answers: JSON.stringify({
          shelf_share: rng.int(12, 60), oos_skus: rng.int(0, 9),
          competitor: rng.pick(['Unilever', 'Nestle', 'PepsiCo', 'National']),
        }),
        created_at: timestamp(visit.visit_date as string, 11, 30),
      });
    }
    const syncCursorRows: Row[] = [
      {
        id: uuidFor('sync-cursor-1'), tenant_id: TENANT_ID, user_id: userIdByKey.get('booker1')!,
        device_id: 'android-field-01', last_pulled_at: timestamp(AS_OF, 8), last_pushed_at: timestamp(AS_OF, 9),
        metadata: JSON.stringify({ appVersion: '1.0.0' }),
      },
      {
        id: uuidFor('sync-cursor-2'), tenant_id: TENANT_ID, user_id: userIdByKey.get('booker2')!,
        device_id: 'android-field-02', last_pulled_at: timestamp(addDays(AS_OF, -1), 18),
        last_pushed_at: timestamp(addDays(AS_OF, -1), 19), metadata: JSON.stringify({ appVersion: '1.0.0' }),
      },
    ];
    const usageEventRows: Row[] = [
      { id: uuidFor('usage-users'), tenant_id: TENANT_ID, metric: 'users.active', quantity: 11, recorded_at: timestamp(AS_OF, 7) },
      { id: uuidFor('usage-invoices'), tenant_id: TENANT_ID, metric: 'invoices.monthly', quantity: invoiceRows.length, recorded_at: timestamp(AS_OF, 7) },
      { id: uuidFor('usage-retailers'), tenant_id: TENANT_ID, metric: 'retailers.total', quantity: retailerRecs.length, recorded_at: timestamp(AS_OF, 7) },
    ];

    for (const target of targetRows) {
      const scopeId = target.scope_id as string;
      const achieved = target.scope_type === 'company'
        ? round2((companySales.get(scopeId) ?? 0) / 4)
        : round2((staffSales.get(scopeId) ?? 0) / 4);
      target.achieved_value = achieved;
    }

    await insertRows(client, 'teams', ['id', 'tenant_id', 'name', 'is_active'], teamRows);
    await insertRows(client, 'users', ['id', 'tenant_id', 'email', 'full_name', 'password_hash', 'locale', 'status', 'is_platform_admin', 'must_change_password'], userRows);
    await insertRows(client, 'user_roles', ['tenant_id', 'user_id', 'role_id', 'created_by'], userRoleRows);
    await insertRows(client, 'staff', ['id', 'tenant_id', 'user_id', 'branch_id', 'team_id', 'reports_to_id', 'code', 'full_name', 'designation', 'role_type', 'phone', 'cnic', 'join_date', 'is_active', 'created_by'], staffRows);
    await insertRows(client, 'areas', ['id', 'tenant_id', 'code', 'name', 'city'], areaRows);
    await insertRows(client, 'towns', ['id', 'tenant_id', 'area_id', 'code', 'name'], townRows);
    await insertRows(client, 'vehicles', ['id', 'tenant_id', 'branch_id', 'code', 'registration', 'type', 'capacity', 'driver_staff_id', 'is_active'], vehicleRows);
    await insertRows(client, 'warehouses', ['id', 'tenant_id', 'branch_id', 'code', 'name', 'type', 'vehicle_id', 'is_active'], vanWarehouseRows);
    await insertRows(client, 'companies', ['id', 'tenant_id', 'code', 'name', 'short_name', 'contact_person', 'phone', 'email', 'ntn', 'strn', 'address', 'city', 'territory', 'payment_terms_days', 'claim_deadline_days', 'bank_details', 'status'], companyRows);
    await insertRows(client, 'suppliers', ['id', 'tenant_id', 'code', 'name', 'contact_person', 'phone', 'payment_terms_days', 'status'], supplierRows);
    await insertRows(client, 'categories', ['id', 'tenant_id', 'code', 'name'], categoryRows);
    await insertRows(client, 'brands', ['id', 'tenant_id', 'company_id', 'code', 'name', 'is_active'], brandRows);
    await insertRows(client, 'products', ['id', 'tenant_id', 'company_id', 'brand_id', 'category_id', 'tax_group_id', 'code', 'name', 'name_ur', 'barcode', 'base_uom', 'pack_size', 'mrp', 'purchase_price', 'trade_price', 'retailer_margin_pct', 'track_batch', 'track_expiry', 'shelf_life_days', 'min_stock', 'reorder_level', 'max_stock', 'status', 'metadata'], productRows, { chunkSize: 100 });
    await insertRows(client, 'product_batches', ['id', 'tenant_id', 'product_id', 'batch_no', 'mfg_date', 'expiry_date', 'cost_price', 'status'], batchRows, { chunkSize: 100 });
    await insertRows(client, 'product_uoms', ['id', 'tenant_id', 'product_id', 'name', 'factor', 'sale_price', 'is_default_sale'], uomRows, { chunkSize: 100 });
    await insertRows(client, 'routes', ['id', 'tenant_id', 'branch_id', 'town_id', 'salesman_staff_id', 'code', 'name', 'visit_days', 'visit_frequency', 'is_active', 'created_by'], routeRows);
    await insertRows(client, 'price_lists', ['id', 'tenant_id', 'code', 'name', 'outlet_class', 'route_id', 'valid_from', 'status', 'created_by'], priceListRows);
    await insertRows(client, 'price_list_items', ['id', 'tenant_id', 'price_list_id', 'product_id', 'uom', 'price', 'min_price', 'max_discount_pct'], priceListItems, { chunkSize: 150 });
    await insertRows(client, 'schemes', ['id', 'tenant_id', 'company_id', 'code', 'name', 'description', 'scheme_type', 'funding_source', 'company_share_pct', 'priority', 'stackable', 'apply_discount', 'start_date', 'end_date', 'conditions', 'status', 'created_by'], schemeRows);
    await insertRows(client, 'scheme_rules', ['id', 'tenant_id', 'scheme_id', 'rule_type', 'product_id', 'brand_id', 'category_id', 'min_qty', 'max_qty', 'min_value', 'uom', 'benefit_type', 'benefit_value', 'free_product_id', 'free_qty', 'slab_order'], schemeRuleRows);
    await insertRows(client, 'incentive_plans', ['id', 'tenant_id', 'code', 'name', 'plan_type', 'config', 'effective_from', 'is_active', 'created_by'], incentivePlanRows);
    await insertRows(client, 'targets', ['id', 'tenant_id', 'name', 'period_start', 'period_end', 'scope_type', 'scope_id', 'target_type', 'target_value', 'achieved_value', 'weekly_phasing', 'created_by'], targetRows);
    await insertRows(client, 'retailers', ['id', 'tenant_id', 'code', 'name', 'owner_name', 'phone', 'email', 'address', 'area_id', 'town_id', 'channel_id', 'outlet_class', 'outlet_type', 'route_id', 'price_list_id', 'assigned_staff_id', 'portal_user_id', 'credit_limit', 'credit_days', 'opening_balance', 'balance', 'status', 'notes', 'created_by'], retailerRows, { chunkSize: 100 });
    await insertRows(client, 'retailer_contacts', ['id', 'tenant_id', 'retailer_id', 'name', 'phone', 'designation', 'is_primary'], retailerContactRows, { chunkSize: 100 });
    await insertRows(client, 'route_outlets', ['id', 'tenant_id', 'route_id', 'retailer_id', 'seq', 'is_active'], routeOutletRows, { chunkSize: 100 });
    await insertRows(client, 'journal_entries', ['id', 'tenant_id', 'branch_id', 'entry_no', 'entry_date', 'memo', 'source_type', 'source_id', 'status', 'total_debit', 'total_credit', 'posted_by', 'posted_at', 'created_by'], journalRows, { chunkSize: 100 });
    await insertRows(client, 'journal_lines', ['id', 'tenant_id', 'journal_entry_id', 'account_id', 'debit', 'credit', 'description', 'party_type', 'party_id', 'company_id', 'route_id', 'salesman_staff_id'], journalLineRows, { chunkSize: 150 });
    await insertRows(client, 'purchase_invoices', ['id', 'tenant_id', 'branch_id', 'company_id', 'supplier_id', 'invoice_no', 'supplier_invoice_no', 'invoice_date', 'due_date', 'status', 'subtotal', 'tax_amount', 'total', 'paid_amount', 'balance', 'journal_entry_id', 'posted_by', 'posted_at', 'created_by'], purchaseInvoiceRows);
    await insertRows(client, 'purchase_invoice_lines', ['id', 'tenant_id', 'purchase_invoice_id', 'product_id', 'qty', 'unit_cost', 'tax_rate', 'tax_amount', 'line_total'], purchaseLineRows, { chunkSize: 150 });
    await insertRows(client, 'party_payments', ['id', 'tenant_id', 'branch_id', 'party_type', 'party_id', 'payment_no', 'payment_date', 'payment_method', 'amount', 'status', 'journal_entry_id', 'created_by'], purchasePaymentRows);
    await insertRows(client, 'payment_allocations', ['id', 'tenant_id', 'payment_id', 'purchase_invoice_id', 'amount'], paymentAllocationRows);
    await insertRows(client, 'party_ledger_entries', ['id', 'tenant_id', 'party_type', 'party_id', 'branch_id', 'entry_date', 'doc_type', 'doc_id', 'description', 'debit', 'credit', 'company_id'], partyLedgerRows, { chunkSize: 150 });
    await insertRows(client, 'sales_orders', ['id', 'tenant_id', 'branch_id', 'warehouse_id', 'retailer_id', 'route_id', 'salesman_staff_id', 'order_no', 'order_date', 'source', 'price_list_id', 'status', 'subtotal', 'discount_amount', 'scheme_discount', 'tax_amount', 'total', 'credit_status', 'submitted_at', 'approved_by', 'approved_at', 'created_by'], salesOrderRows, { chunkSize: 100 });
    await insertRows(client, 'sales_order_lines', ['id', 'tenant_id', 'sales_order_id', 'product_id', 'uom', 'qty', 'qty_base', 'unit_price', 'discount_pct', 'discount_amount', 'scheme_discount', 'tax_rate', 'tax_amount', 'line_total'], salesOrderLineRows, { chunkSize: 150 });
    await insertRows(client, 'invoices', ['id', 'tenant_id', 'branch_id', 'warehouse_id', 'retailer_id', 'route_id', 'salesman_staff_id', 'sales_order_id', 'price_list_id', 'invoice_no', 'invoice_date', 'due_date', 'status', 'delivery_status', 'source', 'subtotal', 'discount_amount', 'scheme_discount', 'tax_amount', 'total', 'paid_amount', 'credit_note_amount', 'balance', 'cost_total', 'journal_entry_id', 'posted_by', 'posted_at', 'created_by'], invoiceRows, { chunkSize: 100 });
    await insertRows(client, 'invoice_lines', ['id', 'tenant_id', 'invoice_id', 'product_id', 'uom', 'qty', 'qty_base', 'returned_qty', 'unit_price', 'discount_pct', 'discount_amount', 'scheme_discount', 'tax_rate', 'tax_amount', 'line_total', 'cost_price', 'cost_total', 'price_explanation'], invoiceLineRows, { chunkSize: 150 });
    await insertRows(client, 'invoice_line_batches', ['id', 'tenant_id', 'invoice_line_id', 'batch_id', 'qty', 'unit_cost'], invoiceLineBatchRows, { chunkSize: 150 });
    await insertRows(client, 'claims', ['id', 'tenant_id', 'company_id', 'claim_no', 'claim_type', 'claim_date', 'period_start', 'period_end', 'status', 'subtotal', 'approved_amount', 'settled_amount', 'deadline_date', 'description', 'submitted_at', 'submitted_by', 'resolved_at', 'created_by'], claimRows, { chunkSize: 100 });
    await insertRows(client, 'claim_lines', ['id', 'tenant_id', 'claim_id', 'product_id', 'invoice_id', 'invoice_line_id', 'source_type', 'source_id', 'description', 'qty', 'amount', 'approved_amount'], claimLineRows, { chunkSize: 150 });
    await insertRows(client, 'claim_settlements', ['id', 'tenant_id', 'claim_id', 'settlement_date', 'settlement_type', 'amount', 'reference', 'journal_entry_id', 'created_by'], claimSettlementRows);
    await insertRows(client, 'scheme_benefits', ['id', 'tenant_id', 'scheme_id', 'invoice_id', 'invoice_line_id', 'retailer_id', 'company_id', 'benefit_date', 'benefit_amount', 'benefit_qty', 'funding_source', 'claim_amount', 'claim_id'], schemeBenefitRows, { chunkSize: 150 });
    await insertRows(client, 'invoice_line_schemes', ['id', 'tenant_id', 'invoice_id', 'invoice_line_id', 'scheme_id', 'company_id', 'scheme_name', 'benefit_type', 'benefit_amount', 'benefit_qty', 'funding_source', 'company_share_pct', 'claim_amount', 'explanation'], invoiceSchemeRows, { chunkSize: 150 });
    await insertRows(client, 'receipts', ['id', 'tenant_id', 'branch_id', 'retailer_id', 'route_id', 'salesman_staff_id', 'receipt_no', 'receipt_date', 'payment_method', 'bank_account_id', 'amount', 'allocated_amount', 'unallocated_amount', 'status', 'source', 'journal_entry_id', 'posted_by', 'posted_at', 'created_by'], receiptRows, { chunkSize: 100 });
    await insertRows(client, 'receipt_allocations', ['id', 'tenant_id', 'receipt_id', 'invoice_id', 'amount', 'allocation_type', 'created_by'], allocationRows, { chunkSize: 150 });
    await insertRows(client, 'cheques', ['id', 'tenant_id', 'branch_id', 'retailer_id', 'receipt_id', 'cheque_no', 'bank_name', 'bank_branch', 'amount', 'cheque_date', 'due_date', 'status', 'deposited_at', 'cleared_at', 'created_by'], chequeRows);
    await insertRows(client, 'sales_returns', ['id', 'tenant_id', 'branch_id', 'warehouse_id', 'retailer_id', 'invoice_id', 'return_no', 'return_date', 'return_type', 'reason_id', 'status', 'subtotal', 'tax_amount', 'total', 'approved_by', 'approved_at', 'posted_by', 'posted_at', 'created_by'], salesReturnRows, { chunkSize: 100 });
    await insertRows(client, 'credit_notes', ['id', 'tenant_id', 'branch_id', 'retailer_id', 'invoice_id', 'sales_return_id', 'credit_note_no', 'credit_note_date', 'reason_id', 'status', 'subtotal', 'tax_amount', 'total', 'journal_entry_id', 'posted_by', 'posted_at', 'created_by'], creditNoteRows, { chunkSize: 100 });
    await insertRows(client, 'credit_note_lines', ['id', 'tenant_id', 'credit_note_id', 'invoice_line_id', 'product_id', 'qty', 'unit_price', 'tax_amount', 'line_total'], creditNoteLineRows, { chunkSize: 150 });
    await insertRows(client, 'expense_vouchers', ['id', 'tenant_id', 'branch_id', 'expense_no', 'expense_date', 'expense_head_id', 'payment_account_id', 'payee', 'amount', 'tax_amount', 'total', 'reference', 'status', 'journal_entry_id', 'approved_by', 'approved_at', 'created_by'], expenseRows);
    await insertRows(client, 'stock_adjustments', ['id', 'tenant_id', 'branch_id', 'warehouse_id', 'adjustment_no', 'adjustment_date', 'adjustment_type', 'reason_id', 'status', 'total_value', 'notes', 'approved_by', 'approved_at', 'posted_by', 'posted_at', 'created_by'], stockAdjustmentRows);
    await insertRows(client, 'stock_adjustment_lines', ['id', 'tenant_id', 'stock_adjustment_id', 'product_id', 'batch_id', 'qty_delta', 'unit_cost', 'reason_id'], stockAdjustmentLineRows);
    await insertRows(client, 'write_offs', ['id', 'tenant_id', 'retailer_id', 'invoice_id', 'amount', 'reason', 'status', 'approved_by', 'approved_at', 'journal_entry_id', 'created_by'], writeOffRows);
    await insertRows(client, 'visits', ['id', 'tenant_id', 'branch_id', 'route_id', 'retailer_id', 'staff_id', 'visit_date', 'status', 'is_planned', 'check_in_at', 'check_out_at', 'duration_seconds', 'order_id', 'sales_value', 'collected_amount', 'notes', 'reason_id', 'created_by'], visitRows, { chunkSize: 150 });
    await insertRows(client, 'visit_activities', ['id', 'tenant_id', 'visit_id', 'activity_type', 'ref_type', 'ref_id', 'notes', 'metadata', 'created_by'], visitActivityRows, { chunkSize: 150 });
    await insertRows(client, 'delivery_trips', ['id', 'tenant_id', 'branch_id', 'route_id', 'vehicle_id', 'delivery_staff_id', 'salesman_staff_id', 'trip_no', 'trip_date', 'status', 'total_invoices', 'total_amount', 'cash_collected', 'notes', 'started_at', 'completed_at', 'created_by'], tripRows);
    await insertRows(client, 'delivery_trip_invoices', ['id', 'tenant_id', 'trip_id', 'invoice_id', 'delivery_status', 'delivered_at', 'notes'], tripInvoiceRows, { chunkSize: 150 });
    await insertRows(client, 'delivery_proofs', ['id', 'tenant_id', 'trip_id', 'invoice_id', 'proof_type', 'received_by_name', 'notes', 'created_by'], deliveryProofRows, { chunkSize: 150 });
    await insertRows(client, 'delivery_attempts', ['id', 'tenant_id', 'trip_id', 'invoice_id', 'attempt_no', 'status', 'proof_id', 'attempted_by', 'attempted_at'], deliveryAttemptRows, { chunkSize: 150 });
    await insertRows(client, 'complaints', ['id', 'tenant_id', 'retailer_id', 'subject', 'description', 'status', 'resolution', 'assigned_to', 'created_by', 'resolved_at'], complaintRows);
    await insertRows(client, 'tasks', ['id', 'tenant_id', 'title', 'description', 'assigned_to_staff_id', 'due_date', 'priority', 'status', 'completed_at', 'created_by'], taskRows);
    await insertRows(client, 'promised_payments', ['id', 'tenant_id', 'retailer_id', 'staff_id', 'promise_date', 'due_date', 'amount', 'status', 'notes', 'created_by'], promisedPaymentRows);
    await insertRows(client, 'recovery_actions', ['id', 'tenant_id', 'retailer_id', 'staff_id', 'action_date', 'action_type', 'outcome', 'promised_amount', 'promised_date', 'notes', 'created_by'], recoveryActionRows);
    await insertRows(client, 'day_closings', ['id', 'tenant_id', 'branch_id', 'closing_date', 'closing_type', 'staff_id', 'opening_cash', 'cash_expected', 'cash_counted', 'cheques_total', 'collections_total', 'returns_total', 'stock_loaded', 'stock_sold', 'stock_returned', 'stock_on_hand', 'variance_amount', 'variance_reason', 'status', 'approved_by', 'approved_at', 'details', 'created_by'], dayClosingRows);
    await insertRows(client, 'portal_payment_proofs', ['id', 'tenant_id', 'retailer_id', 'amount', 'reference_no', 'status', 'notes', 'reviewed_by', 'reviewed_at'], portalProofRows);
    await insertRows(client, 'surveys', ['id', 'tenant_id', 'code', 'name', 'questions', 'is_active'], surveyRows);
    await insertRows(client, 'survey_responses', ['id', 'tenant_id', 'survey_id', 'visit_id', 'retailer_id', 'staff_id', 'answers', 'created_at'], surveyResponseRows);
    await insertRows(client, 'sync_cursors', ['id', 'tenant_id', 'user_id', 'device_id', 'last_pulled_at', 'last_pushed_at', 'metadata'], syncCursorRows);
    await insertRows(client, 'usage_events', ['id', 'tenant_id', 'metric', 'quantity', 'recorded_at'], usageEventRows);

    for (const update of orderInvoiceUpdates) {
      await client.query('update sales_orders set invoice_id = $1 where id = $2 and tenant_id = $3', [update.invoiceId, update.orderId, TENANT_ID]);
    }
    for (const update of receiptChequeUpdates) {
      await client.query('update receipts set cheque_id = $1 where id = $2 and tenant_id = $3', [update.chequeId, update.receiptId, TENANT_ID]);
    }
    for (const row of salesReturnRows) {
      const returnId = row.id as string;
      const creditNote = creditNoteRows.find((note) => note.sales_return_id === returnId);
      if (creditNote) {
        await client.query('update sales_returns set credit_note_id = $1 where id = $2 and tenant_id = $3', [creditNote.id, returnId, TENANT_ID]);
      }
    }
    for (const invoiceRow of invoiceRows) {
      if (invoiceRow.trip_id) {
        await client.query('update invoices set trip_id = $1 where id = $2 and tenant_id = $3', [invoiceRow.trip_id, invoiceRow.id, TENANT_ID]);
      }
    }
    for (const team of teamRows) {
      const leaderId = team.id === teamNorth ? supervisorA : supervisorB;
      await client.query('update teams set leader_staff_id = $1 where id = $2 and tenant_id = $3', [leaderId, team.id, TENANT_ID]);
    }
    await client.query("update staff set commission_plan_id = $1 where tenant_id = $2 and role_type = 'order_booker'", [incentivePlanId, TENANT_ID]);

    await insertRows(client, 'stock_movements', ['id', 'tenant_id', 'branch_id', 'warehouse_id', 'product_id', 'batch_id', 'movement_type', 'qty_base', 'unit_cost', 'value', 'ref_type', 'ref_id', 'movement_date', 'notes', 'created_by'], stockMoves, { chunkSize: 150 });
    const stockBalanceRows: Row[] = [];
    for (const state of stockState.values()) {
      if (state.qty <= 0) continue;
      stockBalanceRows.push({
        id: uuidFor(`stock-balance-${stockKey(state.warehouseId, state.product.id, state.batchId)}`),
        tenant_id: TENANT_ID, warehouse_id: state.warehouseId, product_id: state.product.id,
        batch_id: state.batchId, qty: round2(state.qty), avg_cost: round2(state.value / state.qty),
      });
    }
    await insertRows(client, 'stock_balances', ['id', 'tenant_id', 'warehouse_id', 'product_id', 'batch_id', 'qty', 'avg_cost'], stockBalanceRows, { chunkSize: 150 });

    await client.query(
      `insert into subscriptions (tenant_id, plan_id, status, current_period_start, current_period_end, amount, currency)
       values ($1, $2, 'active', '2026-07-01', '2027-06-30', 0, 'PKR')`,
      [TENANT_ID, plan.id],
    );
    for (const [docType, series] of numberSeries) {
      await client.query(
        'update number_series set next_number = $1, period_key = $2, updated_at = now() where tenant_id = $3 and branch_id = $4 and doc_type = $5',
        [series.next_number, '2026', TENANT_ID, branch.id, docType],
      );
    }

    counts.users = userRows.length;
    counts.retailers = retailerRows.length;
    counts.products = productRows.length;
    counts.invoices = invoiceRows.length;
    counts.invoiceLines = invoiceLineRows.length;
    counts.purchases = purchaseInvoiceRows.length;
    counts.receipts = receiptRows.length;
    counts.returns = salesReturnRows.length;
    counts.claims = claimRows.length;
    counts.visits = visitRows.length;
    counts.trips = tripRows.length;
    counts.journals = journalRows.length;
    counts.stockMovements = stockMoves.length;
    await client.query('commit');
    try {
      await client.query('select refresh_sales_summaries()');
    } catch {
      counts.summaryRefresh = 0;
    }
    return { message: `demo tenant seeded with ${invoiceRows.length} invoices`, counts };
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}
