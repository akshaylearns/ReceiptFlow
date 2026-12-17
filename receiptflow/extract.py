"""Heuristics for English-language receipts. All results start as drafts."""

import re
from datetime import datetime
from decimal import Decimal
from typing import get_args

from .classifier import suggest
from .domain import Currency, Fields, Item

DATE = re.compile(
    r"\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}"
    r"|\d{1,2}[\s-]+[a-z]{3,9}[\s,-]+\d{4}|[a-z]{3,9}\s+\d{1,2},?\s+\d{4})\b",
    re.I,
)
REFERENCE = re.compile(
    r"\b(?:purchase\s*order|invoice|receipt|bill|order|po|inv)\s*"
    r"(?:(?:no\.?|number|id|ref)\s*[:#-]?|[:#])\s*([a-z0-9][\w/.-]{0,79})",
    re.I,
)
PRICE = re.compile(
    r"(?:^|\s|:|[₹$€£]|(?:INR|USD|EUR|GBP|AED|CAD|AUD|SGD|Rs\.?))"
    r"\s*([0-9][0-9,]*(?:\.\d{1,2})?)\s*(?:INR|USD|EUR|GBP|AED|CAD|AUD|SGD)?$",
    re.I,
)
SUMMARY = (
    ("subtotal", r"sub\s*total|net amount|taxable (?:value|amount)"),
    (
        "total",
        r"grand\s*total|invoice total|total (?:due|amount|payable|paid)|amount (?:due|paid|payable)|net (?:payable|total)|balance due|total",
    ),
    ("discount", r"discount|savings"),
    ("tax", r"tax|[cis]?gst|vat|sales tax|total tax"),
)


def read_date(line):
    line = re.sub(r"(\d{1,2})([A-Za-z]{3,9})(\d{4})\b", r"\1 \2 \3", line)
    match = DATE.search(line)
    if match:
        token = re.sub(r"[-/., ]+", " ", match[0])
        for fmt in (
            "%Y %m %d",
            "%d %m %Y",
            "%d %m %y",
            "%d %b %Y",
            "%d %B %Y",
            "%b %d %Y",
            "%B %d %Y",
            "%m %d %Y",
        ):
            try:
                return datetime.strptime(token, fmt).date()
            except ValueError:
                continue
    return None


def read_currency(text):
    code = re.search(r"\b(" + "|".join(get_args(Currency)) + r")\b", text.upper())
    if code:
        return code[0]
    for sign, currency in (("₹", "INR"), ("€", "EUR"), ("£", "GBP"), ("$", "USD")):
        if sign in text:
            return currency
    return "INR"


def extract(text: str) -> Fields:
    lines = [" ".join(line.split()) for line in text.splitlines() if line.strip()]
    fields = Fields(currency=read_currency(text))
    if re.search(r"\bpurchase\s*order\b|\bPO\s*(?:#|no\b)", text, re.I):
        fields.kind = "Purchase order"
    elif re.search(r"\binvoice\b", text, re.I):
        fields.kind = "Invoice"

    found = REFERENCE.search(text)
    if found:
        fields.number = found[1]
    explicit = re.search(
        r"^(?:vendor|seller|merchant|supplier|from)\s*:\s*(.+)$", text, re.I | re.M
    )
    if explicit:
        fields.vendor = explicit[1].strip()[:150]

    summary_seen = False
    tax_total = None
    for line in lines:
        lower = line.lower()
        if re.fullmatch(r"[a-z]{0,3}\s*[-—–_=]{2,}", lower):
            continue
        if not fields.date_issued and not lower.startswith(("due", "payment due")):
            fields.date_issued = read_date(line)
        if DATE.search(line) or REFERENCE.search(line):
            continue
        if re.match(
            r"^(?:tax invoice|invoice|receipt|purchase order|cash memo|bill|gstin|date|phone|tel|time|address|contact|www\.|vendor:|supplier:|seller:|merchant:|from:|order id|cashier|item\b.*(?:amount|price)|description\b.*(?:amount|price))",
            lower,
        ):
            continue
        match = PRICE.search(line)
        if not match:
            if not fields.vendor and re.search(r"[a-zA-Z]", line):
                fields.vendor = line[:150]
            continue
        amount = Decimal(match[1].replace(",", ""))
        if amount >= 10**10:
            continue
        label = re.sub(
            r"(?:rs\.?|inr|usd|eur|gbp|aed|cad|aud|sgd)\s*$",
            "",
            line[: match.start()].strip(),
            flags=re.I,
        ).strip(" :₹$€£-")
        key = next(
            (key for key, pattern in SUMMARY if re.match(rf"^(?:{pattern})\b", label, re.I)), None
        )
        if key:
            summary_seen = True
            if key == "tax":
                if label.lower().startswith("total tax"):
                    tax_total = amount
                else:
                    fields.tax += amount
            else:
                setattr(fields, key, amount)
        elif (
            not summary_seen
            and len(fields.items) < 200
            and re.search(r"[a-zA-Z]", label)
            and not re.match(
                r"^(?:card|cash|upi|change|visa|paid|balance|ref|transaction|account|table|qty|token|customer|store)\b",
                lower,
            )
        ):
            fields.items.append(Item(description=label[:180], amount=amount))
    if tax_total is not None:
        fields.tax = tax_total
    fields.category = suggest(fields)
    return Fields.model_validate(fields.model_dump())
