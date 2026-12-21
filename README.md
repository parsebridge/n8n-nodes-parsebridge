# n8n-nodes-parsebridge

This is an n8n community node that converts PDFs (including scanned pages), Word, PowerPoint and image files to clean Markdown, and extracts invoice, receipt and bank statement data as JSON, using [Parsebridge](https://parsebridge.com) in your n8n workflows.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

[Installation](#installation) | [Operations](#operations) | [Credentials](#credentials) | [Compatibility](#compatibility) | [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

## Operations

Supported files: PDF, Word (.docx), PowerPoint (.pptx), PNG, JPEG, TIFF and WebP, up to 50 MB. Parsebridge detects the type from the file content, not its name. Each page costs one credit, and every output includes `pageCount` and `creditsUsed`.

- **Convert URL to Markdown** - Convert the document at a public URL to Markdown.
- **Convert File to Markdown** - Convert a document from an input binary field (for example from an email attachment, Google Drive or HTTP Request node) to Markdown.
- **Extract Data** - Read fields from an invoice, receipt or bank statement, or fields you define in a schema, and return them as JSON. Takes a binary file or a URL of up to 50 pages.

### Convert to Markdown

Output:

```json
{
	"success": true,
	"content": "# Quarterly report\n\n| Region | Revenue |\n| --- | --- |\n...",
	"pageCount": 12,
	"creditsUsed": 12
}
```

Documents up to 50 pages convert in one request. Longer PDFs and TIFFs (up to 1,000 pages) automatically run as a Parsebridge background job: the node starts the job, waits for it and returns the Markdown in the same shape, with a `jobId`. The **Job Timeout (Minutes)** option (default 60) sets how long the node waits. A job that times out keeps running, and its result can be fetched for 24 hours after it finishes from `GET https://api.parsebridge.com/v1/jobs/<jobId>/result`. A failed job is refunded.

### Extract Data

Choose a **Document Type**:

- **Invoice** - invoice number, dates, vendor and customer, totals, tax and line items
- **Receipt** - merchant, date, totals and items
- **Bank Statement** - account, period, balances and transactions
- **Custom** - your own fields, as a schema:

```json
{
	"fields": [
		{ "name": "policyNumber", "type": "identifier", "aliases": ["policy no"] },
		{ "name": "startDate", "type": "date" },
		{ "name": "premium", "type": "money" },
		{
			"name": "coverages",
			"type": "table",
			"columns": [
				{ "name": "description", "type": "string" },
				{ "name": "limit", "type": "money" }
			]
		}
	]
}
```

Field types are `string`, `identifier`, `number`, `money`, `date`, `boolean`, `currency` and `table` (with `columns`). Up to 30 fields. `aliases` are the labels the value has in the document; the field name is always tried as a label.

Output: the values are in `data`. A missing value is `null` and a missing table is an empty list. Check `missing`, `uncertain` and `checks` before you import the values; `fields` shows where each value came from, and `markdown` holds the converted document.

```json
{
	"success": true,
	"type": "invoice",
	"data": {
		"invoiceNumber": "INV-1042",
		"invoiceDate": "2026-11-30",
		"total": 1250.0,
		"lineItems": []
	},
	"fields": {},
	"missing": [],
	"uncertain": [],
	"checks": [],
	"markdown": "...",
	"pageCount": 1,
	"creditsUsed": 1
}
```

See the [API documentation](https://parsebridge.com/docs/#extract) for every built-in field and the meaning of `checks`.

### Example: invoices from email to a spreadsheet

Email Trigger (IMAP, download attachments) → **Parsebridge: Extract Data** (Input: Binary File, field `attachment_0`, Document Type: Invoice) → IF `{{ $json.uncertain.length === 0 }}` → Google Sheets (map `{{ $json.data.invoiceNumber }}`, `{{ $json.data.total }}`, ...).

### Example: documents for an AI agent

Google Drive (download) → **Parsebridge: Convert File to Markdown** → AI Agent or vector store, using `{{ $json.content }}`.

### Example: as an AI Agent tool

Attach the node to an AI Agent's tools and use a URL input, since a tool call passes JSON, not files: **Convert URL to Markdown** or **Extract Data** with Input set to URL and URL set to `{{ $fromAI('url', 'Link to the document') }}`. For files, convert them in a step before the agent instead.

## Credentials

You need a Parsebridge API key to use this node.

1. Go to [parsebridge.com](https://parsebridge.com) and create an account.
2. Navigate to your dashboard and generate an API key.
3. In n8n, create a new **Parsebridge API** credential and paste your API key.

## Compatibility

Compatible with n8n version 1.85.0 or later.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Parsebridge website](https://parsebridge.com)
- [Parsebridge API documentation](https://parsebridge.com/docs)
