"""Phase 1 Customers API with salesperson scoping."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, Customer, CustomerActivity, CustomerContact, Invoice, Quotation
from app.schemas.sales_phase1 import (
    ContactIn,
    ContactOut,
    CustomerPhase1Create,
    CustomerPhase1Out,
    CustomerActivityIn,
    CustomerPhase1Update,
    CustomerStatsOut,
)
from app.services.sales_workflow_service import (
    can_access_salesperson,
    compute_customer_stats,
    compute_doc_totals,
    diff_days,
    get_current_user,
    invoice_balance,
    invoice_status,
    is_sales_role,
    live_invoices,
    log_activity,
    main_contact,
    quotation_effective_status,
    require_permission,
    so_effective_status,
    sync_customer_from_main,
    sync_main_contact,
    today_str,
)

router = APIRouter()


def _digits(phone: Optional[str]) -> str:
    return "".join(ch for ch in (phone or "") if ch.isdigit())


def serialize_customer(c: Customer) -> CustomerPhase1Out:
    stats = compute_customer_stats(c)
    return CustomerPhase1Out(
        id=c.id,
        name=c.name,
        company=c.company,
        phone=c.phone,
        email=c.email,
        address=c.address,
        province=c.province or "Phnom Penh",
        customer_type=c.customer_type or "Retail",
        lead_source=c.lead_source or "Facebook",
        credit_limit=float(c.credit_limit or 0.0),
        salesperson=c.salesperson,
        notes=c.notes,
        stats=CustomerStatsOut(**stats),
        contacts=sorted((ContactOut.model_validate(x) for x in c.contacts), key=lambda x: not x.is_main),
    )


@router.get("/", response_model=List[CustomerPhase1Out])
def list_customers(
    salesperson: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    query = db.query(Customer)
    if is_sales_role(current_user):
        query = query.filter(Customer.salesperson == current_user.username)
    elif salesperson:
        query = query.filter(Customer.salesperson == salesperson)

    customers = query.order_by(Customer.id.desc()).all()
    result = []
    q_low = (search or "").strip().lower()
    for c in customers:
        item = serialize_customer(c)
        if q_low:
            haystack = f"{c.name} {c.company or ''} {c.phone or ''} {c.province or ''}".lower()
            if q_low not in haystack:
                continue
        result.append(item)
    return result


@router.post("/", response_model=CustomerPhase1Out, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerPhase1Create,
    allow_duplicate: bool = False,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_customers")
    if not payload.company.strip():
        raise HTTPException(status_code=400, detail="Company is required")
    _require_new_company(db, payload.company)
    new_digits = _digits(payload.phone)
    if not allow_duplicate and len(new_digits) >= 6:
        for ex in db.query(Customer).all():
            if _digits(ex.phone) == new_digits:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "code": "duplicate_phone",
                        "message": f"{ex.company or ex.name} already uses this phone number",
                        "existing": {"id": ex.id, "name": ex.name, "company": ex.company, "salesperson": ex.salesperson},
                    },
                )
    sp = payload.salesperson
    if sp and not db.query(AppUser).filter(AppUser.username == sp, AppUser.role == "Sales", AppUser.is_active == True).first():
        raise HTTPException(status_code=400, detail="Salesperson must be an active Sales user")
    if not sp and is_sales_role(current_user):
        sp = current_user.username
    if not sp:
        first_sales = db.query(AppUser).filter(AppUser.role == "Sales", AppUser.is_active == True).first()
        sp = first_sales.username if first_sales else current_user.username

    c = Customer(
        name=payload.name.strip(),
        company=payload.company.strip(),
        phone=payload.phone.strip(),
        email=(payload.email or "").strip() or None,
        address=(payload.address or "").strip() or None,
        province=(payload.province or "Phnom Penh").strip(),
        customer_type=payload.customer_type or "Retail",
        lead_source=payload.lead_source or "Facebook",
        credit_limit=max(0.0, float(payload.credit_limit or 0.0)),
        salesperson=sp,
        notes=payload.notes,
    )
    c.contacts = [_new_contact(x) for x in payload.contacts]
    c.contacts.insert(0, CustomerContact(
        name=c.name, position=(payload.contact_position or "").strip() or None, phone=c.phone, email=c.email, is_main=True))
    db.add(c)
    db.flush()
    log_activity(db, today_str(), f"Customer {c.name} created", f"/customers/{c.id}")
    db.commit()
    db.refresh(c)
    return serialize_customer(c)


def _require_new_company(db: Session, company: str, own_id: int = 0) -> None:
    """One record per company; more people go into its contacts."""
    wanted = company.strip().casefold()
    for other_id, name in db.query(Customer.id, Customer.company).all():
        if other_id != own_id and (name or "").strip().casefold() == wanted:
            raise HTTPException(status_code=400, detail=f"{name.strip()} is already a customer. Open it and add the person as a contact.")


def _contact_fields(payload: ContactIn) -> dict:
    return {"name": payload.name, **{k: (getattr(payload, k) or "").strip() or None for k in ("position", "phone", "email")}}


def _new_contact(payload: ContactIn) -> CustomerContact:
    return CustomerContact(**_contact_fields(payload), is_main=False)


def _editable_customer(db: Session, customer_id: int, user: AppUser) -> Customer:
    require_permission(user, "manage_customers")
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only edit your own customers")
    if not main_contact(c):
        sync_main_contact(c)
    return c


def _contact_of(c: Customer, contact_id: int) -> CustomerContact:
    contact = next((x for x in c.contacts if x.id == contact_id), None)
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    return contact


def _make_main(c: Customer, contact: CustomerContact) -> None:
    for x in c.contacts:
        x.is_main = x is contact


@router.post("/{customer_id}/contacts", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def add_contact(
    customer_id: int,
    payload: ContactIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    c = _editable_customer(db, customer_id, current_user)
    previous = main_contact(c)
    contact = _new_contact(payload)
    c.contacts.append(contact)
    if payload.is_main:
        _make_main(c, contact)
        sync_customer_from_main(c, contact, previous.name, same_person=False)
    db.commit()
    return contact


@router.put("/{customer_id}/contacts/{contact_id}", response_model=ContactOut)
def update_contact(
    customer_id: int,
    contact_id: int,
    payload: ContactIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    c = _editable_customer(db, customer_id, current_user)
    contact = _contact_of(c, contact_id)
    previous, was_main = main_contact(c), contact.is_main
    previous_name = previous.name
    for k, v in _contact_fields(payload).items():
        setattr(contact, k, v)
    # "is_main: false" on the main contact is ignored: pick another main instead, so there is always exactly one
    if payload.is_main or was_main:
        _make_main(c, contact)
        sync_customer_from_main(c, contact, previous_name, same_person=was_main)
    db.commit()
    return contact


@router.delete("/{customer_id}/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contact(
    customer_id: int,
    contact_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    c = _editable_customer(db, customer_id, current_user)
    contact = _contact_of(c, contact_id)
    if contact.is_main:
        raise HTTPException(status_code=400, detail="Make another contact the main one first")
    c.contacts.remove(contact)  # documents keep their own snapshot
    db.commit()


@router.get("/follow-ups")
def list_follow_ups(
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Work list for the salesperson: due follow-ups, quotes waiting for an answer, quotes about to expire."""
    require_permission(current_user, "manage_followups")
    today = today_str()
    mine = is_sales_role(current_user)

    acts = (
        db.query(CustomerActivity)
        .filter(CustomerActivity.done == False, CustomerActivity.follow_up_date.isnot(None))  # noqa: E712
        .order_by(CustomerActivity.follow_up_date.asc())
        .all()
    )
    followups = []
    for a in acts:
        c = a.customer
        if not c or (mine and c.salesperson != current_user.username):
            continue
        if diff_days(a.follow_up_date, today) > 7:  # only this week and overdue
            continue
        followups.append({
            "id": a.id, "customer_id": c.id, "customer_name": c.company or c.name, "kind": a.kind,
            "note": a.note, "follow_up_date": a.follow_up_date,
            "days_overdue": max(0, diff_days(today, a.follow_up_date)),
        })

    waiting, expiring = [], []
    for q in db.query(Quotation).filter(Quotation.status.in_(["Draft", "Pending Approval", "Sent"])).all():
        if mine and q.salesperson != current_user.username:
            continue
        c = q.customer
        item = {
            "id": q.id, "quotation_number": q.quotation_number, "customer_id": q.customer_id,
            "customer_name": (c.company or c.name) if c else "–", "status": q.status,
            "quote_date": q.quote_date, "valid_until_date": q.valid_until_date,
            "total": compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)["grand_total"],
            "days_to_expiry": diff_days(q.valid_until_date, today) if q.valid_until_date else None,
        }
        if item["days_to_expiry"] is not None and item["days_to_expiry"] <= 3:
            expiring.append(item)
        elif q.status == "Sent" and q.quote_date and diff_days(today, q.quote_date) >= 3:
            item["days_waiting"] = diff_days(today, q.quote_date)
            waiting.append(item)
    expiring.sort(key=lambda x: x["days_to_expiry"])
    waiting.sort(key=lambda x: -x["days_waiting"])
    return {"followups": followups, "quotes_waiting": waiting, "quotes_expiring": expiring}


