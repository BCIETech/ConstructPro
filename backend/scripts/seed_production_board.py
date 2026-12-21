"""
Seed realistic Depo Wattana Phase 1 orders covering all 5 Production Board columns:
  1. Waiting Deposit      (2 orders – 30% deposit invoice unpaid)
  2. Ready to Produce     (2 orders – 30% deposit paid, ready to start)
  3. In Production        (2 orders – production started, 50% invoice issued)
  4. Ready for Delivery   (2 orders – 1 unplanned, 1 with Scheduled DN)
  5. Out for Delivery     (1 order  – DN marked Out for Delivery)

Usage (from backend/):
    uv run python scripts/seed_production_board.py
    uv run python scripts/seed_production_board.py --reset
"""

import argparse
import os
import sys

# Ensure backend/ is on sys.path when run as `python scripts/seed_production_board.py`
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.core.database import SessionLocal
from app.main import init_db
from app.models.entities import (
    AppUser,
    CatalogItem,
    Customer,
    DeliveryNote,
    DeliveryNoteLine,
    Invoice,
    Payment,
    PaymentTerm,
    Quotation,
    QuotationLine,
    SalesOrder,
    SalesOrderLine,
)
from app.services.sales_workflow_service import (
    DEFAULT_QUOTE_NOTES,
    add_days_ymd,
    bill_for_trigger,
    compute_doc_totals,
    generate_doc_number,
    log_activity,
    today_str,
)

SEED_TAG = "[SEED-PROD-BOARD]"


def _get_or_create_customer(db, name, company, phone, addr, prov, ctype, src, term_id, limit, salesperson):
    existing = db.query(Customer).filter(Customer.name == name, Customer.phone == phone).first()
    if existing:
        return existing
    c = Customer(
        name=name,
        company=company or None,
        phone=phone,
        address=addr,
        province=prov,
        customer_type=ctype,
        lead_source=src,
        default_payment_term_id=term_id,
        credit_limit=limit,
        salesperson=salesperson,
        notes=SEED_TAG,
    )
    db.add(c)
    db.flush()
    return c


def _make_order_from_quote(db, catalog_map, customer, salesperson, term_id, order_date, line_specs, vat=False, disc=0.0):
    q_date = add_days_ymd(order_date, -3)
    q_num = generate_doc_number(db, "QT", Quotation, "quotation_number", q_date)
    q_lines = []
    for idx, (code, w, h, qty, price, note) in enumerate(line_specs):
        ci = catalog_map[code]
        q_lines.append(
            QuotationLine(
                catalog_item_code=ci.code,
                item_name_kh=ci.name_kh,
                item_name_en=ci.name_en,
                uom=ci.uom,
                width_mm=w,
                height_mm=h,
                quantity=qty,
                unit_price=price if price is not None else ci.unit_price,
                note=note,
                sort_order=idx,
            )
        )
    tots = compute_doc_totals(q_lines, disc, vat)
    q = Quotation(
        quotation_number=q_num,
        version=1,
        customer_id=customer.id,
        salesperson=salesperson,
        payment_term_id=term_id,
        quote_date=q_date,
        valid_until_date=add_days_ymd(q_date, 15),
        site_address=customer.address,
        status="Converted",
        discount_percent=disc,
        discount_amount=tots["discount_amount"],
        vat_enabled=vat,
        tax_percent=10.0 if vat else 0.0,
        subtotal=tots["subtotal"],
        total_amount=tots["grand_total"],
        notes=f"{DEFAULT_QUOTE_NOTES}\n{SEED_TAG}",
        lines=q_lines,
    )
    db.add(q)
    db.flush()

    so_num = generate_doc_number(db, "SO", SalesOrder, "order_number", order_date)
    so = SalesOrder(
        order_number=so_num,
        quotation_id=q.id,
        customer_id=customer.id,
        order_date=order_date,
        requested_delivery_date=add_days_ymd(order_date, 14),
        salesperson=salesperson,
        payment_term_id=term_id,
        site_address=customer.address,
        discount_percent=disc,
        vat_enabled=vat,
        stage="Confirmed",
        notes=SEED_TAG,
        lines=[
            SalesOrderLine(
                catalog_item_code=l.catalog_item_code,
                item_name_kh=l.item_name_kh,
                item_name_en=l.item_name_en,
                uom=l.uom,
                width_mm=l.width_mm,
                height_mm=l.height_mm,
                quantity=l.quantity,
                delivered_qty=0,
                unit_price=l.unit_price,
                note=l.note,
                sort_order=l.sort_order,
            )
            for l in q_lines
        ],
    )
    db.add(so)
    db.flush()
    q.sales_order_id = so.id
    log_activity(db, order_date, f"{q.quotation_number} converted to Sales Order {so.order_number}", f"/orders/{so.id}")
    bill_for_trigger(db, so, "order", order_date)
    db.refresh(so)
    return so


