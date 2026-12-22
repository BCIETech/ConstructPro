import enum
from datetime import datetime

from app.core.database import Base
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship


class ProjectStatus(str, enum.Enum):
    INQUIRY = "Inquiry"
    DISCUSSION = "Discussion"
    QUOTATION = "Quotation"
    NEGOTIATION = "Negotiation"
    ACCEPTED = "Accepted"
    CLOSED_WON = "Closed Won"
    CLOSED_LOST = "Closed Lost"
    INCOMING_PROJECT = "Incoming Project"
    STARTING = "Starting"
    IN_PROGRESS = "In Progress"
    OVERDUE = "Overdue"
    COMPLETED = "Completed"
    CANCELLED = "Cancelled"
    DRAFT = "Draft"
    APPROVED = "Approved"
    MATERIAL_PREPARATION = "Material Preparation"
    PRODUCTION = "Production"
    READY_FOR_DELIVERY = "Ready for Delivery"
    INSTALLATION = "Installation"


class QuotationStatus(str, enum.Enum):
    DRAFT = "Draft"
    SENT = "Sent"
    APPROVED = "Approved"
    CONVERTED = "Converted"
    REJECTED = "Rejected"
    EXPIRED = "Expired"


class MaterialCategory(str, enum.Enum):
    PROFILE = "Profile"
    GLASS = "Glass"
    SEAL = "Seal"
    HARDWARE = "Hardware"
    ACCESSORY = "Accessory"
    PANEL = "Panel"


class StockMovementType(str, enum.Enum):
    RECEIPT = "Receipt"
    RESERVATION = "Reservation"
    RELEASE = "Release"
    ISSUE = "Issue"
    WASTAGE = "Wastage"
    RETURN = "Return"
    ADJUSTMENT = "Adjustment"


class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False, index=True)
    phone = Column(String(50), nullable=True)
    email = Column(String(100), nullable=True)
    company = Column(String(255), nullable=True)
    address = Column(Text, nullable=True)
    province = Column(String(100), default="Phnom Penh", nullable=True)
    customer_type = Column(
        String(50), default="Retail", nullable=True
    )  # Retail, Business, Contractor
    lead_source = Column(String(50), default="Facebook", nullable=True)
    default_payment_term_id = Column(
        Integer, ForeignKey("payment_terms.id"), nullable=True
    )
    credit_limit = Column(Float, default=0.0)
    salesperson = Column(String(100), nullable=True, index=True)
    contact_person = Column(String(100), nullable=True)
    preferred_contact_method = Column(String(50), default="Phone")
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    projects = relationship(
        "Project", back_populates="customer", cascade="all, delete-orphan"
    )
    quotations = relationship("Quotation", back_populates="customer")
    sales_orders = relationship("SalesOrder", back_populates="customer")
    invoices = relationship("Invoice", back_populates="customer")
    payments = relationship("Payment", back_populates="customer")
    contacts = relationship(
        "CustomerContact", cascade="all, delete-orphan", order_by="CustomerContact.id"
    )


