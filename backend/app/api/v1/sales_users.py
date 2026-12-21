"""Users, Sales Quotas, Target Scoreboard, and Bilingual Catalog Items API."""

from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, CatalogItem, Customer, MonthlyQuota, MonthlyTeamTarget, Quotation, SalesOrder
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


def custom_team_target(db: Session, month: str) -> Optional[float]:
    row = db.query(MonthlyTeamTarget).filter(MonthlyTeamTarget.month == month).first()
    return r2(row.target) if row and row.target > 0 else None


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
    tt = db.query(MonthlyTeamTarget).filter(MonthlyTeamTarget.month == month).first()
    if payload.team_target is not None:  # omitted = leave as is; 0 = clear (use the sum of the quotas)
        if payload.team_target > 0:
            if tt:
                tt.target = r2(payload.team_target)
            else:
                db.add(MonthlyTeamTarget(month=month, target=r2(payload.team_target)))
        elif tt:
            db.delete(tt)
    db.commit()
    return db.query(AppUser).filter(AppUser.is_active == True).order_by(AppUser.id.asc()).all()


def _months_between(first: str, last: str) -> List[str]:
    y, m, out = int(first[:4]), int(first[5:]), []
    while f"{y:04d}-{m:02d}" <= last:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _range_or_400(db: Session, first: Optional[str], last: Optional[str]) -> List[str]:
    """Whole months from `first` to `last` (default: just `first`). first == "all": from the earliest order/quota month, at most 10 years back."""
    b = _month_or_400(last or (None if first == "all" else first))
    if first == "all":
        starts = [o.order_date[:7] for o in db.query(SalesOrder).all() if o.order_date] + [r.month for r in db.query(MonthlyQuota).all()]
        floor = _months_between("2000-01", b)[-120]  # 120 months ending at b
        a = max(min(starts + [b]), floor)
    else:
        a = _month_or_400(first)
    if a > b:
        raise HTTPException(status_code=400, detail="'From' must not be after 'To'")
    months = _months_between(a, b)
    if len(months) > 120:
        raise HTTPException(status_code=400, detail="Pick a range of 10 years or less")
    return months


def build_target_summary(db: Session, current_user: AppUser, month: Optional[str] = None, to_month: Optional[str] = None) -> TargetQuotaSummaryOut:
    today = today_str()
    months = _range_or_400(db, month, to_month)
    month_prefix = months[0]
    single = len(months) == 1
    is_current = single and month_prefix == today[:7]
    d = date.fromisoformat(today) if is_current else date.fromisoformat(month_prefix + "-01")
    month_label = d.strftime("%B %Y") if single else f"{d.strftime('%b %Y')} – {date.fromisoformat(months[-1] + '-01').strftime('%b %Y')}"
    pace = min(1.0, d.day / 30.0) if is_current else 1.0  # a finished month (or a range) is fully "due"
    month_set = set(months)
    quota_by_month = {m: 0.0 for m in months}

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
                if o.salesperson == u.username and (o.order_date or "")[:7] in month_set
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
        quota = 0.0
        for m in months:
            q_m = effective_quota(db, u, m)
            quota_by_month[m] += q_m
            quota += q_m
        quota = r2(quota)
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

    # a salesperson only sees their own numbers; elsewhere a typed month target replaces that month's sum of quotas
    customs = {m: None if is_sales_role(current_user) else custom_team_target(db, m) for m in months}
    custom = customs[month_prefix] if single else None
    team_target = r2(sum(customs[m] if customs[m] is not None else r2(quota_by_month[m]) for m in months))
    team_achieved = r2(sum(s.achieved for s in scoreboard))
    team_forecast = r2(sum(s.forecast for s in scoreboard))
    return TargetQuotaSummaryOut(
        month_label=month_label,
        pace_pct=int(round(pace * 100)),
        team_target=team_target,
        team_target_custom=custom,
        achieved=team_achieved,
        forecast=team_forecast,
        gap=r2(max(0.0, team_target - team_achieved)),
        scoreboard=scoreboard,
    )


@users_router.get("/target-summary", response_model=TargetQuotaSummaryOut)
def get_target_summary(
    month: Optional[str] = None,
    to_month: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    return build_target_summary(db, current_user, month, to_month)


@users_router.get("/target-history", response_model=List[TargetHistoryMonth])
def get_target_history(
    year: Optional[int] = None,
    month: Optional[int] = Query(default=None, ge=1, le=12),
    from_month: Optional[str] = None,
    to_month: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    """Quota vs achieved per month. No filter: last 12 months. year: that year's months.
    month: that month in every year. year + month: that single month. Sales sees only themselves."""
    cur = today_str()[:7]
    cy, cm = int(cur[:4]), int(cur[5:7])
    orders = db.query(SalesOrder).filter(SalesOrder.stage != "Cancelled").all()

    if from_month:
        keys = _range_or_400(db, from_month, to_month)[::-1]
    elif year is not None and month is not None:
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
        custom = None if is_sales_role(current_user) else custom_team_target(db, key)
        tt, ta = custom if custom is not None else r2(sum(p.quota for p in people)), r2(sum(p.achieved for p in people))
        out.append(TargetHistoryMonth(
            month=key, month_label=date(int(key[:4]), int(key[5:]), 1).strftime("%B %Y"), is_current=key == cur,
            team_target=tt, team_target_custom=custom, achieved=ta, pct=int(round(ta / tt * 100)) if tt > 0 else 0, people=people,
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
