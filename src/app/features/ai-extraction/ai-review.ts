import {
  AI_EXTRACTION_CODES,
  AI_EXTRACTION_MAX_FILE_MB,
  type AiExtractionError,
  type ConfidenceBand,
  type ExtractionJobView,
  type FieldSuggestion,
  type InvalidReason,
} from '../../core/api/ai-extraction.api';
import type { ContentType, FieldDefinition } from '../../core/models';
import { utcToLocalInput } from '../../core/ui/datetime-local';

export type AiReviewState =
  'hidden' | 'not-available' | 'processing' | 'ready' | 'partial' | 'failed' | 'stale' | 'quiet';

export const AI_REVIEW_TEXT = {
  notAvailableType: 'Automatic fill not available for this file type.',
  notAvailableNow: 'Automatic fill is not available right now.',
  tooLarge: (maxMb: number = AI_EXTRACTION_MAX_FILE_MB) =>
    `File too large for automatic fill (max ${maxMb} MB).`,
  reading: 'Reading the document…',
  suggesting: 'Suggesting field values…',
  fillYourself: 'You can fill in fields yourself at any time.',
  ready: (filled: number, total: number) =>
    `AI filled ${filled} of ${total} fields. Check them before saving.`,
  someFields: 'Some fields could not be read.',
  truncated: 'Only the first part of a long document was read.',
  failed: 'Automatic fill failed. Fill in the fields yourself.',
  stale: 'The content type changed; suggestions were not applied.',
  disclosure: 'Suggested by AI (Azure OpenAI)',
} as const;

export interface AiReviewView {
  state: AiReviewState;
  message: string;
  notes: string[];
  retry: boolean;
}

const view = (
  state: AiReviewState,
  message = '',
  notes: string[] = [],
  retry = false,
): AiReviewView => ({ state, message, notes, retry });

export const HIDDEN_VIEW = view('hidden');
export const QUIET_VIEW = view('quiet');

export function processingView(stage: ExtractionJobView['stage']): AiReviewView {
  const message = stage === 'fields' ? AI_REVIEW_TEXT.suggesting : AI_REVIEW_TEXT.reading;
  return view('processing', message, [AI_REVIEW_TEXT.fillYourself]);
}

export const notAvailable = (message: string): AiReviewView => view('not-available', message);

function counted(suggestion: FieldSuggestion): boolean {
  return suggestion.status !== 'skipped';
}

export function jobView(job: ExtractionJobView, type: ContentType): AiReviewView {
  switch (job.status) {
    case 'queued':
    case 'processing':
      return processingView(job.stage);
    case 'ready': {
      if (job.schemaVersion !== type.schemaVersion) return view('stale', AI_REVIEW_TEXT.stale);
      const fields = job.fields ?? [];
      const total = fields.filter(counted).length;
      const filled = fields.filter((f) => f.status === 'filled').length;
      const unread = fields.some(
        (f) => f.status === 'invalid' || (f.status === 'skipped' && f.reason === 'FIELD_LIMIT'),
      );
      const notes: string[] = [];
      if (unread) notes.push(AI_REVIEW_TEXT.someFields);
      if (job.text.truncated) notes.push(AI_REVIEW_TEXT.truncated);
      const state = notes.length > 0 ? 'partial' : 'ready';
      return view(state, AI_REVIEW_TEXT.ready(filled, total), notes);
    }
    case 'failed':
      return failedView(job);
    default:
      return QUIET_VIEW;
  }
}

function failedView(job: ExtractionJobView): AiReviewView {
  switch (job.errorCode) {
    case 'UNSUPPORTED_FILE':
      return notAvailable(AI_REVIEW_TEXT.notAvailableType);
    case 'AI_DISABLED':
    case 'AI_DISABLED_FOR_TENANT':
      return notAvailable(AI_REVIEW_TEXT.notAvailableNow);
    case 'EXTRACTION_INTERRUPTED':
      if (job.errorReason === 'confirm') return QUIET_VIEW;
      return view('failed', AI_REVIEW_TEXT.failed, [], job.retryable);
    default:
      return view('failed', AI_REVIEW_TEXT.failed, [], job.retryable);
  }
}

export function startRefusedView(error: AiExtractionError): AiReviewView {
  if (error.code === AI_EXTRACTION_CODES.fileTooLarge || error.status === 413) {
    return notAvailable(AI_REVIEW_TEXT.tooLarge(error.maxMb));
  }
  if (error.code === AI_EXTRACTION_CODES.unsupportedFile || error.status === 415) {
    return notAvailable(AI_REVIEW_TEXT.notAvailableType);
  }
  if (error.status === 429) return notAvailable(error.message);
  if (error.status === 0 || error.status >= 500) {
    if (error.status === 503) return notAvailable(AI_REVIEW_TEXT.notAvailableNow);
    return view('failed', AI_REVIEW_TEXT.failed, [], true);
  }
  return notAvailable(AI_REVIEW_TEXT.notAvailableNow);
}

const REASON_WORDS: Record<InvalidReason, string> = {
  TYPE: 'not the right kind of value',
  NOT_IN_OPTIONS: 'not one of the options',
  OUT_OF_RANGE: 'out of range',
  DATE_FORMAT: 'not a valid date',
  TIME_FORMAT: 'not a valid time',
  DECIMALS: 'too many decimals',
  TOO_LONG: 'too long',
  PATTERN: 'not in the expected format',
  SNIPPET_NOT_FOUND: 'its source was not found in the document',
  VALUE_NOT_IN_SNIPPET: 'the value is not in its source text',
};

export function rejectedText(reason: FieldSuggestion['reason']): string {
  const words = reason && reason in REASON_WORDS ? REASON_WORDS[reason as InvalidReason] : null;
  return `AI value rejected (${words ?? 'not valid for this field'})`;
}

export function bandLabel(band: ConfidenceBand): string {
  return band === 'high' ? 'High' : band === 'medium' ? 'Medium' : 'Low';
}

export function isEmptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function emptyValueFor(field: FieldDefinition): unknown {
  if (field.type === 'boolean') return false;
  if (field.type === 'multiselect' || field.type === 'checkboxes') return [];
  if (field.type === 'number' || field.type === 'currency' || field.type === 'percentage') {
    return null;
  }
  return '';
}

export function controlValueFor(field: FieldDefinition, value: unknown): unknown {
  if (Array.isArray(value)) return [...(value as unknown[])];
  if (field.type === 'boolean') return value === true;
  if (field.type === 'number') return typeof value === 'number' ? value : Number(value);
  if (field.type === 'datetime') return typeof value === 'string' ? utcToLocalInput(value) : '';
  return value;
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item) => b.includes(item));
  }
  return a === b;
}

export function suggestionText(value: FieldSuggestion['value']): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}
