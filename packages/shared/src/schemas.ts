import { z, ZodError } from 'zod';

export const uuid = z.string().uuid('Must be a valid id');
export const optionalUuid = uuid.optional().nullable();
export const email = z.string().trim().toLowerCase().email('Invalid email address');
export const phone = z.string().trim().min(3).max(30);
export const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const optionalDateString = dateString.optional().nullable();
export const decimalString = z
  .union([z.string().trim(), z.number().finite()])
  .transform((value) => String(value))
  .refine((value) => /^-?\d+(\.\d+)?$/.test(value), 'Invalid decimal value');

export const positiveDecimal = decimalString.refine((value) => Number(value) > 0, 'Must be greater than zero');
export const nonNegativeDecimal = decimalString.refine((value) => Number(value) >= 0, 'Cannot be negative');
export const percent = z.coerce.number().min(0).max(100);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  search: z.string().trim().optional(),
  sort: z.string().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Use at least 8 characters'),
});

export const inviteUserSchema = z.object({
  email,
  fullName: z.string().trim().min(2),
  roleCode: z.string().min(1),
  branchId: optionalUuid,
  phone: phone.optional().nullable(),
  password: z.string().min(8).optional(),
});

export const onboardingSchema = z.object({
  business: z.object({
    name: z.string().trim().min(2),
    legalName: z.string().trim().optional(),
    ntn: z.string().trim().optional(),
    strn: z.string().trim().optional(),
    phone: phone.optional(),
    email: email.optional(),
    address: z.string().trim().optional(),
    city: z.string().trim().optional(),
    country: z.string().trim().default('PK'),
    currency: z.string().trim().default('PKR'),
    locale: z.enum(['en', 'ur']).default('en'),
    timezone: z.string().default('Asia/Karachi'),
  }),
  planCode: z.string().default('growth'),
  branchName: z.string().trim().optional(),
  admin: z.object({
    fullName: z.string().trim().min(2),
    email,
    password: z.string().min(8),
    phone: phone.optional(),
  }),
});

export const companySchema = z.object({
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(2),
  shortName: z.string().trim().optional().nullable(),
  contactPerson: z.string().trim().optional().nullable(),
  phone: phone.optional().nullable(),
  email: email.optional().nullable(),
  ntn: z.string().trim().optional().nullable(),
  strn: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  city: z.string().trim().optional().nullable(),
  territory: z.string().trim().optional().nullable(),
  paymentTermsDays: z.coerce.number().int().min(0).default(0),
  creditLimitGiven: nonNegativeDecimal.default('0'),
  marginStructure: z.record(z.unknown()).default({}),
  returnPolicy: z.string().trim().optional().nullable(),
  claimRules: z.record(z.unknown()).default({}),
  claimDeadlineDays: z.coerce.number().int().min(0).default(30),
  bankDetails: z.record(z.unknown()).default({}),
  openingBalance: decimalString.default('0'),
  status: z.enum(['active', 'inactive']).default('active'),
});

export const brandSchema = z.object({
  companyId: uuid,
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  imageUrl: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const categorySchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  parentId: optionalUuid,
});

export const taxGroupSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  taxType: z.enum(['sales_tax', 'fed', 'exempt', 'zero']).default('sales_tax'),
  rate: z.coerce.number().min(0).max(100).default(0),
  isInclusive: z.boolean().default(false),
  furtherTaxRate: z.coerce.number().min(0).max(100).default(0),
  withholdingRate: z.coerce.number().min(0).max(100).default(0),
  inputCreditAllowed: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const productSchema = z.object({
  companyId: uuid,
  brandId: optionalUuid,
  categoryId: optionalUuid,
  taxGroupId: optionalUuid,
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  nameUr: z.string().trim().optional().nullable(),
  description: z.string().trim().optional().nullable(),
  barcode: z.string().trim().optional().nullable(),
  baseUom: z.string().trim().default('PCS'),
  packSize: z.string().trim().min(1).default('1'),
  weightGrams: nonNegativeDecimal.optional().nullable(),
  tariffCode: z.string().trim().optional().nullable(),
  mrp: nonNegativeDecimal.default('0'),
  purchasePrice: nonNegativeDecimal.default('0'),
  tradePrice: nonNegativeDecimal.default('0'),
  retailerMarginPct: z.coerce.number().min(0).max(100).default(0),
  trackBatch: z.boolean().default(false),
  trackExpiry: z.boolean().default(false),
  shelfLifeDays: z.coerce.number().int().min(0).optional().nullable(),
  minStock: nonNegativeDecimal.default('0'),
  reorderLevel: nonNegativeDecimal.default('0'),
  maxStock: nonNegativeDecimal.default('0'),
  imageUrl: z.string().optional().nullable(),
  status: z.enum(['active', 'discontinued']).default('active'),
  uoms: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        factor: positiveDecimal,
        salePrice: nonNegativeDecimal.optional().nullable(),
        isDefaultSale: z.boolean().default(false),
      }),
    )
    .default([]),
});

