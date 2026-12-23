"""
Core Phase 1 Sales-to-Cash business logic and RBAC helpers for Depo Wattana.

Centralizes:
- Document numbering (QT/SO/DN/INV/RC-YYMM-###)
- Billable quantity & document totals calculation (m², m, set, lot; discount %; VAT 10%)
- Automatic "amount due" records (table `invoices`, never shown as invoices) when a payment stage becomes payable
- Payment-gate enforcement: PM cannot move on until the milestone of the current checkpoint is paid
- The one standard payment term (30/50/20) and customer money stats
- Role-based access control (Owner, Sales, Project Manager)
"""

import json
from datetime import date, datetime, timedelta
from typing import Dict, List, Optional, Tuple
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session, object_session

from app.core.database import get_db
from app.services.telegram_service import queue_notification
from app.models.entities import (
    ActivityLog,
    AppUser,
    Customer,
    CustomerContact,
    DeliveryNote,
    Invoice,
    Payment,
    PaymentTerm,
    Quotation,
    SalesOrder,
)

DEFAULT_QUOTE_NOTES = (
    "• Price includes material, fabrication and delivery within 25 provinces.\n"
    "• Payment: 30% deposit before production, 50% before ready for delivery, 20% on delivery.\n"
    "• Warranty: 1 year hardware & fittings; aluminium profiles 5 years against corrosion.\n"
    "• Production lead time: 7–14 working days after deposit."
)

ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "manage_quotes": ["Owner", "Sales"],
    "manage_customers": ["Owner", "Sales"],
    "manage_production": ["Owner", "Project Manager"],
    "manage_deliveries": ["Owner", "Project Manager"],
    "record_payment": ["Owner", "Sales"],  # Sales: own customers only (checked in the endpoint)
    "reverse_payment": ["Owner"],
    "void_invoice": ["Owner"],
    "cancel_order": ["Owner", "Sales"],
    "amend_order": ["Owner", "Sales"],
    "manage_followups": ["Owner", "Sales"],
    "manage_invoices": ["Owner", "Sales"],  # create / revise amounts due (Sales: own customers only)
    "send_reminder": ["Owner", "Sales"],
    "export_invoices": ["Owner"],
    "manage_settings": ["Owner"],
    "manage_quotas": ["Owner"],
    "view_prices": ["Owner", "Sales"],
}


def today_str() -> str:
    return date.today().isoformat()


def parse_ymd(value: Optional[str]) -> Optional[date]:
    if not value:
        return None
    try:
        return datetime.strptime(value[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def add_days_ymd(base_ymd: str, days: int) -> str:
    base = parse_ymd(base_ymd) or date.today()
    return (base + timedelta(days=days)).isoformat()


def diff_days(a_ymd: Optional[str], b_ymd: Optional[str]) -> int:
    da = parse_ymd(a_ymd)
    db_date = parse_ymd(b_ymd)
    if not da or not db_date:
        return 0
    return (da - db_date).days


def r2(val: float) -> float:
    return round(float(val or 0.0), 2)


def get_current_user(
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
    db: Session = Depends(get_db),
) -> AppUser:
    """Resolve active user from X-User-Id header (defaults to Owner account)."""
    user = None
    if x_user_id:
        user = db.query(AppUser).filter(AppUser.username == x_user_id, AppUser.is_active == True).first()
    if not user:
        user = db.query(AppUser).filter(AppUser.role == "Owner", AppUser.is_active == True).first()
    if not user:
        user = db.query(AppUser).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="No active user accounts configured")
    return user


def require_permission(user: AppUser, permission: str) -> None:
    allowed = ROLE_PERMISSIONS.get(permission, [])
    if user.role not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Not allowed for {user.role}",
        )


def is_sales_role(user: AppUser) -> bool:
    return user.role == "Sales"


def can_access_salesperson(user: AppUser, salesperson: Optional[str]) -> bool:
    if not is_sales_role(user):
        return True
    return salesperson == user.username


