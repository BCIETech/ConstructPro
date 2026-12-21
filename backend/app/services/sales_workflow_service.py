"""
Core Phase 1 Sales-to-Cash business logic and RBAC helpers for Depo Wattana.

Centralizes:
- Document numbering (QT/SO/DN/INV/RC-YYMM-###)
- Billable quantity & document totals calculation (m², m, set, lot; discount %; VAT 10%)
- Automatic milestone invoicing on order, production, and delivery triggers
- Payment-gate enforcement: PM cannot move on until the milestone of the current checkpoint is invoiced and paid
- Automatic customer payment rating (A/B/C/D/New) and credit/aging stats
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
    DeliveryNote,
    Invoice,
    Payment,
    PaymentTerm,
    Quotation,
    SalesOrder,
)

DEFAULT_QUOTE_NOTES = (
    "• Price includes material, fabrication and delivery within 25 provinces.\n"
    "• Payment: 30% deposit before production, 50% when production starts, 20% on delivery.\n"
    "• Warranty: 1 year hardware & fittings; aluminium profiles 5 years against corrosion.\n"
    "• Production lead time: 7–14 working days after deposit."
)

RATING_META: Dict[str, Dict[str, str]] = {
    "A": {"color": "#16a34a", "label": "Excellent – always pays on time"},
    "B": {"color": "#2563eb", "label": "Good – slightly late (1–15 days)"},
    "C": {"color": "#d97706", "label": "Watch – late 16–30 days"},
    "D": {"color": "#dc2626", "label": "High risk – more than 30 days late"},
    "New": {"color": "#94a3b8", "label": "New customer – no payment history yet"},
}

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
    "manage_invoices": ["Owner", "Sales"],  # create / revise invoices (Sales: own customers only)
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


def _parse_due_days(raw: str) -> int:
    if isinstance(raw, (int, float)):
        return max(0, int(raw))
    txt = str(raw or "").strip().lower()
    if not txt or "same" in txt:
        return 0
    digits = "".join(ch for ch in txt if ch.isdigit())
    return int(digits) if digits else 0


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
            "days": _parse_due_days(m.get("due") if "due" in m else m.get("days", 0)),
            "due": m.get("due") or ("Same day" if _parse_due_days(m.get("days", 0)) == 0 else f"+{_parse_due_days(m.get('days', 0))} days"),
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


def invoice_status(inv: Invoice, ref_date: Optional[str] = None) -> str:
    ref = ref_date or today_str()
    if getattr(inv, "voided", False):
        return "Void"
    paid = invoice_paid_amount(inv)
    if paid >= float(inv.amount or 0.0) - 0.005:
        return "Paid"
    if diff_days(ref, inv.due_date) > 0:
        return "Overdue"
    if paid > 0:
        return "Partially Paid"
    return "Unpaid"


def invoice_days_overdue(inv: Invoice, ref_date: Optional[str] = None) -> int:
    if invoice_status(inv, ref_date) in ("Paid", "Void"):
        return 0
    return max(0, diff_days(ref_date or today_str(), inv.due_date))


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

    Blocked = any milestone whose checkpoint is at/before the current stage (not `delivery`) is not invoiced and paid in full.
    """
    stage = STAGE_ORDER.get(so.stage)
    if stage is None:
        return {"blocked": False, "checkpoint": so.stage, "message": "", "pending": []}
    grand_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    any_delivered = any((l.delivered_qty or 0) > 0 for l in so.lines)
    pending, blocking = [], []
    for idx, ms in enumerate(milestones):
        cp = TRIGGER_CHECKPOINT.get(ms["trigger"])
        due = cp <= stage if cp is not None else any_delivered
        if not due:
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
        "message": f"Waiting for payment – Sales must invoice and collect {', '.join(blocking)} first" if blocking else "",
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


