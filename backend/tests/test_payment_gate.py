"""Self-check for the payment gate. Run: python tests/test_payment_gate.py (or pytest)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from types import SimpleNamespace as NS
from app.services.sales_workflow_service import _normalize_trigger, payment_gate

MS = [
    {"label": "Deposit", "trigger": "order", "percent": 30.0},
    {"label": "On delivery", "trigger": "delivery", "percent": 70.0},
]


def order(stage="Confirmed", invoices=(), delivered=0):
    line = NS(uom="pcs", width_mm=0, height_mm=0, quantity=1, unit_price=1000.0, delivered_qty=delivered)
    return NS(stage=stage, lines=[line], invoices=list(invoices), discount_percent=0, vat_enabled=False, vat_percent=10)


def inv(idx, amount, paid):
    return NS(id=idx + 1, milestone_index=idx, amount=amount, voided=False, due_date="2999-01-01",
              payments=[NS(amount=paid)] if paid else [])


def test_trigger():
    assert _normalize_trigger("Before delivery") == "pre_delivery"
    assert _normalize_trigger("On delivery") == "delivery"


def test_gate():
    assert payment_gate(order(), MS)["blocked"]  # not invoiced
    assert payment_gate(order(invoices=[inv(0, 300, 100)]), MS)["blocked"]  # partial
    assert not payment_gate(order(invoices=[inv(0, 300, 300)]), MS)["blocked"]  # paid
    assert payment_gate(order(invoices=[inv(0, 200, 200)]), MS)["blocked"]  # invoice below milestone amount
    g = payment_gate(order("In Production", [inv(0, 300, 300)], delivered=1), MS)
    assert not g["blocked"] and [p["label"] for p in g["pending"]] == ["On delivery"]  # delivery never blocks
    assert payment_gate(order(), MS, hide_prices=True)["pending"][0]["amount"] is None
    assert not payment_gate(order(), [{"label": "Zero", "trigger": "order", "percent": 0.0}])["blocked"]  # 0% never blocks
    pre = MS[:1] + [{"label": "Before delivery", "trigger": "pre_delivery", "percent": 20.0}]
    assert not payment_gate(order("In Production", [inv(0, 300, 300)]), pre)["blocked"]  # not due yet
    assert payment_gate(order("Ready for Delivery", [inv(0, 300, 300)]), pre)["blocked"]  # due at Ready for Delivery


if __name__ == "__main__":
    test_trigger(); test_gate(); print("ok")
