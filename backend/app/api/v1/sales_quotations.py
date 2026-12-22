"""Phase 1 Quotations API: line-item pricing, versioning, approval, rejection, conversion to SO."""

import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import (
    AppUser,
    CatalogItem,
    Customer,
    PaymentTerm,
    Quotation,
    QuotationLine,
    SalesOrder,
    SalesOrderLine,
)
from app.schemas.sales_phase1 import (
    DocumentLineOut,
    MilestoneScheduleItem,
    QuotationConvertIn,
    QuotationPhase1Create,
    QuotationPhase1Out,
    QuotationPhase1Update,
    QuotationRejectIn,
)
from app.services.sales_workflow_service import (
    DEFAULT_QUOTE_NOTES,
    add_days_ymd,
    can_access_salesperson,
    compute_doc_totals,
    ensure_due_records,
    diff_days,
    doc_contacts,
    generate_doc_number,
    get_current_user,
    is_sales_role,
    line_amount,
    line_billable_qty,
    line_size_text,
    log_activity,
    parse_term_milestones,
    standard_term,
    quotation_effective_status,
    r2,
    require_permission,
    today_str,
)

router = APIRouter()


def _is_active_sales(db, username):
    return bool(username) and db.query(AppUser).filter(AppUser.username == username, AppUser.role == "Sales", AppUser.is_active == True).first() is not None


def _contact_snapshot(customer: Customer, ids: List[int], saved: List[dict] = []) -> Optional[str]:
    """Copy of the chosen persons, so later contact edits/removals don't change the document.

    A person already on the document but since removed from the customer is kept as saved.
    """
    current = {x.id: {"id": x.id, "name": x.name, "position": x.position, "phone": x.phone} for x in customer.contacts}
    known = {**{p["id"]: p for p in saved}, **current}
    ids = list(dict.fromkeys(ids))
    if any(i not in known for i in ids):
        raise HTTPException(status_code=400, detail="Contact does not belong to this customer")
    return json.dumps([known[i] for i in ids], ensure_ascii=False) if ids else None


def serialize_quotation(db: Session, q: Quotation) -> QuotationPhase1Out:
    c = q.customer
    # an order always gets the standard term, so only a converted quotation shows what it was saved with
    term = db.get(PaymentTerm, q.payment_term_id) if q.status == "Converted" and q.payment_term_id else standard_term(db)
    tots = compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)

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
            billable_qty=line_billable_qty(l.uom, l.width_mm, l.height_mm, l.quantity),
            unit_price=float(l.unit_price or 0.0),
            line_amount=line_amount(l.uom, l.width_mm, l.height_mm, l.quantity, l.unit_price),
            note=l.note or "",
        )
        for l in q.lines
    ]

    milestones = parse_term_milestones(term)
    schedule = [
        MilestoneScheduleItem(
            milestone_index=idx,
            label=m["label"],
            trigger=m["trigger"],
            trigger_label=m["trigger_label"],
            percent=m["percent"],
            planned_amount=r2(tots["grand_total"] * (m["percent"] / 100.0)),
        )
        for idx, m in enumerate(milestones)
    ]

    so_num = None
    if q.sales_order_id:
        so = db.query(SalesOrder).filter(SalesOrder.id == q.sales_order_id).first()
        so_num = so.order_number if so else None

    return QuotationPhase1Out(
        id=q.id,
        quotation_number=q.quotation_number,
        version=q.version or 1,
        customer_id=q.customer_id,
        contacts=doc_contacts(q),
        customer_name=c.name if c else "–",
        customer_company=c.company if c else None,
        customer_phone=c.phone if c else None,
        customer_address=c.address if c else None,
        salesperson=q.salesperson,
        payment_term_id=term.id if term else None,
        payment_term_name=term.name_en if term else None,
        payment_term_kh=term.name_kh if term else None,
        quote_date=q.quote_date or q.created_at.date().isoformat(),
        valid_until_date=q.valid_until_date or add_days_ymd(q.quote_date or today_str(), 15),
        site_address=q.site_address or (c.address if c else ""),
        status=quotation_effective_status(q),
        discount_percent=float(q.discount_percent or 0.0),
        vat_enabled=bool(q.vat_enabled),
        vat_percent=float(q.vat_percent if q.vat_percent is not None else 10.0),
        subtotal=tots["subtotal"],
        discount_amount=tots["discount_amount"],
        net_total=tots["net_total"],
        vat_amount=tots["vat_amount"],
        grand_total=tots["grand_total"],
        notes=q.notes or DEFAULT_QUOTE_NOTES,
        rejection_reason=q.rejection_reason,
        sales_order_id=q.sales_order_id,
        sales_order_number=so_num,
        days_to_expiry=_days_to_expiry(q),
        expiring_soon=(_days_to_expiry(q) is not None and 0 <= _days_to_expiry(q) <= 3),
        lines=lines_out,
        schedule=schedule,
    )


