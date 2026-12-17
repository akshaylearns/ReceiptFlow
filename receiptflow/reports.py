"""Reports and CSV exports share exactly the same inclusion criteria."""

import csv
import io
from collections import defaultdict
from decimal import Decimal


def expenses(rows, start, end, currency):
    selected = []
    for row in rows:
        if not row.verified:
            continue
        fields = row.fields
        if (
            fields.kind != "Purchase order"
            and fields.currency == currency
            and start <= fields.date_issued <= end
        ):
            selected.append(fields)
    return sorted(selected, key=lambda f: f.date_issued, reverse=True)


def summarize(items):
    categories = defaultdict(int)
    daily = defaultdict(int)
    vendors = defaultdict(int)
    for item in items:
        cents = int(item.total * 100)
        categories[item.category] += cents
        daily[item.date_issued.isoformat()] += cents
        vendors[item.vendor] += cents
    return {
        "count": len(items),
        "total": sum(daily.values()),
        "tax": int(sum((f.tax for f in items), Decimal(0)) * 100),
        "categories": dict(categories),
        "daily": dict(daily),
        "vendors": dict(vendors),
    }


def safe_cell(value):
    # Guard against spreadsheet programs interpreting untrusted text as formulas.
    return (
        "'" + value
        if value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(("\r", "\n", "\t"))
        else value
    )


def export_csv(items):
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Date",
            "Vendor",
            "Type",
            "Reference",
            "Category",
            "Currency",
            "Subtotal",
            "Tax",
            "Discount",
            "Total",
        ]
    )
    for f in items:
        writer.writerow(
            [
                f.date_issued,
                safe_cell(f.vendor),
                f.kind,
                safe_cell(f.number),
                f.category,
                f.currency,
                "" if f.subtotal is None else f"{f.subtotal:.2f}",
                f"{f.tax:.2f}",
                f"{f.discount:.2f}",
                f"{f.total:.2f}",
            ]
        )
    return buffer.getvalue().encode("utf-8-sig")
