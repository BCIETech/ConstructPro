"""Seed ~15-30 realistic rows into every sales-workflow table (users, terms, catalog, customers,
quotations, orders, delivery notes, invoices, payments, activity, follow-ups, quotas, targets).

    cd backend && python scripts/seed_sample_data.py            # seed once
    cd backend && python scripts/seed_sample_data.py --reset    # DELETE all sales data, then seed again

--reset removes every customer, contact, quotation, order, delivery note, payment, follow-up, activity and target,
including ones typed by hand. Users, catalog, company profile, payment policy and projects stay.
Without --reset the script stops if it finds rows tagged "[SEED-SAMPLE]".
It tops up existing tables (users, terms, catalog) instead of duplicating them, and builds orders/invoices
through the same service helpers the API uses, so the payment gate and statuses are consistent.
Projects, materials, suppliers and purchasing data come from seed.py / seed_purchasing.py.
"""

import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # backend root, for `app`

from sqlalchemy import func, inspect

from app.core.database import Base, SessionLocal, engine
from app.models.entities import (
    ActivityLog, AppUser, CatalogItem, Customer, CustomerActivity, DeliveryNote, DeliveryNoteLine, Invoice,
    MonthlyQuota, MonthlyTeamTarget, Payment, Quotation, QuotationLine, SalesOrder, SalesOrderLine,
)
from app.services.sales_workflow_service import (
    DEFAULT_QUOTE_NOTES, add_days_ymd, backfill_contacts, compute_doc_totals, ensure_due_records, generate_doc_number, invoice_balance,
    log_activity, r2, standard_term, today_str,
)
from app.api.v1.sales_quotations import _contact_snapshot
from app.models.entities import CustomerContact, Project

# Deleted by --reset
SALES_TABLES = {"customers", "customer_contacts", "customer_activities", "quotations", "quotation_lines", "sales_orders", "sales_order_lines",
                "delivery_notes", "delivery_note_lines", "invoices", "payments", "activity_logs", "monthly_quotas", "monthly_team_targets"}

TAG = "[SEED-SAMPLE]"
rnd = random.Random(2026)

FIRST = ["សុខា", "ចាន់ណា", "វិបុល", "សុភា", "រតនា", "ដារ៉ា", "បូរី", "សោភ័ណ", "វុទ្ធី", "ម៉ាលីន", "សុវណ្ណ", "ពិសិដ្ឋ", "ស្រីនាង", "ឆាយ", "គឹមលាង"]
LAST = ["ចាន់", "គឹម", "ឡុង", "ហេង", "ស៊ុន", "លី", "ប៊ុន", "សួន", "ម៉ៅ", "ជា"]
COMPANIES = ["Phnom Penh Star Construction", "Angkor Build Co.", "Mekong Interior Design", "Sovanna Hotel", "Bayon Residence",
             "Riverside Café", "Golden Lotus Clinic", "Kampot Villa Group", "Sihanouk Beach Resort", "Capital Tower Mgmt",
             "Siem Reap Boutique Inn", "Tonle Sap Logistics", "Chenla Properties", "Apsara Spa & Wellness", "Borey Peng Huoth Dev"]