def _days_to_expiry(q: Quotation) -> Optional[int]:
    if q.status not in ("Draft", "Pending Approval", "Sent") or not q.valid_until_date:
        return None
    return diff_days(q.valid_until_date, today_str())


def _build_quote_lines(db: Session, line_inputs) -> List[QuotationLine]:
    catalog_map = {ci.code: ci for ci in db.query(CatalogItem).all()}
    lines: List[QuotationLine] = []
    for idx, li in enumerate(line_inputs):
        if li.catalog_item_code == "CUSTOM":
            name = (li.item_name or "").strip()
            if not name:
                raise HTTPException(status_code=400, detail="Enter a name for each item typed by hand")
            ci = CatalogItem(code="CUSTOM", name_kh=name, name_en=name, uom=li.uom or "set")  # not saved
        else:
            ci = catalog_map.get(li.catalog_item_code)
        if not ci:
            raise HTTPException(status_code=400, detail=f"Catalog item {li.catalog_item_code} not found")
        lines.append(
            QuotationLine(
                catalog_item_code=ci.code,
                item_name_kh=ci.name_kh,
                item_name_en=ci.name_en,
                uom=ci.uom,
                width_mm=float(li.width_mm or 0.0),
                height_mm=float(li.height_mm or 0.0),
                quantity=int(li.quantity),
                unit_price=float(li.unit_price),
                note=li.note or "",
                sort_order=idx,
            )
        )
    return lines


@router.get("/", response_model=List[QuotationPhase1Out])
def list_quotations(
    status_filter: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "view_prices")
    query = db.query(Quotation)
    if is_sales_role(current_user):
        query = query.filter(Quotation.salesperson == current_user.username)
    quotes = query.order_by(Quotation.id.desc()).all()

    q_low = (search or "").strip().lower()
    out = []
    for q in quotes:
        item = serialize_quotation(db, q)
        if status_filter and item.status != status_filter:
            continue
        if q_low:
            haystack = f"{item.quotation_number} {item.customer_name} {item.customer_company or ''} {item.salesperson or ''}".lower()
            if q_low not in haystack:
                continue
        out.append(item)
    return out