def generate_doc_number(db: Session, prefix: str, model, column_name: str, doc_date: str) -> str:
    """Generate sequential YYMM document numbers like QT-2612-001."""
    d = parse_ymd(doc_date) or date.today()
    ym = f"{str(d.year)[2:]}{d.month:02d}"
    like_pattern = f"{prefix}-{ym}-%"
    col = getattr(model, column_name)
    existing = db.query(col).filter(col.like(like_pattern)).all()
    max_seq = 0
    for (num,) in existing:
        try:
            seq = int(str(num).split("-")[-1])
            if seq > max_seq:
                max_seq = seq
        except (ValueError, IndexError):
            continue
    return f"{prefix}-{ym}-{max_seq + 1:03d}"


def log_activity(db: Session, act_date: str, message: str, target_route: Optional[str] = None) -> None:
    db.add(ActivityLog(activity_date=act_date, message=message, target_route=target_route))
    queue_notification(message)


# --- Customer Contacts ---

def main_contact(c: Customer) -> Optional[CustomerContact]:
    return next((x for x in c.contacts if x.is_main), None)


def sync_main_contact(c: Customer, changed: Optional[Dict] = None, old_name: Optional[str] = None) -> None:
    """Customer's own fields (lists, search, legacy screens) -> its main contact, creating it when missing."""
    m = main_contact(c)
    if not m:
        c.contacts.append(CustomerContact(name=c.contact_person or c.name, phone=c.phone, email=c.email, is_main=True))
        return
    changed = changed or {}
    if changed.get("contact_person"):
        m.name = changed["contact_person"]
    elif changed.get("name") and m.name == old_name:
        m.name = changed["name"]
        if c.contact_person:
            c.contact_person = m.name
    for k in ("phone", "email"):
        if k in changed:
            setattr(m, k, changed[k])


def sync_customer_from_main(c: Customer, m: CustomerContact, previous_name: str, same_person: bool) -> None:
    """Main contact -> the customer's legacy fields. A private buyer keeps their own name when the main switches."""
    if c.name == previous_name and (same_person or c.company):
        c.name = m.name
    c.contact_person, c.phone, c.email = m.name, m.phone, m.email


def backfill_contacts(db: Session) -> None:
    for c in db.query(Customer).filter(~Customer.contacts.any()).all():
        sync_main_contact(c)


def doc_contacts(doc) -> List[Dict]:
    """Persons in charge saved on a quotation / order (empty on old documents)."""
    return json.loads(doc.contact_persons) if doc is not None and doc.contact_persons else []


# --- Line & Document Calculations ---

def line_billable_qty(uom: str, width_mm: float, height_mm: float, qty: int) -> float:
    w = float(width_mm or 0.0)
    h = float(height_mm or 0.0)
    q = int(qty or 0)
    if uom == "m²" and w > 0 and h > 0:
        return r2((w * h / 1_000_000.0) * q)
    if uom == "m" and w > 0:
        return r2((w / 1000.0) * q)
    return float(q)


def line_amount(uom: str, width_mm: float, height_mm: float, qty: int, unit_price: float) -> float:
    return r2(line_billable_qty(uom, width_mm, height_mm, qty) * float(unit_price or 0.0))


def line_size_text(uom: str, width_mm: float, height_mm: float) -> str:
    w = float(width_mm or 0.0)
    h = float(height_mm or 0.0)
    if uom == "m²" and w > 0 and h > 0:
        return f"{int(w) if w.is_integer() else w} × {int(h) if h.is_integer() else h} mm"
    if uom == "m" and w > 0:
        return f"L {int(w) if w.is_integer() else w} mm"
    return ""


def compute_doc_totals(lines, discount_percent: float, vat_enabled: bool, vat_percent: float = 10.0) -> Dict[str, float]:
    sub = r2(sum(line_amount(l.uom, l.width_mm, l.height_mm, l.quantity, l.unit_price) for l in lines))
    disc = r2(sub * float(discount_percent or 0.0) / 100.0)
    net = r2(sub - disc)
    vat = r2(net * float(vat_percent if vat_percent is not None else 10.0) / 100.0) if vat_enabled else 0.0
    total = r2(net + vat)
    return {"subtotal": sub, "discount_amount": disc, "net_total": net, "vat_amount": vat, "grand_total": total}


