export interface DashboardInvoice {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  retailerName: string;
  total: string;
  balance: string;
  status: string;
}

export interface DashboardSummary {
  retailers: number;
  products: number;
  salesToday: string;
  salesThisMonth: string;
  receivables: string;
  stockValue: string;
  draftInvoices: number;
  overdueInvoices: number;
  outOfStock: number;
  recentInvoices: DashboardInvoice[];
}
