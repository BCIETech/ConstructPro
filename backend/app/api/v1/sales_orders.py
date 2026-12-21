"""Phase 1 Sales Orders & Production Status API (with Deposit Gate and RBAC price hiding)."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, CatalogItem, Invoice, PaymentTerm, SalesOrder, SalesOrderLine
from app.schemas.sales_phase1 import (
    DepositConfirmIn,
    DocumentLineOut,
    MilestoneScheduleItem,
    ReasonIn,
    SalesOrderAmendIn,
    SalesOrderOut,
)
from app.services.sales_workflow_service import (
    add_days_ymd,
    bill_for_trigger,
    can_access_salesperson,
    compute_customer_stats,
    add_days_ymd,
    compute_doc_totals,
    deposit_confirm_rule,
    generate_doc_number,
    get_current_user,
    invoice_balance,
    invoice_paid_amount,
    invoice_status,
    is_deposit_paid,
    live_invoices,
    is_sales_role,
    line_amount,
    line_billable_qty,
    line_size_text,
    log_activity,
    parse_term_milestones,
    r2,
    require_permission,
    so_billed_amount,
    so_delivery_percent,
    so_effective_status,
    so_paid_amount,
    today_str,
)

router = APIRouter()


def serialize_sales_order(db: Session, so: SalesOrder, hide_prices: bool = False, viewer_role: str = "") -> SalesOrderOut:
    c = so.customer
    c_stats = compute_customer_stats(c) if c else {"rating": "New"}
    term = db.query(PaymentTerm).filter(PaymentTerm.id == so.payment_term_id).first() if so.payment_term_id else None
    tots = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)
    billed = so_billed_amount(so)
    paid = so_paid_amount(so)

    lines_out = [
        DocumentLineOut(
            id=l.id,
            catalog_item_code=l.catalog_item_code,
            item_name_kh=l.item_name_kh,
            item_name_en=l.item_name_en,
            uom=l.uom,
            width_mm=float(l.width_mm or 0.0),
            height_mm=float(l.height_mm or 0.0),
            size_text=line_size_text(l.uom, l.width_mm, l.height_mm),
            quantity=int(l.quantity or 1),
            delivered_qty=int(l.delivered_qty or 0),
            billable_qty=line_billable_qty(l.uom, l.width_mm, l.height_mm, l.quantity),
            unit_price=None if hide_prices else float(l.unit_price or 0.0),
            line_amount=None if hide_prices else line_amount(l.uom, l.width_mm, l.height_mm, l.quantity, l.unit_price),
            note=l.note or "",
        )
        for l in so.lines
    ]

    schedule: List[MilestoneScheduleItem] = []
    if not hide_prices:
        milestones = parse_term_milestones(term)
        for idx, m in enumerate(milestones):
            mi = [i for i in live_invoices(so.invoices) if i.milestone_index == idx]
            plan = r2(tots["grand_total"] * (m["percent"] / 100.0))
            inv_sum = r2(sum(float(i.amount or 0.0) for i in mi))
            all_paid = len(mi) > 0 and all(invoice_status(i) == "Paid" for i in mi) and inv_sum >= plan - 0.05
            if not mi:
                st_str = "Not yet due"
            elif all_paid:
                st_str = "Paid"
            elif any(invoice_status(i) == "Overdue" for i in mi):
                st_str = "Overdue"
            else:
                st_str = "Unpaid"
            schedule.append(
                MilestoneScheduleItem(
                    milestone_index=idx,
                    label=m["label"],
                    trigger=m["trigger"],
                    trigger_label=m["trigger_label"],
                    percent=m["percent"],
                    days=m["days"],
                    due=m["due"],
                    planned_amount=plan,
                    invoiced_amount=inv_sum,
                    invoices=[
                        {
                            "id": i.id, "invoice_number": i.invoice_number, "status": invoice_status(i),
                            "amount": r2(float(i.amount or 0.0)), "paid": r2(invoice_paid_amount(i)),
                            "balance": r2(invoice_balance(i)), "due_date": i.due_date,
                        }
                        for i in mi
                    ],
                    status=st_str,
                )
            )

    dns_out = [
        {
            "id": d.id,
            "dn_number": d.dn_number,
            "planned_date": d.planned_date,
            "delivered_date": d.delivered_date,
            "driver": d.driver,
            "vehicle": d.vehicle,
            "received_by": d.received_by,
            "status": d.status,
            "items_summary": [
                f"{dl.sales_order_line.item_name_kh} × {dl.quantity}"
                for dl in d.lines
                if dl.sales_order_line
            ],
        }
        for d in sorted(so.delivery_notes, key=lambda x: x.id, reverse=True)
    ]

    invs_out = []
    if not hide_prices:
        invs_out = [
            {
                "id": i.id,
                "invoice_number": i.invoice_number,
                "milestone_label": i.milestone_label,
                "milestone_trigger": i.milestone_trigger,
                "due_date": i.due_date,
                "amount": i.amount,
                "balance": invoice_balance(i),
                "status": invoice_status(i),
            }
            for i in so.invoices
        ]
    else:
        # Production role only sees deposit due date (no amounts)
        invs_out = [
            {
                "id": i.id,
                "invoice_number": i.invoice_number,
                "milestone_trigger": i.milestone_trigger,
                "due_date": i.due_date,
                "status": invoice_status(i),
            }
            for i in live_invoices(so.invoices)
            if i.milestone_trigger == "order"
        ]

    rule = deposit_confirm_rule(c_stats["rating"], viewer_role, c_stats.get("on_time_pct") is not None)
    can_confirm = (
        rule["allowed"]
        and so.stage == "Confirmed"
        and not is_deposit_paid(so)
        and not so.deposit_confirmed
        and viewer_role in ("Owner", "Sales")
    )

    return SalesOrderOut(
        id=so.id,
        order_number=so.order_number,
        quotation_id=so.quotation_id,
        quotation_number=so.quotation.quotation_number if so.quotation else None,
        customer_id=so.customer_id,
        customer_name=c.name if c else "–",
        customer_company=c.company if c else None,
        customer_phone=c.phone if c else None,
        customer_address=c.address if c else None,
        customer_rating=c_stats["rating"],
        order_date=so.order_date,
        requested_delivery_date=so.requested_delivery_date,
        salesperson=so.salesperson,
        payment_term_id=so.payment_term_id,
        payment_term_name=term.name_en if term else None,
        site_address=so.site_address or (c.address if c else ""),
        discount_percent=None if hide_prices else float(so.discount_percent or 0.0),
        vat_enabled=bool(so.vat_enabled),
        vat_percent=float(so.vat_percent if so.vat_percent is not None else 10.0),
        stage=so.stage,
        status=so_effective_status(so),
        customer_po_number=so.customer_po_number,
        revision=int(so.revision or 0),
        cancel_reason=so.cancel_reason,
        deposit_paid=is_deposit_paid(so),
        deposit_confirmed=bool(so.deposit_confirmed),
        deposit_confirmed_by=so.deposit_confirmed_by,
        deposit_confirm_note=so.deposit_confirm_note,
        deposit_confirm_allowed=can_confirm,
        deposit_confirm_hint=rule["hint"],
        delivery_pct=so_delivery_percent(so),
        prod_start_date=so.prod_start_date,
        ready_date=so.ready_date,
        ready_on_date=so.ready_on_date,
        subtotal=None if hide_prices else tots["subtotal"],
        discount_amount=None if hide_prices else tots["discount_amount"],
        net_total=None if hide_prices else tots["net_total"],
        vat_amount=None if hide_prices else tots["vat_amount"],
        grand_total=None if hide_prices else tots["grand_total"],
        billed_amount=None if hide_prices else billed,
        paid_amount=None if hide_prices else paid,
        balance_amount=None if hide_prices else r2(max(0.0, tots["grand_total"] - paid)),
        lines=lines_out,
        schedule=schedule,
        delivery_notes=dns_out,
        invoices=invs_out,
    )


@router.get("/", response_model=List[SalesOrderOut])
def list_sales_orders(
    status_filter: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    query = db.query(SalesOrder)
    if is_sales_role(current_user):
        query = query.filter(SalesOrder.salesperson == current_user.username)
    orders = query.order_by(SalesOrder.id.desc()).all()

    hide_prices = current_user.role == "Project Manager"
    q_low = (search or "").strip().lower()
    out = []
    for o in orders:
        item = serialize_sales_order(db, o, hide_prices=hide_prices, viewer_role=current_user.role)
        if status_filter and item.status != status_filter:
            continue
        if q_low:
            haystack = f"{item.order_number} {item.quotation_number or ''} {item.customer_po_number or ''} {item.customer_name} {item.customer_company or ''}".lower()
            if q_low not in haystack:
                continue
        out.append(item)
    return out


@router.get("/{order_id}", response_model=SalesOrderOut)
def get_sales_order(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "view_prices")
    so = db.query(SalesOrder).filter(SalesOrder.id == order_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales Order not found")
    if not can_access_salesperson(current_user, so.salesperson):
        raise HTTPException(status_code=403, detail="You can only view your own sales orders")
    return serialize_sales_order(db, so, hide_prices=False, viewer_role=current_user.role)


@router.post("/{order_id}/advance-stage")
def advance_production_stage(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """
    Production stage transition:
    - Confirmed -> In Production (requires deposit paid; auto-generates 50% production invoice)
    - In Production -> Ready for Delivery
    """
    require_permission(current_user, "manage_production")
    so = db.query(SalesOrder).filter(SalesOrder.id == order_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales Order not found")

    today = today_str()
    generated_invoices = []

    if so.stage == "Confirmed":
        if not (is_deposit_paid(so) or so.deposit_confirmed):
            raise HTTPException(
                status_code=400,
                detail="Waiting for deposit – the salesperson must confirm it (or the deposit must be paid) before production can start.",
            )
        so.stage = "In Production"
        so.prod_start_date = today
        so.ready_date = add_days_ymd(today, 10)
        log_activity(db, today, f"{so.order_number} production started", f"/orders/{so.id}")
        invs = bill_for_trigger(db, so, "production", today)
        generated_invoices = [{"id": i.id, "invoice_number": i.invoice_number, "amount": i.amount} for i in invs]
    elif so.stage == "In Production":
        so.stage = "Ready for Delivery"
        so.ready_on_date = today
        log_activity(db, today, f"{so.order_number} marked ready for delivery", f"/orders/{so.id}")
    else:
        raise HTTPException(status_code=400, detail=f"Cannot advance stage from {so.stage}")

    db.commit()
    db.refresh(so)
    return {
        "order": serialize_sales_order(db, so, hide_prices=(current_user.role == "Project Manager"), viewer_role=current_user.role),
        "generated_invoices": generated_invoices,
    }


def _load_order(db: Session, order_id: int, user: AppUser) -> SalesOrder:
    so = db.query(SalesOrder).filter(SalesOrder.id == order_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales Order not found")
    if not can_access_salesperson(user, so.salesperson):
        raise HTTPException(status_code=403, detail="You can only change your own sales orders")
    return so


@router.post("/{order_id}/confirm-deposit")
def confirm_deposit(
    order_id: int,
    payload: DepositConfirmIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Salesperson releases the deposit gate so the Project Manager can start production."""
    require_permission(current_user, "confirm_deposit")
    so = _load_order(db, order_id, current_user)
    if so.stage != "Confirmed":
        raise HTTPException(status_code=400, detail="Deposit can only be confirmed before production starts")
    if is_deposit_paid(so) or so.deposit_confirmed:
        return serialize_sales_order(db, so, viewer_role=current_user.role)

    stats = compute_customer_stats(so.customer) if so.customer else {"rating": "New", "on_time_pct": None}
    rating = stats["rating"]
    rule = deposit_confirm_rule(rating, current_user.role, stats.get("on_time_pct") is not None)
    if not rule["allowed"]:
        raise HTTPException(status_code=400, detail=rule["hint"])
    note = payload.note.strip()
    if len(note) < 3:
        raise HTTPException(status_code=400, detail="Add a short note (e.g. 'customer transferred, receipt on Telegram')")

    so.deposit_confirmed = True
    so.deposit_confirmed_by = current_user.username
    so.deposit_confirm_note = note
    log_activity(db, today_str(), f"{so.order_number} deposit confirmed by {current_user.full_name} (rating {rating}) – {note}", f"/orders/{so.id}")
    db.commit()
    db.refresh(so)
    return serialize_sales_order(db, so, viewer_role=current_user.role)