# --- Payment Terms Parsing ---

def _normalize_trigger(raw: str) -> str:
    low = (raw or "").strip().lower()
    if "prod" in low:
        return "production"
    if "before" in low:
        return "pre_delivery"
    if "deliv" in low:
        return "delivery"
    if "install" in low:
        return "install"
    return "order"


# The only term new documents use; the Owner can edit it (Payment Policy page). These are its first values.
# Each payment unlocks the next step: 30% starts production, 50% allows Ready for Delivery, 20% closes the order.
STANDARD_TERM_NAME = "Standard 30% / 50% / 20%"
STANDARD_TERM_MILESTONES = [
    {"milestone": "Deposit 30% – order created", "trigger": "Order confirmed", "percent": 30.0},
    {"milestone": "50% – production started", "trigger": "Production started", "percent": 50.0},
    {"milestone": "Final 20% – on delivery", "trigger": "Delivery", "percent": 20.0},
]


def standard_term(db: Session) -> PaymentTerm:
    """Get or create the standard term; safe to call repeatedly."""
    # terms from before the single policy carry a "due" per stage; those never count as the current one
    term = (db.query(PaymentTerm).filter(PaymentTerm.is_default == True, ~PaymentTerm.milestones.like('%"due"%'))
            .order_by(PaymentTerm.id.desc()).first())
    if not term:
        db.query(PaymentTerm).update({PaymentTerm.is_default: False})
        term = PaymentTerm(
            name_en=STANDARD_TERM_NAME,
            name_kh="",
            is_default=True,
            milestones=json.dumps(STANDARD_TERM_MILESTONES),
        )
        db.add(term)
        db.flush()
    return term


def upgrade_old_standard_terms(db: Session) -> int:
    """The first standard term asked for the 50% before production; move it, and the orders on it, to the current rule.

    Matches only the untouched original (name, timing and percent of every stage), so a policy the Owner wrote is left alone.
    """
    old = [("Deposit 30% – order created", "Order confirmed", 30.0), ("50% – production", "Order confirmed", 50.0),
           ("Final 20% – on delivery", "Delivery", 20.0)]
    upgraded = 0
    for term in db.query(PaymentTerm).all():
        try:
            stages = [(m["milestone"], m["trigger"], float(m["percent"])) for m in json.loads(term.milestones)]
        except (ValueError, TypeError, KeyError):
            continue  # other, older formats
        if stages != old:
            continue
        term.milestones = json.dumps(STANDARD_TERM_MILESTONES)
        # 50% records created early keep their amount and payments; only the stage name and timing follow the rule
        for so in db.query(SalesOrder).filter(SalesOrder.payment_term_id == term.id).all():
            for inv in so.invoices:
                if inv.milestone_index == 1:
                    inv.milestone_label = STANDARD_TERM_MILESTONES[1]["milestone"]
                    inv.milestone_trigger = "production"
        upgraded += 1
    return upgraded


def parse_term_milestones(term: Optional[PaymentTerm]) -> List[Dict]:
    if not term or not term.milestones:
        return []
    try:
        raw_list = json.loads(term.milestones)
    except Exception:
        return []
    result = []
    for m in raw_list:
        result.append({
            "label": m.get("milestone") or m.get("label") or "Milestone",
            "trigger": _normalize_trigger(m.get("trigger") or m.get("on") or "order"),
            "trigger_label": m.get("trigger") or "Order confirmed",
            "percent": float(m.get("percent") or m.get("pct") or 0.0),
        })
    return result


# --- Status & Financial Helpers ---

def quotation_effective_status(q: Quotation, ref_date: Optional[str] = None) -> str:
    ref = ref_date or today_str()
    if q.status in ("Draft", "Pending Approval", "Sent") and q.valid_until_date and diff_days(ref, q.valid_until_date) > 0:
        return "Expired"
    return q.status


def live_invoices(invs) -> List[Invoice]:
    """Invoices that still count (voided ones are kept for audit only)."""
    return [i for i in invs if not getattr(i, "voided", False)]


