"""One transaction per mutation. Originals and fields live in the same database."""

import hashlib
import re
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, LargeBinary, String, UniqueConstraint, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from sqlalchemy.pool import StaticPool

from .domain import Fields


class Base(DeclarativeBase):
    pass


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (
        UniqueConstraint("workspace", "digest"),
        UniqueConstraint("workspace", "verified_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    workspace: Mapped[str] = mapped_column(String(12), index=True)
    filename: Mapped[str] = mapped_column(String(240))
    original: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    digest: Mapped[str] = mapped_column(String(64))
    source: Mapped[str]
    raw_text: Mapped[str] = mapped_column(deferred=True)
    pages: Mapped[int] = mapped_column(default=1)
    confidence: Mapped[float | None]
    payload: Mapped[dict] = mapped_column(JSON)
    verified_key: Mapped[str | None] = mapped_column(String(64))
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(default=lambda: datetime.now(timezone.utc))
    version: Mapped[int] = mapped_column(default=1)
    __mapper_args__ = {"version_id_col": version}

    @property
    def fields(self):
        return Fields.model_validate(self.payload)


class Seed(Base):
    __tablename__ = "seeds"
    name: Mapped[str] = mapped_column(String(40), primary_key=True)


def database(url):
    options = {}
    if url.startswith("sqlite"):
        options["connect_args"] = {"check_same_thread": False}
        if url.endswith(":memory:"):
            options["poolclass"] = StaticPool
    return create_engine(url, **options)


def normalized(value):
    return re.sub(r"[\W_]+", "", value.casefold())


def identity(fields):
    """Business key for a numbered document, with a date/amount fallback."""
    vendor = normalized(fields.vendor)
    number = normalized(fields.number)
    if not vendor:
        return None
    group = "order" if fields.kind == "Purchase order" else "expense"
    if number:
        key = f"{group}|{vendor}|ref|{number}"
    elif fields.date_issued and fields.total is not None:
        key = f"{group}|{vendor}|{fields.date_issued}|{fields.currency}|{fields.total:.2f}"
    else:
        return None
    return hashlib.sha256(key.encode()).hexdigest()


def records(session: Session, workspace):
    return session.scalars(
        select(Document).where(Document.workspace == workspace).order_by(Document.id.desc())
    ).all()


def conflicts(rows):
    """Prefer a verified record, then the oldest draft, as the original."""
    seen = {}
    result = {}
    for row in sorted(rows, key=lambda d: (not d.verified, d.id)):
        key = identity(row.fields)
        if key and key in seen:
            result[row.id] = seen[key]
        elif key:
            seen[key] = row.id
    return result


def describe(doc, duplicates, *, detail=False):
    fields = doc.fields
    match = duplicates.get(doc.id)
    result = {
        "id": doc.id,
        "filename": doc.filename,
        "version": doc.version,
        "fields": doc.payload,
        "issues": fields.issues(),
        "duplicate_of": match,
        "status": "Verified" if doc.verified else ("Duplicate" if match else "Needs review"),
        "source": doc.source,
        "pages": doc.pages,
        "confidence": doc.confidence,
        "created_at": doc.created_at.replace(tzinfo=timezone.utc).isoformat(),
    }
    if detail:
        result["raw_text"] = doc.raw_text
    return result