@router.post("/{order_id}/cancel")
def cancel_order(
    order_id: int,
    payload: ReasonIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "cancel_order")
    so = _load_order(db, order_id, current_user)
    if so.stage == "Cancelled":
        raise HTTPException(status_code=400, detail="Order is already cancelled")
    if any((l.delivered_qty or 0) > 0 for l in so.lines) or any(d.status in ("In Transit", "Out for Delivery", "Delivered") for d in so.delivery_notes):
        raise HTTPException(status_code=400, detail="Goods already delivered or on the way – cannot cancel. Use a return/credit process instead.")
    paid = so_paid_amount(so)
    if paid > 0 and current_user.role != "Owner":
        raise HTTPException(status_code=403, detail=f"${paid:,.2f} already received – only the Owner can cancel (refund must be handled)")

    reason = payload.reason.strip()
    voided = 0
    for inv in live_invoices(so.invoices):
        if invoice_paid_amount(inv) <= 0:
            inv.voided = True
            inv.void_reason = f"Order cancelled: {reason}"
            voided += 1
    so.stage = "Cancelled"
    so.cancel_reason = reason
    log_activity(db, today_str(), f"{so.order_number} cancelled ({reason}); {voided} unpaid invoice(s) voided", f"/orders/{so.id}")
    db.commit()
    db.refresh(so)
    return {"order": serialize_sales_order(db, so, viewer_role=current_user.role), "voided_invoices": voided, "refund_due": paid}


