# ReceiptFlow

**Turn a receipt, invoice or purchase order into a searchable record.** ReceiptFlow reads a document, suggests an expense category and checks the arithmetic. A reviewer decides which receipts and invoices belong in spending reports.

[Run locally](#run-locally) · [Try the sample invoice](receiptflow/web/sample-invoice.png) · [Architecture and API](docs/ARCHITECTURE.md) · [Demo and interview guide](docs/DEMO.md)

The hosted deployment is private. You can run either edition on your computer without an account or an API key.

## Screenshots

The screenshots use fictional transactions from the demo workspace.

### Dashboard

See verified spending over time, category totals, and which recent documents still need review.

![ReceiptFlow dashboard with spending charts and recent documents with review statuses](docs/screenshots/overview.jpg)

### Invoice review

Compare the original invoice with the fields and line items extracted by OCR. Edit the details before verifying the document.

![Sample invoice beside editable vendor, date, category, and line-item fields](docs/screenshots/invoice-review.jpg)

### Reports

After the sample invoice is verified, the expense count rises from 31 to 32. Reports break down spending by vendor and can be exported as CSV.

![Reports showing 32 verified expenses, spending by vendor, and the Export CSV button](docs/screenshots/reports.jpg)

## Try it in a minute

1. [Start the app](#run-locally) and open the [local dashboard](http://127.0.0.1:8000). **Demo workspace** starts with 65 fictional transactions. **My workspace** starts empty.
2. Select **Upload document** and **Try a sample invoice**. Compare the scan with the extracted vendor, date, reference and three line items.
3. Change the tax from 252 to 250. The app flags the mismatch. Restore 252 and verify the record. Its total is ₹1,652.00.
4. Open **Reports**. Choose INR and a period including 16 December 2026 to see the sample. Export the verified rows as CSV.
5. Upload the same file again. ReceiptFlow links to the existing record. Use **Documents** to filter by status, type, category or a line-item keyword.

## What's included

| Capability | How it works |
| --- | --- |
| Document processing | Read text from digital PDFs, run OCR on scans and images, or accept UTF-8 text. |
| Expense classification | A six-class TF-IDF and logistic regression pipeline suggests a category from the vendor and item descriptions. |
| Review | Inspect the original or recognized text. Correct fields, add or remove items, save drafts and verify documents. |
| Reconciliation | Check item sums and subtotal plus tax minus discount. Flag matching references and reject repeat files. |
| Reporting | Compare periods, view categories and vendors, print a report or export CSV. Report currencies stay separate. |

### Two editions

| | Browser edition | Python application |
| --- | --- | --- |
| Processing | Tesseract.js and PDF.js in the browser | OpenCV, RapidOCR with PP-OCRv4 models, PDFium and FastAPI |
| Model | Exported vocabulary, weights and class labels | scikit-learn pipeline trained from the included examples |
| Storage | IndexedDB in this browser, including rendered previews | SQLite or PostgreSQL, including original file bytes |
| Access | [Local preview](#build-and-host-the-browser-edition) or private deployment | Single-user service on localhost |
| Purpose | On-device processing without a server API | Full REST API, persistent database and local processing |

The browser edition processes documents on the visitor's device. Browser storage can be cleared or evicted, and people sharing a browser profile can see its records. Both editions use the same responsive interface and separately implemented parsers, so OCR and extraction can differ. Neither requires an API key.

## Run locally

Use **64-bit Python 3.12**. Run commands from the repository root. Install dependencies once, then use the last command to start the app again.

### Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn receiptflow.main:app --host 127.0.0.1 --port 8000
```

### Linux or macOS

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m uvicorn receiptflow.main:app --host 127.0.0.1 --port 8000
```

Open the [dashboard](http://127.0.0.1:8000), [interactive API documentation](http://127.0.0.1:8000/docs) or [health endpoint](http://127.0.0.1:8000/api/health). Stop with Ctrl+C. The server creates `data/receiptflow.db` on first run. On minimal Linux systems, install the OpenCV system libraries listed in the Dockerfile.

The database contains original documents in plain form. Keep it outside cloud-synced folders for sensitive documents. Set `DATABASE_URL` in the shell to override the default, for example `sqlite:///C:/LocalData/receiptflow.db` with an existing parent directory. The two workspaces separate sample and personal data but provide no authentication. Keep the Python app bound to loopback.

### Docker Compose with PostgreSQL

With Docker running, generate a local password once, then start the services. Keep the same password while reusing the database volume.

```powershell
python -c "from pathlib import Path; import secrets; Path('.env').open('x').write('POSTGRES_PASSWORD=' + secrets.token_hex(24))"
docker compose up --build --wait
docker compose ps
```

Open [localhost on port 8000](http://127.0.0.1:8000). The database has no published port. Use `docker compose down` to stop the app and preserve its named database volume. This configuration uses a separate store from the direct SQLite setup.

## Verification

Run these in an activated virtual environment. Windows users can substitute `.\.venv\Scripts\python.exe` for `python`. Browser tests require Node.js 22 or newer.

```bash
python -m pytest -q
python -m ruff check receiptflow scripts tests
python -m ruff format --check receiptflow scripts tests
python -m scripts.evaluate
python -m scripts.build_site
node --test tests/browser.test.mjs
```

The PostgreSQL test runs only with `RECEIPTFLOW_TEST_POSTGRES` pointing to an empty, disposable PostgreSQL database. [GitHub Actions](.github/workflows/ci.yml) provisions one, runs the checks, uploads the static build artifact and tests Docker Compose separately.

### Measured results

| Evaluation | Result | Scope |
| --- | --- | --- |
| Expense category accuracy | 87.96% | Stratified five-fold cross-validation on 108 hand-written synthetic descriptions, 18 per class |
| Macro F1 | 0.8864 | Same out-of-fold predictions across the six categories |
| Majority-class baseline | 16.67% | Same balanced examples |
| Field exact matches | 50 of 50 | Vendor, reference, date, total and type on 10 labelled text fixtures |
| OCR integration | PNG and scanned PDF | The same generated invoice in two file formats, tested against expected fields |

The labelled transcripts bypass OCR. The checks measure a small, controlled dataset and cannot establish accuracy on real-world receipts. The [training examples](receiptflow/training.json), [labelled transcripts](benchmarks/receipts.json) and [evaluation code](scripts/evaluate.py) are included.

## Build and host the browser edition

```bash
python -m scripts.build_site
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Visit [the static preview](http://127.0.0.1:8080). The build verifies SHA-256 hashes for pinned OCR, language and PDF assets. It exports the trained model and generates sample records from a new in-memory database. The first build needs network access. Later builds can reuse the ignored `.assets/` cache.

For a private deployment, use an HTTPS host that restricts access to all pages and assets. Deploy **only the contents of `dist/`**. Keep the static directory structure, serve `.mjs` as JavaScript and allow same-origin workers and WebAssembly. GitHub Actions runs checks and builds a static artifact. It does not publish a website.

## Limits and privacy

- Designed for English printed documents with one document per file. Inputs are capped at 10 MB, five PDF pages, 20 megapixels per image, 60,000 text characters and 200 editable items.
- Numeric dates use day-first interpretation when ambiguous. Unmarked currency defaults to INR. Check both before verifying.
- A line amount represents the full item amount. The parser may miss multiple columns, handwriting, totals split across lines, unusual taxes, credits and discounts. Correct these manually. There is no foreign exchange conversion.
- Only verified receipts and invoices count toward reports. A purchase order is a commitment, so it stays out of expense totals.
- The REST service has no user accounts. For shared server deployment, add authentication, tenant-level authorization, rate limits, isolated document workers and monitored backups first.

## Credits

Inter is bundled under the [SIL Open Font License](receiptflow/web/Inter-LICENSE.txt). Browser OCR and PDF dependencies retain their license files in the static build. Vendor names and marks illustrate synthetic records. All sample transactions are fictional.
