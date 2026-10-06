import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { of } from 'rxjs';
import {
  toAiExtractionError,
  type ExtractionJobView,
  type FieldSuggestion,
} from '../../core/api/ai-extraction.api';
import type { ContentType, FieldDefinition } from '../../core/models';
import {
  buildMetadataGroup,
  metadataFromGroup,
  type MetadataGroup,
} from '../records/metadata-form';
import { AiExtractionStore } from './ai-extraction.store';
import type { AiFieldMark } from './ai-field-mark';
import { AiMetadataReview } from './ai-metadata-review';
import type { AiReviewState } from './ai-review';

const fields: FieldDefinition[] = [
  { key: 'supplier', label: 'Supplier', type: 'text', required: true },
  { key: 'amount', label: 'Amount', type: 'number', required: false },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    required: false,
    options: ['Open', 'Paid'],
    defaultValue: 'Open',
  },
  { key: 'due', label: 'Due', type: 'date', required: true },
  { key: 'notes', label: 'Notes', type: 'text', required: false },
];

const invoice: ContentType = {
  id: 't1',
  name: 'Invoice',
  description: '',
  fields,
  schemaVersion: 1,
  status: 'active',
  aiExtraction: true,
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-01T09:00:00.000Z',
};

const filled = (
  key: string,
  value: FieldSuggestion['value'],
  band: 'high' | 'medium' | 'low',
  sourceSnippet = `${key}: ${String(value)}`,
): FieldSuggestion => ({
  key,
  type: fields.find((f) => f.key === key)?.type ?? 'text',
  status: 'filled',
  value,
  confidence: band === 'high' ? 0.95 : band === 'medium' ? 0.7 : 0.4,
  band,
  sourceSnippet,
  reason: null,
});

const notFound = (key: string): FieldSuggestion => ({
  key,
  type: 'text',
  status: 'not_found',
  value: null,
  confidence: null,
  band: null,
  sourceSnippet: null,
  reason: null,
});

const SUGGESTIONS: FieldSuggestion[] = [
  filled('supplier', 'Acme Corp', 'high'),
  filled('amount', 1250, 'medium'),
  filled('status', 'Paid', 'low'),
  notFound('due'),
  notFound('notes'),
];

const job = (overrides: Partial<ExtractionJobView> = {}): ExtractionJobView => ({
  id: 'j1',
  status: 'queued',
  stage: null,
  contentTypeId: 't1',
  schemaVersion: 1,
  file: { fileName: 'invoice.txt', kind: 'text', size: 20 },
  text: { source: 'plain', truncated: false },
  fields: null,
  errorCode: null,
  errorReason: null,
  retryable: false,
  recordId: null,
  expiresAt: '2026-10-01T12:00:00.000Z',
  ...overrides,
});

class FakeStore {
  readonly jobs = signal<Record<string, ExtractionJobView>>({});
  readonly goneIds = signal<ReadonlySet<string>>(new Set());
  readonly aiStatus = vi.fn<AiExtractionStore['aiStatus']>();
  readonly start = vi.fn<AiExtractionStore['start']>();
  readonly stop = vi.fn<AiExtractionStore['stop']>();
  readonly discard = vi.fn<AiExtractionStore['discard']>();
  job(id: string): ExtractionJobView | null {
    return this.jobs()[id] ?? null;
  }
  gone(id: string): boolean {
    return this.goneIds().has(id);
  }
  push(view: ExtractionJobView): void {
    this.jobs.update((all) => ({ ...all, [view.id]: view }));
  }
}

