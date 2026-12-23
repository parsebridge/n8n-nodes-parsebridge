import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	sleep,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestOptions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';

const API_URL = 'https://api.parsebridge.com/v1';
// The API asks clients to poll jobs every 5 seconds (Retry-After)
const POLL_INTERVAL_MS = 5_000;

// A document to send: a URL the API downloads, or a file uploaded from binary data
type Source =
	| { kind: 'url'; url: string }
	| { kind: 'file'; fileName: string; mimeType: string; data: Buffer };

type ApiResponse = { statusCode: number; body: IDataObject };

// Short fingerprint of a document (FNV-1a), so each document gets its own Idempotency-Key
const fingerprint = (source: Source): string => {
	const bytes = source.kind === 'url' ? Buffer.from(source.url) : source.data;
	let hash = 0x811c9dc5;
	for (let i = 0; i < bytes.length; i++) {
		hash ^= bytes[i];
		hash = Math.imul(hash, 0x01000193);
	}
	return `${bytes.length.toString(36)}-${(hash >>> 0).toString(36)}`;
};

const EXAMPLE_SCHEMA = `{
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
}`;

export class Parsebridge implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Parsebridge PDF to Markdown',
		name: 'parsebridge',
		icon: {
			light: 'file:../../icons/parsebridge.svg',
			dark: 'file:../../icons/parsebridge.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Convert PDFs (including scanned pages), Word, PowerPoint and images to Markdown, or extract invoice, receipt and bank statement data as JSON',
		defaults: {
			name: 'Parsebridge',
		},
		codex: {
			categories: ['Utility'],
			alias: [
				'PDF',
				'PDF to Markdown',
				'Markdown',
				'Parse PDF',
				'Read PDF',
				'Extract Text from PDF',
				'PDF to Text',
				'OCR',
				'OCR PDF',
				'Scanned PDF',
				'PDF Tables',
				'Extract Tables from PDF',
				'Docling',
				'Document Parsing',
				'Parsebridge',
				'Word to Markdown',
				'DOCX',
				'DOCX to Markdown',
				'PowerPoint',
				'PPTX',
				'PowerPoint to Markdown',
				'Image to Text',
				'OCR Image',
				'Extract Invoice Data',
				'Invoice OCR',
				'Invoice',
				'Receipt',
				'Receipt OCR',
				'Bank Statement',
				'Structured Data',
				'Data Extraction',
				'JSON',
			],
			resources: {
				primaryDocumentation: [{ url: 'https://parsebridge.com/integrations/n8n/' }],
				credentialDocumentation: [{ url: 'https://parsebridge.com/integrations/n8n/' }],
			},
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'parsebridgeApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				// Values predate the Office and image support; keep them so saved workflows still work
				options: [
					{
						name: 'Convert URL to Markdown',
						value: 'parseUrl',
						description:
							'Convert a PDF, Word (.docx), PowerPoint (.pptx) or image file at a URL to Markdown, with tables and OCR for scanned pages',
						action: 'Convert a document from a URL to markdown',
					},
					{
						name: 'Convert File to Markdown',
						value: 'parseFile',
						description:
							'Convert a PDF, Word (.docx), PowerPoint (.pptx) or image file from binary data to Markdown, with tables and OCR for scanned pages',
						action: 'Convert a file to markdown',
					},
					{
						name: 'Extract Data',
						value: 'extract',
						description:
							'Extract fields from an invoice, receipt, bank statement or any document as JSON',
						action: 'Extract data from a document as JSON',
					},
				],
				default: 'parseUrl',
			},
			{
				displayName: 'Input',
				name: 'source',
				type: 'options',
				required: true,
				noDataExpression: true,
				options: [
					{ name: 'Binary File', value: 'file' },
					{ name: 'URL', value: 'url' },
				],
				default: 'file',
				description: 'Whether to read the document from binary data or download it from a URL',
				displayOptions: {
					show: {
						operation: ['extract'],
					},
				},
			},
			{
				displayName: 'URL',
				name: 'url',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'https://example.com/document.pdf',
				description:
					'Public URL of a PDF, Word (.docx), PowerPoint (.pptx), PNG, JPEG, TIFF or WebP file (max 50 MB). The type is detected from the content.',
				displayOptions: {
					show: {
						operation: ['parseUrl'],
					},
				},
			},
			{
				displayName: 'URL',
				name: 'url',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'https://example.com/invoice.pdf',
				description:
					'Public URL of a PDF, Word (.docx), PowerPoint (.pptx), PNG, JPEG, TIFF or WebP file of up to 50 pages',
				displayOptions: {
					show: {
						operation: ['extract'],
						source: ['url'],
					},
				},
			},
			{
				displayName: 'Input Binary Field',
				name: 'binaryPropertyName',
				type: 'string',
				required: true,
				default: 'data',
				hint: 'The name of the input binary field containing the file',
				description:
					'Binary field holding a PDF, Word (.docx), PowerPoint (.pptx), PNG, JPEG, TIFF or WebP file (max 50 MB). The type is detected from the content.',
				displayOptions: {
					show: {
						operation: ['parseFile'],
					},
				},
			},
			{
				displayName: 'Input Binary Field',
				name: 'binaryPropertyName',
				type: 'string',
				required: true,
				default: 'data',
				hint: 'The name of the input binary field containing the file',
				description:
					'Binary field holding a PDF, Word (.docx), PowerPoint (.pptx), PNG, JPEG, TIFF or WebP file of up to 50 pages',
				displayOptions: {
					show: {
						operation: ['extract'],
						source: ['file'],
					},
				},
			},
			{
				displayName: 'Document Type',
				name: 'documentType',
				type: 'options',
				required: true,
				options: [
					{
						name: 'Bank Statement',
						value: 'bank_statement',
						description: 'Account, period, balances and transactions',
					},
					{
						name: 'Custom',
						value: 'custom',
						description: 'Fields you define in a schema',
					},
					{
						name: 'Invoice',
						value: 'invoice',
						description: 'Invoice number, dates, parties, totals and line items',
					},
					{
						name: 'Receipt',
						value: 'receipt',
						description: 'Merchant, date, totals and items',
					},
				],
				default: 'invoice',
				description: 'Which fields to extract',
				displayOptions: {
					show: {
						operation: ['extract'],
					},
				},
			},
			{
				displayName: 'Schema',
				name: 'schema',
				type: 'json',
				required: true,
				default: EXAMPLE_SCHEMA,
				description:
					'Up to 30 fields, each with a name, a type (string, identifier, number, money, date, boolean, currency or table with columns) and optional aliases: the labels the value has in the document. See https://parsebridge.com/docs/#extract.',
				displayOptions: {
					show: {
						operation: ['extract'],
						documentType: ['custom'],
					},
				},
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: {
						operation: ['parseUrl', 'parseFile'],
					},
				},
				options: [
					{
						displayName: 'Job Timeout (Minutes)',
						name: 'jobTimeout',
						type: 'number',
						typeOptions: { minValue: 1 },
						default: 60,
						description:
							'Documents over 50 pages (up to 1,000) are converted in a background job, and the node waits for it. How long to wait before failing.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		// Sends a request and returns the status and JSON body, whatever the status
		const call = async (
			method: IHttpRequestOptions['method'],
			path: string,
			request: Pick<IHttpRequestOptions, 'body' | 'headers' | 'timeout'> = {},
		): Promise<ApiResponse> => {
			const response = (await this.helpers.httpRequestWithAuthentication.call(
				this,
				'parsebridgeApi',
				{
					method,
					url: `${API_URL}${path}`,
					...request,
					returnFullResponse: true,
					ignoreHttpStatusErrors: true,
				},
			)) as { statusCode: number; body: unknown };
			const body =
				response.body && typeof response.body === 'object'
					? (response.body as IDataObject)
					: { error: String(response.body ?? '') };
			return { statusCode: response.statusCode, body };
		};

		// The API's error text: a string, or validation issues ({ issues: [{ message }] })
		const errorMessage = (body: IDataObject, statusCode: number): string => {
			if (typeof body.error === 'string' && body.error) return body.error;
			const issues = (body.error as IDataObject | undefined)?.issues;
			if (Array.isArray(issues)) {
				const messages = issues
					.map((issue) => (issue as IDataObject)?.message)
					.filter((message): message is string => typeof message === 'string');
				if (messages.length) return messages.join('; ');
			}
			return `Request failed (${statusCode})`;
		};

		// Returns the body of a successful response, or throws the API's error message.
		// `note` is added to the error's description.
		const ok = (response: ApiResponse, itemIndex: number, note?: string): IDataObject => {
			const { statusCode, body } = response;
			if (statusCode < 300) return body;
			const code = typeof body.code === 'string' ? `Error code: ${body.code}` : undefined;
			throw new NodeApiError(this.getNode(), body as JsonObject, {
				message: errorMessage(body, statusCode),
				description: [code, note].filter(Boolean).join(' ') || undefined,
				httpCode: String(statusCode),
				itemIndex,
			});
		};

		const readSource = async (itemIndex: number, kind: Source['kind']): Promise<Source> => {
			if (kind === 'url') {
				return { kind, url: this.getNodeParameter('url', itemIndex) as string };
			}
			const binaryPropertyName = this.getNodeParameter('binaryPropertyName', itemIndex) as string;
			const binaryData = this.helpers.assertBinaryData(itemIndex, binaryPropertyName);
			return {
				kind,
				fileName: binaryData.fileName ?? 'document',
				mimeType: binaryData.mimeType || 'application/octet-stream',
				data: await this.helpers.getBinaryDataBuffer(itemIndex, binaryPropertyName),
			};
		};

		// POSTs a document with extra fields: JSON for a URL, multipart/form-data for a file
		const send = (
			path: 'parse' | 'jobs' | 'extract',
			source: Source,
			fields: IDataObject = {},
			headers: Record<string, string> = {},
		) => {
			if (source.kind === 'url') {
				return call('POST', path === 'extract' ? `/${path}` : `/${path}/url`, {
					headers: { ...headers, 'Content-Type': 'application/json' },
					body: { url: source.url, ...fields },
				});
			}
			const boundary = `----n8nFormBoundary${Date.now().toString(16)}`;
			const fileName = source.fileName.replace(/["\r\n]/g, '_');
			const parts: Buffer[] = [];
			for (const [name, value] of Object.entries(fields)) {
				const text = typeof value === 'string' ? value : JSON.stringify(value);
				parts.push(
					Buffer.from(
						`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${text}\r\n`,
					),
				);
			}
			parts.push(
				Buffer.from(
					`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${source.mimeType}\r\n\r\n`,
				),
				source.data,
				Buffer.from(`\r\n--${boundary}--\r\n`),
			);
			return call('POST', path === 'extract' ? `/${path}` : `/${path}/document`, {
				headers: { ...headers, 'Content-Type': `multipart/form-data; boundary=${boundary}` },
				body: Buffer.concat(parts),
			});
		};

		// Starts a job and waits for its Markdown. Credits of a failed job are refunded.
		// The Idempotency-Key is the same for every retry of this document in this execution,
		// so Retry On Fail gets the already started (and charged) job instead of a new one.
		// The fingerprint keeps documents apart when a loop sends each one as item 0.
		const runJob = async (source: Source, timeoutMinutes: number, itemIndex: number) => {
			const executionId = this.getExecutionId?.();
			const headers: Record<string, string> = executionId
				? {
						'Idempotency-Key': `n8n-${executionId}-${this.getNode().id}-${itemIndex}-${fingerprint(source)}`,
					}
				: {};
			const started = ok(await send('jobs', source, {}, headers), itemIndex);
			const jobId = String(started.jobId);
			const deadline = Date.now() + timeoutMinutes * 60_000;
			const recovery = `Fetch its Markdown within 24 hours of it finishing with GET ${API_URL}/jobs/${jobId}/result.`;

			// Throws once the execution is cancelled or the deadline has passed
			const checkTime = () => {
				if (this.getExecutionCancelSignal?.()?.aborted) {
					throw new NodeOperationError(this.getNode(), 'The execution was cancelled', {
						itemIndex,
						description: `Job ${jobId} keeps running. ${recovery}`,
					});
				}
				const remaining = deadline - Date.now();
				if (remaining <= 0) {
					throw new NodeOperationError(
						this.getNode(),
						`Job ${jobId} did not finish within ${timeoutMinutes} minutes`,
						{
							itemIndex,
							description: `The job keeps running. ${recovery} Or raise the Job Timeout option.`,
						},
					);
				}
				return remaining;
			};

			// Status and result requests: bounded by the deadline, errors name the job
			const poll = async (path: string) => {
				const timeout = checkTime();
				const note = `Job ${jobId}: ${recovery}`;
				let response: ApiResponse;
				try {
					response = await call('GET', path, { timeout });
				} catch (error) {
					throw new NodeOperationError(this.getNode(), error as Error, {
						itemIndex,
						description: note,
					});
				}
				return ok(response, itemIndex, note);
			};

			let job = started;
			while (job.status === 'queued' || job.status === 'processing') {
				checkTime();
				await sleep(Math.min(POLL_INTERVAL_MS, Math.max(deadline - Date.now(), 0)));
				job = await poll(`/jobs/${jobId}`);
			}
			// A retried start returns the earlier job without its error; its status has it
			if (job.status === 'failed' && job.error === undefined) {
				job = await poll(`/jobs/${jobId}`);
			}
			if (job.status === 'failed') {
				throw new NodeApiError(this.getNode(), job as JsonObject, {
					message: `${String(job.error ?? 'The job failed')}. Your credits were refunded.`,
					description: `Job ${jobId}`,
					itemIndex,
				});
			}
			return await poll(`/jobs/${jobId}/result`);
		};

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				let responseData: IDataObject;

				if (operation === 'extract') {
					const source = await readSource(i, this.getNodeParameter('source', i) as Source['kind']);
					const type = this.getNodeParameter('documentType', i) as string;
					const fields: IDataObject = { type };
					if (type === 'custom') {
						const schema = this.getNodeParameter('schema', i) as unknown;
						try {
							fields.schema = typeof schema === 'string' ? JSON.parse(schema) : schema;
						} catch {
							throw new NodeOperationError(this.getNode(), 'Schema must be valid JSON', {
								itemIndex: i,
							});
						}
					}
					responseData = ok(await send('extract', source, fields), i);
				} else {
					const source = await readSource(i, operation === 'parseUrl' ? 'url' : 'file');
					const { jobTimeout = 60 } = this.getNodeParameter('options', i, {}) as {
						jobTimeout?: number;
					};
					const response = await send('parse', source);
					// Over 50 pages: the same request converts as a background job
					responseData =
						response.statusCode === 422 && response.body.code === 'too_many_pages'
							? await runJob(source, jobTimeout, i)
							: ok(response, i);
				}

				returnData.push({
					json: responseData,
					pairedItem: { item: i },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				// Local problems (e.g. missing binary data) stay operation errors; the rest are API failures
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