def _pay_invoice(db, inv: Invoice, pay_date: str, method: str = "ABA Bank", ref: str = ""):
    rc_num = generate_doc_number(db, "RC", Payment, "receipt_number", pay_date)
    p = Payment(
        receipt_number=rc_num,
        invoice_id=inv.id,
        customer_id=inv.customer_id,
        payment_date=pay_date,
        amount=inv.amount,
        method=method,
        reference=ref or f"ABA-{inv.id:05d}",
        notes=SEED_TAG,
    )
    db.add(p)
    db.flush()
    log_activity(db, pay_date, f"Payment ${inv.amount:,.2f} received for {inv.invoice_number}", f"/invoices/{inv.id}")
    return p


def _start_production(db, so: SalesOrder, start_date: str):
    so.stage = "In Production"
    so.prod_start_date = start_date
    so.ready_date = add_days_ymd(start_date, 10)
    log_activity(db, start_date, f"{so.order_number} production started", f"/orders/{so.id}")
    bill_for_trigger(db, so, "production", start_date)
    db.refresh(so)


def _create_dn(db, so: SalesOrder, planned_date: str, driver: str, vehicle: str, status: str = "Scheduled"):
    dn_num = generate_doc_number(db, "DN", DeliveryNote, "dn_number", planned_date)
    dn = DeliveryNote(
        dn_number=dn_num,
        sales_order_id=so.id,
        customer_id=so.customer_id,
        planned_date=planned_date,
        driver=driver,
        vehicle=vehicle,
        delivery_address=so.site_address,
        status=status,
        lines=[DeliveryNoteLine(sales_order_line_id=l.id, quantity=l.quantity) for l in so.lines],
    )
    db.add(dn)
    db.flush()
    log_activity(db, planned_date, f"Delivery note {dn.dn_number} ({status}) for {so.order_number}", f"/deliveries/{dn.id}")
    return dn


def reset_seeded_data(db):
    seeded_orders = db.query(SalesOrder).filter(SalesOrder.notes == SEED_TAG).all()
    q_ids = [o.quotation_id for o in seeded_orders if o.quotation_id]
    for o in seeded_orders:
        db.delete(o)
    db.flush()
    if q_ids:
        for q in db.query(Quotation).filter(Quotation.id.in_(q_ids)).all():
            db.delete(q)
    db.commit()
    print(f"Cleared {len(seeded_orders)} previously seeded production board order(s).")


