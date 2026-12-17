"""Editable business fields and the rules that guard verified expenses."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

Category = Literal["Software", "Travel", "Food & dining", "Office", "Utilities", "Other"]
Currency = Literal["INR", "USD", "EUR", "GBP", "AED", "CAD", "AUD", "SGD"]
Kind = Literal["Receipt", "Invoice", "Purchase order"]
Workspace = Literal["personal", "demo"]
Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2, allow_inf_nan=False)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Item(StrictModel):
    description: str = Field(min_length=1, max_length=180)
    amount: Money


class Fields(StrictModel):
    vendor: str = Field(default="", max_length=150)
    number: str = Field(default="", max_length=80)
    date_issued: date | None = None
    kind: Kind = "Receipt"
    currency: Currency = "INR"
    category: Category = "Other"
    items: list[Item] = Field(default_factory=list, max_length=200)
    subtotal: Money | None = None
    tax: Money = Decimal(0)
    discount: Money = Decimal(0)
    total: Money | None = None

    def issues(self) -> list[str]:
        errors = []
        if not self.vendor:
            errors.append("Enter a vendor.")
        if not self.date_issued:
            errors.append("Enter the document date.")
        if self.total is None:
            errors.append("Enter the total.")
        lines = sum((item.amount for item in self.items), Decimal(0))
        base = self.subtotal
        if self.items:
            if base is not None and base != lines:
                errors.append(f"Line items add up to {lines:,.2f}. Check the subtotal.")
            if base is None:
                base = lines
        if self.total is not None and base is not None:
            expected = base + self.tax - self.discount
            if expected != self.total:
                errors.append(
                    f"Subtotal plus tax minus discount is {expected:,.2f}. Check the total."
                )
        return errors


class Review(StrictModel):
    fields: Fields
    verify: bool = False
    version: int = Field(ge=1)
