"""Self-check: order cost/profit is Owner-only. Run: python tests/test_order_cost.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1 import sales_dashboard as dash, sales_orders as api
from app.core.database import Base
from app.models.entities import ActivityLog, AppUser, Customer, SalesOrder, SalesOrderLine
from app.schemas.sales_phase1 import OrderCostIn
from app.services.sales_workflow_service import today_str


def test_order_cost():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine, autoflush=False)
    boss, sales, pm = (AppUser(username=n, full_name=n, role=r) for n, r in (("boss", "Owner"), ("s", "Sales"), ("pm", "Project Manager")))
    cust = Customer(name="C")
    db.add_all([boss, sales, pm, cust])
    db.commit()

    def order(number, price, stage="Confirmed"):
        so = SalesOrder(order_number=number, customer_id=cust.id, order_date=today_str(), salesperson="s", stage=stage,
                        vat_enabled=True, discount_percent=10,
                        lines=[SalesOrderLine(catalog_item_code="X", item_name_kh="x", item_name_en="X", uom="set", quantity=1, unit_price=price)])
        db.add(so)
        db.commit()
        return so

    loss, no_cost, gone = order("SO-1", 1000), order("SO-2", 500), order("SO-3", 700, "Cancelled")

    for user in (sales, pm):
        try:
            api.set_order_cost(loss.id, OrderCostIn(total_cost=1), db, user)
            raise AssertionError("only the Owner may write the cost")
        except HTTPException as e:
            assert e.status_code == 403
    try:
        OrderCostIn(total_cost=-1)
        raise AssertionError("negative cost")
    except ValidationError:
        pass

    assert api.set_order_cost(loss.id, OrderCostIn(total_cost=1000), db, boss).total_cost == 1000
    api.set_order_cost(gone.id, OrderCostIn(total_cost=5), db, boss)
    assert api.get_sales_order(loss.id, db, boss).total_cost == 1000
    for user in (sales, pm):
        assert all(o.total_cost is None for o in api.list_sales_orders(None, None, db, user))
        assert "profit_report" not in dash.get_role_dashboard(None, None, db, user)
    assert api.get_sales_order(loss.id, db, sales).total_cost is None  # PM has no order detail at all
    assert db.query(ActivityLog).count() == 0  # saving a cost writes no activity entry

    rep = dash.get_role_dashboard(None, None, db, boss)["profit_report"]
    assert (rep["order_count"], rep["costed_count"]) == (2, 1)  # cancelled excluded
    assert (rep["total_sales"], rep["costed_sales"], rep["total_cost"], rep["total_profit"], rep["margin_pct"]) == (1350, 900, 1000, -100, -11.1)
    rows = {r["order_number"]: r for r in rep["orders"]}
    assert rows["SO-1"]["profit"] == -100 and rows["SO-2"]["cost"] is None and rows["SO-2"]["profit"] is None

    api.set_order_cost(no_cost.id, OrderCostIn(total_cost=0), db, boss)  # 0 is a cost, not "not set"
    assert dash.get_role_dashboard(None, None, db, boss)["profit_report"]["costed_count"] == 2
    assert api.set_order_cost(no_cost.id, OrderCostIn(total_cost=None), db, boss).total_cost is None


if __name__ == "__main__":
    test_order_cost(); print("ok")
