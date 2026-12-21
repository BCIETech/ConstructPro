"""Phase 1 Delivery Notes API: partial/full delivery, dispatch, confirmation, auto-invoicing."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, DeliveryNote, DeliveryNoteLine, Invoice, SalesOrder, SalesOrderLine
from app.schemas.sales_phase1 import (
    DeliveryNoteConfirmIn,
    DeliveryNoteCreate,
    DeliveryNoteLineOut,
    DeliveryNoteOut,
)
from app.services.sales_workflow_service import (
    bill_for_trigger,
    can_access_salesperson,
    compute_doc_totals,
    generate_doc_number,
    get_current_user,
    is_sales_role,
    line_amount,
    line_size_text,
    log_activity,
    require_permission,
    today_str,
)

router = APIRouter()


def serialize_dn(db: Session, dn: DeliveryNote, hide_prices: bool = False) -> DeliveryNoteOut:
    c = dn.customer
    so = dn.sales_order
    lines_out = []
    for dl in dn.lines:
        sol = dl.sales_order_line
        if not sol:
            continue
        lines_out.append(
            DeliveryNoteLineOut(
                id=dl.id,
                sales_order_line_id=sol.id,
                catalog_item_code=sol.catalog_item_code,
                item_name_kh=sol.item_name_kh,
                item_name_en=sol.item_name_en,
                size_text=line_size_text(sol.uom, sol.width_mm, sol.height_mm),
                note=sol.note or "",
                quantity_delivered=int(dl.quantity or 0),
                quantity_ordered=int(sol.quantity or 0),
            )
        )

    invs = db.query(Invoice).filter(Invoice.delivery_note_id == dn.id).all()
    gen_invs = [] if hide_prices else [{"id": i.id, "invoice_number": i.invoice_number, "amount": i.amount} for i in invs]

    return DeliveryNoteOut(
        id=dn.id,
        dn_number=dn.dn_number,
        sales_order_id=dn.sales_order_id,
        sales_order_number=so.order_number if so else "–",
        customer_id=dn.customer_id,
        customer_name=c.name if c else "–",
        customer_company=c.company if c else None,
        customer_phone=c.phone if c else None,
        planned_date=dn.planned_date,
        delivered_date=dn.delivered_date,
        driver=dn.driver,
        vehicle=dn.vehicle,
        delivery_address=dn.delivery_address or (c.address if c else ""),
        received_by=dn.received_by,
        status=dn.status,
        total_pieces=sum(l.quantity_delivered for l in lines_out),
        lines=lines_out,
        generated_invoices=gen_invs,
    )


@router.get("/", response_model=List[DeliveryNoteOut])
def list_delivery_notes(
    status_filter: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    dns = db.query(DeliveryNote).order_by(DeliveryNote.id.desc()).all()
    hide_prices = current_user.role == "Project Manager"
    q_low = (search or "").strip().lower()
    out = []
    for dn in dns:
        if is_sales_role(current_user) and dn.sales_order and dn.sales_order.salesperson != current_user.username:
            continue
        if status_filter and dn.status != status_filter:
            continue
        item = serialize_dn(db, dn, hide_prices=hide_prices)
        if q_low:
            haystack = f"{item.dn_number} {item.sales_order_number} {item.customer_name} {item.customer_company or ''} {item.driver or ''}".lower()
            if q_low not in haystack:
                continue
        out.append(item)
    return out


@router.post("/", response_model=DeliveryNoteOut, status_code=status.HTTP_201_CREATED)
def create_delivery_note(
    payload: DeliveryNoteCreate,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_deliveries")
    so = db.query(SalesOrder).filter(SalesOrder.id == payload.sales_order_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales Order not found")

    sol_map = {l.id: l for l in so.lines}
    dn_lines = []
    for li in payload.lines:
        sol = sol_map.get(li.sales_order_line_id)
        if not sol:
            raise HTTPException(status_code=400, detail="Invalid sales order line item")
        remaining = max(0, int(sol.quantity) - int(sol.delivered_qty or 0))
        if li.quantity > remaining:
            raise HTTPException(status_code=400, detail=f"Cannot deliver more than remaining quantity ({remaining}) for {sol.item_name_en}")
        dn_lines.append(DeliveryNoteLine(sales_order_line_id=sol.id, quantity=li.quantity))

    p_date = payload.planned_date or today_str()
    dn_num = generate_doc_number(db, "DN", DeliveryNote, "dn_number", p_date)
    dn = DeliveryNote(
        dn_number=dn_num,
        sales_order_id=so.id,
        customer_id=so.customer_id,
        planned_date=p_date,
        driver=payload.driver.strip(),
        vehicle=(payload.vehicle or "–").strip(),
        delivery_address=so.site_address or (so.customer.address if so.customer else ""),
        status="Scheduled",
        lines=dn_lines,
    )
    db.add(dn)
    db.flush()
    log_activity(db, p_date, f"Delivery note {dn.dn_number} scheduled for {so.order_number}", f"/deliveries/{dn.id}")
    db.commit()
    db.refresh(dn)
    return serialize_dn(db, dn, hide_prices=(current_user.role == "Project Manager"))


@router.get("/{dn_id}", response_model=DeliveryNoteOut)
def get_delivery_note(
    dn_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    dn = db.query(DeliveryNote).filter(DeliveryNote.id == dn_id).first()
    if not dn:
        raise HTTPException(status_code=404, detail="Delivery Note not found")
    if dn.sales_order and not can_access_salesperson(current_user, dn.sales_order.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    return serialize_dn(db, dn, hide_prices=(current_user.role == "Project Manager"))


@router.post("/{dn_id}/out-for-delivery", response_model=DeliveryNoteOut)
def mark_out_for_delivery(
    dn_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_deliveries")
    dn = db.query(DeliveryNote).filter(DeliveryNote.id == dn_id).first()
    if not dn:
        raise HTTPException(status_code=404, detail="Delivery Note not found")
    if dn.status == "Delivered":
        raise HTTPException(status_code=400, detail="Delivery Note is already delivered")
    dn.status = "Out for Delivery"
    log_activity(db, today_str(), f"{dn.dn_number} marked Out for Delivery", f"/deliveries/{dn.id}")
    db.commit()
    db.refresh(dn)
    return serialize_dn(db, dn, hide_prices=(current_user.role == "Project Manager"))


@router.post("/{dn_id}/confirm-delivered")
def confirm_delivered(
    dn_id: int,
    payload: DeliveryNoteConfirmIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_deliveries")
    dn = db.query(DeliveryNote).filter(DeliveryNote.id == dn_id).first()
    if not dn:
        raise HTTPException(status_code=404, detail="Delivery Note not found")
    if dn.status == "Delivered":
        raise HTTPException(status_code=400, detail="Delivery Note is already delivered")

    so = dn.sales_order
    d_date = payload.delivered_date or today_str()
    dn.status = "Delivered"
    dn.delivered_date = d_date
    dn.received_by = payload.received_by.strip()

    sub = compute_doc_totals(so.lines, so.discount_percent, so.vat_enabled, so.vat_percent)["subtotal"]
    delivered_value = 0.0
    for dl in dn.lines:
        sol: SalesOrderLine = dl.sales_order_line
        if not sol:
            continue
        sol.delivered_qty = min(int(sol.quantity), int(sol.delivered_qty or 0) + int(dl.quantity))
        if sol.quantity > 0:
            delivered_value += line_amount(sol.uom, sol.width_mm, sol.height_mm, sol.quantity, sol.unit_price) * (dl.quantity / sol.quantity)

    all_delivered = all((l.delivered_qty or 0) >= (l.quantity or 0) for l in so.lines)
    ratio = 1.0 if all_delivered else (delivered_value / sub if sub > 0 else 1.0)

    log_activity(db, d_date, f"{dn.dn_number} delivered – received by {dn.received_by}", f"/deliveries/{dn.id}")
    invs = bill_for_trigger(db, so, "delivery", d_date, ratio=ratio, dn=dn)

    db.commit()
    db.refresh(dn)
    hide_prices = current_user.role == "Project Manager"
    return {
        "delivery_note": serialize_dn(db, dn, hide_prices=hide_prices),
        "generated_invoices": [] if hide_prices else [{"id": i.id, "invoice_number": i.invoice_number, "amount": i.amount} for i in invs],
    }
