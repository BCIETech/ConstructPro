"""Self-check for sales targets. Run: python tests/test_targets.py (or pytest)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1 import sales_users as su
from app.core.database import Base
from app.models.entities import AppUser, MonthlyTeamTarget
from app.schemas.sales_phase1 import QuotaBatchUpdate


def test_next_month_and_team_sum():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine)
    boss = AppUser(username="boss", full_name="Boss", role="Admin")
    sales = [AppUser(username=n, full_name=n, role="Sales", monthly_quota=100.0) for n in ("a", "b")]
    db.add_all([boss, *sales])
    db.commit()
    real_today, real_perm = su.today_str, su.require_permission
    su.today_str, su.require_permission = lambda: "2026-12-22", lambda *_: None
    try:
        def put(month):
            su.update_quotas(QuotaBatchUpdate(month=month, quotas=[{"username": "a", "monthly_quota": 500}]), db, boss)

        put("2027-01")  # next month, across the year end
        assert sales[0].monthly_quota == 100.0  # default untouched
        try:
            put("2032-01")
            raise AssertionError("more than 5 years ahead must be rejected")
        except HTTPException as e:
            assert e.status_code == 400
        db.add(MonthlyTeamTarget(month="2027-01", target=9999))  # stored company target is ignored
        db.add(MonthlyTeamTarget(month="2026-12", target=9999))
        db.commit()
        rows = su.get_target_history(None, None, "2026-12", "2027-01", db, boss)
        assert [(h.month, h.team_target, h.achieved) for h in rows] == [("2027-01", 600.0, 0.0), ("2026-12", 200.0, 0.0)]
        put("2027-06")  # any later month can be set, and history reaches it
        assert su.get_target_history(None, None, "2026-12", "latest", db, boss)[0].month == "2027-06"
        assert su.build_target_summary(db, boss).team_target == 200.0
    finally:
        su.today_str, su.require_permission = real_today, real_perm


if __name__ == "__main__":
    test_next_month_and_team_sum(); print("ok")
