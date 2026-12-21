"""Phase 1 Role-Adaptive Dashboard & Sidebar Badge Counts API."""

from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.v1.sales_users import build_target_summary
from app.core.database import get_db
from app.models.entities import ActivityLog, AppUser, Customer, DeliveryNote, Invoice, Payment, Quotation, SalesOrder
from app.services.sales_workflow_service import (
    compute_customer_stats,
    compute_doc_totals,
    diff_days,
    get_current_user,
    invoice_balance,
    invoice_days_overdue,
    invoice_status,
    payment_gate,
    is_sales_role,
    quotation_effective_status,
    r2,
    so_effective_status,
    so_milestones,
    so_paid_amount,
    today_str,
)

router = APIRouter()

PROD_COLUMNS = ["Waiting Deposit", "Ready to Produce", "In Production", "Ready for Delivery", "Out for Delivery"]


@router.get("/nav-counts")
def get_nav_counts(
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    today = today_str()
    quotes = db.query(Quotation).all()
    orders = db.query(SalesOrder).all()
    dns = db.query(DeliveryNote).all()
    invs = db.query(Invoice).all()

    if is_sales_role(current_user):
        quotes = [q for q in quotes if q.salesperson == current_user.username]
        orders = [o for o in orders if o.salesperson == current_user.username]
        dns = [d for d in dns if d.sales_order and d.sales_order.salesperson == current_user.username]
        invs = [i for i in invs if i.sales_order and i.sales_order.salesperson == current_user.username]

    return {
        "quotes": sum(1 for q in quotes if quotation_effective_status(q, today) in ("Draft", "Pending Approval", "Sent", "Approved")),
        "production": sum(1 for o in orders if so_effective_status(o) in PROD_COLUMNS),
        "deliveries": sum(1 for d in dns if d.status != "Delivered"),
        "invoices": sum(1 for i in invs if invoice_status(i, today) == "Overdue"),
        "billing": sum(1 for o in orders if o.stage != "Cancelled" and payment_gate(o, so_milestones(o))["pending"]),
    }


@router.get("/overview")
def get_role_dashboard(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: AppUser = Depends(get_current_user),
):
    today = today_str()
    # Optional period filter (YYYY-MM-DD, inclusive). Without it the dashboard behaves as before:
    # sales KPI = last 30 days, everything else all-time.
    ranged = bool(date_from or date_to)

    def in_period(d) -> bool:
        d = str(d or "")[:10]
        return bool(d) and (not date_from or d >= date_from) and (not date_to or d <= date_to)

    all_customers = db.query(Customer).all()
    all_quotes = db.query(Quotation).all()
    all_orders = db.query(SalesOrder).all()
    all_dns = db.query(DeliveryNote).all()
    all_invs = db.query(Invoice).all()
    all_pays = db.query(Payment).all()
    activities = db.query(ActivityLog).order_by(ActivityLog.id.desc()).limit(10).all()

    if is_sales_role(current_user):
        all_customers = [c for c in all_customers if c.salesperson == current_user.username]
        all_quotes = [q for q in all_quotes if q.salesperson == current_user.username]
        all_orders = [o for o in all_orders if o.salesperson == current_user.username]
        all_dns = [d for d in all_dns if d.sales_order and d.sales_order.salesperson == current_user.username]
        all_invs = [i for i in all_invs if i.sales_order and i.sales_order.salesperson == current_user.username]
        all_pays = [p for p in all_pays if p.invoice and p.invoice.sales_order and p.invoice.sales_order.salesperson == current_user.username]

    # KPI metrics
    if ranged:
        last30_orders = [o for o in all_orders if o.stage != "Cancelled" and in_period(o.order_date)]
    else:
        last30_orders = [o for o in all_orders if o.stage != "Cancelled" and diff_days(today, o.order_date) <= 30]
    sales_30d = r2(sum(compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["grand_total"] for o in last30_orders))

    open_quotes = [q for q in all_quotes if quotation_effective_status(q, today) in ("Draft", "Pending Approval", "Sent", "Approved")]
    open_quotes_val = r2(sum(compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)["grand_total"] for q in open_quotes))
    expired_quotes = [q for q in all_quotes if quotation_effective_status(q, today) == "Expired"]

    outcome_quotes = [q for q in all_quotes if in_period(q.quote_date)] if ranged else all_quotes
    won_cnt = sum(1 for q in outcome_quotes if quotation_effective_status(q, today) in ("Converted", "Approved"))
    lost_cnt = sum(1 for q in outcome_quotes if quotation_effective_status(q, today) in ("Rejected", "Expired"))
    win_rate = int(round((won_cnt / (won_cnt + lost_cnt)) * 100)) if (won_cnt + lost_cnt) > 0 else 0

    open_invs = [i for i in all_invs if invoice_balance(i) > 0]
    receivables = r2(sum(invoice_balance(i) for i in open_invs))
    overdue_invs = [i for i in open_invs if invoice_status(i, today) == "Overdue"]
    overdue_total = r2(sum(invoice_balance(i) for i in overdue_invs))
    deposit_waiting_invs = [i for i in open_invs if i.milestone_trigger == "order"]
    month_receipts = [p for p in all_pays if (in_period(p.payment_date) if ranged else (p.payment_date or "").startswith(today[:7]))]

    # Receivables aging
    aging = [
        {"label": "Not yet due", "color": "#0e7ac4", "amount": r2(sum(invoice_balance(i) for i in open_invs if diff_days(today, i.due_date) <= 0))},
        {"label": "1–15 days", "color": "#2563eb", "amount": r2(sum(invoice_balance(i) for i in open_invs if 0 < diff_days(today, i.due_date) <= 15))},
        {"label": "16–30 days", "color": "#d97706", "amount": r2(sum(invoice_balance(i) for i in open_invs if 15 < diff_days(today, i.due_date) <= 30))},
        {"label": "Over 30 days", "color": "#dc2626", "amount": r2(sum(invoice_balance(i) for i in open_invs if diff_days(today, i.due_date) > 30))},
    ]

    # Customer payment rating distribution + watch list
    rating_counts = {"A": 0, "B": 0, "C": 0, "D": 0, "New": 0}
    watch_list = []
    overdue_customers = []
    for c in all_customers:
        st = compute_customer_stats(c, today)
        rating_counts[st["rating"]] = rating_counts.get(st["rating"], 0) + 1
        if st["rating"] in ("C", "D"):
            watch_list.append({
                "id": c.id,
                "name": c.company or c.name,
                "rating": st["rating"],
                "overdue": st["overdue"],
            })
        if st["overdue"] > 0:
            overdue_customers.append({
                "id": c.id,
                "name": c.name,
                "company": c.company,
                "phone": c.phone,
                "rating": st["rating"],
                "overdue": st["overdue"],
            })

    # Funnel & production counts
    upcoming_dns = [d for d in all_dns if d.status != "Delivered"]
    upcoming_dns.sort(key=lambda d: d.planned_date or "")
    prod_counts = {col: sum(1 for o in all_orders if so_effective_status(o) == col) for col in PROD_COLUMNS}

    funnel = [
        {"label": "Open quotations", "count": len(open_quotes), "route": "/quotations"},
        {"label": "Orders in progress", "count": sum(1 for o in all_orders if so_effective_status(o) not in ("Closed", "Delivered", "Cancelled")), "route": "/orders"},
        {"label": "Deliveries scheduled", "count": len(upcoming_dns), "route": "/deliveries"},
        {"label": "Unpaid invoices", "count": len(open_invs), "route": "/invoices"},
        {"label": "Receipts" if ranged else "Receipts this month", "count": len(month_receipts), "route": "/payments"},
    ]

    def _inv_row(inv: Invoice):
        c = inv.customer
        st = compute_customer_stats(c, today) if c else {"rating": "New"}
        return {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "customer_id": inv.customer_id,
            "customer_name": (c.company or c.name) if c else "–",
            "customer_rating": st["rating"],
            "milestone_label": inv.milestone_label,
            "milestone_trigger": inv.milestone_trigger,
            "due_date": inv.due_date,
            "days_overdue": invoice_days_overdue(inv, today),
            "balance": invoice_balance(inv),
            "status": invoice_status(inv, today),
        }

    due_invoices = [_inv_row(i) for i in sorted(open_invs, key=lambda x: x.due_date or "")[:8]]
    deposit_invoices = [_inv_row(i) for i in sorted(deposit_waiting_invs, key=lambda x: x.due_date or "")]
    other_overdue_invoices = [_inv_row(i) for i in sorted(overdue_invs, key=lambda x: x.due_date or "") if i.milestone_trigger != "order"]

    followup_quotes = [
        {
            "id": q.id,
            "quotation_number": q.quotation_number,
            "customer_name": (q.customer.company or q.customer.name) if q.customer else "–",
            "salesperson": q.salesperson,
            "valid_until_date": q.valid_until_date,
            "total": compute_doc_totals(q.lines, q.discount_percent, q.vat_enabled, q.vat_percent)["grand_total"],
            "status": quotation_effective_status(q, today),
        }
        for q in sorted(open_quotes + expired_quotes, key=lambda x: x.valid_until_date or "")
        if not ranged or in_period(q.quote_date)
    ]

    open_orders = []
    for o in all_orders:
        st = so_effective_status(o)
        if st in ("Closed", "Cancelled") or (ranged and not in_period(o.order_date)):
            continue
        tot = compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["grand_total"]
        paid_pct = int(round((so_paid_amount(o) / tot) * 100)) if tot > 0 else 0
        open_orders.append({
            "id": o.id,
            "order_number": o.order_number,
            "customer_name": (o.customer.company or o.customer.name) if o.customer else "–",
            "status": st,
            "paid_pct": paid_pct,
        })

    target_summary = build_target_summary(db, current_user)

    return {
        "role": current_user.role,
        "period": {"from": date_from, "to": date_to},
        "user_name": current_user.full_name,
        "kpis": {
            "sales_30d": sales_30d,
            "orders_30d_count": len(last30_orders),
            "open_quotes_value": open_quotes_val,
            "open_quotes_count": len(open_quotes),
            "expired_quotes_count": len(expired_quotes),
            "win_rate": win_rate,
            "won_count": won_cnt,
            "lost_count": lost_cnt,
            "receivables": receivables,
            "open_invoices_count": len(open_invs),
            "overdue_total": overdue_total,
            "overdue_count": len(overdue_invs),
            "deposits_waiting_count": len(deposit_waiting_invs),
            "received_this_month": r2(sum(float(p.amount or 0.0) for p in month_receipts)),
            "receipts_this_month_count": len(month_receipts),
        },
        "target_summary": target_summary.model_dump(),
        "funnel": funnel,
        "due_invoices": due_invoices,
        "deposit_invoices": deposit_invoices,
        "other_overdue_invoices": other_overdue_invoices,
        "aging": aging,
        "rating_counts": rating_counts,
        "watch_list": watch_list,
        "overdue_customers": overdue_customers,
        "upcoming_deliveries": [
            {
                "id": d.id,
                "dn_number": d.dn_number,
                "customer_name": (d.customer.company or d.customer.name) if d.customer else "–",
                "planned_date": d.planned_date,
                "driver": d.driver,
                "vehicle": d.vehicle,
                "status": d.status,
            }
            for d in upcoming_dns[:6]
        ],
        "production_summary": [{"status": col, "count": prod_counts[col]} for col in PROD_COLUMNS],
        "followup_quotes": followup_quotes,
        "open_orders": open_orders,
        "recent_activity": [
            {"id": a.id, "date": a.activity_date, "message": a.message, "route": a.target_route}
            for a in activities
        ],
    }