PROVINCES = ["Phnom Penh", "Phnom Penh", "Phnom Penh", "Siem Reap", "Kandal", "Sihanoukville", "Kampot", "Battambang"]
SOURCES = ["Facebook", "Telegram", "Referral", "Walk-in", "Website"]
METHODS = ["ABA Bank", "ABA Bank", "Cash", "Wing", "ACLEDA Bank"]
EXTRA_CATALOG = [
    ("FW-01", "បង្អួចថេរ", "Fixed window – Alu 1.2mm, 6mm clear glass", "m²", 55.0, "Window"),
    ("AW-01", "បង្អួចលើកឡើង", "Awning window – Alu 1.4mm", "m²", 82.0, "Window"),
    ("FD-01", "ទ្វារបត់អាលុយមីញ៉ូម", "Folding door – Alu 1.5mm", "m²", 105.0, "Door"),
    ("SD-02", "ទ្វារចូលអាលុយមីញ៉ូម", "Aluminium swing door – insulated panel", "set", 320.0, "Door"),
    ("GP-12", "ជញ្ជាំងកញ្ចក់ ១២មម", "Glass partition – 12mm tempered", "m²", 72.0, "Partition"),
    ("RF-01", "ដំបូលអាលុយមីញ៉ូម", "Aluminium composite roof cladding", "m²", 48.0, "Roof"),
    ("BT-01", "ទ្វារបន្ទប់ទឹក", "Bathroom shower enclosure – 8mm tempered", "set", 410.0, "Bathroom"),
    ("BT-02", "កញ្ចក់ងូតទឹកថេរ", "Fixed shower screen – 10mm", "set", 260.0, "Bathroom"),
    ("RL-01", "បង្កាន់ដៃកញ្ចក់", "Glass balustrade – stainless posts", "m", 135.0, "Accessory"),
    ("SV-01", "សេវាដំឡើង", "Installation service", "lot", 150.0, "Service"),
    ("SV-02", "សេវាវាស់វែងនៅកន្លែង", "Site survey & measurement", "lot", 40.0, "Service"),
    ("AC-01", "ដៃចាប់ និងសោរ", "Handle & lock set", "set", 28.0, "Accessory"),
    ("AC-02", "ម៉ូទ័រទ្វារអូតូ", "Automatic door operator", "set", 690.0, "Accessory"),
]
EXTRA_USERS = [("pheakdey", "Pheakdey Sok", "Sales", 25000), ("sreyleak", "Sreyleak Chan", "Sales", 22000),
               ("vannak", "Vannak Heng", "Sales", 20000), ("dararith", "Dararith Kim", "Sales", 18000),
               ("sokunthea", "Sokunthea Lim", "Sales", 18000), ("kosal", "Kosal Mao", "Sales", 15000),
               ("chanthy", "Chanthy Ly", "Project Manager", 0), ("rithy", "Rithy Seng", "Project Manager", 0),
               ("sophal", "Sophal Ung", "Project Manager", 0), ("bopha", "Bopha Chea", "Sales", 15000),
               ("monirath", "Monirath Pich", "Sales", 12000), ("veasna", "Veasna Touch", "Project Manager", 0)]
CALL_NOTES = ["Asked for a revised price with 5% discount", "Site visit booked for measurement", "Wants to change glass to tinted",
              "Waiting for the owner to approve the quote", "Requested the delivery date to move one week", "Paid deposit via ABA – sent receipt",
              "Asked for a larger window on the second floor", "Complained about delay, promised update by Friday"]
DRIVERS = [("Sothea", "Isuzu 2T 2A-1234"), ("Chamroeun", "Hino 3T 2B-5521"), ("Rithy", "Hyundai 1T 2C-9087"), ("Sambo", "Isuzu 3T 2A-7745")]


def _terms(db):
    """Only the standard payment term exists for new documents."""
    return [standard_term(db)]


def _users_and_catalog(db):
    have = {u.username for u in db.query(AppUser).all()}
    for username, full, role, quota in EXTRA_USERS:
        if db.query(AppUser).count() >= 15:
            break
        if username not in have:
            db.add(AppUser(username=username, full_name=full, role=role, monthly_quota=float(quota), is_active=True))
    codes = {c.code for c in db.query(CatalogItem).all()}
    for code, kh, en, uom, price, cat in EXTRA_CATALOG:
        if db.query(CatalogItem).count() >= 25:
            break
        if code not in codes:
            db.add(CatalogItem(code=code, name_kh=kh, name_en=en, uom=uom, unit_price=price, category=cat, is_active=True))
    db.flush()


