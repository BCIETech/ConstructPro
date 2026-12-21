import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.entities import AppUser, CompanyProfile, Customer, PaymentTerm
from app.schemas.schemas import (
    CompanyProfileSchema, CompanyProfileOut,
    PaymentTermCreate, PaymentTermUpdate, PaymentTermOut, PaymentTermMilestone
)
from app.services.sales_workflow_service import get_current_user, require_permission

router = APIRouter()

DEFAULT_PAYMENT_TERMS = [
    {
        "name_en": "Standard 30% / 50% / 20%",
        "name_kh": "កក់ ៣០% មុនផលិត / ៥០% ពេលផលិត / ២០% ពេលដឹកជញ្ជូន",
        "customer_count": 0,
        "is_default": True,
        "milestones": [
            {"milestone": "Deposit 30% – before production", "trigger": "Order confirmed", "percent": 30.0, "due": "+3 days"},
            {"milestone": "50% – production started", "trigger": "Production started", "percent": 50.0, "due": "+7 days"},
            {"milestone": "Final 20% – on delivery", "trigger": "Delivery", "percent": 20.0, "due": "+3 days"}
        ]
    },
    {
        "name_en": "Contractor 30% / 50% / 20% (final Net 30)",
        "name_kh": "អ្នកម៉ៅការ ៣០% / ៥០% / ២០%",
        "customer_count": 0,
        "is_default": False,
        "milestones": [
            {"milestone": "Deposit 30% – before production", "trigger": "Order confirmed", "percent": 30.0, "due": "+7 days"},
            {"milestone": "50% – production started", "trigger": "Production started", "percent": 50.0, "due": "+15 days"},
            {"milestone": "Final 20% – Net 30 after delivery", "trigger": "Delivery", "percent": 20.0, "due": "+30 days"}
        ]
    },
    {
        "name_en": "100% before production",
        "name_kh": "បង់ ១០០% មុនផលិត",
        "customer_count": 0,
        "is_default": False,
        "milestones": [
            {"milestone": "Full payment before production", "trigger": "Order confirmed", "percent": 100.0, "due": "+3 days"}
        ]
    }
]

DEFAULT_RATING_RULES = json.dumps([
    {"rating": "A", "label": "Excellent", "description": "Always pays on time"},
    {"rating": "B", "label": "Good", "description": "Slightly late (1–15 days)"},
    {"rating": "C", "label": "Watch", "description": "Late 16–30 days"},
    {"rating": "D", "label": "High risk", "description": "More than 30 days late"},
    {"rating": "New", "label": "New customer", "description": "No payment history yet"}
])

def _format_payment_term(t: PaymentTerm, actual_customer_count: int = None) -> dict:
    try:
        miles = json.loads(t.milestones) if t.milestones else []
    except Exception:
        miles = []
    return {
        "id": t.id,
        "name_en": t.name_en,
        "name_kh": t.name_kh,
        "customer_count": actual_customer_count if actual_customer_count is not None else (t.customer_count or 0),
        "is_default": bool(t.is_default),
        "milestones": miles,
        "created_at": t.created_at
    }

# --- Company Profile Endpoints ---

@router.get("/company-profile", response_model=CompanyProfileOut)
def get_company_profile(db: Session = Depends(get_db)):
    profile = db.query(CompanyProfile).first()
    if not profile:
        profile = CompanyProfile(
            company_name_kh="ដេប៉ូ វឌ្ឍនា កញ្ចក់ និងអាលុយមីញ៉ូម",
            company_name_en="WATTANA GLASS & ALUMINIUM",
            address="#31-33, National Road 1, Chbar Ampov, Phnom Penh",
            phone="0XX XXX XXX",
            telegram="@wattana",
            vat_tin="K00X-XXXXXXXXX",
            bank_name="ABA Bank",
            account_name="WATTANA GLASS & ALUMINIUM",
            account_number="000 000 000",
            doc_numbering_quotation="QT-YYMM-###",
            doc_numbering_sales_order="SO-YYMM-###",
            doc_numbering_delivery_note="DN-YYMM-###",
            doc_numbering_invoice="INV-YYMM-###",
            doc_numbering_receipt="RC-YYMM-###",
            payment_rating_rules=DEFAULT_RATING_RULES
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile

@router.put("/company-profile", response_model=CompanyProfileOut)
def update_company_profile(
    payload: CompanyProfileSchema,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_settings")
    profile = db.query(CompanyProfile).first()
    if not profile:
        profile = CompanyProfile(**payload.model_dump())
        db.add(profile)
    else:
        for k, v in payload.model_dump(exclude_unset=True).items():
            setattr(profile, k, v)
    db.commit()
    db.refresh(profile)
    return profile


# --- Payment Terms Endpoints ---

@router.get("/payment-terms", response_model=List[PaymentTermOut])
def get_payment_terms(db: Session = Depends(get_db)):
    terms = db.query(PaymentTerm).order_by(PaymentTerm.id.asc()).all()
    if not terms:
        for d in DEFAULT_PAYMENT_TERMS:
            pt = PaymentTerm(
                name_en=d["name_en"],
                name_kh=d["name_kh"],
                customer_count=d["customer_count"],
                is_default=d["is_default"],
                milestones=json.dumps(d["milestones"])
            )
            db.add(pt)
        db.commit()
        terms = db.query(PaymentTerm).order_by(PaymentTerm.id.asc()).all()

    counts = {}
    for (tid,) in db.query(Customer.default_payment_term_id).all():
        if tid is not None:
            counts[tid] = counts.get(tid, 0) + 1
    return [_format_payment_term(t, counts.get(t.id, 0)) for t in terms]

@router.post("/payment-terms", response_model=PaymentTermOut, status_code=status.HTTP_201_CREATED)
def create_payment_term(
    payload: PaymentTermCreate,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_settings")
    miles_json = json.dumps([m.model_dump() for m in payload.milestones])
    pt = PaymentTerm(
        name_en=payload.name_en,
        name_kh=payload.name_kh,
        customer_count=payload.customer_count,
        is_default=payload.is_default,
        milestones=miles_json
    )
    db.add(pt)
    db.commit()
    db.refresh(pt)
    return _format_payment_term(pt)

@router.put("/payment-terms/{term_id}", response_model=PaymentTermOut)
def update_payment_term(
    term_id: int,
    payload: PaymentTermUpdate,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_settings")
    pt = db.query(PaymentTerm).filter(PaymentTerm.id == term_id).first()
    if not pt:
        raise HTTPException(status_code=404, detail="Payment term not found")

    if payload.name_en is not None:
        pt.name_en = payload.name_en
    if payload.name_kh is not None:
        pt.name_kh = payload.name_kh
    if payload.customer_count is not None:
        pt.customer_count = payload.customer_count
    if payload.is_default is not None:
        pt.is_default = payload.is_default
    if payload.milestones is not None:
        pt.milestones = json.dumps([m.model_dump() for m in payload.milestones])

    db.commit()
    db.refresh(pt)
    return _format_payment_term(pt)

@router.delete("/payment-terms/{term_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment_term(
    term_id: int,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_settings")
    pt = db.query(PaymentTerm).filter(PaymentTerm.id == term_id).first()
    if not pt:
        raise HTTPException(status_code=404, detail="Payment term not found")
    db.delete(pt)
    db.commit()
    return None