@router.put("/{order_id}/amend")
def amend_order(
    order_id: int,
    payload: SalesOrderAmendIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Change an order after confirmation. Keeps history (revision + activity log) and re-scales unpaid invoices."""
    require_permission(current_user, "amend_order")
    so = _load_order(db, order_id, current_user)
    if so.stage not in ("Confirmed", "In Production"):
        raise HTTPException(status_code=400, detail=f"Cannot amend an order that is {so.stage}")

    old_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    catalog = {ci.code: ci for ci in db.query(CatalogItem).all()}
    existing = {l.id: l for l in so.lines}
    keep_ids = {li.id for li in payload.lines if li.id}

    for lid, l in existing.items():
        if lid not in keep_ids and (l.delivered_qty or 0) > 0:
            raise HTTPException(status_code=400, detail=f"{l.item_name_en} already has delivered quantity – it cannot be removed")
    for li in payload.lines:
        if li.id:
            old = existing.get(li.id)
            if not old:
                raise HTTPException(status_code=400, detail=f"Line {li.id} does not belong to this order")
            if li.quantity < (old.delivered_qty or 0):
                raise HTTPException(status_code=400, detail=f"{old.item_name_en}: quantity cannot be below delivered ({old.delivered_qty})")

    for lid, l in list(existing.items()):
        if lid not in keep_ids:
            so.lines.remove(l)
    for idx, li in enumerate(payload.lines):
        ci = catalog.get(li.catalog_item_code)
        if not ci:
            raise HTTPException(status_code=400, detail=f"Catalog item {li.catalog_item_code} not found")
        if li.id:
            l = existing[li.id]
        else:
            l = SalesOrderLine(delivered_qty=0)
            so.lines.append(l)
        l.catalog_item_code = ci.code
        l.item_name_kh = ci.name_kh
        l.item_name_en = ci.name_en
        l.uom = ci.uom
        l.width_mm = float(li.width_mm or 0.0)
        l.height_mm = float(li.height_mm or 0.0)
        l.quantity = int(li.quantity)
        l.unit_price = float(li.unit_price)
        l.note = li.note or ""
        l.sort_order = idx

    if payload.discount_percent is not None:
        so.discount_percent = payload.discount_percent
    if payload.vat_enabled is not None:
        so.vat_enabled = payload.vat_enabled
    if payload.vat_percent is not None:
        so.vat_percent = payload.vat_percent
    if payload.requested_delivery_date is not None:
        so.requested_delivery_date = payload.requested_delivery_date or None
    if payload.customer_po_number is not None:
        so.customer_po_number = payload.customer_po_number.strip() or None
    if payload.site_address is not None:
        so.site_address = payload.site_address
    if payload.notes is not None:
        so.notes = payload.notes

    new_total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    if new_total <= 0:
        raise HTTPException(status_code=400, detail="Order total must be greater than 0")

    # shortcut: only invoices with no payment are re-scaled; paid ones stay and the gap is reported.
    warnings: List[str] = []
    if old_total > 0 and abs(new_total - old_total) > 0.005:
        ratio = new_total / old_total
        for inv in live_invoices(so.invoices):
            if invoice_paid_amount(inv) <= 0:
                inv.amount = r2(float(inv.amount or 0.0) * ratio)
        diff = r2(new_total - so_billed_amount(so))
        paid_invs = [i.invoice_number for i in live_invoices(so.invoices) if invoice_paid_amount(i) > 0]
        if paid_invs:
            warnings.append(
                f"{', '.join(paid_invs)} already have payments and were not changed. "
                f"Order total moved ${old_total:,.2f} → ${new_total:,.2f}; billed amount differs from the order total by ${diff:,.2f}."
            )

    so.revision = int(so.revision or 0) + 1
    note = f"{so.order_number} amended (rev {so.revision}): {payload.reason.strip()} – total ${old_total:,.2f} → ${new_total:,.2f}"
    if so.stage == "In Production":
        note += " – production already started, inform the workshop"
        warnings.append("Production already started – tell the Project Manager about this change.")
    log_activity(db, today_str(), note, f"/orders/{so.id}")
    db.commit()
    db.refresh(so)
    return {"order": serialize_sales_order(db, so, viewer_role=current_user.role), "warnings": warnings}


@router.post("/{order_id}/milestones/{milestone_index}/invoice")
def create_milestone_invoice(
    order_id: int,
    milestone_index: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Issue the invoice for one payment-term milestone that has no live invoice yet (e.g. after a void)."""
    require_permission(current_user, "manage_invoices")
    so = _load_order(db, order_id, current_user)
    if so.stage == "Cancelled":
        raise HTTPException(status_code=400, detail="This order is cancelled")
    term = db.query(PaymentTerm).filter(PaymentTerm.id == so.payment_term_id).first() if so.payment_term_id else None
    milestones = parse_term_milestones(term)
    if not 0 <= milestone_index < len(milestones):
        raise HTTPException(status_code=404, detail="Milestone not found")
    if any(i.milestone_index == milestone_index for i in live_invoices(so.invoices)):
        raise HTTPException(status_code=400, detail="This milestone already has an invoice – revise it instead")
    ms = milestones[milestone_index]
    total = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["grand_total"]
    amount = r2(total * ms["percent"] / 100.0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Nothing to invoice for this milestone")
    today = today_str()
    inv = Invoice(
        invoice_number=generate_doc_number(db, "INV", Invoice, "invoice_number", today),
        sales_order_id=so.id,
        customer_id=so.customer_id,
        milestone_index=milestone_index,
        milestone_label=ms["label"],
        milestone_trigger=ms["trigger"],
        issue_date=today,
        due_date=add_days_ymd(today, ms["days"]),
        amount=amount,
    )
    db.add(inv)
    db.flush()
    log_activity(db, today, f"Invoice {inv.invoice_number} ({ms['label']}) created manually – ${amount:,.2f}", f"/invoices/{inv.id}")
    db.commit()
    return {"id": inv.id, "invoice_number": inv.invoice_number}
