"""Self-check: quotation items typed by hand. Run: python tests/test_custom_line.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.v1.sales_quotations import _build_quote_lines
from app.core.database import Base
from app.schemas.sales_phase1 import DocumentLineIn


def test_custom_line():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine)
    line = _build_quote_lines(db, [DocumentLineIn(catalog_item_code="CUSTOM", item_name=" Skylight ", uom="m", unit_price=10)])[0]
    assert (line.item_name_kh, line.item_name_en, line.uom) == ("Skylight", "Skylight", "m")
    try:
        _build_quote_lines(db, [DocumentLineIn(catalog_item_code="CUSTOM", item_name="  ")])
        raise AssertionError("a name is required")
    except HTTPException as e:
        assert e.status_code == 400


if __name__ == "__main__":
    test_custom_line(); print("ok")