def _customers(db, terms, salespeople):
    out = []
    for i, company in enumerate(COMPANIES):  # one record per company
        ctype = "Contractor" if "Construction" in company or "Build" in company else "Business"
        c = Customer(
            name=f"{rnd.choice(LAST)} {rnd.choice(FIRST)}", company=company, phone=f"0{rnd.choice([12, 15, 17, 85, 96, 98])} {rnd.randint(100, 999)} {rnd.randint(100, 999)}",
            email=f"customer{i + 1}@example.com" if i % 2 == 0 else None, address=f"#{rnd.randint(1, 250)}, Street {rnd.randint(1, 600)}, Phnom Penh",
            province=rnd.choice(PROVINCES), customer_type=ctype, lead_source=rnd.choice(SOURCES),
            default_payment_term_id=rnd.choice(terms).id, credit_limit=float(rnd.choice([0, 0, 5000, 20000, 50000])),
            salesperson=salespeople[i % len(salespeople)], preferred_contact_method=rnd.choice(["Phone", "Telegram"]), notes=TAG,
        )
        db.add(c)
        out.append(c)
    db.flush()
    backfill_contacts(db)  # main contact per company
    for c in out[::2]:  # every second company has a second person
        c.contacts.append(CustomerContact(name=f"{rnd.choice(LAST)} {rnd.choice(FIRST)}", position=rnd.choice(["Site manager", "Purchasing", "Architect"]),
                                          phone=f"092 {rnd.randint(100, 999)} {rnd.randint(100, 999)}"))
    db.flush()
    return out


def _lines(catalog, n):
    picks = rnd.sample(catalog, n)
    res = []
    for idx, ci in enumerate(picks):
        w = rnd.choice([900, 1200, 1500, 1800, 2400]) if ci.uom in ("m²", "m") else 0
        h = rnd.choice([1000, 1200, 1500, 2100]) if ci.uom == "m²" else 0
        res.append(dict(catalog_item_code=ci.code, item_name_kh=ci.name_kh, item_name_en=ci.name_en, uom=ci.uom, width_mm=w, height_mm=h,
                        quantity=rnd.randint(1, 4), unit_price=ci.unit_price, sort_order=idx))
    return res


def _quotation(db, catalog, customer, term_id, q_date, status, order=None):
    spec = _lines(catalog, rnd.randint(2, 3))
    disc = rnd.choice([0.0, 0.0, 5.0, 10.0])
    vat = False  # no VAT on new documents
    lines = [QuotationLine(**s) for s in spec]
    tots = compute_doc_totals(lines, disc, vat)
    q = Quotation(
        quotation_number=generate_doc_number(db, "QT", Quotation, "quotation_number", q_date), version=1, customer_id=customer.id,
        salesperson=customer.salesperson, contact_persons=_contact_snapshot(customer, [x.id for x in customer.contacts]), payment_term_id=term_id, quote_date=q_date, valid_until_date=add_days_ymd(q_date, 15),
        site_address=customer.address, status=status, discount_percent=disc, discount_amount=tots["discount_amount"], vat_enabled=vat,
        tax_percent=10.0 if vat else 0.0, subtotal=tots["subtotal"], total_amount=tots["grand_total"], notes=f"{DEFAULT_QUOTE_NOTES}\n{TAG}",
        rejection_reason="Price too high" if status == "Rejected" else None, lines=lines,
    )
    db.add(q)
    db.flush()
    log_activity(db, q_date, f"Quotation {q.quotation_number} created for {customer.company or customer.name}", f"/quotations/{q.id}")
    return q, spec, disc, vat


def _order(db, q, spec, disc, vat, order_date, stage):
    so = SalesOrder(
        order_number=generate_doc_number(db, "SO", SalesOrder, "order_number", order_date), quotation_id=q.id, customer_id=q.customer_id,
        order_date=order_date, requested_delivery_date=add_days_ymd(order_date, rnd.randint(14, 30)), salesperson=q.salesperson,
        contact_persons=q.contact_persons,
        payment_term_id=q.payment_term_id, site_address=q.site_address, discount_percent=disc, vat_enabled=vat, vat_percent=10.0, stage=stage,
        notes=TAG, lines=[SalesOrderLine(**s) for s in spec],
    )
    db.add(so)
    db.flush()
    q.status, q.sales_order_id = "Converted", so.id
    log_activity(db, order_date, f"{so.order_number} created from {q.quotation_number}", f"/orders/{so.id}")
    return so


