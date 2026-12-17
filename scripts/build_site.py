"""Build a static, browser-only edition from the shared UI and trained model."""

import json
from datetime import date
from shutil import copy2, copytree
from typing import get_args

from sqlalchemy.orm import Session

from receiptflow.classifier import model
from receiptflow.demo import seed_demo
from receiptflow.domain import Category, Currency, Kind
from receiptflow.storage import Base, database, describe, records
from scripts.browser_assets import ASSETS, LOCK, ROOT, URLS, load


def build():
    target = ROOT / "dist"
    static = target / "static"
    static.mkdir(parents=True, exist_ok=True)
    if dict(map(load, URLS.items())) != json.loads(LOCK.read_text()):
        raise ValueError("Browser asset checksum mismatch")
    for name in URLS:
        copy2(ASSETS / name, static / name)
    for item in (ROOT / "receiptflow/web").iterdir():
        if item.name == "index.html":
            copy2(item, target / item.name)
        elif item.name != "api.js":
            copy2(item, static / item.name)
    copytree(ROOT / "browser", static, dirs_exist_ok=True)
    engine = database("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        seed_demo(db)
        docs = [describe(row, {}, detail=True) for row in records(db, "demo")]
    vectorizer, classifier = model().steps[0][1], model().steps[1][1]
    data = {
        "today": date.today().isoformat(),
        "examples": docs,
        "options": {
            "categories": get_args(Category),
            "kinds": get_args(Kind),
            "currencies": get_args(Currency),
        },
        "model": {
            "vocab": {t: int(i) for t, i in vectorizer.vocabulary_.items()},
            "idf": vectorizer.idf_.tolist(),
            "weights": classifier.coef_.tolist(),
            "bias": classifier.intercept_.tolist(),
            "classes": classifier.classes_.tolist(),
        },
    }
    (static / "dataset.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"Built {target} with {len(docs)} sample documents.")


if __name__ == "__main__":
    build()