def invoice_paid_amount(inv: Invoice) -> float:
    return r2(sum(float(p.amount or 0.0) for p in inv.payments))


def invoice_balance(inv: Invoice) -> float:
    if getattr(inv, "voided", False):
        return 0.0
    return r2(max(0.0, float(inv.amount or 0.0) - invoice_paid_amount(inv)))


def invoice_status(inv: Invoice) -> str:
    if getattr(inv, "voided", False):
        return "Void"
    paid = invoice_paid_amount(inv)
    if paid >= float(inv.amount or 0.0) - 0.005:
        return "Paid"
    if paid > 0:
        return "Partially Paid"
    return "Unpaid"


def so_billed_amount(so: SalesOrder) -> float:
    return r2(sum(float(i.amount or 0.0) for i in live_invoices(so.invoices)))


def so_paid_amount(so: SalesOrder) -> float:
    return r2(sum(invoice_paid_amount(i) for i in live_invoices(so.invoices)))


def so_delivery_percent(so: SalesOrder) -> int:
    total_qty = sum(int(l.quantity or 0) for l in so.lines)
    if total_qty <= 0:
        return 0
    dlv_qty = sum(min(int(l.delivered_qty or 0), int(l.quantity or 0)) for l in so.lines)
    return int(round((dlv_qty / total_qty) * 100))


STAGE_ORDER = {"Confirmed": 0, "In Production": 1, "Ready for Delivery": 2}
# trigger -> checkpoint stage it belongs to; other triggers (delivery, install) are due once delivered and never block
TRIGGER_CHECKPOINT = {"order": 0, "production": 1, "pre_delivery": 2}


def so_milestones(so: SalesOrder) -> List[Dict]:
    db = object_session(so)
    term = db.query(PaymentTerm).filter(PaymentTerm.id == so.payment_term_id).first() if db and so.payment_term_id else None
    return parse_term_milestones(term)


def _milestone_state(so: SalesOrder, idx: int, ms: Dict, grand_total: float) -> Dict:
    invs = [i for i in live_invoices(so.invoices) if i.milestone_index == idx]
    plan = r2(grand_total * ms["percent"] / 100.0)
    invoiced = r2(sum(float(i.amount or 0.0) for i in invs))
    paid = r2(sum(invoice_paid_amount(i) for i in invs))
    # a 0% milestone has nothing to invoice, so it must never block
    ok = plan <= 0 or (bool(invs) and invoiced >= plan - 0.05 and all(invoice_status(i) == "Paid" for i in invs))
    return {"plan": plan, "invoiced": bool(invs), "invoice_ids": [i.id for i in invs], "paid": paid, "ok": ok}


def payment_gate(so: SalesOrder, milestones: List[Dict], hide_prices: bool = False) -> Dict:
    """Which payment-policy milestones are due at the order's current stage, and do they block the PM.

    Blocked = any milestone whose checkpoint is at/before the current stage (not `delivery`) is not paid in full.
    """
    stage = STAGE_ORDER.get(so.stage)
    if stage is None:
        return {"blocked": False, "checkpoint": so.stage, "message": "", "pending": []}
    grand_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    pending, blocking = [], []
    for idx, ms in enumerate(milestones):
        cp = TRIGGER_CHECKPOINT.get(ms["trigger"])
        if not milestone_reached(so, ms):
            continue
        st = _milestone_state(so, idx, ms, grand_total)
        if st["ok"]:
            continue
        if cp is not None:
            blocking.append(ms["label"])
        pending.append({
            "milestone_index": idx, "label": ms["label"], "trigger": ms["trigger"], "percent": ms["percent"],
            "amount": None if hide_prices else st["plan"], "invoiced": st["invoiced"], "invoice_ids": st["invoice_ids"],
            "paid": None if hide_prices else st["paid"],
            "balance": None if hide_prices else r2(max(0.0, st["plan"] - st["paid"])),
        })
    return {
        "blocked": bool(blocking),
        "checkpoint": so.stage,
        "message": f"Waiting for payment – Sales must collect {', '.join(blocking)} first" if blocking else "",
        "pending": pending,
    }


