import type {
  AiExtractionError,
  ExtractionJobView,
  FieldSuggestion,
} from '../../core/api/ai-extraction.api';
import type { ContentType } from '../../core/models';
import {
  AI_REVIEW_TEXT,
  controlValueFor,
  emptyValueFor,
  isEmptyValue,
  jobView,
  rejectedText,
  sameValue,
  startRefusedView,
  suggestionText,
} from './ai-review';

const type = {
  id: 't1',
  schemaVersion: 3,
  fields: [],
  aiExtraction: true,
} as unknown as ContentType;

const job = (overrides: Partial<ExtractionJobView>): ExtractionJobView =>
  ({
    id: 'j1',
    status: 'ready',
    stage: null,
    schemaVersion: 3,
    text: { source: 'plain', truncated: false },
    fields: [],
    errorCode: null,
    errorReason: null,
    retryable: false,
    ...overrides,
  }) as ExtractionJobView;

const field = (status: FieldSuggestion['status'], reason: FieldSuggestion['reason'] = null) =>
  ({ key: 'k', type: 'text', status, reason }) as FieldSuggestion;

const refusal = (status: number, code: string, message = 'Server says no'): AiExtractionError => ({
  status,
  code,
  message,
  details: [],
});

describe('jobView', () => {
  it('reads the stage while the job runs', () => {
    expect(jobView(job({ status: 'queued' }), type).message).toBe('Reading the document…');
    expect(jobView(job({ status: 'processing', stage: 'text' }), type).message).toBe(
      'Reading the document…',
    );
    const fields = jobView(job({ status: 'processing', stage: 'fields' }), type);
    expect(fields).toMatchObject({ state: 'processing', message: 'Suggesting field values…' });
    expect(fields.notes).toEqual(['You can fill in fields yourself at any time.']);
  });

  it('counts filled fields out of the fields sent', () => {
    const view = jobView(
      job({
        fields: [
          field('filled'),
          field('filled'),
          field('not_found'),
          field('skipped', 'USER_FIELD'),
        ],
      }),
      type,
    );
    expect(view).toEqual({
      state: 'ready',
      message: 'AI filled 2 of 3 fields. Check them before saving.',
      notes: [],
      retry: false,
    });
  });

  it('is partial for a rejected field, a field over the cap, or a cut document', () => {
    expect(jobView(job({ fields: [field('invalid', 'TYPE')] }), type).state).toBe('partial');
    expect(jobView(job({ fields: [field('skipped', 'FIELD_LIMIT')] }), type).notes).toEqual([
      'Some fields could not be read.',
    ]);
    const cut = jobView(job({ text: { source: 'plain', truncated: true } }), type);
    expect(cut.notes).toEqual(['Only the first part of a long document was read.']);
  });

  it('is stale when the type changed since the extraction', () => {
    expect(jobView(job({ schemaVersion: 2 }), type)).toMatchObject({
      state: 'stale',
      message: 'The content type changed; suggestions were not applied.',
    });
  });

  it('maps every job error code to its state', () => {
    type Code = ExtractionJobView['errorCode'];
    const failed = (errorCode: Code, errorReason: string, retryable: boolean) =>
      jobView(job({ status: 'failed', errorCode, errorReason, retryable }), type);
    expect(failed('UNSUPPORTED_FILE', 'no_text', false).message).toBe(
      'Automatic fill not available for this file type.',
    );
    expect(failed('AI_DISABLED_FOR_TENANT', 'x', false).message).toBe(
      'Automatic fill is not available right now.',
    );
    expect(failed('EXTRACTION_TIMEOUT', 'model', true)).toMatchObject({
      state: 'failed',
      message: 'Automatic fill failed. Fill in the fields yourself.',
      retry: true,
    });
    expect(failed('AI_UNAVAILABLE', 'content_filter', false).retry).toBe(false);
    expect(failed('EXTRACTION_INTERRUPTED', 'confirm', false).state).toBe('quiet');
    expect(failed('EXTRACTION_INTERRUPTED', 'restart', true).state).toBe('failed');
  });

  it('has nothing to show once the job ended', () => {
    for (const status of ['confirmed', 'discarded', 'expired'] as const) {
      expect(jobView(job({ status }), type).state).toBe('quiet');
    }
  });
});

