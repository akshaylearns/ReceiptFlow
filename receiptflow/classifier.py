"""Train a small supervised baseline in memory. No downloaded pickle files."""

import json
from functools import lru_cache
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

from .domain import Fields


def examples():
    groups = json.loads(Path(__file__).with_name("training.json").read_text(encoding="utf-8"))
    return [(sample, label) for label, samples in groups.items() for sample in samples]


def train(rows):
    texts, labels = zip(*rows)
    return make_pipeline(
        TfidfVectorizer(sublinear_tf=True, ngram_range=(1, 2)),
        LogisticRegression(alpha=1 / 6, max_iter=500, random_state=42),
    ).fit(texts, labels)


@lru_cache(maxsize=1)
def model():
    return train(examples())


def suggest(fields: Fields) -> str:
    text = " ".join([fields.vendor, *(item.description for item in fields.items)])
    pipeline = model()
    scores = pipeline.predict_proba([text])[0]
    return str(pipeline.classes_[scores.argmax()]) if scores.max() >= 0.24 else "Other"
