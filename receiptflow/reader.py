"""Decode uploads, extract native PDF text and run local OCR on scans."""

from functools import lru_cache
from io import BytesIO
from pathlib import Path
from threading import Lock

import cv2
import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 20_000_000
MAX_PAGES = 5
_pdf_lock = Lock()  # PDFium is not thread-safe.
_ocr_lock = Lock()


class InvalidFile(ValueError):
    pass


@lru_cache(maxsize=1)
def _engine():
    from rapidocr_onnxruntime import RapidOCR

    return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)


def _ocr(image):
    image.thumbnail((2200, 2200))
    pixels = cv2.cvtColor(np.asarray(image.convert("RGB")), cv2.COLOR_RGB2BGR)
    if max(pixels.shape[:2]) < 1000:
        pixels = cv2.resize(pixels, None, fx=1.6, fy=1.6, interpolation=cv2.INTER_CUBIC)
    with _ocr_lock:
        result, _ = _engine()(pixels)
    # OCR emits one box per span. Rejoin adjacent columns on each baseline.
    rows = []
    scores = []
    for box, value, score in sorted(
        result or [], key=lambda span: np.mean(np.array(span[0])[:, 1])
    ):
        x, y = np.mean(np.array(box), axis=0)
        height = max(p[1] for p in box) - min(p[1] for p in box)
        if not rows or abs(rows[-1][0] - y) > height * 0.55:
            rows.append((y, []))
        rows[-1][1].append((x, value))
        scores.append(float(score))
    return "\n".join(" ".join(v for _, v in sorted(row)) for _, row in rows), scores


def _image(data):
    try:
        with Image.open(BytesIO(data), formats=["PNG", "JPEG", "WEBP"]) as img:
            if img.width * img.height > MAX_PIXELS or max(img.size) > 16000:
                raise InvalidFile("Image exceeds 20 megapixels or 16,000 pixels on one side.")
            return ImageOps.exif_transpose(img).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise InvalidFile("This image could not be decoded.") from exc


def _pdf_page(data, index, *, preview=False):
    with _pdf_lock:
        try:
            with pdfium.PdfDocument(data) as pdf:
                count = len(pdf)
                if not 1 <= count <= MAX_PAGES or not 0 <= index < count:
                    raise InvalidFile("Choose a PDF with 1–5 pages.")
                page = pdf[index]
                if not preview:
                    text = page.get_textpage().get_text_range().strip()
                    if len(text) >= 24:
                        return text, count
                width, height = page.get_size()
                if min(width, height) <= 0:
                    raise InvalidFile("Invalid PDF page dimensions.")
                scale = min(3.0, 2200 / max(width, height))
                return page.render(scale=scale).to_pil().copy(), count
        except (pdfium.PdfiumError, IndexError, OverflowError, OSError) as exc:
            raise InvalidFile("Use a readable, unencrypted PDF.") from exc


def read(data: bytes, filename: str):
    ext = Path(filename).suffix.lower()
    scores = []
    pages = 1
    if not data or len(data) > MAX_BYTES:
        raise InvalidFile("Choose a nonempty file up to 10 MB.")
    if ext == ".txt":
        try:
            text = data.decode("utf-8-sig")
        except UnicodeError as exc:
            raise InvalidFile("Text files must be UTF-8.") from exc
        source = "Text"
    elif ext == ".pdf":
        chunks = []
        page = 0
        source = "PDF text"
        while page < pages:
            content, pages = _pdf_page(data, page)
            if not isinstance(content, str):
                content, confidence = _ocr(content)
                scores.extend(confidence)
                source = "PDF + OCR"
            chunks.append(content)
            page += 1
        text = "\n".join(chunks)
    elif ext in {".png", ".jpg", ".jpeg", ".webp"}:
        text, scores = _ocr(_image(data))
        source = "Image OCR"
    else:
        raise InvalidFile("Choose a PDF, JPG, PNG, WebP or TXT file.")
    if "\x00" in text or len(text) > 60_000:
        raise InvalidFile("Use a document with up to 60,000 text characters and no binary data.")
    confidence = round(100 * sum(scores) / len(scores), 1) if scores else None
    return text.strip(), source, confidence, pages


def preview_png(data, filename, page):
    if filename.lower().endswith(".pdf"):
        image, _ = _pdf_page(data, page, preview=True)
    else:
        image = _image(data)
    image.thumbnail((1400, 1800))
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()