describe('startRefusedView', () => {
  it('uses the contract texts for size, type and availability', () => {
    expect(startRefusedView(refusal(413, 'FILE_TOO_LARGE')).message).toBe(
      'File too large for automatic fill (max 20 MB).',
    );
    expect(startRefusedView({ ...refusal(413, 'FILE_TOO_LARGE'), maxMb: 10 }).message).toBe(
      'File too large for automatic fill (max 10 MB).',
    );
    expect(startRefusedView(refusal(415, 'UNSUPPORTED_FILE')).message).toBe(
      AI_REVIEW_TEXT.notAvailableType,
    );
    expect(startRefusedView(refusal(503, 'AI_DISABLED')).message).toBe(
      AI_REVIEW_TEXT.notAvailableNow,
    );
    expect(startRefusedView(refusal(409, 'AI_EXTRACTION_OFF')).state).toBe('not-available');
  });

  it('keeps the server message for a limit, which says when to try again', () => {
    const limit = refusal(429, 'AI_EXTRACTION_USER_LIMIT', 'Try tomorrow');
    expect(startRefusedView(limit)).toMatchObject({
      state: 'not-available',
      message: 'Try tomorrow',
    });
  });

  it('offers another attempt after a network or server failure', () => {
    expect(startRefusedView(refusal(0, 'NETWORK'))).toMatchObject({ state: 'failed', retry: true });
    expect(startRefusedView(refusal(500, 'HTTP_500')).retry).toBe(true);
  });
});

describe('field helpers', () => {
  it('words every rejection reason', () => {
    expect(rejectedText('NOT_IN_OPTIONS')).toBe('AI value rejected (not one of the options)');
    expect(rejectedText('SNIPPET_NOT_FOUND')).toBe(
      'AI value rejected (its source was not found in the document)',
    );
    expect(rejectedText(null)).toBe('AI value rejected (not valid for this field)');
  });

  it('compares multi-choice values as sets', () => {
    expect(sameValue(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameValue(['a'], ['a', 'b'])).toBe(false);
    expect(sameValue(1250, 1250)).toBe(true);
    expect(sameValue('1250', 1250)).toBe(false);
  });

  it('empties and converts values the way the form holds them', () => {
    expect(emptyValueFor({ key: 'k', label: 'K', type: 'number', required: false })).toBeNull();
    expect(emptyValueFor({ key: 'k', label: 'K', type: 'multiselect', required: false })).toEqual(
      [],
    );
    expect(emptyValueFor({ key: 'k', label: 'K', type: 'boolean', required: false })).toBe(false);
    for (const numeric of ['currency', 'percentage'] as const) {
      expect(emptyValueFor({ key: 'k', label: 'K', type: numeric, required: false })).toBeNull();
    }
    expect(emptyValueFor({ key: 'k', label: 'K', type: 'checkboxes', required: false })).toEqual(
      [],
    );
    expect(emptyValueFor({ key: 'k', label: 'K', type: 'text', required: false })).toBe('');
    expect(emptyValueFor({ key: 'k', label: 'K', type: 'datetime', required: false })).toBe('');
    const when = { key: 'k', label: 'K', type: 'datetime', required: false } as const;
    expect(controlValueFor(when, '2026-03-05T10:30:00Z')).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    );
    const tags = ['Legal'];
    const multi = { key: 'k', label: 'K', type: 'multiselect', required: false } as const;
    const copy = controlValueFor(multi, tags);
    expect(copy).toEqual(['Legal']);
    expect(copy).not.toBe(tags);
    expect(isEmptyValue([])).toBe(true);
    expect(isEmptyValue(0)).toBe(false);
    expect(suggestionText(['Legal', 'HR'])).toBe('Legal, HR');
    expect(suggestionText(true)).toBe('Yes');
  });
});
