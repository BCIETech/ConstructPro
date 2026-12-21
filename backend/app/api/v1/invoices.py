"""Phase 1 Invoices, Payments & Receipts API."""

import csv
import io
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, Invoice, Payment, PaymentTerm
from app.schemas.sales_phase1 import InvoiceOut, InvoiceReviseIn, PaymentCreateIn, PaymentOut, ReasonIn
from app.services.sales_workflow_service import (
    can_access_salesperson,
    compute_customer_stats,
    compute_doc_totals,
    generate_doc_number,
    get_current_user,
    invoice_balance,
    invoice_days_overdue,
    invoice_paid_amount,
    invoice_status,
    is_sales_role,
    log_activity,
    r2,
    require_permission,
    today_str,
)

invoices_router = APIRouter()
payments_router = APIRouter()


def serialize_payment(p: Payment) -> PaymentOut:
    inv = p.invoice
    so = inv.sales_order if inv else None
    c = p.customer
    return PaymentOut(
        id=p.id,
        receipt_number=p.receipt_number,
        invoice_id=p.invoice_id,
        invoice_number=inv.invoice_number if inv else "–",
        sales_order_id=so.id if so else 0,
        sales_order_number=so.order_number if so else "–",
        milestone_label=inv.milestone_label if inv else "",
        customer_id=p.customer_id,
        customer_name=c.name if c else "–",
        customer_company=c.company if c else None,
        customer_phone=c.phone if c else None,
        customer_address=c.address if c else None,
        payment_date=p.payment_date,
        amount=float(p.amount or 0.0),
        method=p.method,
        reference=p.reference or "",
        invoice_remaining_balance=invoice_balance(inv) if inv else 0.0,
    )


def serialize_invoice(db: Session, inv: Invoice) -> InvoiceOut:
    so = inv.sales_order
    c = inv.customer
    c_stats = compute_customer_stats(c) if c else {"rating": "New", "rating_label": "New customer"}
    term = db.query(PaymentTerm).filter(PaymentTerm.id == so.payment_term_id).first() if (so and so.payment_term_id) else None
    order_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"] if so else 0.0

    return InvoiceOut(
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
        customer_rating=c_stats["rating"],
        customer_rating_label=c_stats["rating_label"],
        delivery_note_id=inv.delivery_note_id,
        delivery_note_number=inv.delivery_note.dn_number if inv.delivery_note else None,
        milestone_index=inv.milestone_index,
        milestone_label=inv.milestone_label,
        milestone_trigger=inv.milestone_trigger,
        payment_term_name=term.name_en if term else None,
        order_total=order_total,
        order_vat_enabled=bool(so.vat_enabled) if so else False,
        issue_date=inv.issue_date,
        due_date=inv.due_date,
        amount=float(inv.amount or 0.0),
        paid_amount=invoice_paid_amount(inv),
        balance=invoice_balance(inv),
        status=invoice_status(inv),
        days_overdue=invoice_days_overdue(inv),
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
    writer.writerow(["Invoice", "Date", "Customer", "Sales Order", "Milestone", "Due Date", "Amount", "Paid", "Balance", "Status", "Days Overdue", "Rating"])
    for inv in invs:
        item = serialize_invoice(db, inv)
        writer.writerow([
            item.invoice_number,
            item.issue_date,
            item.customer_company or item.customer_name,
            item.sales_order_number,
            item.milestone_label,
            item.due_date,
            f"{item.amount:.2f}",
            f"{item.paid_amount:.2f}",
            f"{item.balance:.2f}",
            item.status,
            item.days_overdue,
            item.customer_rating,
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="invoices_{today_str()}.csv"'},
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
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.sales_order and not can_access_salesperson(current_user, inv.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    return serialize_invoice(db, inv)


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
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.sales_order and not can_access_salesperson(current_user, inv.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="You can only record payments for your own customers")
    if inv.voided:
        raise HTTPException(status_code=400, detail="This invoice is void")
    bal = invoice_balance(inv)
    amt = r2(payload.amount)
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than 0")
    if amt > bal + 0.005:
        raise HTTPException(status_code=400, detail=f"Amount cannot exceed balance (${bal:,.2f})")

    p_date = payload.payment_date or today_str()
    rc_num = generate_doc_number(db, "RC", Payment, "receipt_number", p_date)
    p = Payment(
        receipt_number=rc_num,
        invoice_id=inv.id,
        customer_id=inv.customer_id,
        payment_date=p_date,
        amount=amt,
        method=payload.method,
        reference=(payload.reference or "").strip(),
        notes=(payload.notes or "").strip(),
    )
    db.add(p)
    db.flush()
    cname = inv.customer.company or inv.customer.name if inv.customer else "Customer"
    log_activity(db, p_date, f"Payment ${amt:,.2f} received from {cname} for {inv.invoice_number}", f"/invoices/{inv.id}")
    db.commit()
    db.refresh(p)
    return serialize_payment(p)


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
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.voided:
        raise HTTPException(status_code=400, detail="Invoice is already void")
    if inv.payments:
        raise HTTPException(status_code=400, detail="Reverse the payments on this invoice first, then void it")
    inv.voided = True
    inv.void_reason = payload.reason.strip()
    log_activity(db, today_str(), f"Invoice {inv.invoice_number} voided ({inv.void_reason})", f"/invoices/{inv.id}")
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
    """Change the amount / due date of an invoice that has no payment yet. The change is kept in the activity log."""
    require_permission(current_user, "manage_invoices")
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if inv.sales_order and not can_access_salesperson(current_user, inv.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="You can only revise invoices for your own customers")
    if inv.voided:
        raise HTTPException(status_code=400, detail="This invoice is void")
    if inv.payments:
        raise HTTPException(status_code=400, detail="This invoice already has payments – reverse them first")
    old_amt, old_due = float(inv.amount or 0.0), inv.due_date
    inv.amount = r2(payload.amount)
    inv.due_date = payload.due_date
    log_activity(
        db, today_str(),
        f"Invoice {inv.invoice_number} revised ({payload.reason.strip()}): ${old_amt:,.2f} → ${inv.amount:,.2f}, due {old_due} → {inv.due_date}",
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
        raise HTTPException(status_code=404, detail="Invoice not found")
    log_activity(db, today_str(), f"Payment reminder sent for {inv.invoice_number}", f"/invoices/{inv.id}")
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
        f"Payment {p.receipt_number} (${float(p.amount or 0):,.2f}) on {inv.invoice_number if inv else '–'} reversed: {payload.reason.strip()}",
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
