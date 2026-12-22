/**
 * TypeScript models and formatting helpers for Depo Wattana Phase 1 Sales App.
 */

export type UserRole = 'Owner' | 'Sales' | 'Project Manager';

export interface AppUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  monthly_quota: number;
  is_active: boolean;
}

export interface CatalogItem {
  id: number;
  code: string;
  name_kh: string;
  name_en: string;
  uom: 'm²' | 'm' | 'set' | 'lot' | string;
  unit_price: number;
  category: string;
  is_active: boolean;
}

export interface CustomerStats {
  outstanding: number;
  total_sales: number;
  invoice_count: number;
}

/** Person in charge as saved on a document. */
export interface DocumentContact {
  id: number;
  name: string;
  position?: string | null;
  phone?: string | null;
}

export interface CustomerContact extends DocumentContact {
  email?: string | null;
  is_main: boolean;
}

export const contactText = (c: DocumentContact) =>
  `${c.name}${c.position ? ` (${c.position})` : ''}${c.phone ? ` · ${c.phone}` : ''}`;

export interface SalesCustomer {
  contacts: CustomerContact[];
  id: number;
  name: string;
  company?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  province?: string | null;
  customer_type?: string | null;
  lead_source?: string | null;
  credit_limit: number;
  salesperson?: string | null;
  notes?: string | null;
  stats: CustomerStats;
}

export interface SalesCustomerDetail extends SalesCustomer {
  invoices: Array<{
    id: number;
    invoice_number: string;
    sales_order_number: string;
    issue_date: string;
    milestone_label: string;
    amount: number;
    balance: number;
    status: string;
  }>;
  quotations: Array<{
    id: number;
    quotation_number: string;
    version: number;
    quote_date: string;
    total: number;
    status: string;
  }>;
  sales_orders: Array<{
    id: number;
    order_number: string;
    order_date: string;
    total: number;
    status: string;
  }>;
}

export interface DocumentLine {
  id?: number;
  catalog_item_code: string;
  item_name_kh: string;
  item_name_en: string;
  uom: string;
  width_mm: number;
  height_mm: number;
  size_text: string;
  quantity: number;
  delivered_qty?: number | null;
  billable_qty: number;
  unit_price?: number | null;
  line_amount?: number | null;
  note?: string;
}

export interface MilestoneScheduleItem {
  milestone_index: number;
  label: string;
  trigger: string;
  trigger_label: string;
  percent: number;
  planned_amount: number;
  invoiced_amount: number;
  invoices: Array<{ id: number; invoice_number: string; status: string; amount: number; paid: number; balance: number }>;
  status: string;
}

export interface SalesQuotation {
  contacts: DocumentContact[];
  id: number;
  quotation_number: string;
  version: number;
  customer_id: number;
  customer_name: string;
  customer_company?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  salesperson?: string | null;
  payment_term_id?: number | null;
  payment_term_name?: string | null;
  payment_term_kh?: string | null;
  quote_date: string;
  valid_until_date: string;
  site_address?: string | null;
  status: string;
  discount_percent: number;
  vat_enabled: boolean;
  vat_percent?: number;
  subtotal: number;
  discount_amount: number;
  net_total: number;
  vat_amount: number;
  grand_total: number;
  notes?: string | null;
  rejection_reason?: string | null;
  sales_order_id?: number | null;
  sales_order_number?: string | null;
  lines: DocumentLine[];
  schedule: MilestoneScheduleItem[];
}

export type PaymentGate = {
  blocked: boolean;
  checkpoint: string;
  message: string;
  pending: {
    milestone_index: number;
    label: string;
    trigger: string;
    percent: number;
    amount: number | null;
    invoiced: boolean;
    invoice_ids: number[];
    paid: number | null;
    balance: number | null;
  }[];
};

export interface SalesOrder {
  total_cost?: number | null; // Owner only
  contacts: DocumentContact[];
  id: number;
  order_number: string;
  quotation_id?: number | null;
  quotation_number?: string | null;
  customer_id: number;
  customer_name: string;
  customer_company?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  order_date: string;
  requested_delivery_date?: string | null;
  salesperson?: string | null;
  payment_term_id?: number | null;
  payment_term_name?: string | null;
  site_address?: string | null;
  discount_percent?: number | null;
  vat_enabled: boolean;
  vat_percent?: number;
  stage: string;
  status: string;
  customer_po_number?: string | null;
  revision?: number;
  cancel_reason?: string | null;
  payment_gate?: PaymentGate;
  deposit_paid: boolean;
  delivery_pct: number;
  prod_start_date?: string | null;
  ready_date?: string | null;
  ready_on_date?: string | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  net_total?: number | null;
  vat_amount?: number | null;
  grand_total?: number | null;
  billed_amount?: number | null;
  paid_amount?: number | null;
  balance_amount?: number | null;
  lines: DocumentLine[];
  schedule: MilestoneScheduleItem[];
  delivery_notes: Array<{
    id: number;
    dn_number: string;
    planned_date: string;
    delivered_date?: string | null;
    driver?: string | null;
    vehicle?: string | null;
    received_by?: string | null;
    status: string;
    items_summary: string[];
  }>;
  invoices: Array<{
    id: number;
    invoice_number: string;
    milestone_label?: string;
    milestone_trigger: string;
    amount?: number;
    balance?: number;
    status: string;
  }>;
}