def compute_customer_stats(customer: Customer, ref_date: Optional[str] = None) -> Dict:
    ref = ref_date or today_str()
    invs = live_invoices(customer.invoices or [])
    outstanding = r2(sum(invoice_balance(i) for i in invs))
    overdue = r2(sum(invoice_balance(i) for i in invs if invoice_status(i, ref) == "Overdue"))
    total_sales = r2(
        sum(
            compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["grand_total"]
            for o in (customer.sales_orders or [])
            if o.stage != "Cancelled"
        )
    )

    lates: List[int] = []
    paid_cnt = 0
    on_time = 0
    max_open = 0

    for inv in invs:
        st = invoice_status(inv, ref)
        if st == "Paid":
            pay_dates = sorted([p.payment_date for p in inv.payments if p.payment_date])
            last_pay = pay_dates[-1] if pay_dates else inv.due_date
            late = max(0, diff_days(last_pay, inv.due_date))
            lates.append(late)
            paid_cnt += 1
            if late == 0:
                on_time += 1
        else:
            od = diff_days(ref, inv.due_date)
            if od > 0:
                lates.append(od)
                max_open = max(max_open, od)

    avg_late = r2(sum(lates) / len(lates)) if lates else 0.0
    worst = max(max_open, avg_late)
    if not invs or (paid_cnt == 0 and worst == 0):  # no paid history and nothing overdue yet
        grade = "New"
    elif worst > 30:
        grade = "D"
    elif worst > 15:
        grade = "C"
    elif worst > 0:
        grade = "B"
    else:
        grade = "A"

    return {
        "rating": grade,
        "rating_label": RATING_META[grade]["label"],
        "rating_color": RATING_META[grade]["color"],
        "avg_days_late": avg_late,
        "max_open_overdue": max_open,
        "on_time_pct": int(round((on_time / paid_cnt) * 100)) if paid_cnt > 0 else None,
        "outstanding": outstanding,
        "overdue": overdue,
        "total_sales": total_sales,
        "invoice_count": len(invs),
    }


def bill_for_trigger(
    db: Session,
    so: SalesOrder,
    trigger: str,
    issue_date: str,
    ratio: float = 1.0,
    dn: Optional[DeliveryNote] = None,
) -> List[Invoice]:
    """Generate milestone invoices for a Sales Order on order, production, or delivery trigger."""
    term = db.query(PaymentTerm).filter(PaymentTerm.id == so.payment_term_id).first() if so.payment_term_id else None
    if not term:
        term = db.query(PaymentTerm).filter(PaymentTerm.is_default == True).first() or db.query(PaymentTerm).first()
    milestones = parse_term_milestones(term)
    grand_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]

    created: List[Invoice] = []
    for idx, ms in enumerate(milestones):
        if ms["trigger"] != trigger:
            continue
        amt = r2(grand_total * (ms["percent"] / 100.0) * ratio)
        if trigger != "delivery":
            if any(i.milestone_index == idx for i in live_invoices(so.invoices)):
                continue
        else:
            already = r2(sum(float(i.amount or 0.0) for i in live_invoices(so.invoices) if i.milestone_index == idx))
            cap = r2(grand_total * (ms["percent"] / 100.0))
            if ratio >= 0.999 or already + amt > cap:
                amt = r2(cap - already)
        if amt <= 0:
            continue

        inv_num = generate_doc_number(db, "INV", Invoice, "invoice_number", issue_date)
        inv = Invoice(
            invoice_number=inv_num,
            sales_order_id=so.id,
            customer_id=so.customer_id,
            delivery_note_id=dn.id if dn else None,
            milestone_index=idx,
            milestone_label=ms["label"],
            milestone_trigger=trigger,
            issue_date=issue_date,
            due_date=add_days_ymd(issue_date, ms["days"]),
            amount=amt,
        )
        db.add(inv)
        db.flush()
        created.append(inv)
        log_activity(db, issue_date, f"Invoice {inv.invoice_number} ({ms['label']}) issued – ${amt:,.2f}", f"/invoices/{inv.id}")
    return created
