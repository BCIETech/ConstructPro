"""Pydantic schemas for Depo Wattana Phase 1 Sales App."""

from typing import List, Optional
from pydantic import BaseModel, Field


# --- Users & Quotas ---

class AppUserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    monthly_quota: float
    is_active: bool

    class Config:
        from_attributes = True


class QuotaUpdateItem(BaseModel):
    username: str
    monthly_quota: float = Field(..., ge=0)


class QuotaBatchUpdate(BaseModel):
    quotas: List[QuotaUpdateItem]


class SalespersonScoreOut(BaseModel):
    username: str
    full_name: str
    quota: float
    achieved: float
    pct_of_quota: int
    customer_count: int
    open_quote_count: int
    open_quote_value: float
    forecast: float
    status: str  # On track, Needs to close, Behind


class TargetQuotaSummaryOut(BaseModel):
    month_label: str
    pace_pct: int
    team_target: float
    achieved: float
    forecast: float
    gap: float
    scoreboard: List[SalespersonScoreOut]


# --- Catalog Items ---

class CatalogItemCreate(BaseModel):
    code: str = Field(..., min_length=1)
    name_kh: str = Field(..., min_length=1)
    name_en: str = Field(..., min_length=1)
    uom: str = "m²"
    unit_price: float = Field(0.0, ge=0)
    category: str = "Window"


class CatalogItemOut(CatalogItemCreate):
    id: int
    is_active: bool

    class Config:
        from_attributes = True


# --- Customer Phase 1 ---

class CustomerStatsOut(BaseModel):
    rating: str
    rating_label: str
    rating_color: str
    avg_days_late: float
    max_open_overdue: int
    on_time_pct: Optional[int] = None
    outstanding: float
    overdue: float
    total_sales: float
    invoice_count: int


class CustomerPhase1Create(BaseModel):
    name: str = Field(..., min_length=1)
    company: Optional[str] = None
    phone: str = Field(..., min_length=1)
    email: Optional[str] = None
    address: Optional[str] = None
    province: Optional[str] = "Phnom Penh"
    customer_type: Optional[str] = "Retail"
    lead_source: Optional[str] = "Facebook"
    default_payment_term_id: Optional[int] = None
    credit_limit: float = Field(0.0, ge=0)
    salesperson: Optional[str] = None
    notes: Optional[str] = None


class CustomerPhase1Update(BaseModel):
    name: Optional[str] = None
    company: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    province: Optional[str] = None
    customer_type: Optional[str] = None
    lead_source: Optional[str] = None
    default_payment_term_id: Optional[int] = None
    credit_limit: Optional[float] = Field(default=None, ge=0)
    salesperson: Optional[str] = None
    notes: Optional[str] = None


class CustomerPhase1Out(BaseModel):
    id: int
    name: str
    company: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    province: Optional[str] = None
    customer_type: Optional[str] = None
    lead_source: Optional[str] = None
    default_payment_term_id: Optional[int] = None
    default_payment_term_name: Optional[str] = None
    credit_limit: float = 0.0
    salesperson: Optional[str] = None
    notes: Optional[str] = None
    stats: CustomerStatsOut


# --- Quotations Phase 1 ---

class DocumentLineIn(BaseModel):
    catalog_item_code: str
    width_mm: float = Field(0.0, ge=0)
    height_mm: float = Field(0.0, ge=0)
    quantity: int = Field(1, ge=1)
    unit_price: float = Field(0.0, ge=0)
    note: Optional[str] = ""


class DocumentLineOut(BaseModel):
    id: int
    catalog_item_code: str
    item_name_kh: str
    item_name_en: str
    uom: str
    width_mm: float
    height_mm: float
    size_text: str
    quantity: int
    delivered_qty: Optional[int] = None
    billable_qty: float
    unit_price: Optional[float] = None
    line_amount: Optional[float] = None
    note: Optional[str] = ""


class QuotationPhase1Create(BaseModel):
    customer_id: int
    salesperson: Optional[str] = None
    payment_term_id: Optional[int] = None
    quote_date: Optional[str] = None
    valid_until_date: Optional[str] = None
    site_address: Optional[str] = ""
    discount_percent: float = Field(0.0, ge=0, le=100)
    vat_enabled: bool = False
    notes: Optional[str] = None
    status: str = "Draft"  # Draft or Sent
    lines: List[DocumentLineIn] = Field(..., min_length=1)


class QuotationPhase1Update(BaseModel):
    customer_id: Optional[int] = None
    salesperson: Optional[str] = None
    payment_term_id: Optional[int] = None
    quote_date: Optional[str] = None
    valid_until_date: Optional[str] = None
    site_address: Optional[str] = None
    discount_percent: Optional[float] = Field(default=None, ge=0, le=100)
    vat_enabled: Optional[bool] = None
    notes: Optional[str] = None
    status: Optional[str] = None
    lines: Optional[List[DocumentLineIn]] = None


class QuotationRejectIn(BaseModel):
    reason: str = Field(..., min_length=1)


class QuotationConvertIn(BaseModel):
    requested_delivery_date: Optional[str] = None
    override_payment_term_id: Optional[int] = None


