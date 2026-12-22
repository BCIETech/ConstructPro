"""Self-check: contact backfill, persons in charge on quotation -> order. Run: python tests/test_contacts.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1 import sales_customers as sc, sales_orders as so_api, sales_quotations as sq
from app.core.database import Base
from app.models.entities import AppUser, CatalogItem, Customer, CustomerContact, SalesOrder
from app.schemas.sales_phase1 import (
    ContactIn, QuotationConvertIn, QuotationPhase1Create, QuotationPhase1Update,
)
from app.services.sales_workflow_service import backfill_contacts


def rejected(fn, code=400):
    try:
        fn()
    except HTTPException as e:
        assert e.status_code == code, e.detail
        return
    raise AssertionError("expected rejection")


def test_contacts():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine)
    boss = AppUser(username="boss", full_name="Boss", role="Owner")
    acme = Customer(name="Sok", company="Acme", phone="012", email="s@a", salesperson="rep")
    other = Customer(name="Dara", phone="099")
    item = CatalogItem(code="X", name_kh="x", name_en="X", uom="set", unit_price=100)
    db.add_all([boss, acme, other, item])
    db.commit()

    for _ in range(2):  # idempotent
        backfill_contacts(db)
        db.commit()
    assert db.query(CustomerContact).count() == 2
    main = acme.contacts[0]
    assert (main.name, main.phone, main.email, main.is_main) == ("Sok", "012", "s@a", True)
    assert (acme.name, acme.contact_person) == ("Sok", None)  # existing columns untouched

    second = sc.add_contact(acme.id, ContactIn(name="Lina", position="QS", phone="077"), db, boss)
    rejected(lambda: sc.delete_contact(acme.id, main.id, db, boss))
    rejected(lambda: sc.add_contact(acme.id, ContactIn(name="N"), db, AppUser(username="x", role="Sales")), 403)

    def quote(ids):
        return sq.create_quotation(QuotationPhase1Create(
            customer_id=acme.id, contact_ids=ids, lines=[{"catalog_item_code": "X", "quantity": 1, "unit_price": 100}]), db, boss)

    rejected(lambda: quote([other.contacts[0].id]))
    q = quote([main.id, second.id])
    assert [p["name"] for p in q.contacts] == ["Sok", "Lina"]

    # removing a contact leaves the document alone, also through an edit
    sc.delete_contact(acme.id, second.id, db, boss)
    q = sq.update_quotation(q.id, QuotationPhase1Update(contact_ids=[main.id, second.id], notes="edit"), db, boss)
    assert [p["name"] for p in q.contacts] == ["Sok", "Lina"]
    assert sq.revise_quotation(q.id, db, boss).contacts == q.contacts

    sq.approve_quotation(q.id, db, boss)
    res = sq.convert_quotation_to_so(q.id, QuotationConvertIn(), db, boss)
    order = so_api.serialize_sales_order(db, db.get(SalesOrder, res["sales_order_id"]))
    assert order.contacts == q.contacts

    # a new main contact updates the legacy fields; changing customer clears the persons
    sc.add_contact(acme.id, ContactIn(name="Vy", phone="088", is_main=True), db, boss)
    assert (acme.name, acme.contact_person, acme.phone) == ("Vy", "Vy", "088")
    assert [x.is_main for x in acme.contacts] == [False, True]
    moved = sq.update_quotation(q.id, QuotationPhase1Update(customer_id=other.id), db, boss)
    assert moved.contacts == []


if __name__ == "__main__":
    test_contacts(); print("ok")