def _pay(db, inv, date, fraction=1.0):
    amt = r2(invoice_balance(inv) * fraction)
    if amt <= 0:
        return
    p = Payment(receipt_number=generate_doc_number(db, "RC", Payment, "receipt_number", date), invoice_id=inv.id, customer_id=inv.customer_id,
                payment_date=date, amount=amt, method=rnd.choice(METHODS), reference=f"TXN{rnd.randint(100000, 999999)}", notes=TAG)
    db.add(p)
    db.flush()
    db.refresh(inv)
    log_activity(db, date, f"Payment {p.receipt_number} received – ${amt:,.2f} for {inv.invoice_number}", f"/invoices/{inv.id}")


def _pay_all(db, invs, date):
    for inv in invs:
        _pay(db, inv, date)


def _delivery(db, so, lines, planned, status, ratio):
    dn = DeliveryNote(
        dn_number=generate_doc_number(db, "DN", DeliveryNote, "dn_number", planned), sales_order_id=so.id, customer_id=so.customer_id,
        planned_date=planned, driver=(d := rnd.choice(DRIVERS))[0], vehicle=d[1], delivery_address=so.site_address, status=status,
        lines=[DeliveryNoteLine(sales_order_line_id=l.id, quantity=l.quantity) for l in lines],
    )
    if status == "Delivered":
        dn.delivered_date, dn.received_by = planned, "Site foreman"
        for l in lines:
            l.delivered_qty = l.quantity
    db.add(dn)
    db.flush()
    log_activity(db, planned, f"Delivery note {dn.dn_number} {status.lower()} for {so.order_number}", f"/deliveries/{dn.id}")
    return dn


def _due(db, so):
    """Create any "amount due" records the order has reached and return the unpaid ones."""
    ensure_due_records(db, so)
    db.refresh(so)
    return [i for i in so.invoices if not i.voided and invoice_balance(i) > 0]