export const retailerSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  ownerName: z.string().trim().optional().nullable(),
  phone: phone.optional().nullable(),
  phone2: phone.optional().nullable(),
  email: email.optional().nullable(),
  address: z.string().trim().optional().nullable(),
  areaId: optionalUuid,
  townId: optionalUuid,
  channelId: optionalUuid,
  outletClass: z.enum(['A', 'B', 'C']).default('C'),
  outletType: z.string().trim().optional().nullable(),
  routeId: optionalUuid,
  priceListId: optionalUuid,
  assignedStaffId: optionalUuid,
  creditLimit: nonNegativeDecimal.default('0'),
  creditDays: z.coerce.number().int().min(0).default(0),
  openingBalance: decimalString.default('0'),
  status: z.enum(['pending', 'active', 'blocked']).default('active'),
  notes: z.string().trim().optional().nullable(),
  cnic: z.string().trim().optional().nullable(),
});

export const routeSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  branchId: optionalUuid,
  townId: optionalUuid,
  salesmanStaffId: optionalUuid,
  visitDays: z.array(z.coerce.number().int().min(1).max(7)).default([1, 2, 3, 4, 5, 6]),
  visitFrequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly']).default('weekly'),
  isActive: z.boolean().default(true),
});

export const staffSchema = z.object({
  code: z.string().trim().min(1),
  fullName: z.string().trim().min(1),
  roleType: z.enum(['manager', 'supervisor', 'order_booker', 'van_salesman', 'delivery_man', 'recovery_officer', 'accountant', 'store_keeper', 'other']),
  designation: z.string().trim().optional().nullable(),
  branchId: optionalUuid,
  teamId: optionalUuid,
  reportsToId: optionalUuid,
  phone: phone.optional().nullable(),
  cnic: z.string().trim().optional().nullable(),
  email: email.optional().nullable(),
  joinDate: optionalDateString,
  salaryPlan: z.record(z.unknown()).default({}),
  commissionPlanId: optionalUuid,
  address: z.string().trim().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const supplierSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  contactPerson: z.string().trim().optional().nullable(),
  phone: phone.optional().nullable(),
  email: email.optional().nullable(),
  ntn: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  paymentTermsDays: z.coerce.number().int().min(0).default(0),
  openingBalance: decimalString.default('0'),
  status: z.enum(['active', 'inactive']).default('active'),
});

export const warehouseSchema = z.object({
  branchId: uuid,
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  type: z.enum(['main', 'secondary', 'van', 'quarantine']).default('main'),
  vehicleId: optionalUuid,
  isActive: z.boolean().default(true),
});

export const vehicleSchema = z.object({
  branchId: optionalUuid,
  code: z.string().trim().min(1),
  registration: z.string().trim().optional().nullable(),
  type: z.string().trim().default('van'),
  capacity: nonNegativeDecimal.optional().nullable(),
  driverStaffId: optionalUuid,
  isActive: z.boolean().default(true),
});

export const priceListSchema = z.object({
  companyId: optionalUuid,
  routeId: optionalUuid,
  channelId: optionalUuid,
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  outletClass: z.enum(['A', 'B', 'C']).optional().nullable(),
  validFrom: dateString.default(new Date().toISOString().slice(0, 10)),
  validTo: optionalDateString,
  status: z.enum(['draft', 'active', 'expired']).default('active'),
  items: z
    .array(
      z.object({
        productId: uuid,
        uom: z.string().trim().default('PCS'),
        price: nonNegativeDecimal,
        minPrice: nonNegativeDecimal.optional().nullable(),
        maxDiscountPct: z.coerce.number().min(0).max(100).default(0),
      }),
    )
    .default([]),
});