def is_deposit_paid(so: SalesOrder) -> bool:
    ms = [m for m in so_milestones(so) if m["trigger"] == "order"]
    return not payment_gate(so, ms)["pending"]


def so_effective_status(so: SalesOrder) -> str:
    if so.stage == "Cancelled":
        return "Cancelled"
    all_delivered = len(so.lines) > 0 and all((l.delivered_qty or 0) >= (l.quantity or 0) for l in so.lines)
    any_delivered = any((l.delivered_qty or 0) > 0 for l in so.lines)
    out_for_delivery = any(dn.status in ("In Transit", "Out for Delivery") for dn in so.delivery_notes)

    if all_delivered:
        st = "Delivered"
    elif out_for_delivery:
        st = "Out for Delivery"
    elif any_delivered:
        st = "Partially Delivered"
    elif so.stage == "Confirmed":
        st = "Waiting Deposit" if payment_gate(so, so_milestones(so))["blocked"] else "Ready to Produce"
    else:
        st = so.stage

    grand_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    if st == "Delivered" and so_paid_amount(so) >= grand_total - 0.05:
        return "Closed"
    return st


def compute_customer_stats(customer: Customer) -> Dict:
    invs = live_invoices(customer.invoices or [])
    total_sales = r2(
        sum(
            compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["grand_total"]
            for o in (customer.sales_orders or [])
            if o.stage != "Cancelled"
        )
    )
    return {
        "outstanding": r2(sum(invoice_balance(i) for i in invs)),
        "total_sales": total_sales,
        "invoice_count": len(invs),
    }


def milestone_reached(so: SalesOrder, ms: Dict) -> bool:
    """Has the order reached the checkpoint where this payment stage becomes payable?"""
    cp = TRIGGER_CHECKPOINT.get(ms["trigger"])
    if cp is not None:
        return STAGE_ORDER.get(so.stage, -1) >= cp
    return any((l.delivered_qty or 0) > 0 for l in so.lines)


def create_due_record(db: Session, so: SalesOrder, idx: int, ms: Dict, amount: float) -> Invoice:
    """The internal "amount due" record of a payment stage (table `invoices`)."""
    today = today_str()
    inv = Invoice(
        invoice_number=generate_doc_number(db, "INV", Invoice, "invoice_number", today),
        sales_order=so,
        customer_id=so.customer_id,
        milestone_index=idx,
        milestone_label=ms["label"],
        milestone_trigger=ms["trigger"],
        issue_date=today,
        due_date=today,  # required column; never shown
        amount=amount,
    )
    db.add(inv)
    db.flush()
    return inv


def unbilled_amount(so: SalesOrder, idx: int, ms: Dict) -> float:
    """Part of a stage's planned amount that no live record covers yet (0.05 rounding tolerance, as in the gate)."""
    grand_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    recs = [i for i in live_invoices(so.invoices) if i.milestone_index == idx]
    gap = r2(grand_total * ms["percent"] / 100.0 - sum(float(i.amount or 0.0) for i in recs))
    return gap if gap > (0.05 if recs else 0) else 0.0


def ensure_due_records(db: Session, so: SalesOrder) -> None:
    """Call after anything that can make a stage payable, so it shows in "Still to collect".

    At most one open record per stage. A stage whose record the Owner voided is not re-created automatically.
    """
    if so.stage == "Cancelled":
        return
    for idx, ms in enumerate(so_milestones(so)):
        if not milestone_reached(so, ms):
            continue
        recs = [i for i in so.invoices if i.milestone_index == idx]
        live = live_invoices(recs)
        if (recs and not live) or any(invoice_balance(i) > 0 for i in live):
            continue
        amount = unbilled_amount(so, idx, ms)
        if amount > 0:
            create_due_record(db, so, idx, ms, amount)
            log_activity(db, today_str(), f"{so.order_number} – {ms['label']}: ${amount:,.2f} to collect", f"/orders/{so.id}")