class CustomerContact(Base):
    """A person at a customer (company); exactly one per customer is the main contact."""

    __tablename__ = "customer_contacts"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(
        Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = Column(String(255), nullable=False)
    position = Column(String(100), nullable=True)
    phone = Column(String(50), nullable=True)
    email = Column(String(100), nullable=True)
    is_main = Column(Boolean, default=False)


class ProductCategory(Base):
    __tablename__ = "product_categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, index=True, nullable=False)
    description = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    materials = relationship("Material", back_populates="category_rel")


class Material(Base):
    __tablename__ = "materials"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(255), nullable=False)
    barcode = Column(String(100), unique=True, index=True, nullable=True)
    category = Column(String(100), index=True, default=MaterialCategory.PROFILE.value)
    category_id = Column(Integer, ForeignKey("product_categories.id"), nullable=True)
    product_type = Column(String(100), index=True, default="Standard", nullable=True)
    unit = Column(String(20), nullable=False)  # m, sq_m, pcs, kg, set
    unit_cost = Column(Float, default=0.0)
    current_stock = Column(Float, default=0.0)
    reserved_stock = Column(Float, default=0.0)
    minimum_stock = Column(Float, default=0.0)
    storage_location = Column(String(100), nullable=True)
    notes = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    category_rel = relationship("ProductCategory", back_populates="materials")
    movements = relationship("StockMovement", back_populates="material")
    requirements = relationship("ProjectMaterialRequirement", back_populates="material")

    @property
    def available_stock(self) -> float:
        return max(0.0, (self.current_stock or 0.0) - (self.reserved_stock or 0.0))


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    project_number = Column(String(50), unique=True, index=True, nullable=False)
    project_name = Column(String(255), nullable=False)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    location = Column(String(255), nullable=True)
    status = Column(String(50), default=ProjectStatus.STARTING.value)
    assigned_manager = Column(String(100), nullable=True)
    start_date = Column(DateTime, nullable=True)
    deadline_date = Column(DateTime, nullable=True)
    actual_start_date = Column(DateTime, nullable=True)
    actual_end_date = Column(DateTime, nullable=True)
    estimated_cost = Column(Float, default=0.0)
    actual_cost = Column(Float, default=0.0)
    contract_amount = Column(Float, default=0.0)
    architect = Column(String(100), nullable=True)
    worker = Column(String(255), nullable=True)
    sales_person = Column(String(100), nullable=True)
    project_type = Column(String(100), default="Window & Door Installation")
    customer_paid = Column(Float, default=0.0)
    service_selling = Column(Float, default=0.0)
    service_cost = Column(Float, default=0.0)
    effort_hours = Column(Float, default=0.0)
    effort_completed_hours = Column(Float, default=0.0)
    notes = Column(Text, nullable=True)
    priority = Column(String(50), default="Medium")
    customer_representative = Column(String(100), nullable=True)
    site_supervisor = Column(String(100), nullable=True)
    material_cost = Column(Float, default=0.0)
    labor_cost = Column(Float, default=0.0)
    other_expenses = Column(Float, default=0.0)
    preferred_contact_method = Column(String(50), default="Phone")
    source = Column(String(50), default="project")
    created_at = Column(DateTime, default=datetime.utcnow)

    customer = relationship("Customer", back_populates="projects")
    items = relationship(
        "ProjectItem", back_populates="project", cascade="all, delete-orphan"
    )
    quotations = relationship("Quotation", back_populates="project")
    material_requirements = relationship(
        "ProjectMaterialRequirement",
        back_populates="project",
        cascade="all, delete-orphan",
    )
    payments = relationship(
        "ProjectPayment", back_populates="project", cascade="all, delete-orphan"
    )
    worker_logs = relationship(
        "ProjectWorkerLog", back_populates="project", cascade="all, delete-orphan"
    )
    tasks = relationship(
        "ProjectTask",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectTask.sort_order",
    )
    documents = relationship(
        "ProjectDocument", back_populates="project", cascade="all, delete-orphan"
    )


class ProjectPayment(Base):
    __tablename__ = "project_payments"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    amount = Column(Float, nullable=False)
    payment_date = Column(DateTime, default=datetime.utcnow)
    payment_method = Column(
        String(50), default="Bank Transfer"
    )  # Cash, Bank Transfer, Cheque, Credit Card
    reference_number = Column(String(100), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="payments")


class ProjectWorkerLog(Base):
    __tablename__ = "project_worker_logs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    worker_name = Column(String(100), nullable=False)
    hours_worked = Column(Float, nullable=False)
    work_date = Column(DateTime, default=datetime.utcnow)
    task_description = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="worker_logs")


class ProjectTask(Base):
    __tablename__ = "project_tasks"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(100), nullable=True, index=True)
    project_id = Column(
        Integer,
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(50), default="Todo")
    start_date = Column(String(50), nullable=True)
    end_date = Column(String(50), nullable=True)
    est_end_date = Column(String(50), nullable=True)
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="tasks")
    subtasks = relationship(
        "ProjectSubtask",
        back_populates="task",
        cascade="all, delete-orphan",
        order_by="ProjectSubtask.sort_order",
    )


