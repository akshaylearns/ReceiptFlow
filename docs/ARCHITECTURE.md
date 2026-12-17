# Architecture and REST contract

## Processing path

```mermaid
flowchart LR
    UI[Browser UI] --> A[FastAPI]
    A --> H[SHA-256 file check]
    H --> R[PDF text or OCR]
    R --> P[Field parser]
    P --> M[Category model]
    M --> D[Draft]
    D --> V[Human review]
    V --> C{Checks pass?}
    C -->|No| V
    C -->|Yes| S[(Verified record)]
    S --> E[Reports and CSV]
```

The browser build replaces the REST adapter with a browser adapter. It uses IndexedDB transactions, PDF.js, Tesseract.js and coefficients exported from the Python classifier. A separate build step generates only the example workspace, with dates relative to a visitor's first load.

## Code map

| File | Responsibility |
| --- | --- |
| [main.py](../receiptflow/main.py) | App factory, HTTP routes, upload limits, local host checks and error responses |
| [reader.py](../receiptflow/reader.py) | PDF text extraction, rasterization, image orientation, OCR and box grouping |
| [extract.py](../receiptflow/extract.py) | English field labels, date parsing, amounts, references and candidate line items |
| [classifier.py](../receiptflow/classifier.py) | TF-IDF features and logistic regression |
| [domain.py](../receiptflow/domain.py) | Validation models and arithmetic checks |
| [storage.py](../receiptflow/storage.py) | SQLAlchemy schema, version checks and duplicate keys |
| [reports.py](../receiptflow/reports.py) | Filters, exact totals and spreadsheet-safe CSV |
| [web](../receiptflow/web/) | Shared UI, forms, charts and HTTP adapter |
| [browser](../browser/) | Device-local alternative for the hosted edition |
| [build_site.py](../scripts/build_site.py) | Static packaging, synthetic records and model export |

## API

Start the app, then use [Swagger UI](http://127.0.0.1:8000/docs) for executable requests. The default workspace is `personal`. Add `?workspace=demo` to work with sample records. The workspace is a data partition, not a security boundary.

| Method | Route | Use |
| --- | --- | --- |
| GET | `/api/health` | Check the server and DB connection |
| GET | `/api/options` | List allowed currencies, categories and document types |
| POST | `/api/documents` | Send one multipart field named `file` and receive a draft |
| GET | `/api/documents?q=coffee` | Search record fields and filenames |
| GET | `/api/documents/{id}` | Fetch fields, raw text, status, warnings and version |
| GET | `/api/documents/{id}/preview?page=1` | Fetch a raster preview of a PDF or image |
| PUT | `/api/documents/{id}` | Send fields, the latest version and a verify flag |
| DELETE | `/api/documents/{id}?version=1` | Remove the document and original file |
| GET | `/api/reports` | Summarize verified spending for inclusive start and end dates |
| GET | `/api/reports.csv` | Download the exact same selection as CSV |

### Example using PowerShell

```powershell
$base = "http://127.0.0.1:8000/api"
$doc = curl.exe -s -F "file=@receiptflow/web/sample-invoice.png" "$base/documents" | ConvertFrom-Json
$doc.fields
$doc.issues
```

Compare those fields with the sample before approving. If you get a 409 on a repeat upload, open the existing record using the ID in the error detail.

```powershell
$body = @{ fields = $doc.fields; verify = $true; version = $doc.version } | ConvertTo-Json -Depth 8
Invoke-RestMethod -Method Put -Uri "$base/documents/$($doc.id)" -ContentType "application/json" -Body $body
Invoke-RestMethod "$base/reports?start=2026-12-01&end=2026-12-31&currency=INR"
```

Document amounts are decimal strings in major currency units. The summary uses integers in minor currency units, so 165200 means ₹1,652.00 in INR. Displayed numbers are rounded only for presentation. A 409 reports a duplicate or stale edit. A 422 reports a file, date range, field or arithmetic problem.

## Engineering choices

**Recognition and review.** The Python service first looks for a PDF text layer. For pages with less than 24 characters, it renders an image and applies OCR. OpenCV handles scaling and channel conversion. Detected text spans at similar vertical positions become one line. The parser recognizes named totals and ending prices. The OCR confidence indicator summarizes the recognition engine's scores. It does not estimate whether the field mapping is correct.

**Classification.** Each description becomes a sparse vector of words and adjacent word pairs. TF-IDF downweights common terms. Logistic regression learns a set of class weights. A maximum score below 0.24 falls back to Other. This is a heuristic threshold. Changes to a document do not retrain the model. The evaluation refits the vectorizer and classifier inside each training fold to avoid leakage from validation examples.

**Consistency.** Exact byte duplicates share a SHA-256 digest. For numbered records, the business key combines a normalized vendor, reference and group. Receipts and invoices share one group. Purchase orders have their own. Without a reference, the fallback combines vendor, group, date, currency and amount. Matching drafts remain reviewable, and only one copy can be verified. A legitimate second transaction that collides needs its distinct reference added. A database unique constraint protects the verified key even if two writes race.

**Reconciliation.** With item lines, their sum must match any stated subtotal. With either source for the base, the expected total is the base plus tax minus discount. If both are absent, arithmetic cannot be validated and the reviewer must check the total manually. All verified records need a vendor, date and total.

**Deployment boundary.** The Python app uses synchronous processing and scans a workspace in memory for reporting. A single local operator is the intended scale. For many concurrent users, persist processing jobs, use isolated OCR workers, index searchable fields, aggregate in SQL and introduce migrations. The hosted edition trades cross-device access for local processing and simple static hosting.
