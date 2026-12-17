"""ReceiptFlow's FastAPI entry point."""

import hashlib
import os
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Annotated, get_args
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import reader
from .demo import seed_demo
from .domain import Category, Currency, Kind, Review, Workspace
from .extract import extract
from .reports import expenses, export_csv, summarize
from .storage import Base, Document, conflicts, database, describe, identity, records

WEB = Path(__file__).with_name("web")


def create_app(url=None):
    url = url or os.getenv("DATABASE_URL", "sqlite:///data/receiptflow.db")
    engine = database(url)

    @asynccontextmanager
    async def lifespan(app):
        if url == "sqlite:///data/receiptflow.db":
            Path("data").mkdir(exist_ok=True)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            seed_demo(db)
        yield
        engine.dispose()

    app = FastAPI(title="ReceiptFlow API", version="1.0.0", lifespan=lifespan)
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver", "[::1]"]
    )

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        origin = request.headers.get("origin")
        if (
            request.method not in ("GET", "HEAD")
            and origin
            and urlsplit(origin).netloc != request.headers.get("host")
        ):
            return JSONResponse({"detail": "Cross-origin updates are disabled."}, status_code=403)
        length = request.headers.get("content-length", "0")
        if not length.isdigit() or int(length) > reader.MAX_BYTES + 65536:
            return JSONResponse({"detail": "Upload limit is 10 MB."}, status_code=413)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        if request.url.path == "/":
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
            )
        return response

    @app.exception_handler(reader.InvalidFile)
    async def bad_file(request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=422)

    def get_session():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    Db = Annotated[Session, Depends(get_session)]

    def get_doc(db, workspace, doc_id):
        doc = db.get(Document, doc_id)
        if not doc or doc.workspace != workspace:
            raise HTTPException(404, "Document not found in this workspace.")
        return doc

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(WEB / "index.html")

    @app.get("/api/health")
    def health(db: Db):
        db.execute(select(1))
        return {"status": "ok"}

    @app.get("/api/options")
    def options():
        return {
            "currencies": get_args(Currency),
            "categories": get_args(Category),
            "kinds": get_args(Kind),
        }

    @app.get("/api/documents")
    def documents(db: Db, workspace: Workspace = "personal", q: str = Query("", max_length=200)):
        rows = records(db, workspace)
        duplicates = conflicts(rows)
        return [
            describe(row, duplicates)
            for row in rows
            if not q or q.casefold() in (row.filename + " " + str(row.payload)).casefold()
        ]

    @app.post("/api/documents", status_code=201)
    def upload(file: UploadFile, db: Db, workspace: Workspace = "personal"):
        binary = file.file.read(reader.MAX_BYTES + 1)
        filename = Path((file.filename or "").replace("\\", "/")).name
        if len(filename) > 240 or "\x00" in filename:
            raise HTTPException(422, "Use a shorter filename.")
        digest = hashlib.sha256(binary).hexdigest()
        existing = select(Document.id).where(
            Document.workspace == workspace, Document.digest == digest
        )
        if found := db.scalar(existing):
            raise HTTPException(
                409, {"message": "This file is already in this workspace.", "id": found}
            )
        db.rollback()  # Don't hold a database connection while OCR runs.
        text, source, confidence, pages = reader.read(binary, filename)
        fields = extract(text)
        doc = Document(
            workspace=workspace,
            filename=filename,
            original=binary,
            digest=digest,
            raw_text=text,
            source=source,
            confidence=confidence,
            pages=pages,
            payload=fields.model_dump(mode="json"),
        )
        db.add(doc)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                409, {"message": "File already uploaded.", "id": db.scalar(existing)}
            )
        return describe(doc, conflicts(records(db, workspace)), detail=True)

    @app.get("/api/documents/{doc_id}")
    def document(doc_id: int, db: Db, workspace: Workspace = "personal"):
        doc = get_doc(db, workspace, doc_id)
        return describe(doc, conflicts(records(db, workspace)), detail=True)

    @app.get("/api/documents/{doc_id}/preview")
    def preview(doc_id: int, db: Db, workspace: Workspace = "personal", page: int = Query(1, ge=1)):
        doc = get_doc(db, workspace, doc_id)
        if page > doc.pages or doc.source in {"Text", "Sample"}:
            raise HTTPException(404, "No image for this page.")
        return Response(
            reader.preview_png(doc.original, doc.filename, page - 1), media_type="image/png"
        )

    @app.put("/api/documents/{doc_id}")
    def update(doc_id: int, review: Review, db: Db, workspace: Workspace = "personal"):
        doc = get_doc(db, workspace, doc_id)
        if review.version != doc.version:
            raise HTTPException(409, "This record changed. Reopen it before saving.")
        f = review.fields
        if review.verify and f.issues():
            raise HTTPException(422, " ".join(f.issues()))
        doc.payload = f.model_dump(mode="json")
        doc.verified = review.verify
        doc.verified_key = identity(f) if review.verify else None
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                409, "A matching document is already verified. Check the vendor and reference."
            )
        except StaleDataError:
            raise HTTPException(409, "This record changed. Reopen it before saving.")
        return describe(doc, conflicts(records(db, workspace)), detail=True)

    @app.delete("/api/documents/{doc_id}", status_code=204)
    def delete(doc_id: int, version: int, db: Db, workspace: Workspace = "personal"):
        doc = get_doc(db, workspace, doc_id)
        if doc.version != version:
            raise HTTPException(409, "This record changed. Reopen it before deleting.")
        db.delete(doc)
        try:
            db.commit()
        except StaleDataError:
            raise HTTPException(409, "This record changed. Reopen it before deleting.")
        return Response(status_code=204)

    def report_rows(
        db: Db,
        start: date,
        end: date,
        currency: Currency = "INR",
        workspace: Workspace = "personal",
    ):
        if end < start or start.year < 1900:
            raise HTTPException(422, "Choose a valid date range starting in 1900 or later.")
        return records(db, workspace), start, end, currency

    @app.get("/api/reports")
    def report(filters=Depends(report_rows)):
        rows, start, end, currency = filters
        result = summarize(expenses(rows, start, end, currency))
        prev_end = start - timedelta(days=1)
        prev_start = date.fromordinal(max(1, prev_end.toordinal() - (end - start).days))
        result["previous"] = summarize(expenses(rows, prev_start, prev_end, currency))["total"]
        return result

    @app.get("/api/reports.csv")
    def download(filters=Depends(report_rows)):
        rows, start, end, currency = filters
        return Response(
            export_csv(expenses(rows, start, end, currency)),
            media_type="text/csv",
            headers={
                "Content-Disposition": f'attachment; filename="receiptflow-{currency}-{start}-{end}.csv"'
            },
        )

    app.mount("/static", StaticFiles(directory=WEB), name="static")
    return app


app = create_app()