export const schemeSchema = z.object({
  companyId: optionalUuid,
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().trim().optional().nullable(),
  schemeType: z.enum(['percent', 'flat', 'free_goods', 'slab', 'bundle', 'invoice', 'trade', 'cash', 'mix', 'cumulative', 'launch', 'rebate']),
  fundingSource: z.enum(['company', 'shared', 'distributor']).default('company'),
  companySharePct: z.coerce.number().min(0).max(100).optional().nullable(),
  priority: z.coerce.number().int().default(100),
  stackable: z.boolean().default(true),
  exclusivityGroup: z.string().trim().optional().nullable(),
  applyDiscount: z.boolean().default(true),
  startDate: dateString,
  endDate: optionalDateString,
  conditions: z.record(z.unknown()).default({}),
  budgetAmount: nonNegativeDecimal.optional().nullable(),
  perOutletLimit: nonNegativeDecimal.optional().nullable(),
  status: z.enum(['draft', 'active', 'paused', 'ended']).default('active'),
  rules: z
    .array(
      z.object({
        ruleType: z.enum(['qualify', 'benefit']).default('qualify'),
        productId: optionalUuid,
        brandId: optionalUuid,
        categoryId: optionalUuid,
        minQty: nonNegativeDecimal.optional().nullable(),
        maxQty: nonNegativeDecimal.optional().nullable(),
        minValue: nonNegativeDecimal.optional().nullable(),
        benefitType: z.enum(['percent', 'flat', 'free_qty', 'fixed_price']).optional().nullable(),
        benefitValue: decimalString.optional().nullable(),
        freeProductId: optionalUuid,
        freeQty: nonNegativeDecimal.optional().nullable(),
        slabOrder: z.coerce.number().int().default(0),
      }),
    )
    .min(1),
});

export const invoiceLineSchema = z.object({
  productId: uuid,
  uom: z.string().trim().default('PCS'),
  qty: positiveDecimal,
  unitPrice: nonNegativeDecimal.optional(),
  discountPct: z.coerce.number().min(0).max(100).default(0),
  discountAmount: nonNegativeDecimal.optional(),
  manualPriceOverride: z.boolean().default(false),
  priceOverrideReason: z.string().trim().optional().nullable(),
});

export const invoiceSchema = z.object({
  branchId: uuid,
  warehouseId: uuid,
  retailerId: uuid,
  routeId: optionalUuid,
  salesmanStaffId: optionalUuid,
  priceListId: optionalUuid,
  invoiceDate: dateString.default(new Date().toISOString().slice(0, 10)),
  dueDate: optionalDateString,
  source: z.enum(['office', 'field', 'phone', 'portal', 'van']).default('office'),
  notes: z.string().trim().optional().nullable(),
  lines: z.array(invoiceLineSchema).min(1),
  schemeIds: z.array(uuid).default([]),
  post: z.boolean().default(true),
  allowCreditOverride: z.boolean().default(false),
  trn: z.string().trim().optional().nullable(),
});

export const orderSchema = invoiceSchema.extend({
  post: z.boolean().default(false),
  orderDate: dateString.default(new Date().toISOString().slice(0, 10)),
});

export const purchaseOrderSchema = z.object({
  branchId: uuid,
  companyId: optionalUuid,
  supplierId: optionalUuid,
  warehouseId: optionalUuid,
  orderDate: dateString.default(new Date().toISOString().slice(0, 10)),
  expectedDate: optionalDateString,
  notes: z.string().trim().optional().nullable(),
  lines: z
    .array(
      z.object({
        productId: uuid,
        uom: z.string().trim().default('PCS'),
        qty: positiveDecimal,
        unitCost: nonNegativeDecimal,
        taxRate: z.coerce.number().min(0).max(100).default(0),
      }),
    )
    .min(1),
});

export const grnSchema = z.object({
  branchId: uuid,
  warehouseId: uuid,
  companyId: optionalUuid,
  supplierId: optionalUuid,
  purchaseOrderId: optionalUuid,
  receiptDate: dateString.default(new Date().toISOString().slice(0, 10)),
  supplierInvoiceNo: z.string().trim().optional().nullable(),
  supplierInvoiceDate: optionalDateString,
  freightAmount: nonNegativeDecimal.default('0'),
  notes: z.string().trim().optional().nullable(),
  post: z.boolean().default(true),
  lines: z
    .array(
      z.object({
        productId: uuid,
        batchNo: z.string().trim().optional().nullable(),
        mfgDate: optionalDateString,
        expiryDate: optionalDateString,
        qtyReceived: positiveDecimal,
        qtyDamaged: nonNegativeDecimal.default('0'),
        qtyShort: nonNegativeDecimal.default('0'),
        unitCost: nonNegativeDecimal,
        taxRate: z.coerce.number().min(0).max(100).default(0),
      }),
    )
    .min(1),
});