@router.post("/", response_model=QuotationPhase1Out, status_code=status.HTTP_201_CREATED)
def create_quotation(
    payload: QuotationPhase1Create,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    q_date = payload.quote_date or today_str()
    v_date = payload.valid_until_date or add_days_ymd(q_date, 15)
    if diff_days(v_date, q_date) < 0:
        raise HTTPException(status_code=400, detail="Valid-until date must be on or after quotation date")

    lines = _build_quote_lines(db, payload.lines)
    tots = compute_doc_totals(lines, payload.discount_percent, False)
    if tots["grand_total"] <= 0:
        raise HTTPException(status_code=400, detail="Add at least one line item with a price")

    sp = payload.salesperson if _is_active_sales(db, payload.salesperson) else (current_user.username if is_sales_role(current_user) else (customer.salesperson or current_user.username))
    q_num = generate_doc_number(db, "QT", Quotation, "quotation_number", q_date)
    q = Quotation(
        quotation_number=q_num,
        version=1,
        customer_id=customer.id,
        contact_persons=_contact_snapshot(customer, payload.contact_ids),
        salesperson=sp,
        payment_term_id=standard_term(db).id,
        quote_date=q_date,
        valid_until_date=v_date,
        site_address=payload.site_address or customer.address or "",
        status="Sent" if payload.status == "Sent" and current_user.role == "Owner" else "Draft",
        discount_percent=payload.discount_percent,
        discount_amount=tots["discount_amount"],
        vat_enabled=False,  # no VAT on new documents; old ones keep theirs
        tax_percent=0.0,
        subtotal=tots["subtotal"],
        total_amount=tots["grand_total"],
        notes=payload.notes if payload.notes is not None else DEFAULT_QUOTE_NOTES,
        lines=lines,
    )
    db.add(q)
    db.flush()
    log_activity(db, q_date, f"Quotation {q.quotation_number} created for {customer.company or customer.name}", f"/quotations/{q.id}")
    if q.status == "Sent":
        log_activity(db, q_date, f"Quotation {q.quotation_number} sent to customer", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.get("/{quotation_id}", response_model=QuotationPhase1Out)
def get_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "view_prices")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="You can only view your own quotations")
    return serialize_quotation(db, q)


