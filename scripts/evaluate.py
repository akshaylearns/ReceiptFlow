"""Reproduce classifier cross-validation and field exact-match measurements."""

import json
from collections import Counter

from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold

from receiptflow.classifier import examples, train
from receiptflow.extract import extract
from scripts.browser_assets import ROOT


def evaluate():
    rows = examples()
    labels = [label for _, label in rows]
    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    predictions = [""] * len(rows)
    for fit, test in folds.split(rows, labels):
        pipeline = train([rows[i] for i in fit])
        scores = pipeline.predict_proba([rows[i][0] for i in test])
        for i, score in zip(test, scores):
            predictions[i] = pipeline.classes_[score.argmax()] if score.max() >= 0.24 else "Other"
    print(f"5-fold cross-validation on {len(rows)} synthetic descriptions")
    print(f"Accuracy: {accuracy_score(labels, predictions):.2%}")
    print(f"Macro F1: {f1_score(labels, predictions, average='macro'):.4f}")
    print(f"Majority class baseline: {max(Counter(labels).values()) / len(rows):.2%}")

    fixtures = json.loads((ROOT / "benchmarks/receipts.json").read_text(encoding="utf-8"))
    correct = Counter()
    for example in fixtures:
        result = extract(example["input"]).model_dump(mode="json")
        for name, value in example.items():
            if name != "input":
                correct[name] += result[name] == value
    print(f"Field exact matches on {len(fixtures)} synthetic transcripts, excluding OCR")
    for name, count in correct.items():
        print(f"{name}: {count}/{len(fixtures)}")


if __name__ == "__main__":
    evaluate()
