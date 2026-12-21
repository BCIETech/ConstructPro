"""Users, Sales Quotas, Target Scoreboard, and Bilingual Catalog Items API."""

from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, CatalogItem, Customer, MonthlyQuota, Quotation, SalesOrder
from app.schemas.sales_phase1 import (
    AppUserOut,
    CatalogItemCreate,
    CatalogItemOut,
    QuotaBatchUpdate,
    TargetHistoryMonth,
    TargetHistoryPerson,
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


def effective_quota(db: Session, user: AppUser, month: str) -> float:
    """Quota for a month: that month's row, else the latest earlier row, else the user's current default."""
    row = db.query(MonthlyQuota).filter(MonthlyQuota.username == user.username, MonthlyQuota.month <= month).order_by(MonthlyQuota.month.desc()).first()
    return r2(row.quota if row else (user.monthly_quota or 0.0))


def _month_or_400(month: Optional[str]) -> str:
    cur = today_str()[:7]
    m = month or cur
    try:
        date.fromisoformat(m + "-01")
    except ValueError:
        raise HTTPException(status_code=400, detail="Month must look like 2026-03")
    if m > cur:
        raise HTTPException(status_code=400, detail="Future months are not available")
    return m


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
    month = _month_or_400(payload.month)
    is_current = month == today_str()[:7]
    for item in payload.quotas:
        u = db.query(AppUser).filter(AppUser.username == item.username).first()
        if not u:
            continue
        row = db.query(MonthlyQuota).filter(MonthlyQuota.username == u.username, MonthlyQuota.month == month).first()
        if row:
            row.quota = r2(item.monthly_quota)
        else:
            db.add(MonthlyQuota(username=u.username, month=month, quota=r2(item.monthly_quota)))
        if is_current:
            u.monthly_quota = r2(item.monthly_quota)  # keeps the default for months with no saved row
    db.commit()
    return db.query(AppUser).filter(AppUser.is_active == True).order_by(AppUser.id.asc()).all()


def build_target_summary(db: Session, current_user: AppUser, month: Optional[str] = None) -> TargetQuotaSummaryOut:
    today = today_str()
    month_prefix = _month_or_400(month)
    is_current = month_prefix == today[:7]
    d = date.fromisoformat(today) if is_current else date.fromisoformat(month_prefix + "-01")
    month_label = d.strftime("%B %Y")
    pace = min(1.0, d.day / 30.0) if is_current else 1.0  # a finished month is fully "due"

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
                compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["net_total"]
                for o in all_orders
                if o.salesperson == u.username and (o.order_date or "").startswith(month_prefix)
            )
        )
        open_quotes = [
            q for q in all_quotes
            if is_current and q.salesperson == u.username and quotation_effective_status(q, today) in ("Draft", "Pending Approval", "Sent", "Approved")
        ]  # past months have no forecast
        open_q_val = r2(
            sum(compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)["net_total"] for q in open_quotes)
        )
        weighted = 0.0
        for q in open_quotes:
            st = quotation_effective_status(q, today)
            net = compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)["net_total"]
            weight = 0.9 if st == "Approved" else 0.5 if st == "Sent" else 0.2
            weighted += net * weight
        forecast = r2(achieved + weighted)
        quota = effective_quota(db, u, month_prefix)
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
    month: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    return build_target_summary(db, current_user, month)


@users_router.get("/target-history", response_model=List[TargetHistoryMonth])
def get_target_history(
    year: Optional[int] = None,
    month: Optional[int] = Query(default=None, ge=1, le=12),
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Quota vs achieved per month. No filter: last 12 months. year: that year's months.
    month: that month in every year. year + month: that single month. Sales sees only themselves."""
    cur = today_str()[:7]
    cy, cm = int(cur[:4]), int(cur[5:7])
    orders = db.query(SalesOrder).filter(SalesOrder.stage != "Cancelled").all()

    if year is not None and month is not None:
        keys = [f"{year:04d}-{month:02d}"]
    elif year is not None:
        keys = [f"{year:04d}-{m:02d}" for m in range(12, 0, -1)]
    elif month is not None:
        first = min([int(o.order_date[:4]) for o in orders if o.order_date] + [cy])
        keys = [f"{y:04d}-{month:02d}" for y in range(cy, max(first, cy - 9) - 1, -1)]
    else:
        keys, y, m = [], cy, cm
        for _ in range(12):
            keys.append(f"{y:04d}-{m:02d}")
            m -= 1
            if m == 0:
                y, m = y - 1, 12
    keys = [k for k in keys if k <= cur]  # no future months

    users_q = db.query(AppUser).filter(AppUser.role == "Sales", AppUser.is_active == True)
    if is_sales_role(current_user):
        users_q = users_q.filter(AppUser.username == current_user.username)
    users = users_q.order_by(AppUser.id.asc()).all()
    net = {o.id: compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["net_total"] for o in orders}

    out: List[TargetHistoryMonth] = []
    for key in keys:
        people = [
            TargetHistoryPerson(
                username=u.username, full_name=u.full_name, quota=effective_quota(db, u, key),
                achieved=r2(sum(net[o.id] for o in orders if o.salesperson == u.username and (o.order_date or "").startswith(key))),
            )
            for u in users
        ]
        tt, ta = r2(sum(p.quota for p in people)), r2(sum(p.achieved for p in people))
        out.append(TargetHistoryMonth(
            month=key, month_label=date(int(key[:4]), int(key[5:]), 1).strftime("%B %Y"), is_current=key == cur,
            team_target=tt, achieved=ta, pct=int(round(ta / tt * 100)) if tt > 0 else 0, people=people,
        ))
    return out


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
