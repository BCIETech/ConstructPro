import json
from typing import List, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.entities import AppUser, CompanyProfile, PaymentTerm, SalesOrder
from app.schemas.schemas import (
    CompanyProfileSchema, CompanyProfileOut
)
from app.services.sales_workflow_service import get_current_user, require_permission, standard_term

router = APIRouter()


# --- Payment Policy (one editable rule) ---

class PolicyStage(BaseModel):
    milestone: str = Field(..., min_length=1, max_length=100)
    trigger: Literal["Order confirmed", "Production started", "Before delivery", "Delivery"]
    percent: float = Field(..., gt=0, le=100)


class PaymentPolicy(BaseModel):
    name_en: str = Field(..., min_length=1, max_length=255)
    name_kh: str = Field("", max_length=255)
    milestones: List[PolicyStage] = Field(..., min_length=1)


def _policy(term: PaymentTerm) -> dict:
    return {"name_en": term.name_en, "name_kh": term.name_kh or "", "milestones": json.loads(term.milestones)}


@router.get("/payment-policy", response_model=PaymentPolicy)
def get_payment_policy(db: Session = Depends(get_db)):
    term = standard_term(db)
    db.commit()
    return _policy(term)


@router.put("/payment-policy", response_model=PaymentPolicy)
def update_payment_policy(
    payload: PaymentPolicy,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_settings")
    if abs(sum(m.percent for m in payload.milestones) - 100) > 0.001:
        raise HTTPException(status_code=400, detail="The percentages must add up to 100%")
    term = standard_term(db)
    # orders read their stages from the term row, so a used one is left as it is and a new version takes over
    if db.query(SalesOrder.id).filter(SalesOrder.payment_term_id == term.id).first():
        term.is_default = False
        term = PaymentTerm(is_default=True)
        db.add(term)
    term.name_en, term.name_kh = payload.name_en.strip(), payload.name_kh.strip()
    term.milestones = json.dumps([m.model_dump() for m in payload.milestones])
    db.commit()
    return _policy(term)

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
            doc_numbering_receipt="RC-YYMM-###"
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