def seed_production_board(reset: bool = False):
    init_db()
    db = SessionLocal()
    try:
        if reset:
            reset_seeded_data(db)

        existing = db.query(SalesOrder).filter(SalesOrder.notes == SEED_TAG).count()
        if existing > 0:
            print(f"Production board already has {existing} seeded order(s). Run with --reset to re-seed.")
            return

        sales_user = db.query(AppUser).filter(AppUser.role == "Sales", AppUser.is_active == True).first()
        salesperson = sales_user.username if sales_user else "Rotha"

        terms = db.query(PaymentTerm).order_by(PaymentTerm.id.asc()).all()
        if not terms:
            # Ensure default terms exist via settings helper
            from app.api.v1.settings import get_payment_terms
            get_payment_terms(db)
            terms = db.query(PaymentTerm).order_by(PaymentTerm.id.asc()).all()
        t_standard = terms[0].id
        t_contractor = terms[1].id if len(terms) > 1 else terms[0].id

        catalog_map = {ci.code: ci for ci in db.query(CatalogItem).all()}
        today = today_str()

        # Customers
        c1 = _get_or_create_customer(db, "លោកស្រី ចាន់ សុភា", "", "098 765 444", "សង្កាត់និរោធ ខណ្ឌច្បារអំពៅ ភ្នំពេញ", "Phnom Penh", "Retail", "Facebook", t_standard, 0, salesperson)
        c2 = _get_or_create_customer(db, "លោក គឹម វុទ្ធី", "", "096 555 1212", "ខណ្ឌមានជ័យ ភ្នំពេញ", "Phnom Penh", "Retail", "Facebook", t_standard, 0, salesperson)
        c3 = _get_or_create_customer(db, "ក្រុមហ៊ុន ភ្នំពេញស្តារ សំណង់", "PP Star Construction Co., Ltd.", "012 456 789", "ផ្លូវ ៣៧១ សង្កាត់ចាក់អង្រែ ភ្នំពេញ", "Phnom Penh", "Contractor", "Referral", t_contractor, 40000, salesperson)
        c4 = _get_or_create_customer(db, "ក្រុមហ៊ុន អេស៊ីស៊ី ដេវេឡុបមិន", "ACC Development", "023 998 776", "ផ្លូវជាតិលេខ ៤ ពោធិ៍សែនជ័យ", "Phnom Penh", "Business", "Referral", t_contractor, 50000, salesperson)
        c5 = _get_or_create_customer(db, "Green Leaf Café", "Green Leaf Café (BKK1)", "015 888 120", "ផ្លូវ ២៧៨ BKK1 ភ្នំពេញ", "Phnom Penh", "Business", "Facebook", t_standard, 5000, salesperson)
        c6 = _get_or_create_customer(db, "លោក ឡុង វិបុល", "Angkor Riverside Resort", "063 965 888", "ផ្លូវស៊ីវុត្ថា ក្រុងសៀមរាប", "Siem Reap", "Business", "Facebook", t_standard, 60000, salesperson)
        c7 = _get_or_create_customer(db, "Sunrise Clinic", "Sunrise Clinic Co., Ltd.", "017 444 909", "ទួលគោក ភ្នំពេញ", "Phnom Penh", "Business", "Telegram", t_standard, 3000, salesperson)

        # 1. WAITING DEPOSIT (2 orders – 30% deposit invoice unpaid)
        _make_order_from_quote(
            db, catalog_map, c1, salesperson, t_standard, add_days_ymd(today, -2),
            [("KC-01", 3200, 0, 1, 190, "White ACP door"), ("KC-02", 2400, 0, 1, 150, "Glass shelf")],
        )
        _make_order_from_quote(
            db, catalog_map, c7, salesperson, t_standard, add_days_ymd(today, -1),
            [("GP-10", 3000, 2800, 4, 58, "Frosted band"), ("GD-10", 0, 0, 1, 850, "Clinic entrance")],
            vat=True,
        )

        # 2. READY TO PRODUCE (2 orders – 30% deposit paid, ready to click Start Production)
        so_r1 = _make_order_from_quote(
            db, catalog_map, c2, salesperson, t_standard, add_days_ymd(today, -3),
            [("SW-01", 1500, 1200, 8, 65, "Silver frame"), ("MN-01", 1500, 1200, 8, 18, "Grey net")],
        )
        _pay_invoice(db, so_r1.invoices[0], add_days_ymd(today, -2), "ABA Bank", "ABA-905120")

        so_r2 = _make_order_from_quote(
            db, catalog_map, c3, salesperson, t_contractor, add_days_ymd(today, -4),
            [("CW-01", 1200, 1500, 12, 78, "Tinted grey")],
            vat=True,
        )
        _pay_invoice(db, so_r2.invoices[0], add_days_ymd(today, -3), "ACLEDA Bank", "ACL-30411")

        # 3. IN PRODUCTION (2 orders – production started, 50% invoice issued)
        so_p1 = _make_order_from_quote(
            db, catalog_map, c3, salesperson, t_contractor, add_days_ymd(today, -9),
            [("SW-01", 1500, 1200, 20, 63, "Silver – project price"), ("MN-01", 1500, 1200, 20, 18, "Grey net")],
            vat=True,
        )
        _pay_invoice(db, so_p1.invoices[0], add_days_ymd(today, -8), "ACLEDA Bank", "ACL-21544")
        _start_production(db, so_p1, add_days_ymd(today, -6))

        so_p2 = _make_order_from_quote(
            db, catalog_map, c4, salesperson, t_contractor, add_days_ymd(today, -7),
            [("SW-01", 1500, 1500, 30, 65, "Grey tinted"), ("SD-01", 2400, 2400, 6, 92, "Black frame")],
            vat=True, disc=5.0,
        )
        _pay_invoice(db, so_p2.invoices[0], add_days_ymd(today, -6), "ABA Bank", "ABA-904410")
        _start_production(db, so_p2, add_days_ymd(today, -4))

        # 4. READY FOR DELIVERY (2 orders – 1 unplanned, 1 with Scheduled DN)
        so_d1 = _make_order_from_quote(
            db, catalog_map, c5, salesperson, t_standard, add_days_ymd(today, -10),
            [("GD-10", 0, 0, 1, 850, "Main entrance"), ("GP-10", 3000, 2700, 3, 58, "Frosted band")],
        )
        _pay_invoice(db, so_d1.invoices[0], add_days_ymd(today, -10), "ABA Bank", "ABA-904501")
        _start_production(db, so_d1, add_days_ymd(today, -9))
        _pay_invoice(db, so_d1.invoices[1], add_days_ymd(today, -5), "Wing", "WG-7781")
        so_d1.stage = "Ready for Delivery"
        so_d1.ready_on_date = add_days_ymd(today, -1)
        _create_dn(db, so_d1, add_days_ymd(today, 2), "Vannak", "2BA-4521", status="Scheduled")

        so_d2 = _make_order_from_quote(
            db, catalog_map, c1, salesperson, t_standard, add_days_ymd(today, -11),
            [("WD-01", 2200, 0, 2, 210, "Bedroom wardrobe, frosted glass")],
        )
        _pay_invoice(db, so_d2.invoices[0], add_days_ymd(today, -11), "Cash", "CASH-102")
        _start_production(db, so_d2, add_days_ymd(today, -10))
        so_d2.stage = "Ready for Delivery"
        so_d2.ready_on_date = today

        # 5. OUT FOR DELIVERY (1 order – DN marked Out for Delivery)
        so_out = _make_order_from_quote(
            db, catalog_map, c6, salesperson, t_standard, add_days_ymd(today, -14),
            [
                ("SK-08", 4000, 6000, 1, 120, "Laminated clear, white frame"),
                ("SW-01", 1800, 1500, 15, 65, "Champagne frame"),
                ("GD-10", 0, 0, 2, 850, "Lobby entrance"),
            ],
            vat=True, disc=3.0,
        )
        _pay_invoice(db, so_out.invoices[0], add_days_ymd(today, -13), "ABA Bank", "ABA-880045")
        _start_production(db, so_out, add_days_ymd(today, -12))
        _pay_invoice(db, so_out.invoices[1], add_days_ymd(today, -6), "ABA Bank", "ABA-901377")
        so_out.stage = "Ready for Delivery"
        so_out.ready_on_date = add_days_ymd(today, -1)
        _create_dn(db, so_out, today, "Pisey", "2AT-1180", status="In Transit")

        db.commit()
        print("Seeded 9 Production Board orders successfully:")
        print("  - Waiting Deposit:    2 orders")
        print("  - Ready to Produce:   2 orders")
        print("  - In Production:      2 orders")
        print("  - Ready for Delivery: 2 orders (1 unplanned, 1 scheduled DN)")
        print("  - Out for Delivery:   1 order  (ready to confirm delivered)")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed Depo Wattana Production Board test data")
    parser.add_argument("--reset", action="store_true", help="Remove previously seeded production board orders and re-seed")
    args = parser.parse_args()
    seed_production_board(reset=args.reset)
