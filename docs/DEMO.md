# Presenting ReceiptFlow

## A two-minute walkthrough

1. [Run ReceiptFlow locally](../README.md#run-locally) and open the [dashboard](http://127.0.0.1:8000). Show the period and currency controls. Explain that charts use verified expenses and the document list includes drafts.
2. Choose **Needs review** and open Swiggy. The original includes 50 in tax that the draft missed. Set tax to 50, verify and watch spending increase by 1,250.
3. Choose **Upload document** and **Try a sample invoice**. Compare the original and the editable fields. The expected values are Paper Trail Stationery, PT-2048, 16 December 2026, three items and ₹1,652 total. Repeat uploads link to the saved copy.
4. Filter **Documents** by **Duplicate**. The two GitHub records share a vendor and reference. Only one contributes to spending.
5. Export a report. Explain how the same eligibility test keeps purchase orders and drafts out of both totals and CSV.
6. Run the Python edition and open [the REST documentation](http://127.0.0.1:8000/docs). Show an upload, review the JSON and explain why the update requires a version.

## What to explain in an interview

- **What did you train?** The category classifier. The OCR models are pretrained. Field extraction uses parsing rules, and the review form handles uncertainty.
- **How did you measure it?** Five-fold stratified cross-validation on 108 synthetic descriptions gave 87.96% accuracy and 0.8864 macro F1. A separate parser check covered 50 fields across 10 synthetic transcripts. Neither is a real-world OCR benchmark.
- **Why two duplicate checks?** A byte digest catches the exact same file under a different filename. A normalized vendor and invoice reference can catch a new photo of the same invoice.
- **Why two editions?** The browser edition keeps each visitor's documents in their browser. The local API demonstrates Python processing, durable SQL storage, optimistic concurrency and an OpenAPI contract.
- **What would you improve?** Start with consented, redacted samples across unfamiliar vendors. Keep all documents from each vendor in one split, measure exact field matches and line-item precision and recall, then compare changes against that baseline.

## Suggested project description

ReceiptFlow converts receipt images and PDFs into reviewable expense records. It combines OCR, a six-category text classifier, duplicate checks, validated totals and CSV reporting. One edition runs entirely in the browser. A separate FastAPI and SQLAlchemy implementation supports persistent local workflows.
