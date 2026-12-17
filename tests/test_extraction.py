from datetime import date
from decimal import Decimal

import pytest

from receiptflow.domain import Fields, Item
from receiptflow.extract import extract, read_date


@pytest.mark.parametrize(
    "line", ["16Dec2026", "16/12/26", "2026-12-16", "16 December 2026", "Dec 16, 2026"]
)
def test_date_variants(line):
    assert read_date(line) == date(2026, 12, 16)


def test_gst_and_discount():
    fields = extract("""EE ——
Coastal Coffee
Receipt No: A-301
Date: 10/02/2026
Coffee 100.00
Lunch 900.00
Subtotal 1,000.00
CGST 25.00
SGST 25.00
Discount 50.00
Grand Total INR 1,000.00
Cash 2,000.00""")
    assert fields.vendor == "Coastal Coffee"
    assert fields.number == "A-301"
    assert fields.date_issued == date(2026, 2, 10)
    assert fields.category == "Food & dining"
    assert len(fields.items) == 2
    assert fields.tax == Decimal("50")
    assert fields.total == 1000
    assert fields.issues() == []


def test_order_and_unrecognized_fields():
    fields = extract(
        "Purchase Order # PO-23\nSupplier: Bright Office\n20/05/2026\nDesk 235.00\nTotal $235.00"
    )
    assert fields.kind == "Purchase order" and fields.currency == "USD"
    assert fields.number == "PO-23" and fields.vendor == "Bright Office"
    assert not fields.issues()
    assert len(extract("").issues()) == 3
    assert extract("Qzxv").category == "Other"


def test_item_subtotal_mismatch():
    f = Fields(
        vendor="A",
        date_issued=date.today(),
        items=[Item(description="Pen", amount="0.10")],
        subtotal="0.30",
        total="0.30",
    )
    assert "Line items" in f.issues()[0]
    f.items.append(Item(description="Paper", amount="0.20"))
    assert f.issues() == []
