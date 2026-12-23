"""Phase 1 Role-Adaptive Dashboard & Sidebar Badge Counts API."""

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.v1.sales_users import build_target_summary
from app.core.database import get_db
from app.models.entities import ActivityLog, AppUser, CatalogItem, Customer, DeliveryNote, Invoice, Payment, Quotation, SalesOrder
from app.services.sales_workflow_service import (
    compute_customer_stats,
    compute_doc_totals,
    diff_days,
    get_current_user,
    invoice_balance,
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
        "production": sum(1 for o in orders if so_effective_status(o) in PROD_COLUMNS + ["Partially Delivered"]),
        "deliveries": sum(1 for d in dns if d.status != "Delivered"),
        "invoices": sum(1 for i in invs if invoice_balance(i) > 0),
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
    deposit_waiting_invs = [i for i in open_invs if i.milestone_trigger == "order"]
    month_receipts = [p for p in all_pays if (in_period(p.payment_date) if ranged else (p.payment_date or "").startswith(today[:7]))]

    # Funnel & production counts
    upcoming_dns = [d for d in all_dns if d.status != "Delivered"]
    upcoming_dns.sort(key=lambda d: d.planned_date or "")
    prod_counts = {col: sum(1 for o in all_orders if so_effective_status(o) == col) for col in PROD_COLUMNS}

    funnel = [
        {"label": "Open quotations", "count": len(open_quotes), "route": "/quotations"},
        {"label": "Orders in progress", "count": sum(1 for o in all_orders if so_effective_status(o) not in ("Closed", "Delivered", "Cancelled")), "route": "/orders"},
        {"label": "Deliveries scheduled", "count": len(upcoming_dns), "route": "/deliveries"},
        {"label": "Still to collect", "count": len(open_invs), "route": "/invoices"},
        {"label": "Receipts" if ranged else "Receipts this month", "count": len(month_receipts), "route": "/payments"},
    ]

    def _inv_row(inv: Invoice):
        c = inv.customer
        return {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "sales_order_number": inv.sales_order.order_number if inv.sales_order else "–",
            "customer_id": inv.customer_id,
            "customer_name": (c.company or c.name) if c else "–",
            "milestone_label": inv.milestone_label,
            "milestone_trigger": inv.milestone_trigger,
            "balance": invoice_balance(inv),
            "status": invoice_status(inv),
        }

    due_invoices = [_inv_row(i) for i in sorted(open_invs, key=lambda x: x.id)[:8]]
    deposit_invoices = [_inv_row(i) for i in sorted(deposit_waiting_invs, key=lambda x: x.id)]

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

    # --- Visual Analytics Aggregations ---
    today_dt = date.fromisoformat(today)
    # 1. Last 6 months Sales vs Cash Collected trend
    months_seq = []
    y, m = today_dt.year, today_dt.month
    for _ in range(6):
        months_seq.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months_seq.reverse()

    monthly_trend = []
    for yr, mo in months_seq:
        ym = f"{yr:04d}-{mo:02d}"
        lbl = date(yr, mo, 1).strftime("%b")
        m_orders = [o for o in all_orders if o.stage != "Cancelled" and (o.order_date or "").startswith(ym)]
        m_sales = r2(sum(compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["grand_total"] for o in m_orders))
        m_collected = r2(sum(float(p.amount or 0.0) for p in all_pays if (p.payment_date or "").startswith(ym)))
        monthly_trend.append({
            "month": ym,
            "label": lbl,
            "sales": m_sales,
            "collected": m_collected,
            "order_count": len(m_orders),
        })

    # 2. Revenue by Product Category
    cat_by_code = {ci.code: ci.category for ci in db.query(CatalogItem).all()}
    cat_totals = {}
    period_orders = [o for o in all_orders if o.stage != "Cancelled" and (not ranged or in_period(o.order_date))]
    for o in period_orders:
        for ln in o.lines:
            cat = cat_by_code.get(ln.catalog_item_code, "Other")
            if ln.uom == "m²" and (ln.width_mm or 0) > 0 and (ln.height_mm or 0) > 0:
                bqty = (ln.width_mm * ln.height_mm / 1_000_000.0) * (ln.quantity or 0)
            elif ln.uom == "m" and (ln.width_mm or 0) > 0:
                bqty = (ln.width_mm / 1000.0) * (ln.quantity or 0)
            else:
                bqty = float(ln.quantity or 0)
            amt = bqty * float(ln.unit_price or 0.0)
            cat_totals[cat] = r2(cat_totals.get(cat, 0.0) + amt)
    cat_sum = sum(cat_totals.values()) or 1.0
    revenue_by_category = [
        {"category": k, "amount": v, "pct": int(round((v / cat_sum) * 100))}
        for k, v in sorted(cat_totals.items(), key=lambda kv: kv[1], reverse=True)[:6]
    ]

    # 3. Top Customers by Sales
    top_customers = []
    for c in all_customers:
        st = compute_customer_stats(c)
        if st["total_sales"] > 0:
            top_customers.append({
                "id": c.id,
                "name": c.company or c.name,
                "total_sales": st["total_sales"],
                "outstanding": st["outstanding"],
            })
    top_customers.sort(key=lambda x: x["total_sales"], reverse=True)
    top_customers = top_customers[:5]

    # 4. Collection Health
    total_invoiced = r2(sum(float(i.amount or 0.0) for i in all_invs))
    total_collected = r2(sum(float(p.amount or 0.0) for p in all_pays))
    collection_rate = int(round((total_collected / total_invoiced) * 100)) if total_invoiced > 0 else 0

    # Owner only: profit = net total (excl. VAT, as targets count it) - cost, same orders as the sales KPI.
    profit_report = {}
    if current_user.role == "Owner":
        def margin(profit, sales):
            return round(profit / sales * 100, 1) if sales > 0 else None

        rows = []
        for o in sorted(last30_orders, key=lambda x: x.id, reverse=True):
            net = compute_doc_totals(o.lines, o.discount_percent, o.vat_enabled, o.vat_percent)["net_total"]
            profit = None if o.total_cost is None else r2(net - o.total_cost)
            rows.append({
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": (o.customer.company or o.customer.name) if o.customer else "–",
                "salesperson": o.salesperson,
                "sales": net,
                "cost": o.total_cost,
                "profit": profit,
                "margin_pct": None if profit is None else margin(profit, net),
            })
        costed = [x for x in rows if x["cost"] is not None]
        costed_sales = r2(sum(x["sales"] for x in costed))
        total_profit = r2(sum(x["profit"] for x in costed))
        profit_report["profit_report"] = {
            "total_sales": r2(sum(x["sales"] for x in rows)),
            "costed_sales": costed_sales,
            "total_cost": r2(sum(x["cost"] for x in costed)),
            "total_profit": total_profit,
            "margin_pct": margin(total_profit, costed_sales),
            "costed_count": len(costed),
            "order_count": len(rows),
            "orders": rows,
        }

    return {
        **profit_report,
        "role": current_user.role,
        "period": {"from": date_from, "to": date_to},
        "user_name": current_user.full_name,
        "analytics": {
            "monthly_trend": monthly_trend,
            "revenue_by_category": revenue_by_category,
            "top_customers": top_customers,
            "total_invoiced": total_invoiced,
            "total_collected": total_collected,
            "collection_rate": min(100, collection_rate),
        },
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
            "deposits_waiting_count": len(deposit_waiting_invs),
            "received_this_month": r2(sum(float(p.amount or 0.0) for p in month_receipts)),
            "receipts_this_month_count": len(month_receipts),
        },
        "target_summary": target_summary.model_dump(),
        "funnel": funnel,
        "due_invoices": due_invoices,
        "deposit_invoices": deposit_invoices,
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
