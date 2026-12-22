"""Self-check: receiving a payment needs no invoice step. Run: python tests/test_receive_payment.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1 import invoices as api
from app.core.database import Base
from app.models.entities import AppUser, Customer, Invoice, Payment, PaymentTerm, SalesOrder, SalesOrderLine
from app.schemas.sales_phase1 import PaymentCreateIn
from app.services.sales_workflow_service import ensure_due_records, payment_gate, so_milestones


def test_receive_payment():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine, autoflush=False)
    boss = AppUser(username="boss", full_name="Boss", role="Owner")
    cust = Customer(name="C")
    term = PaymentTerm(name_en="T", name_kh="T", milestones=json.dumps(
        [{"label": "Deposit", "trigger": "Order confirmed", "percent": 30},
         {"label": "Production", "trigger": "Production starts", "percent": 70}]))
    db.add_all([boss, cust, term])
    db.commit()
    so = SalesOrder(order_number="SO-1", customer_id=cust.id, order_date="2026-12-22", vat_enabled=False, payment_term_id=term.id,
                    stage="Confirmed", lines=[SalesOrderLine(catalog_item_code="X", item_name_kh="x", item_name_en="X", uom="set", quantity=1, unit_price=1000)])
    db.add(so)
    db.commit()

    def pay(stage, amount):
        return api.receive_payment(so.id, stage, PaymentCreateIn(amount=amount), db, boss)

    for stage, amount in ((0, 300.01), (0, 0.001), (1, 100)):  # over balance, rounds to zero, not due yet
        try:
            pay(stage, amount)
            raise AssertionError("should be rejected")
        except HTTPException:
            pass
    assert db.query(Invoice).count() == 0 and db.query(Payment).count() == 0

    first = pay(0, 100)
    assert first.invoice_remaining_balance == 200 and db.query(Invoice).count() == 1
    assert payment_gate(so, so_milestones(so))["blocked"]  # part payment does not unblock
    second = pay(0, 200)
    assert second.invoice_remaining_balance == 0 and db.query(Invoice).count() == 1
    assert not payment_gate(so, so_milestones(so))["blocked"]
    assert api.serialize_payment(db.get(Payment, first.id)).invoice_remaining_balance == 200  # reprint unchanged

    so.stage = "In Production"
    ensure_due_records(db, so)
    ensure_due_records(db, so)
    db.commit()
    due = db.query(Invoice).filter(Invoice.milestone_index == 1).all()
    assert [(i.amount, i.due_date is not None) for i in due] == [(700.0, True)]


if __name__ == "__main__":
    test_receive_payment(); print("ok")
