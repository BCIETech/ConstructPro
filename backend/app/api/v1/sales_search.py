"""Global search across customers, quotations, sales orders and payment stages (scoped to the user's own records for Sales)."""

from fastapi import APIRouter, Depends
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import AppUser, Customer, Invoice, Quotation, SalesOrder
from app.services.sales_workflow_service import get_current_user, is_sales_role

router = APIRouter()
LIMIT = 5


@router.get("/")
def global_search(q: str = "", db: Session = Depends(get_db), current_user: AppUser = Depends(get_current_user)):
    term = q.strip()
    if len(term) < 2:
        return {"customers": [], "quotations": [], "orders": [], "invoices": []}
    like = f"%{term}%"
    mine = current_user.username if is_sales_role(current_user) else None
    price_blind = current_user.role == "Project Manager"  # PM works from orders only, no prices/customers

    cq = db.query(Customer).filter(or_(Customer.name.ilike(like), Customer.company.ilike(like), Customer.phone.ilike(like)))
    qq = db.query(Quotation).join(Customer).filter(or_(Quotation.quotation_number.ilike(like), Customer.name.ilike(like), Customer.company.ilike(like)))
    oq = db.query(SalesOrder).join(Customer).filter(
        or_(SalesOrder.order_number.ilike(like), SalesOrder.customer_po_number.ilike(like), Customer.name.ilike(like), Customer.company.ilike(like))
    )
    iq = db.query(Invoice).join(Customer).join(SalesOrder, Invoice.sales_order_id == SalesOrder.id).filter(or_(SalesOrder.order_number.ilike(like), Customer.name.ilike(like), Customer.company.ilike(like)))
    if mine:
        cq = cq.filter(Customer.salesperson == mine)
        qq = qq.filter(Quotation.salesperson == mine)
        oq = oq.filter(SalesOrder.salesperson == mine)
        iq = iq.filter(SalesOrder.salesperson == mine)

    if price_blind:
        return {
            "customers": [], "quotations": [], "invoices": [],
            "orders": [{"id": o.id, "label": o.order_number, "sub": o.customer.company or o.customer.name, "to": "/production"} for o in oq.limit(LIMIT)],
        }
    return {
        "customers": [{"id": c.id, "label": c.company or c.name, "sub": c.phone or "", "to": f"/customers/{c.id}"} for c in cq.limit(LIMIT)],
        "quotations": [{"id": x.id, "label": x.quotation_number, "sub": x.customer.company or x.customer.name, "to": f"/quotations/{x.id}"} for x in qq.limit(LIMIT)],
        "orders": [
            {"id": o.id, "label": o.order_number, "sub": (f"PO {o.customer_po_number} · " if o.customer_po_number else "") + (o.customer.company or o.customer.name), "to": f"/orders/{o.id}"}
            for o in oq.limit(LIMIT)
        ],
        "invoices": [{"id": i.id, "label": f"{i.sales_order.order_number} · {i.milestone_label}", "sub": i.customer.company or i.customer.name, "to": f"/invoices/{i.id}"} for i in iq.limit(LIMIT)],
    }