def _orders_pipeline(db, catalog, customers, terms):
    """30 quotations -> 22 orders spread over every stage, with invoices, payments and delivery notes."""
    today = today_str()
    # (stage plan, how many); the rest of the 30 quotations stay open/rejected/expired
    plan = ["waiting"] * 4 + ["ready"] * 4 + ["prod"] * 4 + ["rfd"] * 4 + ["ofd"] * 3 + ["delivered"] * 3 + ["cancelled"]
    for i, kind in enumerate(plan):
        cust = customers[i % len(customers)]
        odate = add_days_ymd(today, -rnd.randint(3, 75))
        q, spec, disc, vat = _quotation(db, catalog, cust, cust.default_payment_term_id, add_days_ymd(odate, -4), "Approved")
        stage = {"waiting": "Confirmed", "ready": "Confirmed", "prod": "In Production", "rfd": "Ready for Delivery", "ofd": "Ready for Delivery",
                 "delivered": "Ready for Delivery", "cancelled": "Cancelled"}[kind]
        so = _order(db, q, spec, disc, vat, odate, stage)
        if i % 6 != 5:  # a few orders stay without a cost; one in seven loses money
            net = compute_doc_totals(so.lines, disc, vat)["net_total"]
            so.total_cost = r2(net * (1.12 if i % 7 == 3 else rnd.uniform(0.62, 0.85)))
        dep = _due(db, so)
        pay_date = add_days_ymd(odate, 2)
        if kind == "cancelled":
            so.cancel_reason = "Customer changed plan"
            for inv in dep:
                inv.voided, inv.void_reason = True, "Order cancelled: Customer changed plan"
            continue
        if kind == "waiting":
            continue
        _pay_all(db, dep, pay_date)
        if kind == "ready":
            continue
        prod = _due(db, so)
        so.prod_start_date = add_days_ymd(odate, 5)
        if kind == "prod" and i % 4 == 3:
            continue  # last in-production order still owes its production invoice (payment gate blocks it)
        _pay_all(db, prod, add_days_ymd(odate, 8))
        if kind == "prod":
            continue
        so.ready_date = so.ready_on_date = add_days_ymd(odate, 14)
        lines = list(so.lines)
        if kind == "rfd":
            _delivery(db, so, lines, add_days_ymd(today, rnd.randint(1, 6)), "Scheduled", 1.0)
        elif kind == "ofd":
            _delivery(db, so, lines, add_days_ymd(today, -1), "In Transit", 1.0)
        else:  # delivered in two trips, one delivery invoice per trip
            half = max(1, len(lines) // 2)
            for chunk, planned in ((lines[:half], add_days_ymd(odate, 18)), (lines[half:], add_days_ymd(odate, 22))):
                if not chunk:
                    continue
                dn = _delivery(db, so, chunk, planned, "Delivered", 1.0)
                db.refresh(so)
                inv = _due(db, so)
                _pay_all(db, inv, add_days_ymd(planned, 3)) if i % 2 == 0 else [_pay(db, x, add_days_ymd(planned, 3), 0.5) for x in inv]
    # open quotations that never became orders
    for status, n in (("Draft", 2), ("Sent", 4), ("Rejected", 1), ("Expired", 1)):
        for _ in range(n):
            cust = rnd.choice(customers)
            age = rnd.randint(20, 40) if status == "Expired" else rnd.randint(1, 12)
            _quotation(db, catalog, cust, cust.default_payment_term_id, add_days_ymd(today, -age), status)


def _activity_quotas(db, customers, salespeople):
    today = today_str()
    for i in range(30):
        c = customers[i % len(customers)]
        fu = add_days_ymd(today, rnd.randint(-5, 14)) if i % 2 == 0 else None
        db.add(CustomerActivity(customer_id=c.id, kind=rnd.choice(["Call", "Visit", "Telegram", "Note"]), note=rnd.choice(CALL_NOTES),
                                follow_up_date=fu, done=bool(fu and fu < today and rnd.random() < 0.6), created_by=c.salesperson))
    while db.query(ActivityLog).count() < 30:
        db.add(ActivityLog(activity_date=today, message=f"Sample activity {db.query(ActivityLog).count() + 1}", target_route="/dashboard"))
        db.flush()
    year, month = int(today[:4]), int(today[5:7])
    months = []
    for back in range(12):
        m = month - back
        y = year + (m - 1) // 12
        months.append(f"{y}-{(m - 1) % 12 + 1:02d}")
    users = db.query(AppUser).filter(AppUser.username.in_(salespeople)).all()
    for ym in months:
        db.add(MonthlyTeamTarget(month=ym, target=float(sum(u.monthly_quota or 0 for u in users))))
        for u in users[:3]:  # per-person history for the first few salespeople (15 users x 12 months would just be noise)
            db.add(MonthlyQuota(username=u.username, month=ym, quota=float(u.monthly_quota or 0) * rnd.choice([0.9, 1.0, 1.1])))


def reset(db):
    """Delete all sales data (seeded or typed), children first. Committed together with the re-seed."""
    db.query(Project).update({Project.customer_id: None})  # projects stay, only their customer link goes
    for table in reversed(Base.metadata.sorted_tables):
        if table.name in SALES_TABLES:
            db.execute(table.delete())


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if "--reset" in sys.argv:
            reset(db)
        if db.query(Customer).filter(Customer.notes == TAG).count():
            print("Sample data already seeded (rows tagged %s). Clear the database to re-seed." % TAG)
            return
        _users_and_catalog(db)
        terms = _terms(db)
        salespeople = [u.username for u in db.query(AppUser).filter(AppUser.role == "Sales", AppUser.is_active.is_(True)).all()]
        catalog = db.query(CatalogItem).filter(CatalogItem.is_active.is_(True), CatalogItem.uom != "lot").all()
        customers = _customers(db, terms, salespeople)
        _orders_pipeline(db, catalog, customers, terms)
        _activity_quotas(db, customers, salespeople)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

    db = SessionLocal()
    print("Row counts:")
    for name in sorted(Base.metadata.tables):
        print(f"  {name:32} {db.query(func.count()).select_from(Base.metadata.tables[name]).scalar()}")
    db.close()


if __name__ == "__main__":
    main()