export const transferSchema = z.object({
  branchId: uuid,
  fromWarehouseId: uuid,
  toWarehouseId: uuid,
  transferDate: dateString.default(new Date().toISOString().slice(0, 10)),
  notes: z.string().trim().optional().nullable(),
  lines: z.array(z.object({ productId: uuid, batchId: optionalUuid, qty: positiveDecimal, unitCost: nonNegativeDecimal.default('0') })).min(1),
});

export const adjustmentSchema = z.object({
  branchId: uuid,
  warehouseId: uuid,
  adjustmentDate: dateString.default(new Date().toISOString().slice(0, 10)),
  adjustmentType: z.enum(['adjustment', 'damage', 'expiry', 'opening']).default('adjustment'),
  reasonId: optionalUuid,
  notes: z.string().trim().optional().nullable(),
  lines: z.array(z.object({ productId: uuid, batchId: optionalUuid, qtyDelta: decimalString, unitCost: nonNegativeDecimal.default('0') })).min(1),
});

export const stockCountSchema = z.object({
  branchId: uuid,
  warehouseId: uuid,
  countDate: dateString.default(new Date().toISOString().slice(0, 10)),
  countType: z.enum(['full', 'cycle']).default('full'),
  notes: z.string().trim().optional().nullable(),
  lines: z.array(z.object({ productId: uuid, batchId: optionalUuid, systemQty: nonNegativeDecimal.default('0'), countedQty: nonNegativeDecimal })).min(1),
});

export const receiptAllocationSchema = z.object({
  invoiceId: uuid,
  amount: positiveDecimal,
});

export const receiptSchema = z.object({
  branchId: uuid,
  retailerId: uuid,
  receiptDate: dateString.default(new Date().toISOString().slice(0, 10)),
  paymentMethod: z.enum(['cash', 'cheque', 'bank', 'wallet']),
  bankAccountId: optionalUuid,
  amount: positiveDecimal,
  referenceNo: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  source: z.enum(['office', 'field', 'van', 'portal']).default('office'),
  allocations: z.array(receiptAllocationSchema).default([]),
  autoAllocate: z.boolean().default(true),
  cheque: z
    .object({
      chequeNo: z.string().trim().min(1),
      bankName: z.string().trim().optional().nullable(),
      bankBranch: z.string().trim().optional().nullable(),
      chequeDate: dateString,
      dueDate: optionalDateString,
    })
    .optional()
    .nullable(),
});

export const chequeActionSchema = z.object({
  action: z.enum(['deposit', 'clear', 'bounce', 'cancel']),
  bankAccountId: optionalUuid,
  bounceReason: z.string().trim().optional().nullable(),
  penaltyAmount: nonNegativeDecimal.default('0'),
});

export const retailerPaymentSchema = z.object({
  branchId: uuid,
  retailerId: uuid,
  amount: positiveDecimal,
  paymentDate: dateString.default(new Date().toISOString().slice(0, 10)),
  paymentMethod: z.enum(['cash', 'cheque', 'bank', 'adjustment']),
  bankAccountId: optionalUuid,
  referenceNo: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  purchaseInvoiceIds: z.array(uuid).default([]),
});

export const expenseSchema = z.object({
  branchId: optionalUuid,
  expenseDate: dateString.default(new Date().toISOString().slice(0, 10)),
  expenseHeadId: uuid,
  paymentAccountId: optionalUuid,
  payee: z.string().trim().optional().nullable(),
  amount: positiveDecimal,
  taxAmount: nonNegativeDecimal.default('0'),
  reference: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  post: z.boolean().default(true),
});

export const journalLineSchema = z.object({
  accountId: uuid,
  debit: nonNegativeDecimal.default('0'),
  credit: nonNegativeDecimal.default('0'),
  description: z.string().trim().optional().nullable(),
  partyType: z.enum(['retailer', 'company', 'supplier', 'staff', 'bank']).optional().nullable(),
  partyId: optionalUuid,
  companyId: optionalUuid,
});

