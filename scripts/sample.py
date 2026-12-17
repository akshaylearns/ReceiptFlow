"""Typeset a fixed synthetic scan so the OCR and review flow can be exercised."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def render():
    page = Image.new("RGB", (1120, 1220), "white")
    pen = ImageDraw.Draw(page)

    def line(y, text, size=36, bold=False, x=80):
        try:
            font = ImageFont.truetype("arialbd.ttf" if bold else "arial.ttf", size)
        except OSError:
            font = ImageFont.truetype("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size)
        pen.text((x, y), text, font=font, fill="#192541")

    pen.rectangle((0, 0, 1120, 24), fill="#3158e4")
    line(90, "Paper Trail Stationery", 58, True)
    line(225, "Invoice # PT-2048", 40, True)
    line(300, "Date: 16 Dec 2026")
    for y in (415, 720, 950):
        pen.line((80, y, 1040, y), width=3, fill="#a0aabd")
    for y, label, amount in [
        (470, "Printer paper", "600.00"),
        (550, "Notebooks", "300.00"),
        (630, "Ink cartridge", "500.00"),
        (780, "Subtotal", "1400.00"),
        (860, "Tax", "252.00"),
        (1010, "Total INR", "1652.00"),
    ]:
        line(y, label, 40, y == 1010)
        line(y, amount, 40, y == 1010, 800)
    return page


if __name__ == "__main__":
    render().save(Path(__file__).resolve().parents[1] / "receiptflow/web/sample-invoice.png")