class MilestoneScheduleItem(BaseModel):
    milestone_index: int
    label: str
    trigger: str
    trigger_label: str
    percent: float
    days: int
    due: str
    planned_amount: float
    invoiced_amount: float = 0.0
    invoices: List[dict] = []
    status: str = "Not yet due"


class QuotationPhase1Out(BaseModel):
    id: int
    quotation_number: str
    version: int
    customer_id: int
    customer_name: str
    customer_company: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_address: Optional[str] = None
    customer_rating: str
    customer_overdue: float
    salesperson: Optional[str] = None
    payment_term_id: Optional[int] = None
    payment_term_name: Optional[str] = None
    payment_term_kh: Optional[str] = None
    quote_date: str
    valid_until_date: str
    site_address: Optional[str] = None
    status: str
    discount_percent: float
    vat_enabled: bool
    subtotal: float
    discount_amount: float
    net_total: float
    vat_amount: float
    grand_total: float
    notes: Optional[str] = None
    rejection_reason: Optional[str] = None
    sales_order_id: Optional[int] = None
    sales_order_number: Optional[str] = None
    lines: List[DocumentLineOut] = []
    schedule: List[MilestoneScheduleItem] = []


# --- Sales Orders ---

class SalesOrderOut(BaseModel):
    id: int
    order_number: str
    quotation_id: Optional[int] = None
    quotation_number: Optional[str] = None
    customer_id: int
    customer_name: str
    customer_company: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_address: Optional[str] = None
    customer_rating: str
    order_date: str
    requested_delivery_date: Optional[str] = None
    salesperson: Optional[str] = None
    payment_term_id: Optional[int] = None
    payment_term_name: Optional[str] = None
    site_address: Optional[str] = None
    discount_percent: Optional[float] = None
    vat_enabled: bool = False
    stage: str
    status: str
    deposit_paid: bool
    delivery_pct: int
    prod_start_date: Optional[str] = None
    ready_date: Optional[str] = None
    ready_on_date: Optional[str] = None
    subtotal: Optional[float] = None
    discount_amount: Optional[float] = None
    net_total: Optional[float] = None
    vat_amount: Optional[float] = None
    grand_total: Optional[float] = None
    billed_amount: Optional[float] = None
    paid_amount: Optional[float] = None
    balance_amount: Optional[float] = None
    lines: List[DocumentLineOut] = []
    schedule: List[MilestoneScheduleItem] = []
    delivery_notes: List[dict] = []
    invoices: List[dict] = []


# --- Delivery Notes ---

class DeliveryNoteLineIn(BaseModel):
    sales_order_line_id: int
    quantity: int = Field(..., ge=1)


class DeliveryNoteCreate(BaseModel):
    sales_order_id: int
    planned_date: Optional[str] = None
    driver: str = Field(..., min_length=1)
    vehicle: Optional[str] = "–"
    lines: List[DeliveryNoteLineIn] = Field(..., min_length=1)


class DeliveryNoteConfirmIn(BaseModel):
    received_by: str = Field(..., min_length=1)
    delivered_date: Optional[str] = None


class DeliveryNoteLineOut(BaseModel):
    id: int
    sales_order_line_id: int
    catalog_item_code: str
    item_name_kh: str
    item_name_en: str
    size_text: str
    note: Optional[str] = ""
    quantity_delivered: int
    quantity_ordered: int


class DeliveryNoteOut(BaseModel):
    id: int
    dn_number: str
    sales_order_id: int
    sales_order_number: str
    customer_id: int
    customer_name: str
    customer_company: Optional[str] = None
    customer_phone: Optional[str] = None
    planned_date: str
    delivered_date: Optional[str] = None
    driver: Optional[str] = None
    vehicle: Optional[str] = None
    delivery_address: Optional[str] = None
    received_by: Optional[str] = None
    status: str
    total_pieces: int
    lines: List[DeliveryNoteLineOut] = []
    generated_invoices: List[dict] = []


# --- Invoices & Payments ---

class PaymentCreateIn(BaseModel):
    amount: float = Field(..., gt=0)
    payment_date: Optional[str] = None
    method: str = "ABA Bank"
    reference: Optional[str] = ""
    notes: Optional[str] = ""


class PaymentOut(BaseModel):
    id: int
    receipt_number: str
    invoice_id: int
    invoice_number: str
    sales_order_id: int
    sales_order_number: str
    milestone_label: str
    customer_id: int
    customer_name: str
    customer_company: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_address: Optional[str] = None
    payment_date: str
    amount: float
    method: str
    reference: Optional[str] = ""
    invoice_remaining_balance: float


class InvoiceOut(BaseModel):
    id: int
    invoice_number: str
    sales_order_id: int
    sales_order_number: str
    quotation_number: Optional[str] = None
    customer_id: int
    customer_name: str
    customer_company: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_address: Optional[str] = None
    customer_rating: str
    customer_rating_label: str
    delivery_note_id: Optional[int] = None
    delivery_note_number: Optional[str] = None
    milestone_index: int
    milestone_label: str
    milestone_trigger: str
    payment_term_name: Optional[str] = None
    order_total: float
    order_vat_enabled: bool
    issue_date: str
    due_date: str
    amount: float
    paid_amount: float
    balance: float
    status: str
    days_overdue: int
    payments: List[PaymentOut] = []
