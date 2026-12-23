"""Self-check: one standard 30/50/20 term, no due dates. Run: python tests/test_standard_term.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1 import invoices, sales_orders, sales_quotations
from app.api.v1.settings import PaymentPolicy, update_payment_policy
from app.core.database import Base
from app.models.entities import AppUser, CatalogItem, Customer, PaymentTerm, SalesOrder, SalesOrderLine
from app.schemas.sales_phase1 import (DocumentLineIn, PaymentCreateIn, QuotationConvertIn, QuotationPhase1Create)
from app.services.sales_workflow_service import ensure_due_records, payment_gate, so_effective_status, so_milestones, standard_term, upgrade_old_standard_terms


def line():
    return SalesOrderLine(catalog_item_code="X", item_name_kh="x", item_name_en="X", uom="set", quantity=1, unit_price=1000)


def test_standard_term():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine, autoflush=False)
    boss = AppUser(username="boss", full_name="Boss", role="Owner")
    old = PaymentTerm(name_en="Old", name_kh="Old", is_default=True, milestones=json.dumps(
        [{"label": "Full", "trigger": "Order confirmed", "percent": 100, "due": "+3 days"}]))
    cust = Customer(name="C")
    db.add_all([boss, old, cust, CatalogItem(code="X", name_kh="x", name_en="X", uom="set", unit_price=1000)])
    db.commit()
    cust.default_payment_term_id = old.id
    old_so = SalesOrder(order_number="SO-OLD", customer_id=cust.id, order_date="2026-01-01", vat_enabled=False,
                        payment_term_id=old.id, stage="Confirmed", lines=[line()])
    db.add(old_so)
    db.commit()

    std = standard_term(db)
    assert standard_term(db).id == std.id and db.query(PaymentTerm).count() == 2  # idempotent
    assert std.is_default and not db.get(PaymentTerm, old.id).is_default

    # a requested term is ignored, on the quotation and again at conversion
    q = sales_quotations.create_quotation(QuotationPhase1Create(
        customer_id=cust.id, payment_term_id=old.id, lines=[DocumentLineIn(catalog_item_code="X", quantity=1, unit_price=1000)]), db, boss)
    assert q.payment_term_id == std.id and [m.percent for m in q.schedule] == [30, 50, 20]
    row = db.get(sales_quotations.Quotation, q.id)
    row.status, row.payment_term_id = "Approved", old.id  # approved before the change
    db.commit()
    so_id = sales_quotations.convert_quotation_to_so(q.id, QuotationConvertIn(), db, boss)["sales_order_id"]
    so = db.get(SalesOrder, so_id)
    assert so.payment_term_id == std.id
    assert sorted((i.milestone_index, i.amount) for i in so.invoices) == [(0, 300)]  # the 50% is not due yet

    def pay(stage, amount):
        invoices.receive_payment(so.id, stage, PaymentCreateIn(amount=amount), db, boss)

    def next_step():
        return sales_orders.advance_production_stage(so.id, db, boss)

    def blocked():
        try:
            sales_orders.advance_production_stage(so.id, db, boss)
        except HTTPException:
            return True
        return False

    # each payment unlocks the next step
    assert so_effective_status(so) == "Waiting Deposit" and blocked()
    pay(0, 300)
    assert so_effective_status(so) == "Ready to Produce" and so.stage == "Confirmed"  # paying unlocks, never moves
    try:
        sales_orders.advance_production_stage(so.id, db, AppUser(username="s", full_name="S", role="Sales"))
        raise AssertionError("Sales must not move production")
    except HTTPException as e:
        assert e.status_code == 403
    next_step()
    assert so.stage == "In Production" and blocked()  # the 50% is due now
    pay(1, 500)
    assert so.stage == "In Production"  # still waits for the PM
    sales_orders.advance_production_stage(so.id, db, AppUser(username="pm", full_name="P", role="Project Manager"))
    assert so.stage == "Ready for Delivery"

    so.lines[0].delivered_qty = 1
    ensure_due_records(db, so)
    db.commit()
    gate = payment_gate(so, so_milestones(so))
    assert not gate["blocked"] and [p["amount"] for p in gate["pending"]] == [200]  # 20% never blocks

    out = sales_orders.serialize_sales_order(db, so)
    assert all("due_date" not in i for i in out.invoices) and {m.status for m in out.schedule} == {"Paid", "Unpaid"}

    assert old_so.payment_term_id == old.id and [m["percent"] for m in so_milestones(old_so)] == [100]

    # editing the policy: a used one gets a new version, existing orders keep their stages
    def edit(*percents):
        return update_payment_policy(PaymentPolicy(name_en="New", milestones=[
            {"milestone": f"{p}%", "trigger": "Order confirmed", "percent": p} for p in percents]), db, boss)

    try:
        edit(40, 40)
        raise AssertionError("must add up to 100")
    except HTTPException as e:
        assert e.status_code == 400
    edit(40, 60)
    new_id = standard_term(db).id
    assert new_id != std.id and [m["percent"] for m in so_milestones(so)] == [30, 50, 20]
    edit(70, 30)  # not used by any order yet: edited in place
    assert standard_term(db).id == new_id


def test_upgrade_old_term():
    """An order created when the 50% was due before production, with only the 30% paid, can now start production."""
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine, autoflush=False)
    boss = AppUser(username="boss", full_name="Boss", role="Owner")
    stages = [("Deposit 30% – order created", "Order confirmed", 30.0), ("50% – production", "Order confirmed", 50.0),
              ("Final 20% – on delivery", "Delivery", 20.0)]
    dump = lambda ss: json.dumps([{"milestone": a, "trigger": b, "percent": c} for a, b, c in ss])
    old = PaymentTerm(name_en="Std", name_kh="", is_default=True, milestones=dump(stages))
    own = PaymentTerm(name_en="Own", name_kh="", milestones=dump([("Half now", "Order confirmed", 50.0), ("Rest", "Order confirmed", 50.0)]))
    cust = Customer(name="C")
    db.add_all([boss, old, own, cust])
    db.commit()
    so = SalesOrder(order_number="SO-1", customer_id=cust.id, order_date="2026-12-22", vat_enabled=False,
                    payment_term_id=old.id, stage="Confirmed", lines=[line()])
    db.add(so)
    db.flush()
    ensure_due_records(db, so)
    db.commit()
    db.refresh(so)
    invoices.receive_payment(so.id, 0, PaymentCreateIn(amount=300), db, boss)
    assert so_effective_status(so) == "Waiting Deposit"  # the reported problem

    own_before = own.milestones
    assert upgrade_old_standard_terms(db) == 1 and upgrade_old_standard_terms(db) == 0  # second start changes nothing
    ensure_due_records(db, so)
    db.commit()
    assert own.milestones == own_before
    assert so_effective_status(so) == "Ready to Produce"
    assert sorted((i.milestone_index, i.amount, i.milestone_trigger) for i in so.invoices) == [(0, 300, "order"), (1, 500, "production")]
    sales_orders.advance_production_stage(so.id, db, boss)
    assert payment_gate(so, so_milestones(so))["blocked"] and len(so.invoices) == 2  # 50% now holds the next step, not billed twice


if __name__ == "__main__":
    test_standard_term(); test_upgrade_old_term(); print("ok")
