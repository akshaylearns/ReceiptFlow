from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from receiptflow.main import create_app

SAMPLE = Path(__file__).resolve().parents[1] / "receiptflow/web/sample-invoice.png"
TEXT = b"Paper Trail Stationery\nInvoice # PT-2048\nDate: 16 Dec 2026\nPrinter paper 600.00\nTax 108.00\nTotal INR 708.00"
PERIOD = {"start": "2026-12-01", "end": "2026-12-31"}


@pytest.fixture()
def client(tmp_path):
    with TestClient(create_app("sqlite:///" + (tmp_path / "test.db").as_posix())) as c:
        yield c


def upload(c, data=TEXT, name="test.txt", workspace="personal"):
    return c.post("/api/documents", params={"workspace": workspace}, files={"file": (name, data)})


def save(c, doc, verify=True, **changes):
    return c.put(
        f"/api/documents/{doc['id']}",
        json={
            "version": doc["version"],
            "verify": verify,
            "fields": {**doc["fields"], **changes},
        },
    )


def test_complete_lifecycle(client):
    assert client.get("/").status_code == 200
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.get("/openapi.json").status_code == 200
    response = upload(client)
    assert response.status_code == 201
    doc = response.json()
    assert doc["fields"]["category"] == "Office"
    assert doc["status"] == "Needs review" and not doc["issues"]
    assert client.get("/api/reports", params=PERIOD).json()["total"] == 0
    assert len(client.get("/api/documents?q=paper").json()) == 1
    assert client.get("/api/documents?q=unknown").json() == []
    assert save(client, doc, total="710").status_code == 422
    updated = save(client, doc, tax="110", total="710").json()
    assert updated["status"] == "Verified"
    assert save(client, doc).status_code == 409
    summary = client.get("/api/reports", params=PERIOD).json()
    assert summary["total"] == 71000 and summary["tax"] == 11000
    assert summary["categories"] == {"Office": 71000}
    assert client.get("/api/reports", params={**PERIOD, "currency": "USD"}).json()["count"] == 0
    assert "710.00" in client.get("/api/reports.csv", params=PERIOD).text
    path = f"/api/documents/{doc['id']}"
    assert client.delete(path, params={"version": 1}).status_code == 409
    assert client.delete(path, params={"version": updated["version"]}).status_code == 204
    assert client.get(path).status_code == 404


def test_duplicates_cannot_inflate_reports(client):
    first = upload(client).json()
    repeated = upload(client, name="different.txt")
    assert repeated.status_code == 409
    assert repeated.json()["detail"]["id"] == first["id"]
    assert save(client, first).status_code == 200
    second = upload(client, TEXT + b"\nThank you!").json()
    assert second["duplicate_of"] == first["id"]
    assert save(client, second, number="pt2048").status_code == 409
    assert save(client, second, number="PT-2049").status_code == 200


def test_unreferenced_duplicate_and_rounding(client):
    doc = upload(client).json()
    assert save(client, doc, number="").status_code == 200
    second = upload(client, TEXT.replace(b"# PT-2048", b"")).json()
    assert second["duplicate_of"] == doc["id"]
    assert save(client, second, total="708.001").status_code == 422


def test_workspace_isolation_and_purchase_orders(client):
    demo = client.get("/api/documents?workspace=demo").json()
    assert len(demo) == 65
    assert sum(d["status"] == "Duplicate" for d in demo) == 1
    assert client.get(f"/api/documents/{demo[0]['id']}").status_code == 404
    assert not client.get("/api/documents").json()
    doc = upload(client).json()
    assert save(client, doc, kind="Purchase order").status_code == 200
    assert client.get("/api/reports", params=PERIOD).json()["count"] == 0
    assert upload(client, workspace="demo").status_code == 201


def test_invalid_inputs_and_cross_origin(client):
    assert upload(client, b"", "empty.png").status_code == 422
    assert upload(client, b"junk", "broken.pdf").status_code == 422
    assert upload(client, b"junk", "broken.jpg").status_code == 422
    assert upload(client, b"\x00binary", "binary.txt").status_code == 422
    assert upload(client, b"x", "script.exe").status_code == 422
    assert upload(client, b"x" * (10 * 1024 * 1024 + 1)).status_code == 422
    assert client.get("/api/reports?start=2026-01-02&end=2026-01-01").status_code == 422
    assert (
        client.post("/api/documents", headers={"Origin": "https://example.org"}).status_code == 403
    )


def test_drafts_must_be_reviewed_and_csv_is_safe(client):
    doc = upload(client, b"").status_code
    assert doc == 422
    doc = upload(client, b"Sample").json()
    assert save(client, doc).status_code == 422
    assert save(client, doc, verify=False, vendor="").status_code == 200
    doc = upload(client).json()
    assert save(client, doc, vendor="=SUM(1)", number=" +TEST").status_code == 200
    csv = client.get("/api/reports.csv", params=PERIOD).text
    assert "'=SUM(1)" in csv and "'+TEST" in csv


@pytest.mark.parametrize("fmt", ["png", "pdf"])
def test_real_scan_and_preview(client, fmt):
    data = SAMPLE.read_bytes()
    if fmt == "pdf":
        buf = BytesIO()
        with Image.open(SAMPLE) as page:
            page.save(buf, format="PDF", resolution=150)
        data = buf.getvalue()
    response = upload(client, data, "scan." + fmt)
    assert response.status_code == 201, response.text
    doc = response.json()
    assert "OCR" in doc["source"]
    assert doc["fields"]["vendor"] == "Paper Trail Stationery"
    assert doc["fields"]["date_issued"] == "2026-12-16"
    assert float(doc["fields"]["total"]) == 1652
    assert len(doc["fields"]["items"]) == 3
    assert not doc["issues"]
    preview = client.get(f"/api/documents/{doc['id']}/preview")
    assert preview.content.startswith(b"\x89PNG")
