"""Users, Sales Quotas, Target Scoreboard, and Bilingual Catalog Items API."""

from datetime import date
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, CatalogItem, Customer, Quotation, SalesOrder
from app.schemas.sales_phase1 import (
    AppUserOut,
    CatalogItemCreate,
    CatalogItemOut,
    QuotaBatchUpdate,
    SalespersonScoreOut,
    TargetQuotaSummaryOut,
)
from app.services.sales_workflow_service import (
    compute_doc_totals,
    get_current_user,
    is_sales_role,
    quotation_effective_status,
    r2,
    require_permission,
    today_str,
)

users_router = APIRouter()
catalog_router = APIRouter()


@users_router.get("/", response_model=List[AppUserOut])
def list_users(db: Session = Depends(get_db)):
    return db.query(AppUser).filter(AppUser.is_active == True).order_by(AppUser.id.asc()).all()


@users_router.put("/quotas", response_model=List[AppUserOut])
def update_quotas(
    payload: QuotaBatchUpdate,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_quotas")
    for item in payload.quotas:
        u = db.query(AppUser).filter(AppUser.username == item.username).first()
        if u:
            u.monthly_quota = r2(item.monthly_quota)
    db.commit()
    return db.query(AppUser).filter(AppUser.is_active == True).order_by(AppUser.id.asc()).all()


def build_target_summary(db: Session, current_user: AppUser) -> TargetQuotaSummaryOut:
    today = today_str()
    month_prefix = today[:7]
    d = date.fromisoformat(today)
    month_label = d.strftime("%B %Y")
    pace = min(1.0, d.day / 30.0)

    sales_users_q = db.query(AppUser).filter(AppUser.role == "Sales", AppUser.is_active == True)
    if is_sales_role(current_user):
        sales_users_q = sales_users_q.filter(AppUser.username == current_user.username)
    sales_users = sales_users_q.order_by(AppUser.id.asc()).all()

    all_orders = db.query(SalesOrder).filter(SalesOrder.stage != "Cancelled").all()
    all_quotes = db.query(Quotation).all()
    all_customers = db.query(Customer).all()

    scoreboard: List[SalespersonScoreOut] = []
    for u in sales_users:
        achieved = r2(
            sum(
                compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled)["net_total"]
                for o in all_orders
                if o.salesperson == u.username and (o.order_date or "").startswith(month_prefix)
            )
        )
        open_quotes = [
            q for q in all_quotes
            if q.salesperson == u.username and quotation_effective_status(q, today) in ("Draft", "Sent", "Approved")
        ]
        open_q_val = r2(
            sum(compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled)["net_total"] for q in open_quotes)
        )
        weighted = 0.0
        for q in open_quotes:
            st = quotation_effective_status(q, today)
            net = compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled)["net_total"]
            weight = 0.9 if st == "Approved" else 0.5 if st == "Sent" else 0.2
            weighted += net * weight
        forecast = r2(achieved + weighted)
        quota = r2(u.monthly_quota or 0.0)
        pct = int(round((achieved / quota) * 100)) if quota > 0 else 0
        if quota <= 0 or achieved >= quota * pace * 0.95:
            st_label = "On track"
        elif forecast >= quota * 0.9:
            st_label = "Needs to close"
        else:
            st_label = "Behind"

        cust_cnt = sum(1 for c in all_customers if c.salesperson == u.username)
        scoreboard.append(
            SalespersonScoreOut(
                username=u.username,
                full_name=u.full_name,
                quota=quota,
                achieved=achieved,
                pct_of_quota=pct,
                customer_count=cust_cnt,
                open_quote_count=len(open_quotes),
                open_quote_value=open_q_val,
                forecast=forecast,
                status=st_label,
            )
        )

    team_target = r2(sum(s.quota for s in scoreboard))
    team_achieved = r2(sum(s.achieved for s in scoreboard))
    team_forecast = r2(sum(s.forecast for s in scoreboard))
    return TargetQuotaSummaryOut(
        month_label=month_label,
        pace_pct=int(round(pace * 100)),
        team_target=team_target,
        achieved=team_achieved,
        forecast=team_forecast,
        gap=r2(max(0.0, team_target - team_achieved)),
        scoreboard=scoreboard,
    )


@users_router.get("/target-summary", response_model=TargetQuotaSummaryOut)
def get_target_summary(
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    return build_target_summary(db, current_user)


@catalog_router.get("/", response_model=List[CatalogItemOut])
def list_catalog_items(db: Session = Depends(get_db)):
    return db.query(CatalogItem).filter(CatalogItem.is_active == True).order_by(CatalogItem.id.asc()).all()


@catalog_router.post("/", response_model=CatalogItemOut, status_code=status.HTTP_201_CREATED)
def create_catalog_item(
    payload: CatalogItemCreate,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    require_permission(current_user, "manage_settings")
    if db.query(CatalogItem).filter(CatalogItem.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Catalog item code already exists")
    item = CatalogItem(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return item