class ProjectSubtask(Base):
    __tablename__ = "project_subtasks"

    id = Column(Integer, primary_key=True, index=True)
    subtask_id = Column(String(100), nullable=True, index=True)
    task_id = Column(
        Integer,
        ForeignKey("project_tasks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    progress = Column(Float, default=0.0)
    completed = Column(Boolean, default=False)
    start_date = Column(String(50), nullable=True)
    est_end_date = Column(String(50), nullable=True)
    sort_order = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    task = relationship("ProjectTask", back_populates="subtasks")


class ProjectDocument(Base):
    __tablename__ = "project_documents"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(
        Integer,
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(255), nullable=False)
    document_type = Column(String(100), default="Specification")
    file_name = Column(String(255), nullable=True)
    file_url = Column(String(500), nullable=True)
    uploaded_by = Column(String(100), default="Default")
    uploaded_at = Column(String(100), default="")
    is_default = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="documents")


class ProjectItem(Base):
    __tablename__ = "project_items"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    product_type = Column(
        String(100), nullable=False
    )  # Sliding Window, Casement Window, Glass Door, etc.
    description = Column(String(255), nullable=True)
    width_mm = Column(Float, nullable=False)
    height_mm = Column(Float, nullable=False)
    quantity = Column(Integer, default=1)
    glass_specification = Column(String(100), default="6mm Clear Tempered")
    frame_color = Column(String(50), default="Black Anodized")
    unit_estimated_cost = Column(Float, default=0.0)
    unit_selling_price = Column(Float, default=0.0)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="items")


class ProjectMaterialRequirement(Base):
    __tablename__ = "project_material_requirements"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    material_id = Column(Integer, ForeignKey("materials.id"), nullable=False)
    required_qty = Column(Float, nullable=False)
    allocated_qty = Column(Float, default=0.0)
    wastage_percent = Column(Float, default=5.0)
    status = Column(
        String(50), default="Pending"
    )  # Pending, Reserved, Shortage, Issued
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="material_requirements")
    material = relationship("Material", back_populates="requirements")


