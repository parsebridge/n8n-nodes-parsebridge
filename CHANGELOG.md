# Changelog

## 1.2.2

- Added light and dark icons for the Parsebridge node and API credential.

## 1.2.1

- Errors while waiting for a background job are wrapped in n8n's error types, so the package passes n8n's community package scan.
- Input and Document Type are marked as required.

## 1.2.0

- Converts Word (.docx), PowerPoint (.pptx) and images (PNG, JPEG, TIFF, WebP) as well as PDFs. The operations are now called Convert URL to Markdown and Convert File to Markdown; saved workflows keep working.
- New Extract Data operation: invoice, receipt, bank statement or custom schema fields as JSON, from a binary file or a URL.
- Documents over 50 pages (up to 1,000) run as a background job, and the node waits for the result. New Job Timeout option.
- Uploads send the file's own MIME type, and API error messages are shown as they are.
- Background jobs send an Idempotency-Key, so Retry On Fail never starts (or charges) a second job, and errors while waiting name the job ID and how to fetch its result.
- Validation errors from the API (such as an invalid URL) show their message.
- Compatibility corrected to n8n 1.85.0 or later.
- Search terms for Word, PowerPoint, images, PDF to Text, invoices, receipts, bank statements and structured data.

## 1.1.0

- The node now shows up in n8n's node search for PDF, OCR, Markdown and Docling: search terms are set in the node description, and the codex file uses the package's node ID.
- Renamed the node to Parsebridge PDF to Markdown and clarified its description.
- Documentation links point to the n8n setup page.
- Publishing uses npm trusted publishing.

## 1.0.5

- Replaced the node icon with a clean SVG that renders in n8n.
- Added the Parsebridge node codex metadata file.
- Added the package homepage URL.
