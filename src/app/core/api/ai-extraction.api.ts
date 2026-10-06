import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FieldValue, RecordItem } from '../models';
import { toApiError, type ApiError } from './api-error';
import { ApiService } from './api.service';

export type ExtractionStatus =
  'queued' | 'processing' | 'ready' | 'failed' | 'confirmed' | 'discarded' | 'expired';

export type ExtractionStage = 'text' | 'fields' | null;

export type InvalidReason =
  | 'TYPE'
  | 'NOT_IN_OPTIONS'
  | 'OUT_OF_RANGE'
  | 'DATE_FORMAT'
  | 'TIME_FORMAT'
  | 'DECIMALS'
  | 'TOO_LONG'
  | 'PATTERN'
  | 'SNIPPET_NOT_FOUND'
  | 'VALUE_NOT_IN_SNIPPET';

export type SkipReason = 'USER_FIELD' | 'FIELD_LIMIT';

export type ConfidenceBand = 'high' | 'medium' | 'low';

export interface FieldSuggestion {
  key: string;
  type: string;
  status: 'filled' | 'not_found' | 'invalid' | 'skipped';
  value: FieldValue | null;
  confidence: number | null;
  band: ConfidenceBand | null;
  sourceSnippet: string | null;
  reason: InvalidReason | SkipReason | null;
}

export type ExtractionErrorCode =
  | 'UNSUPPORTED_FILE'
  | 'EXTRACTION_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'AI_DISABLED'
  | 'AI_DISABLED_FOR_TENANT'
  | 'EXTRACTION_INTERRUPTED';

export interface ExtractionJobView {
  id: string;
  status: ExtractionStatus;
  stage: ExtractionStage;
  contentTypeId: string;
  schemaVersion: number;
  file: { fileName: string | null; kind: 'pdf' | 'zip' | 'text'; size: number };
  text: { source: 'pdf_text' | 'docx' | 'plain' | null; truncated: boolean };
  fields: FieldSuggestion[] | null;
  errorCode: ExtractionErrorCode | null;
  errorReason: string | null;
  retryable: boolean;
  recordId: string | null;
  expiresAt: string;
}

export const AI_EXTRACTION_CODES = {
  disabled: 'AI_DISABLED',
  disabledForTenant: 'AI_DISABLED_FOR_TENANT',
  off: 'AI_EXTRACTION_OFF',
  noFillableFields: 'NO_FILLABLE_FIELDS',
  fileTooLarge: 'FILE_TOO_LARGE',
  unsupportedFile: 'UNSUPPORTED_FILE',
  busy: 'AI_EXTRACTION_BUSY',
  userLimit: 'AI_EXTRACTION_USER_LIMIT',
  tenantLimit: 'AI_EXTRACTION_TENANT_LIMIT',
  notFound: 'NOT_FOUND',
  notConfirmable: 'EXTRACTION_NOT_CONFIRMABLE',
  typeMismatch: 'EXTRACTION_TYPE_MISMATCH',
} as const;

export const AI_EXTRACTION_MAX_FILE_MB = 20;
export const AI_EXTRACTION_MAX_FILE_BYTES = AI_EXTRACTION_MAX_FILE_MB * 1024 * 1024;

export interface AiStatus {
  enabled: boolean;
  reason: string | null;
}

export interface ConfirmExtraction {
  name: string;
  contentTypeId: string;
  folderId: string;
  metadata: Record<string, unknown>;
  tags?: string[];
  comment?: string;
}

export interface AiExtractionError extends ApiError {
  job?: { status: ExtractionStatus | null; recordId: string | null; saving: boolean };
  maxMb?: number;
}

function detailsObject(error: unknown): Record<string, unknown> {
  if (!(error instanceof HttpErrorResponse)) return {};
  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) return {};
  const details = (body as { details?: unknown }).details;
  if (typeof details === 'object' && details !== null && !Array.isArray(details)) {
    return details as Record<string, unknown>;
  }
  return {};
}

export function toAiExtractionError(error: unknown): AiExtractionError {
  const base = toApiError(error);
  if ('job' in base || 'maxMb' in base) return base as AiExtractionError;
  const details = detailsObject(error);
  const out: AiExtractionError = { ...base };
  if (base.code === AI_EXTRACTION_CODES.notConfirmable) {
    const status = details['status'];
    const recordId = details['recordId'];
    out.job = {
      status: typeof status === 'string' ? (status as ExtractionStatus) : null,
      recordId: typeof recordId === 'string' ? recordId : null,
      saving: details['saving'] !== false,
    };
  }
  if (base.code === AI_EXTRACTION_CODES.fileTooLarge && typeof details['maxMb'] === 'number') {
    out.maxMb = details['maxMb'];
  }
  return out;
}

async function rethrowing<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    throw toAiExtractionError(error);
  }
}

@Injectable({ providedIn: 'root' })
export class AiExtractionApi {
  private readonly api = inject(ApiService);

  status(): Promise<AiStatus> {
    return this.api.get<AiStatus>('/ai/status');
  }

  start(file: File, contentTypeId: string, folderId: string): Promise<ExtractionJobView> {
    const form = new FormData();
    form.append('contentTypeId', contentTypeId);
    form.append('folderId', folderId);
    form.append('file', file, file.name);
    return rethrowing(this.api.postForm<ExtractionJobView>('/ai/extractions', form));
  }

  get(id: string): Promise<ExtractionJobView> {
    return rethrowing(this.api.get<ExtractionJobView>(`/ai/extractions/${id}`));
  }

  confirm(id: string, body: ConfirmExtraction): Promise<RecordItem> {
    return rethrowing(this.api.post<RecordItem>(`/ai/extractions/${id}/confirm`, body));
  }

  discard(id: string): Promise<void> {
    return rethrowing(this.api.delete(`/ai/extractions/${id}`));
  }
}