export interface DeliveryNote {
  contacts: DocumentContact[];
  id: number;
  dn_number: string;
  sales_order_id: number;
  sales_order_number: string;
  customer_id: number;
  customer_name: string;
  customer_company?: string | null;
  customer_phone?: string | null;
  planned_date: string;
  delivered_date?: string | null;
  driver?: string | null;
  vehicle?: string | null;
  delivery_address?: string | null;
  received_by?: string | null;
  status: string;
  total_pieces: number;
  lines: Array<{
    id: number;
    sales_order_line_id: number;
    catalog_item_code: string;
    item_name_kh: string;
    item_name_en: string;
    size_text: string;
    note?: string;
    quantity_delivered: number;
    quantity_ordered: number;
  }>;
  generated_invoices: Array<{ id: number; invoice_number: string; amount: number }>;
}

export interface OrderItems {
  order_lines: DocumentLine[];
  order_subtotal: number;
  order_discount_percent: number;
  order_discount_amount: number;
  order_vat_enabled: boolean;
  order_vat_percent: number;
  order_vat_amount: number;
  order_total: number;
}

export interface SalesPayment extends OrderItems {
  contacts: DocumentContact[];
  id: number;
  receipt_number: string;
  invoice_id: number;
  invoice_number: string;
  sales_order_id: number;
  sales_order_number: string;
  milestone_label: string;
  customer_id: number;
  customer_name: string;
  customer_company?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  payment_date: string;
  amount: number;
  method: string;
  reference: string;
  invoice_remaining_balance: number;
}

export interface SalesInvoice extends OrderItems {
  id: number;
  invoice_number: string;
  sales_order_id: number;
  sales_order_number: string;
  quotation_number?: string | null;
  customer_id: number;
  customer_name: string;
  customer_company?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  delivery_note_id?: number | null;
  delivery_note_number?: string | null;
  milestone_index: number;
  milestone_label: string;
  milestone_trigger: string;
  payment_term_name?: string | null;
  issue_date: string;
  amount: number;
  paid_amount: number;
  balance: number;
  status: string;
  customer_po_number?: string | null;
  voided?: boolean;
  void_reason?: string | null;
  payments: SalesPayment[];
}

export interface SalespersonScore {
  username: string;
  full_name: string;
  quota: number;
  achieved: number;
  pct_of_quota: number;
  customer_count: number;
  open_quote_count: number;
  open_quote_value: number;
  forecast: number;
  status: string;
}

export interface TargetQuotaSummary {
  month_label: string;
  pace_pct: number;
  team_target: number;
  achieved: number;
  forecast: number;
  gap: number;
  scoreboard: SalespersonScore[];
}

export interface TargetHistoryMonth {
  month: string;
  month_label: string;
  is_current?: boolean;
  team_target: number;
  achieved: number;
  pct: number;
  people: Array<{ username: string; full_name: string; quota: number; achieved: number }>;
}

export interface NavCounts {
  quotes: number;
  production: number;
  deliveries: number;
  invoices: number;
  billing: number;
}

export function fmtMoney(n?: number | null): string {
  const val = Math.round((Number(n) || 0) * 100) / 100;
  return '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Signed money for profit figures: losses read "−$100.00". */
export function fmtProfit(n: number): string {
  return (n < 0 ? '−' : '') + fmtMoney(Math.abs(n));
}

export function fmtDate(s?: string | null): string {
  if (!s) return '–';
  const parts = s.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return s;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysYmd(base: string, days: number): string {
  const [y, m, d] = base.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Quotation outcome wording: the stored values stay Approved / Converted / Rejected; Won covers Approved and Converted. */
export const quoteStatusLabel = (s: string) => (s === 'Approved' || s === 'Converted' ? 'Won' : s === 'Rejected' ? 'Lost' : s);