@router.put("/{quotation_id}", response_model=QuotationPhase1Out)
def update_quotation(
    quotation_id: int,
    payload: QuotationPhase1Update,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="You can only edit your own quotations")

    data = payload.model_dump(exclude_unset=True)
    new_lines_in = data.pop("lines", None)
    if current_user.role != "Owner":
        data.pop("status", None)  # Sales move a quotation through the approval endpoints only
    contact_ids = data.pop("contact_ids", None)
    customer_id = data.get("customer_id") or q.customer_id
    data.pop("customer_id", None)
    saved = doc_contacts(q)
    if customer_id != q.customer_id:
        customer = db.query(Customer).filter(Customer.id == customer_id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Customer not found")
        q.customer, q.contact_persons, saved = customer, None, []
    if contact_ids is not None:
        q.contact_persons = _contact_snapshot(q.customer, contact_ids, saved)

    q.payment_term_id = standard_term(db).id
    for k, v in data.items():
        if k == "salesperson" and not _is_active_sales(db, v):
            continue
        setattr(q, k, v)

    if new_lines_in is not None:
        q.lines.clear()
        db.flush()
        q.lines.extend(_build_quote_lines(db, payload.lines))

    if q.quote_date and q.valid_until_date and diff_days(q.valid_until_date, q.quote_date) < 0:
        raise HTTPException(status_code=400, detail="Valid-until date must be on or after quotation date")

    tots = compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)
    q.subtotal = tots["subtotal"]
    q.discount_amount = tots["discount_amount"]
    q.tax_percent = q.vat_percent if q.vat_enabled else 0.0
    q.total_amount = tots["grand_total"]

    log_activity(db, today_str(), f"Quotation {q.quotation_number} updated", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/send", response_model=QuotationPhase1Out)
def send_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    if current_user.role != "Owner":
        raise HTTPException(status_code=403, detail="Ask the Owner to approve this quotation – approving sends it")
    q.status = "Sent"
    if q.valid_until_date and diff_days(today_str(), q.valid_until_date) > 0:
        q.valid_until_date = add_days_ymd(today_str(), 15)
    log_activity(db, today_str(), f"Quotation {q.quotation_number} marked as Sent", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/request-approval", response_model=QuotationPhase1Out)
def request_owner_approval(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    if q.status != "Draft":
        raise HTTPException(status_code=400, detail="Only a draft can be sent for approval")
    q.status = "Pending Approval"
    log_activity(db, today_str(), f"Quotation {q.quotation_number} sent to the Owner for approval", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/owner-approve", response_model=QuotationPhase1Out)
def owner_approve_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    if current_user.role != "Owner":
        raise HTTPException(status_code=403, detail="Only the Owner can approve a quotation")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if q.status != "Pending Approval":
        raise HTTPException(status_code=400, detail="This quotation is not waiting for approval")
    q.status = "Sent"
    if q.valid_until_date and diff_days(today_str(), q.valid_until_date) > 0:
        q.valid_until_date = add_days_ymd(today_str(), 15)
    log_activity(db, today_str(), f"Quotation {q.quotation_number} approved by the Owner and sent", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/return-to-draft", response_model=QuotationPhase1Out)
def return_quotation_to_draft(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    if current_user.role != "Owner":
        raise HTTPException(status_code=403, detail="Only the Owner can return a quotation to draft")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if q.status != "Pending Approval":
        raise HTTPException(status_code=400, detail="Nothing to return")
    q.status = "Draft"
    log_activity(db, today_str(), f"Quotation {q.quotation_number} returned to draft by the Owner", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/approve", response_model=QuotationPhase1Out)
def approve_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    q.status = "Approved"
    log_activity(db, today_str(), f"Quotation {q.quotation_number} approved by customer", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/reject", response_model=QuotationPhase1Out)
def reject_quotation(
    quotation_id: int,
    payload: QuotationRejectIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    q.status = "Rejected"
    q.rejection_reason = payload.reason.strip()
    log_activity(db, today_str(), f"Quotation {q.quotation_number} rejected ({q.rejection_reason})", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/revise", response_model=QuotationPhase1Out)
def revise_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    q.version = (q.version or 1) + 1
    q.status = "Draft"
    q.quote_date = today_str()
    q.valid_until_date = add_days_ymd(today_str(), 15)
    log_activity(db, today_str(), f"Quotation {q.quotation_number} revised to v{q.version}", f"/quotations/{q.id}")
    db.commit()
    db.refresh(q)
    return serialize_quotation(db, q)


@router.post("/{quotation_id}/convert")
def convert_quotation_to_so(
    quotation_id: int,
    payload: QuotationConvertIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotes")
    q = db.query(Quotation).filter(Quotation.id == quotation_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if not can_access_salesperson(current_user, q.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    if q.status == "Converted" and q.sales_order_id:
        raise HTTPException(status_code=400, detail="Quotation is already converted to a Sales Order")
    if q.status != "Approved":
        raise HTTPException(status_code=400, detail="Only approved quotations can be converted")
    if payload.total_cost is not None and current_user.role != "Owner":
        raise HTTPException(status_code=403, detail="Only the Owner can set the order cost")

    today = today_str()
    q.payment_term_id = standard_term(db).id

    so_num = generate_doc_number(db, "SO", SalesOrder, "order_number", today)
    so = SalesOrder(
        order_number=so_num,
        quotation_id=q.id,
        customer_id=q.customer_id,
        contact_persons=q.contact_persons,
        order_date=today,
        requested_delivery_date=payload.requested_delivery_date or add_days_ymd(today, 14),
        salesperson=q.salesperson,
        payment_term_id=q.payment_term_id,
        site_address=q.site_address,
        discount_percent=q.discount_percent,
        vat_enabled=q.vat_enabled,
        vat_percent=q.vat_percent,
        stage="Confirmed",
        total_cost=None if payload.total_cost is None else r2(payload.total_cost),
        customer_po_number=(payload.customer_po_number or "").strip() or None,
        notes=q.notes,
        lines=[
            SalesOrderLine(
                catalog_item_code=l.catalog_item_code,
                item_name_kh=l.item_name_kh,
                item_name_en=l.item_name_en,
                uom=l.uom,
                width_mm=l.width_mm,
                height_mm=l.height_mm,
                quantity=l.quantity,
                delivered_qty=0,
                unit_price=l.unit_price,
                note=l.note,
                sort_order=l.sort_order,
            )
            for l in q.lines
        ],
    )
    db.add(so)
    db.flush()

    q.status = "Converted"
    q.sales_order_id = so.id
    ensure_due_records(db, so)
    log_activity(db, today, f"{q.quotation_number} converted to Sales Order {so.order_number}", f"/orders/{so.id}")

    db.commit()
    return {
        "sales_order_id": so.id,
        "order_number": so.order_number,
        "deposit_invoices": [],
    }
