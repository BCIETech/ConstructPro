"""Add another random batch of sales sample data. Different every run, safe to run again and again.

    cd backend && python scripts/seed_more_sample_data.py [--batches 3]

Each batch adds ~30 customers, ~40 quotations, ~23 orders (every stage) with delivery notes, invoices,
payments, and 30 follow-up notes. It reuses the builders from seed_sample_data.py but with an unseeded
random generator, and it skips the once-per-month quota/target rows (those are unique per month).
"""

import argparse
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # backend root, for `app`
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # sibling seed modules

import seed_sample_data as base
from app.core.database import Base, SessionLocal, engine
from app.models.entities import AppUser, CatalogItem, CustomerActivity
from app.services.sales_workflow_service import add_days_ymd, today_str


def _followups(db, customers):
    today = today_str()
    for c in customers:
        fu = add_days_ymd(today, base.rnd.randint(-5, 14)) if base.rnd.random() < 0.5 else None
        db.add(CustomerActivity(customer_id=c.id, kind=base.rnd.choice(["Call", "Visit", "Telegram", "Note"]), note=base.rnd.choice(base.CALL_NOTES),
                                follow_up_date=fu, done=bool(fu and fu < today and base.rnd.random() < 0.6), created_by=c.salesperson))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--batches", type=int, default=1, help="how many batches to add (default 1)")
    args = parser.parse_args()

    base.rnd = random.Random()  # new random data every run (the base script is pinned to seed 2026)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        base._users_and_catalog(db)
        terms = base._terms(db)
        salespeople = [u.username for u in db.query(AppUser).filter(AppUser.role == "Sales", AppUser.is_active.is_(True)).all()]
        catalog = db.query(CatalogItem).filter(CatalogItem.is_active.is_(True), CatalogItem.uom != "lot").all()
        for n in range(args.batches):
            customers = base._customers(db, terms, salespeople)
            base._orders_pipeline(db, catalog, customers, terms)
            _followups(db, customers)
            db.commit()
            print(f"Batch {n + 1}/{args.batches} added.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
