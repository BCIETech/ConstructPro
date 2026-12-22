"""Phase 1 Payments & Receipts API. `Invoice` is only the internal "amount due" record; users see receipts."""

import csv
import io
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, Invoice, Payment, PaymentTerm, SalesOrder
from app.api.v1.sales_orders import document_line_out
from app.schemas.sales_phase1 import InvoiceOut, InvoiceReviseIn, PaymentCreateIn, PaymentOut, ReasonIn
from app.services.sales_workflow_service import (
    doc_contacts,
    can_access_salesperson,
    compute_doc_totals,
    create_due_record,
    ensure_due_records,
    generate_doc_number,
    get_current_user,
    invoice_balance,
    invoice_paid_amount,
    invoice_status,
    is_sales_role,
    live_invoices,
    log_activity,
    milestone_reached,
    r2,
    require_permission,
    so_milestones,
    today_str,
    unbilled_amount,
)

invoices_router = APIRouter()
payments_router = APIRouter()


def order_items(so) -> dict:
    """Order items + totals for receipt printouts. Callers already require view_prices."""
    if not so:
        return {}
    t = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)
    return {
        "order_lines": [document_line_out(l) for l in so.lines],
        "order_subtotal": t["subtotal"],
        "order_discount_percent": float(so.discount_percent or 0.0),
        "order_discount_amount": t["discount_amount"],
        "order_vat_enabled": bool(so.vat_enabled),
        "order_vat_percent": float(so.vat_percent or 0.0) if so.vat_enabled else 0.0,
        "order_vat_amount": t["vat_amount"],
        "order_total": t["grand_total"],
    }


def serialize_payment(p: Payment) -> PaymentOut:
    inv = p.invoice
    so = inv.sales_order if inv else None
    c = p.customer
    return PaymentOut(
        **order_items(so),
        id=p.id,
        receipt_number=p.receipt_number,
        invoice_id=p.invoice_id,
        invoice_number=inv.invoice_number if inv else "–",
        sales_order_id=so.id if so else 0,
        sales_order_number=so.order_number if so else "–",
        milestone_label=inv.milestone_label if inv else "",
        customer_id=p.customer_id,
        contacts=doc_contacts(so),
        customer_name=c.name if c else "–",
        customer_company=c.company if c else None,
        customer_phone=c.phone if c else None,
        customer_address=c.address if c else None,
        payment_date=p.payment_date,
        amount=float(p.amount or 0.0),
        method=p.method,
        reference=p.reference or "",
        # balance right after this payment, so reprinting an older receipt does not change it
        invoice_remaining_balance=r2(max(0.0, float(inv.amount or 0.0) - sum(float(x.amount or 0.0) for x in inv.payments if x.id <= p.id))) if inv else 0.0,
    )


def serialize_invoice(db: Session, inv: Invoice) -> InvoiceOut:
    so = inv.sales_order
    c = inv.customer
    term = db.query(PaymentTerm).filter(PaymentTerm.id == so.payment_term_id).first() if (so and so.payment_term_id) else None

    return InvoiceOut(
        **order_items(so),
        id=inv.id,
        invoice_number=inv.invoice_number,
        sales_order_id=inv.sales_order_id,
        sales_order_number=so.order_number if so else "–",
        quotation_number=so.quotation.quotation_number if (so and so.quotation) else None,
        customer_id=inv.customer_id,
        customer_name=c.name if c else "–",
        customer_company=c.company if c else None,
        customer_phone=c.phone if c else None,
        customer_address=c.address if c else None,
        delivery_note_id=inv.delivery_note_id,
        delivery_note_number=inv.delivery_note.dn_number if inv.delivery_note else None,
        milestone_index=inv.milestone_index,
        milestone_label=inv.milestone_label,
        milestone_trigger=inv.milestone_trigger,
        payment_term_name=term.name_en if term else None,
        issue_date=inv.issue_date,
        amount=float(inv.amount or 0.0),
        paid_amount=invoice_paid_amount(inv),
        balance=invoice_balance(inv),
        status=invoice_status(inv),
        customer_po_number=so.customer_po_number if so else None,
        voided=bool(inv.voided),
        void_reason=inv.void_reason,
        payments=[serialize_payment(p) for p in sorted(inv.payments, key=lambda x: x.payment_date, reverse=True)],
    )


