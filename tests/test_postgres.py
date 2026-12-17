"""Optional smoke test. Point only at an empty, disposable test database."""

import os

import pytest
from fastapi.testclient import TestClient

from receiptflow.main import create_app

URL = os.getenv("RECEIPTFLOW_TEST_POSTGRES")


@pytest.mark.skipif(not URL, reason="No disposable PostgreSQL test database configured")
def test_postgres_persistence():
    with TestClient(create_app(URL)) as client:
        doc = client.post(
            "/api/documents", files={"file": ("case.txt", b"Cafe\n2026-01-01\nTotal 50.00")}
        ).json()
        response = client.put(
            f"/api/documents/{doc['id']}",
            json={
                "fields": doc["fields"],
                "version": doc["version"],
                "verify": True,
            },
        )
        assert response.status_code == 200
    with TestClient(create_app(URL)) as client:
        report = client.get("/api/reports?start=2026-01-01&end=2026-01-31").json()
        assert report["total"] == 5000
        assert client.delete(f"/api/documents/{doc['id']}?version=2").status_code == 204