@router.post("/follow-ups/{activity_id}/done")
def complete_follow_up(
    activity_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_followups")
    a = db.query(CustomerActivity).filter(CustomerActivity.id == activity_id).first()
    if not a or not a.customer:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    if not can_access_salesperson(current_user, a.customer.salesperson):
        raise HTTPException(status_code=403, detail="Not allowed")
    a.done = True
    db.commit()
    return {"status": "done"}


@router.get("/{customer_id}/activities")
def list_customer_activities(
    customer_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(current_user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only view your own customers")
    acts = db.query(CustomerActivity).filter(CustomerActivity.customer_id == customer_id).order_by(CustomerActivity.id.desc()).all()
    return [
        {"id": a.id, "kind": a.kind, "note": a.note, "follow_up_date": a.follow_up_date, "done": bool(a.done),
         "created_by": a.created_by, "created_at": a.created_at.isoformat() if a.created_at else None}
        for a in acts
    ]


@router.post("/{customer_id}/activities", status_code=status.HTTP_201_CREATED)
def add_customer_activity(
    customer_id: int,
    payload: CustomerActivityIn,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_followups")
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(current_user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only add notes to your own customers")
    if payload.follow_up_date and diff_days(payload.follow_up_date, today_str()) < 0:
        raise HTTPException(status_code=400, detail="Follow-up date cannot be in the past")
    a = CustomerActivity(
        customer_id=c.id,
        kind=payload.kind if payload.kind in ("Call", "Visit", "Telegram", "Note") else "Note",
        note=payload.note.strip(),
        follow_up_date=payload.follow_up_date or None,
        created_by=current_user.username,
    )
    db.add(a)
    db.commit()
    return {"id": a.id}


@router.get("/{customer_id}/statement")
def customer_statement(
    customer_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """What the customer still has to pay, plus recent payments."""
    require_permission(current_user, "view_prices")
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(current_user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only view your own customers")
    today = today_str()
    open_invs = []
    for i in sorted(live_invoices(c.invoices), key=lambda x: x.id):
        bal = invoice_balance(i)
        if bal <= 0.005:
            continue
        so = i.sales_order
        open_invs.append({
            "id": i.id, "invoice_number": i.invoice_number, "order_number": so.order_number if so else "–",
            "customer_po_number": so.customer_po_number if so else None, "milestone_label": i.milestone_label,
            "issue_date": i.issue_date, "amount": i.amount, "balance": bal,
            "status": invoice_status(i),
        })
    pays = sorted(c.payments, key=lambda p: (p.payment_date, p.id), reverse=True)[:15]
    return {
        "as_of": today,
        "customer": {"id": c.id, "name": c.name, "company": c.company, "phone": c.phone, "address": c.address, "credit_limit": float(c.credit_limit or 0.0)},
        "total_outstanding": round(sum(i["balance"] for i in open_invs), 2),
        "open_invoices": open_invs,
        "recent_payments": [
            {"receipt_number": p.receipt_number, "payment_date": p.payment_date, "amount": p.amount, "method": p.method,
             "invoice_number": p.invoice.invoice_number if p.invoice else "–"}
            for p in pays
        ],
    }


@router.get("/{customer_id}")
def get_customer_detail(
    customer_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(current_user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only view your own customers")

    base = serialize_customer(c).model_dump()

    base["invoices"] = [
        {
            "id": i.id,
            "invoice_number": i.invoice_number,
            "sales_order_number": i.sales_order.order_number if i.sales_order else "–",
            "issue_date": i.issue_date,
            "milestone_label": i.milestone_label,
            "amount": i.amount,
            "balance": invoice_balance(i),
            "status": invoice_status(i),
        }
        for i in sorted(c.invoices, key=lambda x: x.issue_date, reverse=True)
    ]
    base["quotations"] = [
        {
            "id": q.id,
            "quotation_number": q.quotation_number,
            "version": q.version or 1,
            "quote_date": q.quote_date or q.created_at.date().isoformat(),
            "total": compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)["grand_total"],
            "status": quotation_effective_status(q),
        }
        for q in sorted(c.quotations, key=lambda x: x.id, reverse=True)
    ]
    base["sales_orders"] = [
        {
            "id": o.id,
            "order_number": o.order_number,
            "order_date": o.order_date,
            "total": compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["grand_total"],
            "status": so_effective_status(o),
        }
        for o in sorted(c.sales_orders, key=lambda x: x.id, reverse=True)
    ]
    return base


@router.put("/{customer_id}", response_model=CustomerPhase1Out)
def update_customer(
    customer_id: int,
    payload: CustomerPhase1Update,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_customers")
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(current_user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only edit your own customers")

    data = payload.model_dump(exclude_unset=True)
    if is_sales_role(current_user) and "salesperson" in data:
        del data["salesperson"]
    if "company" in data and not (data["company"] or "").strip():
        raise HTTPException(status_code=400, detail="Company is required")
    if "company" in data and data["company"].strip().casefold() != (c.company or "").strip().casefold():
        _require_new_company(db, data["company"], c.id)
    old_name = c.name
    for k, v in data.items():
        setattr(c, k, v)
    sync_main_contact(c, data, old_name)
    db.commit()
    db.refresh(c)
    return serialize_customer(c)
