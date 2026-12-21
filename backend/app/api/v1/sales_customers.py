"""Phase 1 Customers API with automatic payment rating and salesperson scoping."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, Customer, CustomerActivity, Invoice, PaymentTerm, Quotation
from app.schemas.sales_phase1 import (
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
    quotation_effective_status,
    require_permission,
    so_effective_status,
    today_str,
)

router = APIRouter()


def _digits(phone: Optional[str]) -> str:
    return "".join(ch for ch in (phone or "") if ch.isdigit())


def serialize_customer(c: Customer, term_map: dict) -> CustomerPhase1Out:
    stats = compute_customer_stats(c)
    term_name = term_map.get(c.default_payment_term_id) if c.default_payment_term_id else None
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
        default_payment_term_id=c.default_payment_term_id,
        default_payment_term_name=term_name,
        credit_limit=float(c.credit_limit or 0.0),
        salesperson=c.salesperson,
        notes=c.notes,
        stats=CustomerStatsOut(**stats),
    )


@router.get("/", response_model=List[CustomerPhase1Out])
def list_customers(
    salesperson: Optional[str] = None,
    rating: Optional[str] = None,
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
    term_map = {t.id: t.name_en for t in db.query(PaymentTerm).all()}
    result = []
    q_low = (search or "").strip().lower()
    for c in customers:
        item = serialize_customer(c, term_map)
        if rating and item.stats.rating != rating:
            continue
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
    default_term = None
    if payload.default_payment_term_id:
        default_term = db.query(PaymentTerm).filter(PaymentTerm.id == payload.default_payment_term_id).first()
    if not default_term:
        default_term = db.query(PaymentTerm).filter(PaymentTerm.is_default == True).first() or db.query(PaymentTerm).first()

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
        company=(payload.company or "").strip() or None,
        phone=payload.phone.strip(),
        email=(payload.email or "").strip() or None,
        address=(payload.address or "").strip() or None,
        province=(payload.province or "Phnom Penh").strip(),
        customer_type=payload.customer_type or "Retail",
        lead_source=payload.lead_source or "Facebook",
        default_payment_term_id=default_term.id if default_term else None,
        credit_limit=max(0.0, float(payload.credit_limit or 0.0)),
        salesperson=sp,
        notes=payload.notes,
    )
    db.add(c)
    db.flush()
    log_activity(db, today_str(), f"Customer {c.name} created", f"/customers/{c.id}")
    db.commit()
    db.refresh(c)
    term_map = {t.id: t.name_en for t in db.query(PaymentTerm).all()}
    return serialize_customer(c, term_map)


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
    """What the customer owes: open invoices with aging buckets, plus recent payments."""
    require_permission(current_user, "view_prices")
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    if not can_access_salesperson(current_user, c.salesperson):
        raise HTTPException(status_code=403, detail="You can only view your own customers")
    today = today_str()
    buckets = {"current": 0.0, "d1_30": 0.0, "d31_60": 0.0, "d61_plus": 0.0}
    open_invs = []
    for i in sorted(live_invoices(c.invoices), key=lambda x: x.due_date):
        bal = invoice_balance(i)
        if bal <= 0.005:
            continue
        late = diff_days(today, i.due_date)
        key = "current" if late <= 0 else "d1_30" if late <= 30 else "d31_60" if late <= 60 else "d61_plus"
        buckets[key] = round(buckets[key] + bal, 2)
        so = i.sales_order
        open_invs.append({
            "id": i.id, "invoice_number": i.invoice_number, "order_number": so.order_number if so else "–",
            "customer_po_number": so.customer_po_number if so else None, "milestone_label": i.milestone_label,
            "issue_date": i.issue_date, "due_date": i.due_date, "amount": i.amount, "balance": bal,
            "days_overdue": max(0, late), "status": invoice_status(i, today),
        })
    pays = sorted(c.payments, key=lambda p: (p.payment_date, p.id), reverse=True)[:15]
    stats = compute_customer_stats(c)
    return {
        "as_of": today,
        "customer": {"id": c.id, "name": c.name, "company": c.company, "phone": c.phone, "address": c.address, "credit_limit": float(c.credit_limit or 0.0)},
        "rating": stats["rating"],
        "total_outstanding": round(sum(buckets.values()), 2),
        "buckets": buckets,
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

    term_map = {t.id: t.name_en for t in db.query(PaymentTerm).all()}
    base = serialize_customer(c, term_map).model_dump()

    base["invoices"] = [
        {
            "id": i.id,
            "invoice_number": i.invoice_number,
            "issue_date": i.issue_date,
            "milestone_label": i.milestone_label,
            "due_date": i.due_date,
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
    for k, v in data.items():
        setattr(c, k, v)
    db.commit()
    db.refresh(c)
    term_map = {t.id: t.name_en for t in db.query(PaymentTerm).all()}
    return serialize_customer(c, term_map)