export const journalSchema = z.object({
  branchId: optionalUuid,
  entryDate: dateString.default(new Date().toISOString().slice(0, 10)),
  memo: z.string().trim().optional().nullable(),
  lines: z.array(journalLineSchema).min(2),
});

export const dayCloseSchema = z.object({
  branchId: uuid,
  closingDate: dateString.default(new Date().toISOString().slice(0, 10)),
  closingType: z.enum(['salesman', 'van', 'cashier']).default('salesman'),
  staffId: optionalUuid,
  warehouseId: optionalUuid,
  cashCounted: nonNegativeDecimal.default('0'),
  chequesTotal: nonNegativeDecimal.default('0'),
  varianceReason: z.string().trim().optional().nullable(),
  details: z.record(z.unknown()).default({}),
});

export const claimLineSchema = z.object({
  productId: optionalUuid,
  invoiceId: optionalUuid,
  invoiceLineId: optionalUuid,
  sourceType: z.string().trim().optional().nullable(),
  sourceId: optionalUuid,
  description: z.string().trim().optional().nullable(),
  qty: nonNegativeDecimal.optional().nullable(),
  amount: nonNegativeDecimal,
  metadata: z.record(z.unknown()).default({}),
});

export const claimSchema = z.object({
  companyId: uuid,
  claimType: z.enum(['scheme', 'damage_expiry', 'shortage', 'price_difference', 'trade_spend', 'return', 'freight', 'other']),
  claimDate: dateString.default(new Date().toISOString().slice(0, 10)),
  periodStart: optionalDateString,
  periodEnd: optionalDateString,
  description: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  lines: z.array(claimLineSchema).default([]),
});

export const claimSettlementSchema = z.object({
  settlementDate: dateString.default(new Date().toISOString().slice(0, 10)),
  settlementType: z.enum(['credit_note', 'payment', 'adjustment']).default('credit_note'),
  amount: positiveDecimal,
  reference: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export const targetSchema = z.object({
  name: z.string().trim().min(1),
  periodStart: dateString,
  periodEnd: dateString,
  scopeType: z.enum(['company', 'brand', 'product', 'route', 'salesman', 'team', 'overall']),
  scopeId: optionalUuid,
  targetType: z.enum(['value', 'volume', 'lines', 'new_outlets', 'collections', 'strike_rate']).default('value'),
  targetValue: nonNegativeDecimal,
  weeklyPhasing: z.array(nonNegativeDecimal).default([]),
  notes: z.string().trim().optional().nullable(),
  lines: z.array(z.object({ productId: optionalUuid, brandId: optionalUuid, valueTarget: nonNegativeDecimal.default('0'), volumeTarget: nonNegativeDecimal.default('0') })).default([]),
});

export const visitSchema = z.object({
  routeId: optionalUuid,
  retailerId: uuid,
  visitDate: dateString.default(new Date().toISOString().slice(0, 10)),
  staffId: optionalUuid,
  notes: z.string().trim().optional().nullable(),
  order: invoiceSchema.partial().optional().nullable(),
  collectedAmount: nonNegativeDecimal.default('0'),
});

export const syncPushSchema = z.object({
  deviceId: z.string().default('default'),
  items: z
    .array(
      z.object({
        id: uuid,
        type: z.enum(['order', 'invoice', 'receipt', 'return', 'visit', 'payment_proof']),
        idempotencyKey: z.string().min(8),
        payload: z.record(z.unknown()),
        createdAt: z.string().optional(),
      }),
    )
    .max(100),
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().trim().optional().nullable(),
});

export const settingsUpdateSchema = z.object({
  key: z.string().trim().min(1),
  value: z.record(z.unknown()),
});

export const notificationReadSchema = z.object({ ids: z.array(uuid).optional() });

export const complaintSchema = z.object({
  subject: z.string().trim().min(2),
  description: z.string().trim().optional().nullable(),
});

export const companyPortalShareSchema = z.object({
  sellOut: z.boolean().default(true),
  stock: z.boolean().default(true),
  receivables: z.boolean().default(false),
  expiresInDays: z.coerce.number().int().min(1).max(365).default(90),
});

export function zodDetails(error: ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.') || '(root)',
    message: issue.message,
  }));
}