@Component({
  imports: [AiMetadataReview],
  template: `
    @if (shown()) {
      <app-ai-metadata-review
        [file]="file()"
        [contentType]="type()"
        folderId="f1"
        [group]="group()"
        (marksChange)="marks = $event"
        (stateChange)="state = $event"
        (jobIdChange)="jobIds.push($event)"
      />
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly file = signal(new File(['Supplier: Acme Corp'], 'invoice.txt', { type: 'text/plain' }));
  readonly type = signal<ContentType>(invoice);
  readonly group = signal<MetadataGroup>(buildMetadataGroup(fields));
  marks: Record<string, AiFieldMark> = {};
  state: AiReviewState | null = null;
  jobIds: (string | null)[] = [];
}

describe('AiMetadataReview', () => {
  let fixture: ComponentFixture<Host>;
  let store: FakeStore;
  let narrow = false;
  const host = () => fixture.componentInstance;
  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent?.replace(/\s+/g, ' ') ?? '';
  const control = (key: string) => host().group().controls[key];
  const button = (label: string) =>
    [...element().querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const type = (key: string, value: unknown) => {
    control(key).markAsDirty();
    control(key).setValue(value);
  };

  async function render(configure: (host: Host) => void = () => undefined): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        { provide: AiExtractionStore, useValue: store },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: narrow }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    configure(fixture.componentInstance);
    fixture.detectChanges();
    await settle();
  }

  async function arrive(view: ExtractionJobView): Promise<void> {
    store.push(view);
    await settle();
  }

  beforeEach(() => {
    narrow = false;
    store = new FakeStore();
    store.aiStatus.mockResolvedValue({ enabled: true, reason: null });
    store.start.mockImplementation(async () => {
      const started = job();
      store.push(started);
      return started;
    });
    store.discard.mockResolvedValue(undefined);
  });

  describe('before and around the upload', () => {
    it('stays hidden and starts nothing for a type without AI', async () => {
      await render((h) => h.type.set({ ...invoice, aiExtraction: false }));
      expect(element().querySelector('section')).toBeNull();
      expect(store.start).not.toHaveBeenCalled();
      expect(host().state).toBe('hidden');
    });

    it('says it is not available when AI is not configured, and starts nothing', async () => {
      store.aiStatus.mockResolvedValue({ enabled: false, reason: 'NOT_CONFIGURED' });
      await render();
      expect(text()).toContain('Automatic fill is not available right now.');
      expect(host().state).toBe('not-available');
      expect(store.start).not.toHaveBeenCalled();
      expect(host().jobIds).toEqual([]);
    });

    it('checks the file size in the browser before uploading', async () => {
      const big = new File(['x'], 'scan.txt', { type: 'text/plain' });
      Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1 });
      await render((h) => h.file.set(big));
      expect(text()).toContain('File too large for automatic fill (max 20 MB).');
      expect(store.start).not.toHaveBeenCalled();
    });

    it.each([
      [413, 'FILE_TOO_LARGE', 'File too large for automatic fill (max 20 MB).'],
      [415, 'UNSUPPORTED_FILE', 'Automatic fill not available for this file type.'],
      [503, 'AI_DISABLED', 'Automatic fill is not available right now.'],
    ])('shows the %s refusal of E1 as not available', async (status, code, message) => {
      store.start.mockRejectedValue(
        toAiExtractionError(new HttpErrorResponse({ status, error: { code, message: 'x' } })),
      );
      await render();
      expect(text()).toContain(message);
      expect(host().state).toBe('not-available');
      expect(host().jobIds).toEqual([]);
    });

    it('starts the job for the file, type and folder and hands its id to the host', async () => {
      await render();
      expect(store.start).toHaveBeenCalledWith(host().file(), 't1', 'f1');
      expect(host().jobIds).toEqual(['j1']);
    });
  });

  describe('processing', () => {
    it('says what it is doing and that the form stays open', async () => {
      await render();
      expect(text()).toContain('Reading the document…');
      expect(text()).toContain('You can fill in fields yourself at any time.');
      expect(host().state).toBe('processing');
      await arrive(job({ status: 'processing', stage: 'fields' }));
      expect(text()).toContain('Suggesting field values…');
      expect(element().querySelector('[role="status"]')).not.toBeNull();
    });

    it('cancels the job and leaves the form as it is', async () => {
      await render();
      type('supplier', 'Typed');
      button('Cancel')?.click();
      await settle();
      expect(store.discard).toHaveBeenCalledWith('j1');
      expect(host().jobIds).toEqual(['j1', null]);
      expect(element().querySelector('section')).toBeNull();
      expect(control('supplier').value).toBe('Typed');
    });
  });

  describe('ready', () => {
    it('applies high and medium values, and only shows the low one', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      expect(control('supplier').value).toBe('Acme Corp');
      expect(control('amount').value).toBe(1250);
      expect(control('status').value).toBe('Open');
      expect(control('supplier').dirty).toBe(false);
      expect(text()).toContain('AI filled 3 of 5 fields. Check them before saving.');
      expect(text()).toContain('Suggested by AI (Azure OpenAI)');
      expect(host().state).toBe('ready');
      expect(host().marks['supplier']).toMatchObject({ band: 'high', warn: false });
      expect(host().marks['amount']).toMatchObject({ band: 'medium' });
      expect(host().marks['status']).toMatchObject({ band: 'low', suggestion: 'Paid', warn: true });
      expect(host().marks['due']).toMatchObject({ band: null, warn: true });
      expect(host().marks['notes']).toBeUndefined();
    });

    it('never overwrites a value the user typed', async () => {
      await render();
      type('supplier', 'Globex');
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      expect(control('supplier').value).toBe('Globex');
      expect(host().marks['supplier']).toBeUndefined();
      expect(control('amount').value).toBe(1250);
    });

    it('labels Accept all with the count, applies the low values and then hides it', async () => {
      await render();
      await arrive(
        job({
          status: 'ready',
          fields: [...SUGGESTIONS.slice(0, 3), filled('notes', 'Net 30', 'low'), notFound('due')],
        }),
      );
      const accept = button('Accept 2 low-confidence suggestions');
      expect(accept).toBeDefined();
      accept?.click();
      await settle();
      expect(control('status').value).toBe('Paid');
      expect(control('notes').value).toBe('Net 30');
      expect(host().marks['status']).toMatchObject({ band: 'low', warn: true, suggestion: null });
      const labels = [...element().querySelectorAll('button')].map((b) => b.textContent ?? '');
      expect(labels.some((label) => label.includes('Accept'))).toBe(false);
    });

    it('says "suggestion" for one', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      expect(button('Accept 1 low-confidence suggestion')).toBeDefined();
    });

    it('uses one low suggestion with Use', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      host().marks['status'].use?.();
      await settle();
      expect(control('status').value).toBe('Paid');
      expect(host().marks['status']).toMatchObject({ band: 'low', suggestion: null });
    });

    it('drops a low suggestion once the user picks a value', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      type('status', 'Open');
      await settle();
      expect(host().marks['status']).toBeUndefined();
      expect(button('Accept 1 low-confidence suggestion')).toBeUndefined();
    });

    it('removes the mark of a field the user edits', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      type('supplier', 'Acme Corporation');
      await settle();
      expect(host().marks['supplier']).toBeUndefined();
      expect(host().marks['amount']).toBeDefined();
    });

    it('clears one value with the mark’s ×', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      host().marks['amount'].clear?.();
      await settle();
      expect(control('amount').value).toBeNull();
      expect(host().marks['amount']).toBeUndefined();
    });

    it('clears every AI value the user has not edited, back to what was there', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      type('supplier', 'Acme Corporation');
      button('Clear AI values')?.click();
      await settle();
      expect(control('supplier').value).toBe('Acme Corporation');
      expect(control('amount').value).toBeNull();
      expect(control('status').value).toBe('Open');
      expect(Object.values(host().marks).every((mark) => mark.band === null)).toBe(true);
      expect(button('Accept 1 low-confidence suggestion')).toBeUndefined();
    });

    it('applies the suggestions once, not again on a later read of the same job', async () => {
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      button('Clear AI values')?.click();
      await settle();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS, expiresAt: 'later' }));
      expect(control('supplier').value).toBe('');
    });
  });

  describe('date-time values', () => {
    const SENT = '2026-03-05T10:30:15.250Z';
    const RECEIVED = '2026-03-06T08:00:00.500Z';
    const LOCAL_INPUT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
    const timeFields: FieldDefinition[] = [
      { key: 'sent', label: 'Sent', type: 'datetime', required: false },
      { key: 'received', label: 'Received', type: 'datetime', required: false },
    ];
    const letter: ContentType = { ...invoice, fields: timeFields };
    const at = (key: string, value: string, band: 'high' | 'low'): FieldSuggestion => ({
      ...filled(key, value, band),
      type: 'datetime',
    });
    const saved = () => metadataFromGroup(timeFields, host().group());

    async function renderLetter(): Promise<void> {
      await render((h) => {
        h.type.set(letter);
        h.group.set(buildMetadataGroup(timeFields));
      });
    }

    it('shows an applied date-time in the control and saves it unchanged', async () => {
      await renderLetter();
      await arrive(job({ status: 'ready', fields: [at('sent', SENT, 'high')] }));
      expect(control('sent').value).toMatch(LOCAL_INPUT);
      expect(host().marks['sent']).toMatchObject({ band: 'high' });
      expect(saved()).toEqual({ sent: SENT });
    });

    it('shows a date-time taken with Use and saves it unchanged', async () => {
      await renderLetter();
      await arrive(job({ status: 'ready', fields: [at('sent', SENT, 'low')] }));
      host().marks['sent'].use?.();
      await settle();
      expect(control('sent').value).toMatch(LOCAL_INPUT);
      expect(saved()).toEqual({ sent: SENT });
    });

    it('shows date-times taken with Accept all and saves them unchanged', async () => {
      await renderLetter();
      await arrive(
        job({
          status: 'ready',
          fields: [at('sent', SENT, 'low'), at('received', RECEIVED, 'low')],
        }),
      );
      button('Accept 2 low-confidence suggestions')?.click();
      await settle();
      expect(control('sent').value).toMatch(LOCAL_INPUT);
      expect(control('received').value).toMatch(LOCAL_INPUT);
      expect(saved()).toEqual({ sent: SENT, received: RECEIVED });
    });
  });

  describe('partial', () => {
    it('explains rejected and skipped fields', async () => {
      await render();
      await arrive(
        job({
          status: 'ready',
          fields: [
            ...SUGGESTIONS.slice(0, 4),
            { ...notFound('notes'), status: 'invalid', reason: 'DATE_FORMAT' },
          ],
        }),
      );
      expect(host().state).toBe('partial');
      expect(text()).toContain('Some fields could not be read.');
      expect(host().marks['notes']).toMatchObject({
        band: null,
        rejected: 'AI value rejected (not a valid date)',
      });
      expect(control('supplier').value).toBe('Acme Corp');
    });

    it('says when only the first part of a long document was read', async () => {
      await render();
      await arrive(
        job({ status: 'ready', fields: SUGGESTIONS, text: { source: 'plain', truncated: true } }),
      );
      expect(host().state).toBe('partial');
      expect(text()).toContain('Only the first part of a long document was read.');
    });

    it('does not count user fields, which are never sent, as unread', async () => {
      await render();
      await arrive(
        job({
          status: 'ready',
          fields: [
            ...SUGGESTIONS,
            { ...notFound('owner'), status: 'skipped', reason: 'USER_FIELD' },
          ],
        }),
      );
      expect(host().state).toBe('ready');
      expect(text()).toContain('AI filled 3 of 5 fields.');
    });
  });

  describe('stale, failed and quiet', () => {
    it('does not apply suggestions made for another schema version', async () => {
      await render();
      await arrive(job({ status: 'ready', schemaVersion: 2, fields: SUGGESTIONS }));
      expect(text()).toContain('The content type changed; suggestions were not applied.');
      expect(host().state).toBe('stale');
      expect(control('supplier').value).toBe('');
      expect(host().marks).toEqual({});
    });

    it('offers Try again for a retryable failure: cancel, then a new upload', async () => {
      await render();
      await arrive(
        job({
          status: 'failed',
          errorCode: 'AI_UNAVAILABLE',
          errorReason: 'provider',
          retryable: true,
        }),
      );
      expect(text()).toContain('Automatic fill failed. Fill in the fields yourself.');
      expect(host().state).toBe('failed');
      store.start.mockImplementationOnce(async () => {
        const again = job({ id: 'j2' });
        store.push(again);
        return again;
      });
      button('Try again')?.click();
      await settle();
      expect(store.discard).toHaveBeenCalledWith('j1');
      expect(store.start).toHaveBeenCalledTimes(2);
      expect(host().jobIds).toEqual(['j1', null, 'j2']);
    });

    it('offers no Try again when the failure would repeat', async () => {
      await render();
      await arrive(
        job({ status: 'failed', errorCode: 'AI_UNAVAILABLE', errorReason: 'content_filter' }),
      );
      expect(text()).toContain('Automatic fill failed.');
      expect(button('Try again')).toBeUndefined();
    });

    it.each([
      ['UNSUPPORTED_FILE', 'no_text', 'Automatic fill not available for this file type.'],
      ['UNSUPPORTED_FILE', 'type', 'Automatic fill not available for this file type.'],
      ['AI_DISABLED', null, 'Automatic fill is not available right now.'],
      ['AI_DISABLED_FOR_TENANT', null, 'Automatic fill is not available right now.'],
    ] as const)('shows %s (%s) as not available', async (code, reason, message) => {
      await render();
      await arrive(job({ status: 'failed', errorCode: code, errorReason: reason }));
      expect(text()).toContain(message);
      expect(host().state).toBe('not-available');
    });

    it('goes quiet when the user saved before the job finished', async () => {
      await render();
      await arrive(
        job({ status: 'failed', errorCode: 'EXTRACTION_INTERRUPTED', errorReason: 'confirm' }),
      );
      expect(element().querySelector('section')).toBeNull();
      expect(host().state).toBe('quiet');
      expect(text()).not.toContain('failed');
      expect(host().jobIds).toEqual(['j1']);
    });

    it('shows a restart as a retryable failure', async () => {
      await render();
      await arrive(
        job({
          status: 'failed',
          errorCode: 'EXTRACTION_INTERRUPTED',
          errorReason: 'restart',
          retryable: true,
        }),
      );
      expect(host().state).toBe('failed');
      expect(button('Try again')).toBeDefined();
    });

    it('hands the host no job once the job is gone, so it saves the normal way', async () => {
      await render();
      store.goneIds.set(new Set(['j1']));
      await settle();
      expect(host().jobIds).toEqual(['j1', null]);
      expect(host().state).toBe('quiet');
      expect(store.discard).not.toHaveBeenCalled();
    });
  });

  describe('changes and leaving', () => {
    it('discards the job and starts again for another file', async () => {
      await render();
      store.start.mockImplementationOnce(async () => {
        const again = job({ id: 'j2' });
        store.push(again);
        return again;
      });
      host().file.set(new File(['other'], 'other.txt', { type: 'text/plain' }));
      await settle();
      expect(store.discard).toHaveBeenCalledWith('j1');
      expect(host().jobIds).toEqual(['j1', null, 'j2']);
    });

    it('discards a job whose upload answered after the file changed', async () => {
      let answer!: (view: ExtractionJobView) => void;
      store.start.mockImplementationOnce(
        () => new Promise<ExtractionJobView>((resolve) => (answer = resolve)),
      );
      await render();
      store.start.mockImplementationOnce(async () => {
        const again = job({ id: 'j2' });
        store.push(again);
        return again;
      });
      host().file.set(new File(['other'], 'other.txt', { type: 'text/plain' }));
      await settle();
      answer(job({ id: 'late' }));
      await settle();
      expect(store.discard).toHaveBeenCalledWith('late');
      expect(host().jobIds).toEqual(['j2']);
    });

    it('discards its job when it goes away', async () => {
      await render();
      host().shown.set(false);
      await settle();
      expect(store.stop).toHaveBeenCalledWith('j1');
      expect(store.discard).toHaveBeenCalledWith('j1');
    });
  });

  describe('phones', () => {
    it('puts the actions in one overflow menu', async () => {
      narrow = true;
      await render();
      await arrive(job({ status: 'ready', fields: SUGGESTIONS }));
      expect(button('Accept 1 low-confidence suggestion')).toBeUndefined();
      const more = element().querySelector('button[aria-label="Automatic fill actions"]');
      expect(more).not.toBeNull();
      (more as HTMLButtonElement).click();
      await settle();
      const items = [...document.querySelectorAll('[role="menuitem"]')].map((item) =>
        item.textContent?.trim(),
      );
      expect(items).toEqual(['Accept 1 low-confidence suggestion', 'Clear AI values']);
    });
  });
});
