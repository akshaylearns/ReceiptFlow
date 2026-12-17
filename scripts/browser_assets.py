"""Fetch pinned, redistributable browser OCR/PDF dependencies for static hosting."""

import json
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / ".assets"
LOCK = Path(__file__).with_name("browser-assets.json")
URLS = {
    "tesseract.min.js": "tesseract.js@6.0.1/dist/tesseract.min.js",
    "worker.min.js": "tesseract.js@6.0.1/dist/worker.min.js",
    "ocr-LICENSE.txt": "tesseract.js@6.0.1/LICENSE.md",
    "tesseract-core-lstm.wasm.js": "tesseract.js-core@6.1.2/tesseract-core-lstm.wasm.js",
    "core-LICENSE.txt": "tesseract.js-core@6.1.2/LICENSE",
    "eng.traineddata.gz": "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
    "pdf.min.mjs": "pdfjs-dist@5.4.624/legacy/build/pdf.min.mjs",
    "pdf.worker.min.mjs": "pdfjs-dist@5.4.624/legacy/build/pdf.worker.min.mjs",
    "pdf-LICENSE.txt": "pdfjs-dist@5.4.624/LICENSE",
}


def load(pair):
    name, url = pair
    dest = ASSETS / name
    if not dest.exists():
        ASSETS.mkdir(parents=True, exist_ok=True)
        with urlopen("https://cdn.jsdelivr.net/npm/" + url, timeout=90) as response:
            data = response.read()
        dest.write_bytes(data)
    print(name, dest.stat().st_size)
    return name, sha256(dest.read_bytes()).hexdigest()


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=5) as pool:
        hashes = dict(pool.map(load, URLS.items()))
    if not LOCK.exists():
        LOCK.write_text(json.dumps(hashes, indent=2) + "\n")
    elif hashes != json.loads(LOCK.read_text()):
        raise SystemExit("Unexpected browser dependency hash. Check the files in .assets.")
