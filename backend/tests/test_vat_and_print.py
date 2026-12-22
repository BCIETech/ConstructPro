"""Self-check: no VAT on new documents, old VAT kept, invoice/receipt list order items. Run: python tests/test_vat_and_print.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1 import invoices as inv_api, sales_quotations as sq
from app.core.database import Base
from app.models.entities import AppUser, CatalogItem, Customer, Invoice, Payment, Quotation, SalesOrder, SalesOrderLine
from app.schemas.sales_phase1 import QuotationPhase1Create, QuotationPhase1Update


def test_vat_and_print_lines():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine)
    boss = AppUser(username="boss", full_name="Boss", role="Owner")
    cust = Customer(name="C")
    item = CatalogItem(code="X", name_kh="x", name_en="X", uom="set", unit_price=100)
    db.add_all([boss, cust, item])
    db.commit()
    real_perm = sq.require_permission
    sq.require_permission = lambda *_: None
    try:
        payload = QuotationPhase1Create(
            customer_id=cust.id, vat_enabled=True, lines=[{"catalog_item_code": "X", "quantity": 1, "unit_price": 100}]
        )
        new = sq.create_quotation(payload, db, boss)
        assert (new.vat_enabled, new.vat_amount, new.grand_total) == (False, 0.0, 100.0)

        old = db.get(Quotation, new.id)
        old.vat_enabled, old.vat_percent = True, 10.0
        db.commit()
        out = sq.update_quotation(new.id, QuotationPhase1Update(notes="edit", vat_enabled=False), db, boss)
        assert (out.vat_enabled, out.grand_total) == (True, 110.0)
    finally:
        sq.require_permission = real_perm

    so = SalesOrder(order_number="SO-1", customer_id=cust.id, order_date="2026-12-22", vat_enabled=False,
                    lines=[SalesOrderLine(catalog_item_code="X", item_name_kh="x", item_name_en="X", uom="set", quantity=2, unit_price=100)])
    inv = Invoice(invoice_number="INV-1", sales_order=so, customer_id=cust.id, milestone_index=0, milestone_label="Deposit",
                  milestone_trigger="order", issue_date="2026-12-22", due_date="2026-12-30", amount=100)
    pay = Payment(receipt_number="RC-1", invoice=inv, customer_id=cust.id, payment_date="2026-12-22", amount=40, method="Cash")
    db.add_all([so, inv, pay])
    db.commit()
    for doc in (inv_api.serialize_invoice(db, inv), inv_api.serialize_payment(pay)):
        assert [l.line_amount for l in doc.order_lines] == [200.0]
        assert (doc.order_total, doc.order_vat_amount) == (200.0, 0.0)


if __name__ == "__main__":
    test_vat_and_print_lines(); print("ok")
