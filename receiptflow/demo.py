"""Fictional transactions in an isolated, editable workspace."""

import hashlib
from datetime import date, timedelta
from decimal import Decimal

from .domain import Fields, Item
from .storage import Document, Seed, identity

VENDORS = [
    ("Figma", "Software", "Professional design seats", "Invoice"),
    ("Uber", "Travel", "Business trip fare", "Receipt"),
    ("Swiggy", "Food & dining", "Team lunch", "Receipt"),
    ("Amazon", "Office", "Printer paper and ink", "Invoice"),
    ("Airtel", "Utilities", "Fiber broadband", "Invoice"),
    ("Notion", "Software", "Workspace subscription", "Invoice"),
    ("IndiGo", "Travel", "Flight ticket", "Receipt"),
    ("Starbucks", "Food & dining", "Coffee and sandwiches", "Receipt"),
    ("IKEA", "Office", "Office furniture", "Invoice"),
    ("GitHub", "Software", "Team subscription", "Invoice"),
    ("Slack", "Software", "Team plan", "Invoice"),
    ("Dropbox", "Software", "Cloud storage", "Invoice"),
]
# Increasing day offsets. Each tuple holds days ago, vendor, rupees and state.
RECENT = [
    (0, 0, "2499", "review"),
    (0, 1, "684.50", "verified"),
    (1, 3, "3240", "verified"),
    (1, 2, "1250", "review"),
    (2, 5, "1650", "verified"),
    (2, 4, "1199", "verified"),
    (3, 7, "920", "verified"),
    (3, 9, "1860", "duplicate"),
    (4, 9, "1860", "verified"),
    (4, 8, "4500", "order"),
    (5, 6, "4860", "verified"),
    (6, 2, "1300", "verified"),
]
HISTORY = [
    (10, 2450),
    (1, 850),
    (0, 3200),
    (8, 1760),
    (7, 590),
    (11, 980),
    (6, 3970),
    (2, 1270),
    (4, 820),
    (9, 1880),
    (3, 2690),
    (5, 1390),
    (1, 550),
    (0, 2450),
    (7, 980),
    (6, 3560),
    (3, 1800),
    (2, 760),
    (10, 1460),
    (4, 650),
    (8, 850),
    (11, 1220),
    (1, 510),
]


def seed_demo(session):
    if session.get(Seed, "examples-v1"):
        return
    session.add(Seed(name="examples-v1"))
    entries = RECENT + [(i + 7, v, str(a), "verified") for i, (v, a) in enumerate(HISTORY)]
    entries += [
        (i + 30, v, str(int(a * 0.84)), "verified")
        for i, (v, a) in enumerate(HISTORY + HISTORY[:7])
    ]
    for index, (days, v, price, state) in reversed(list(enumerate(entries))):
        vendor, category, description, kind = VENDORS[v]
        issued = date.today() - timedelta(days=days)
        number = f"{vendor[:3].upper()}-{4821 - index}"
        if state == "duplicate":
            number = "GIT-4813"
            issued -= timedelta(days=1)
        if state == "order":
            kind = "Purchase order"
        amount = Decimal(price)
        subtotal = amount - 50 if state == "review" and v == 2 else amount
        fields = Fields(
            vendor=vendor,
            category=category,
            date_issued=issued,
            number=number,
            kind=kind,
            total=amount,
            subtotal=subtotal,
            items=[Item(description=description, amount=subtotal)],
        )
        text = (
            f"{vendor}\n{kind} # {number}\nDate: {issued}\n\n"
            f"{description}    {subtotal:.2f}\n\nSubtotal    {subtotal:.2f}\n"
            f"Tax    {amount - subtotal:.2f}\nTotal INR    {amount:.2f}\n\n"
            f"Sample document {index + 1}"
        )
        data = text.encode()
        verified = state in {"verified", "order"}
        session.add(
            Document(
                workspace="demo",
                filename=f"{number}.txt",
                original=data,
                digest=hashlib.sha256(data).hexdigest(),
                source="Sample",
                raw_text=text,
                payload=fields.model_dump(mode="json"),
                verified=verified,
                verified_key=identity(fields) if verified else None,
            )
        )
    session.commit()