class Quotation(Base):
    __tablename__ = "quotations"

    id = Column(Integer, primary_key=True, index=True)
    quotation_number = Column(String(50), unique=True, index=True, nullable=False)
    version = Column(Integer, default=1)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=False)
    salesperson = Column(String(100), nullable=True, index=True)
    payment_term_id = Column(Integer, ForeignKey("payment_terms.id"), nullable=True)
    quote_date = Column(String(20), nullable=True)
    valid_until_date = Column(String(20), nullable=True)
    site_address = Column(Text, nullable=True)
    status = Column(String(50), default=QuotationStatus.DRAFT.value)
    material_cost = Column(Float, default=0.0)
    labor_cost = Column(Float, default=0.0)
    transport_cost = Column(Float, default=0.0)
    installation_cost = Column(Float, default=0.0)
    subtotal = Column(Float, default=0.0)
    discount_percent = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    vat_enabled = Column(Boolean, default=False)
    vat_percent = Column(Float, default=10.0)
    tax_percent = Column(Float, default=0.0)
    total_amount = Column(Float, default=0.0)
    expected_profit = Column(Float, default=0.0)
    valid_until = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    rejection_reason = Column(String(255), nullable=True)
    sales_order_id = Column(Integer, nullable=True)
    contact_persons = Column(Text, nullable=True)  # JSON snapshot of the chosen contacts
    created_at = Column(DateTime, default=datetime.utcnow)

    customer = relationship("Customer", back_populates="quotations")
    project = relationship("Project", back_populates="quotations")
    lines = relationship(
        "QuotationLine",
        back_populates="quotation",
        cascade="all, delete-orphan",
        order_by="QuotationLine.sort_order",
    )


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, index=True)
    material_id = Column(Integer, ForeignKey("materials.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    movement_type = Column(String(50), nullable=False)
    quantity = Column(Float, nullable=False)
    unit_cost = Column(Float, default=0.0)
    reference_note = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    material = relationship("Material", back_populates="movements")


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False, index=True)
    contact_person = Column(String(100), nullable=True)
    phone = Column(String(50), nullable=True)
    email = Column(String(100), nullable=True)
    supplier_type = Column(String(50), default="Local")  # Local or Overseas
    materials_supplied = Column(String(255), nullable=True)
    lead_time_days = Column(Integer, default=7)
    rating = Column(Float, default=5.0)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    purchase_orders = relationship("PurchaseOrder", back_populates="supplier")


class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"

    id = Column(Integer, primary_key=True, index=True)
    po_number = Column(String(50), unique=True, index=True, nullable=False)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    status = Column(
        String(50), default="Draft"
    )  # Draft, Ordered, In Transit, Received, Cancelled
    total_cost = Column(Float, default=0.0)
    order_date = Column(DateTime, default=datetime.utcnow)
    expected_delivery_date = Column(DateTime, nullable=True)
    actual_delivery_date = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    supplier = relationship("Supplier", back_populates="purchase_orders")
    project = relationship("Project")
    items = relationship(
        "PurchaseOrderItem",
        back_populates="purchase_order",
        cascade="all, delete-orphan",
    )


class PurchaseOrderItem(Base):
    __tablename__ = "purchase_order_items"

    id = Column(Integer, primary_key=True, index=True)
    purchase_order_id = Column(
        Integer, ForeignKey("purchase_orders.id"), nullable=False
    )
    material_id = Column(Integer, ForeignKey("materials.id"), nullable=False)
    quantity = Column(Float, nullable=False)
    unit_cost = Column(Float, default=0.0)
    received_qty = Column(Float, default=0.0)

    purchase_order = relationship("PurchaseOrder", back_populates="items")
    material = relationship("Material")


class CompanyProfile(Base):
    __tablename__ = "company_profile"

    id = Column(Integer, primary_key=True, index=True)
    company_name_kh = Column(String(255), default="ដេប៉ូ វឌ្ឍនា កញ្ចក់ និងអាលុយមីញ៉ូម")
    company_name_en = Column(String(255), default="WATTANA GLASS & ALUMINIUM")
    address = Column(Text, default="#31-33, National Road 1, Chbar Ampov, Phnom Penh")
    phone = Column(String(100), default="0XX XXX XXX")
    telegram = Column(String(100), default="@wattana")
    vat_tin = Column(String(100), default="K00X-XXXXXXXXX")
    bank_name = Column(String(100), default="ABA Bank")
    account_name = Column(String(100), default="WATTANA GLASS & ALUMINIUM")
    account_number = Column(String(100), default="000 000 000")
    doc_numbering_quotation = Column(String(50), default="QT-YYMM-###")
    doc_numbering_sales_order = Column(String(50), default="SO-YYMM-###")
    doc_numbering_delivery_note = Column(String(50), default="DN-YYMM-###")
    doc_numbering_invoice = Column(String(50), default="INV-YYMM-###")
    doc_numbering_receipt = Column(String(50), default="RC-YYMM-###")
    payment_rating_rules = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class PaymentTerm(Base):
    __tablename__ = "payment_terms"

    id = Column(Integer, primary_key=True, index=True)
    name_en = Column(String(255), nullable=False)
    name_kh = Column(String(255), nullable=True)
    customer_count = Column(Integer, default=0)
    milestones = Column(
        Text, nullable=False
    )  # JSON-encoded array of {milestone, trigger, percent, due}
    is_default = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


# --- Phase 1 Sales App Entities ---


class AppUser(Base):
    __tablename__ = "app_users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, index=True, nullable=False)
    full_name = Column(String(150), nullable=False)
    role = Column(
        String(50), nullable=False
    )  # Owner, Sales Manager, Sales, Accountant, Production
    monthly_quota = Column(Float, default=0.0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class CatalogItem(Base):
    __tablename__ = "catalog_items"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, index=True, nullable=False)
    name_kh = Column(String(255), nullable=False)
    name_en = Column(String(255), nullable=False)
    uom = Column(String(20), nullable=False, default="m²")  # m², m, set, lot
    unit_price = Column(Float, default=0.0)
    category = Column(String(100), default="Window")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class QuotationLine(Base):
    __tablename__ = "quotation_lines"

    id = Column(Integer, primary_key=True, index=True)
    quotation_id = Column(
        Integer,
        ForeignKey("quotations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    catalog_item_code = Column(String(50), nullable=False)
    item_name_kh = Column(String(255), nullable=False)
    item_name_en = Column(String(255), nullable=False)
    uom = Column(String(20), nullable=False, default="m²")
    width_mm = Column(Float, default=0.0)
    height_mm = Column(Float, default=0.0)
    quantity = Column(Integer, default=1)
    unit_price = Column(Float, default=0.0)
    note = Column(String(255), nullable=True)
    sort_order = Column(Integer, default=0)

    quotation = relationship("Quotation", back_populates="lines")


class SalesOrder(Base):
    __tablename__ = "sales_orders"

    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String(50), unique=True, index=True, nullable=False)
    quotation_id = Column(Integer, ForeignKey("quotations.id"), nullable=True)
    customer_id = Column(
        Integer, ForeignKey("customers.id"), nullable=False, index=True
    )
    order_date = Column(String(20), nullable=False)
    requested_delivery_date = Column(String(20), nullable=True)
    salesperson = Column(String(100), nullable=True, index=True)
    payment_term_id = Column(Integer, ForeignKey("payment_terms.id"), nullable=True)
    site_address = Column(Text, nullable=True)
    discount_percent = Column(Float, default=0.0)
    vat_enabled = Column(Boolean, default=False)
    vat_percent = Column(Float, default=10.0)
    stage = Column(
        String(50), default="Confirmed"
    )  # Confirmed, In Production, Ready for Delivery, Cancelled
    customer_po_number = Column(String(100), nullable=True, index=True)
    deposit_confirmed = Column(Boolean, default=False)  # salesperson released the deposit gate
    deposit_confirmed_by = Column(String(100), nullable=True)
    deposit_confirm_note = Column(String(255), nullable=True)
    revision = Column(Integer, default=0)  # +1 on every post-confirmation amendment
    cancel_reason = Column(String(255), nullable=True)
    total_cost = Column(Float, nullable=True)  # Owner-only; NULL = not set
    prod_start_date = Column(String(20), nullable=True)
    ready_date = Column(String(20), nullable=True)
    ready_on_date = Column(String(20), nullable=True)
    contact_persons = Column(Text, nullable=True)  # JSON snapshot of the chosen contacts
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    customer = relationship("Customer", back_populates="sales_orders")
    quotation = relationship("Quotation", foreign_keys=[quotation_id])
    lines = relationship(
        "SalesOrderLine",
        back_populates="sales_order",
        cascade="all, delete-orphan",
        order_by="SalesOrderLine.sort_order",
    )
    delivery_notes = relationship(
        "DeliveryNote", back_populates="sales_order", cascade="all, delete-orphan"
    )
    invoices = relationship(
        "Invoice", back_populates="sales_order", cascade="all, delete-orphan"
    )


class SalesOrderLine(Base):
    __tablename__ = "sales_order_lines"

    id = Column(Integer, primary_key=True, index=True)
    sales_order_id = Column(
        Integer,
        ForeignKey("sales_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    catalog_item_code = Column(String(50), nullable=False)
    item_name_kh = Column(String(255), nullable=False)
    item_name_en = Column(String(255), nullable=False)
    uom = Column(String(20), nullable=False, default="m²")
    width_mm = Column(Float, default=0.0)
    height_mm = Column(Float, default=0.0)
    quantity = Column(Integer, default=1)
    delivered_qty = Column(Integer, default=0)
    unit_price = Column(Float, default=0.0)
    note = Column(String(255), nullable=True)
    sort_order = Column(Integer, default=0)

    sales_order = relationship("SalesOrder", back_populates="lines")


class DeliveryNote(Base):
    __tablename__ = "delivery_notes"

    id = Column(Integer, primary_key=True, index=True)
    dn_number = Column(String(50), unique=True, index=True, nullable=False)
    sales_order_id = Column(
        Integer,
        ForeignKey("sales_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    customer_id = Column(
        Integer, ForeignKey("customers.id"), nullable=False, index=True
    )
    planned_date = Column(String(20), nullable=False)
    delivered_date = Column(String(20), nullable=True)
    driver = Column(String(100), nullable=True)
    vehicle = Column(String(100), nullable=True)
    delivery_address = Column(Text, nullable=True)
    received_by = Column(String(150), nullable=True)
    status = Column(
        String(50), default="Scheduled"
    )  # Scheduled, Out for Delivery, Delivered
    created_at = Column(DateTime, default=datetime.utcnow)

    sales_order = relationship("SalesOrder", back_populates="delivery_notes")
    customer = relationship("Customer")
    lines = relationship(
        "DeliveryNoteLine", back_populates="delivery_note", cascade="all, delete-orphan"
    )


class DeliveryNoteLine(Base):
    __tablename__ = "delivery_note_lines"

    id = Column(Integer, primary_key=True, index=True)
    delivery_note_id = Column(
        Integer,
        ForeignKey("delivery_notes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sales_order_line_id = Column(
        Integer, ForeignKey("sales_order_lines.id", ondelete="CASCADE"), nullable=False
    )
    quantity = Column(Integer, default=1)

    delivery_note = relationship("DeliveryNote", back_populates="lines")
    sales_order_line = relationship("SalesOrderLine")


class Invoice(Base):
    __tablename__ = "invoices"

    id = Column(Integer, primary_key=True, index=True)
    invoice_number = Column(String(50), unique=True, index=True, nullable=False)
    sales_order_id = Column(
        Integer,
        ForeignKey("sales_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    customer_id = Column(
        Integer, ForeignKey("customers.id"), nullable=False, index=True
    )
    delivery_note_id = Column(Integer, ForeignKey("delivery_notes.id"), nullable=True)
    milestone_index = Column(Integer, default=0)
    milestone_label = Column(String(255), nullable=False)
    milestone_trigger = Column(
        String(50), default="order"
    )  # order, production, delivery
    issue_date = Column(String(20), nullable=False)
    due_date = Column(String(20), nullable=False)
    amount = Column(Float, nullable=False)
    voided = Column(Boolean, default=False)
    void_reason = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    sales_order = relationship("SalesOrder", back_populates="invoices")
    customer = relationship("Customer", back_populates="invoices")
    delivery_note = relationship("DeliveryNote")
    payments = relationship(
        "Payment", back_populates="invoice", cascade="all, delete-orphan"
    )


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    receipt_number = Column(String(50), unique=True, index=True, nullable=False)
    invoice_id = Column(
        Integer,
        ForeignKey("invoices.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    customer_id = Column(
        Integer, ForeignKey("customers.id"), nullable=False, index=True
    )
    payment_date = Column(String(20), nullable=False)
    amount = Column(Float, nullable=False)
    method = Column(String(50), default="ABA Bank")
    reference = Column(String(150), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    invoice = relationship("Invoice", back_populates="payments")
    customer = relationship("Customer", back_populates="payments")


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    activity_date = Column(String(20), nullable=False)
    message = Column(Text, nullable=False)
    target_route = Column(String(150), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class CustomerActivity(Base):
    """Per-customer call/visit/chat notes, optionally with a follow-up date."""

    __tablename__ = "customer_activities"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(
        Integer,
        ForeignKey("customers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    kind = Column(String(30), default="Note")  # Call, Visit, Telegram, Note
    note = Column(Text, nullable=False)
    follow_up_date = Column(String(20), nullable=True, index=True)
    done = Column(Boolean, default=False)
    created_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    customer = relationship("Customer")


class MonthlyTeamTarget(Base):
    """Company-wide target typed in for one month ('YYYY-MM'); months without a row use the sum of the quotas."""

    __tablename__ = "monthly_team_targets"

    id = Column(Integer, primary_key=True, index=True)
    month = Column(String(7), nullable=False, unique=True, index=True)
    target = Column(Float, default=0.0)


class MonthlyQuota(Base):
    """A salesperson's target for one month ('YYYY-MM'); keeps target history when quotas change."""

    __tablename__ = "monthly_quotas"
    __table_args__ = (UniqueConstraint("username", "month", name="uq_monthly_quota_user_month"),)

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), nullable=False, index=True)
    month = Column(String(7), nullable=False, index=True)
    quota = Column(Float, default=0.0)


class TelegramChat(Base):
    """A Telegram user/group that subscribed to notifications (/start) – see telegram_service."""
    __tablename__ = "telegram_chats"

    id = Column(Integer, primary_key=True, index=True)
    chat_id = Column(String(40), unique=True, nullable=False, index=True)
    title = Column(String(150), nullable=True)
    active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