@invoices_router.get("/", response_model=List[InvoiceOut])
def list_invoices(
    status_filter: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "view_prices")
    invs = db.query(Invoice).order_by(Invoice.id.desc()).all()
    q_low = (search or "").strip().lower()
    out = []
    for inv in invs:
        if is_sales_role(current_user) and inv.sales_order and inv.sales_order.salesperson != current_user.username:
            continue
        item = serialize_invoice(db, inv)
        if status_filter and item.status != status_filter:
            continue
        if q_low:
            haystack = f"{item.invoice_number} {item.sales_order_number} {item.customer_name} {item.customer_company or ''}".lower()
            if q_low not in haystack:
                continue
        out.append(item)
    return out


@invoices_router.get("/export-csv")
def export_invoices_csv(
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "export_invoices")
    invs = db.query(Invoice).order_by(Invoice.id.desc()).all()
    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(["Ref. No", "Date", "Customer", "Sales Order", "Milestone", "Amount", "Paid", "Balance", "Status"])
    for inv in invs:
        item = serialize_invoice(db, inv)
        writer.writerow([
            item.invoice_number,
            item.issue_date,
            item.customer_company or item.customer_name,
            item.sales_order_number,
            item.milestone_label,
            f"{item.amount:.2f}",
            f"{item.paid_amount:.2f}",
            f"{item.balance:.2f}",
            item.status,
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="still_to_collect_{today_str()}.csv"'},
    )


@invoices_router.get("/{invoice_id}", response_model=InvoiceOut)
def get_invoice(
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "view_prices")
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Payment record not found")
    if inv.sales_order and not can_access_salesperson(current_user, inv.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    return serialize_invoice(db, inv)


def _checked_amount(amount: float, balance: float) -> float:
    amt = r2(amount)
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than 0")
    if amt > balance + 0.005:
        raise HTTPException(status_code=400, detail=f"Amount cannot exceed balance (${balance:,.2f})")
    return amt


def _lock_order(db: Session, order_id: int) -> None:
    """Serialises payments per order (no-op on SQLite) so a stage is not created or paid twice at once."""
    db.query(SalesOrder.id).filter(SalesOrder.id == order_id).with_for_update().first()


def _save_payment(db: Session, inv: Invoice, amt: float, payload: PaymentCreateIn) -> PaymentOut:
    p_date = payload.payment_date or today_str()
    p = Payment(
        receipt_number=generate_doc_number(db, "RC", Payment, "receipt_number", p_date),
        invoice=inv,
        customer_id=inv.customer_id,
        payment_date=p_date,
        amount=amt,
        method=payload.method,
        reference=(payload.reference or "").strip(),
        notes=(payload.notes or "").strip(),
    )
    db.add(p)
    db.flush()
    so = inv.sales_order
    cname = inv.customer.company or inv.customer.name if inv.customer else "Customer"
    log_activity(db, p_date, f"Payment ${amt:,.2f} received from {cname} for {so.order_number if so else '–'} ({inv.milestone_label}) – receipt {p.receipt_number}", f"/invoices/{inv.id}")
    if so:
        ensure_due_records(db, so)  # anything the order total still owes on a settled stage
    db.commit()
    db.refresh(p)
    return serialize_payment(p)


@invoices_router.post("/{invoice_id}/payments", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def record_payment(
    invoice_id: int,
    payload: PaymentCreateIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "record_payment")
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Payment record not found")
    if inv.sales_order and not can_access_salesperson(current_user, inv.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="You can only record payments for your own customers")
    _lock_order(db, inv.sales_order_id)
    if inv.voided:
        raise HTTPException(status_code=400, detail="This amount was cancelled")
    return _save_payment(db, inv, _checked_amount(payload.amount, invoice_balance(inv)), payload)


@payments_router.post("/orders/{order_id}/milestones/{milestone_index}", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def receive_payment(
    order_id: int,
    milestone_index: int,
    payload: PaymentCreateIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Receive money for a payment stage, creating its "amount due" record in the same transaction if needed."""
    require_permission(current_user, "record_payment")
    _lock_order(db, order_id)
    so = db.query(SalesOrder).filter(SalesOrder.id == order_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales Order not found")
    if not can_access_salesperson(current_user, so.salesperson):
        raise HTTPException(status_code=403, detail="You can only record payments for your own customers")
    milestones = so_milestones(so)
    if not 0 <= milestone_index < len(milestones):
        raise HTTPException(status_code=404, detail="Payment stage not found")
    ms = milestones[milestone_index]

    inv = next((i for i in live_invoices(so.invoices) if i.milestone_index == milestone_index and invoice_balance(i) > 0), None)
    if inv:
        return _save_payment(db, inv, _checked_amount(payload.amount, invoice_balance(inv)), payload)

    require_permission(current_user, "manage_invoices")
    if so.stage == "Cancelled":
        raise HTTPException(status_code=400, detail="This order is cancelled")
    if not milestone_reached(so, ms):
        raise HTTPException(status_code=400, detail=f"Not due yet – the order has not reached \"{ms['trigger_label']}\"")
    due = unbilled_amount(so, milestone_index, ms)
    if due <= 0:
        raise HTTPException(status_code=400, detail="Nothing left to collect for this stage")
    amt = _checked_amount(payload.amount, due)  # validate before creating, so a rejected payment leaves nothing
    return _save_payment(db, create_due_record(db, so, milestone_index, ms, due), amt, payload)


@invoices_router.post("/{invoice_id}/void", response_model=InvoiceOut)
def void_invoice(
    invoice_id: int,
    payload: ReasonIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "void_invoice")
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Payment record not found")
    if inv.voided:
        raise HTTPException(status_code=400, detail="This amount is already cancelled")
    if inv.payments:
        raise HTTPException(status_code=400, detail="Reverse the payments first, then cancel the amount")
    inv.voided = True
    inv.void_reason = payload.reason.strip()
    log_activity(db, today_str(), f"Amount due for {inv.sales_order.order_number} ({inv.milestone_label}) cancelled: {inv.void_reason}", f"/invoices/{inv.id}")
    db.commit()
    db.refresh(inv)
    return serialize_invoice(db, inv)


@invoices_router.put("/{invoice_id}/revise", response_model=InvoiceOut)
def revise_invoice(
    invoice_id: int,
    payload: InvoiceReviseIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Change the amount of an invoice that has no payment yet. The change is kept in the activity log."""
    require_permission(current_user, "manage_invoices")
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Payment record not found")
    if inv.sales_order and not can_access_salesperson(current_user, inv.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="You can only revise amounts for your own customers")
    if inv.voided:
        raise HTTPException(status_code=400, detail="This amount was cancelled")
    if inv.payments:
        raise HTTPException(status_code=400, detail="Payments were already received – reverse them first")
    old_amt = float(inv.amount or 0.0)
    inv.amount = r2(payload.amount)
    log_activity(
        db, today_str(),
        f"Amount due for {inv.sales_order.order_number} ({inv.milestone_label}) revised ({payload.reason.strip()}): ${old_amt:,.2f} → ${inv.amount:,.2f}",
        f"/invoices/{inv.id}",
    )
    db.commit()
    db.refresh(inv)
    return serialize_invoice(db, inv)


@invoices_router.post("/{invoice_id}/remind")
def log_payment_reminder(
    invoice_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "send_reminder")
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Payment record not found")
    log_activity(db, today_str(), f"Payment reminder sent for {inv.sales_order.order_number} ({inv.milestone_label})", f"/invoices/{inv.id}")
    db.commit()
    return {"status": "logged", "invoice_number": inv.invoice_number}


@payments_router.post("/{payment_id}/reverse")
def reverse_payment(
    payment_id: int,
    payload: ReasonIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Owner-only correction: removes a wrongly recorded payment; the receipt number and reason stay in the activity log."""
    require_permission(current_user, "reverse_payment")
    p = db.query(Payment).filter(Payment.id == payment_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    inv = p.invoice
    log_activity(
        db, today_str(),
        f"Payment {p.receipt_number} (${float(p.amount or 0):,.2f}) on {inv.sales_order.order_number if inv else '–'} reversed: {payload.reason.strip()}",
        f"/invoices/{inv.id}" if inv else None,
    )
    db.delete(p)
    db.commit()
    return {"status": "reversed", "receipt_number": p.receipt_number}


@payments_router.get("/", response_model=List[PaymentOut])
def list_payments(
    method: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "view_prices")
    pays = db.query(Payment).order_by(Payment.id.desc()).all()
    q_low = (search or "").strip().lower()
    out = []
    for p in pays:
        if is_sales_role(current_user) and p.invoice and p.invoice.sales_order and p.invoice.sales_order.salesperson != current_user.username:
            continue
        if method and p.method != method:
            continue
        item = serialize_payment(p)
        if q_low:
            haystack = f"{item.receipt_number} {item.invoice_number} {item.customer_name} {item.customer_company or ''} {item.reference}".lower()
            if q_low not in haystack:
                continue
        out.append(item)
    return out
