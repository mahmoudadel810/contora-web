import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, input, output, type Provider } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AiExtractionApi, type ExtractionJobView } from '../../core/api/ai-extraction.api';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { FoldersApi } from '../../core/api/folders.api';
import { RecordsApi } from '../../core/api/records.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, FolderDetail, RecordItem, Session } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';
import { AiExtractionStore } from '../ai-extraction/ai-extraction.store';
import type { AiFieldMark } from '../ai-extraction/ai-field-mark';
import { AiMetadataReview } from '../ai-extraction/ai-metadata-review';
import type { MetadataGroup } from './metadata-form';
import { AI_FILL_EXPIRED, NewRecordPage, NOT_SAVED_YET } from './new-record-page';

const at = '2026-10-01T09:00:00.000Z';

const type = (id: string, aiExtraction: boolean): ContentType => ({
  id,
  name: aiExtraction ? 'AI Invoice' : 'Memo',
  description: '',
  fields: [{ key: 'supplier', label: 'Supplier', type: 'text', required: false }],
  schemaVersion: 1,
  status: 'active',
  aiExtraction,
  createdAt: at,
  updatedAt: at,
});

const root: FolderDetail = {
  folder: {
    id: 'f1',
    name: 'Repository',
    parentId: null,
    isRoot: true,
    createdAt: at,
    updatedAt: at,
  },
  breadcrumbs: [{ id: 'f1', name: 'Repository' }],
  folders: [],
};

const conflict = (details: Record<string, unknown>) =>
  new HttpErrorResponse({
    status: 409,
    error: { code: 'EXTRACTION_NOT_CONFIRMABLE', message: 'Not confirmable', details },
  });

@Component({ selector: 'app-ai-metadata-review', template: '' })
class StubReview {
  readonly file = input.required<File>();
  readonly contentType = input.required<ContentType>();
  readonly folderId = input.required<string>();
  readonly group = input.required<MetadataGroup>();
  readonly marksChange = output<Record<string, AiFieldMark>>();
  readonly jobIdChange = output<string | null>();
}

describe('NewRecordPage', () => {
  let fixture: ComponentFixture<NewRecordPage>;
  let router: Router;
  const contentTypes = { list: vi.fn<ContentTypesApi['list']>() };
  const folders = { root: vi.fn<FoldersApi['root']>(), get: vi.fn<FoldersApi['get']>() };
  const records = { create: vi.fn<RecordsApi['create']>() };
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const fill = (label: string, value: string) => {
    const field = [...host().querySelectorAll('mat-form-field')].find((f) =>
      f.querySelector('mat-label')?.textContent?.includes(label),
    );
    const control = field?.querySelector('input') as HTMLInputElement;
    control.value = value;
    control.dispatchEvent(new Event('input'));
  };
  const pick = async (file: File) => {
    const picker = host().querySelector('input[type=file]') as HTMLInputElement;
    Object.defineProperty(picker, 'files', { value: [file], configurable: true });
    picker.dispatchEvent(new Event('change'));
    await settle();
  };
  const submit = async () => {
    const create = [...host().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Create record',
    );
    create?.click();
    await settle();
  };
  const strip = (): StubReview | undefined =>
    fixture.debugElement.query(By.directive(StubReview))?.componentInstance;
  const file = new File(['Supplier: Acme Corp'], 'invoice.txt', { type: 'text/plain' });

  function setUp(store: unknown, extra: Provider[] = []) {
    vi.resetAllMocks();
    folders.root.mockResolvedValue(root);
    records.create.mockResolvedValue({ id: 'r-normal' } as RecordItem);
    TestBed.configureTestingModule({
      imports: [NewRecordPage],
      providers: [
        provideRouter([]),
        { provide: ContentTypesApi, useValue: contentTypes },
        { provide: FoldersApi, useValue: folders },
        { provide: RecordsApi, useValue: records },
        { provide: NotifyService, useValue: notify },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false }) } },
        ...(store ? [{ provide: AiExtractionStore, useValue: store }] : []),
        ...extra,
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  }

  async function open(types: ContentType[]): Promise<void> {
    contentTypes.list.mockResolvedValue(types);
    fixture = TestBed.createComponent(NewRecordPage);
    fixture.detectChanges();
    await settle();
  }

  describe('saving with and without a job', () => {
    const store = { confirm: vi.fn<AiExtractionStore['confirm']>() };

    beforeEach(() => {
      TestBed.overrideComponent(NewRecordPage, {
        remove: { imports: [AiMetadataReview] },
        add: { imports: [StubReview] },
      });
      setUp(store);
    });

    it('shows the strip only for a type with AI and a picked file', async () => {
      await open([type('t1', true)]);
      expect(strip()).toBeUndefined();
      await pick(file);
      expect(strip()?.contentType().id).toBe('t1');
      expect(strip()?.folderId()).toBe('f1');
    });

    it('never shows the strip for a type without AI', async () => {
      await open([type('t2', false)]);
      await pick(file);
      expect(strip()).toBeUndefined();
    });

    it('saves as JSON without the file while the strip holds a job', async () => {
      store.confirm.mockResolvedValue({ id: 'r-ai' } as RecordItem);
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      fill('Name', 'Invoice ACME-001');
      fill('Supplier', 'Acme Corp');
      await submit();
      expect(records.create).not.toHaveBeenCalled();
      expect(store.confirm).toHaveBeenCalledWith('j1', {
        name: 'Invoice ACME-001',
        contentTypeId: 't1',
        folderId: 'f1',
        metadata: { supplier: 'Acme Corp' },
        comment: undefined,
        tags: undefined,
      });
      expect(router.navigate).toHaveBeenCalledWith(['/records', 'r-ai']);
    });

    it('uses the normal create with the file when there is no job', async () => {
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit(null);
      fill('Name', 'Invoice ACME-002');
      await submit();
      expect(store.confirm).not.toHaveBeenCalled();
      expect(records.create).toHaveBeenCalledWith(expect.objectContaining({ file }));
      expect(router.navigate).toHaveBeenCalledWith(['/records', 'r-normal']);
    });

    it('treats a 409 that names the record as success', async () => {
      store.confirm.mockRejectedValue(conflict({ status: 'confirmed', recordId: 'r-done' }));
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      fill('Name', 'Invoice ACME-003');
      await submit();
      expect(notify.success).toHaveBeenCalledWith('Record created');
      expect(router.navigate).toHaveBeenCalledWith(['/records', 'r-done']);
      expect(records.create).not.toHaveBeenCalled();
    });

    it('says "not saved yet" for a 409 without a record and never creates again', async () => {
      store.confirm.mockRejectedValue(conflict({ status: 'ready', recordId: null, saving: true }));
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      fill('Name', 'Invoice ACME-004');
      await submit();
      expect(host().querySelector('[role="alert"]')?.textContent).toContain(NOT_SAVED_YET);
      expect(records.create).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      await submit();
      expect(store.confirm).toHaveBeenCalledTimes(2);
      expect(records.create).not.toHaveBeenCalled();
    });

    it('falls back to the normal create only after the job ended unconfirmed', async () => {
      store.confirm.mockRejectedValue(conflict({ status: 'expired', recordId: null }));
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      fill('Name', 'Invoice ACME-005');
      await submit();
      expect(host().querySelector('[role="alert"]')?.textContent).toContain(AI_FILL_EXPIRED);
      expect(records.create).not.toHaveBeenCalled();
      await submit();
      expect(records.create).toHaveBeenCalledWith(expect.objectContaining({ file }));
    });

    it('falls back to the normal create when no confirm holds a job that can never be saved', async () => {
      store.confirm.mockRejectedValue(
        conflict({ status: 'failed', recordId: null, saving: false }),
      );
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      fill('Name', 'Invoice ACME-005b');
      await submit();
      expect(host().querySelector('[role="alert"]')?.textContent).toContain(AI_FILL_EXPIRED);
      expect(records.create).not.toHaveBeenCalled();
      await submit();
      expect(records.create).toHaveBeenCalledWith(expect.objectContaining({ file }));
    });

    it('shows the field errors of a create refused at confirm', async () => {
      store.confirm.mockRejectedValue(
        new HttpErrorResponse({
          status: 400,
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Metadata is invalid',
            details: [{ path: 'metadata.supplier', message: 'Supplier is not allowed' }],
          },
        }),
      );
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      fill('Name', 'Invoice ACME-006');
      await submit();
      expect(host().querySelector('[role="alert"]')?.textContent).toContain('Metadata is invalid');
      expect(host().textContent).toContain('Supplier is not allowed');
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('forgets the job once the file is removed', async () => {
      await open([type('t1', true)]);
      await pick(file);
      strip()?.jobIdChange.emit('j1');
      (host().querySelector('button[aria-label="Remove file"]') as HTMLButtonElement).click();
      await settle();
      expect(strip()).toBeUndefined();
      fill('Name', 'Invoice ACME-007');
      await submit();
      expect(store.confirm).not.toHaveBeenCalled();
      expect(records.create).toHaveBeenCalledWith(expect.objectContaining({ file: null }));
    });
  });

  describe('leaving the page (real strip and store)', () => {
    const api = {
      status: vi.fn<AiExtractionApi['status']>(),
      start: vi.fn<AiExtractionApi['start']>(),
      get: vi.fn<AiExtractionApi['get']>(),
      confirm: vi.fn<AiExtractionApi['confirm']>(),
      discard: vi.fn<AiExtractionApi['discard']>(),
    };
    const queued = { id: 'j1', status: 'queued', stage: null } as ExtractionJobView;

    beforeEach(() => {
      setUp(null, [{ provide: AiExtractionApi, useValue: api }]);
      TestBed.inject(SessionStore).start({
        user: { id: 'u1', email: 'u1@x.test', displayName: 'Ada', role: 'member' },
        tenant: { id: 'tn', name: 'Acme' },
        accessToken: 'token',
        expiresIn: 900,
      } as Session);
      api.status.mockResolvedValue({ enabled: true, reason: null });
      api.start.mockResolvedValue(queued);
      api.get.mockResolvedValue(queued);
      api.discard.mockResolvedValue(undefined);
    });

    it('discards the job when the user leaves without saving', async () => {
      await open([type('t1', true)]);
      await pick(file);
      expect(api.start).toHaveBeenCalledWith(file, 't1', 'f1');
      fixture.destroy();
      expect(api.discard).toHaveBeenCalledWith('j1');
    });

    it('never discards while the save is in flight', async () => {
      let saved!: (record: RecordItem) => void;
      api.confirm.mockReturnValue(new Promise<RecordItem>((resolve) => (saved = resolve)));
      await open([type('t1', true)]);
      await pick(file);
      fill('Name', 'Invoice ACME-008');
      await submit();
      const body = expect.objectContaining({ name: 'Invoice ACME-008' });
      expect(api.confirm).toHaveBeenCalledWith('j1', body);
      fixture.destroy();
      expect(api.discard).not.toHaveBeenCalled();
      saved({ id: 'r1' } as RecordItem);
      await Promise.resolve();
      expect(api.discard).not.toHaveBeenCalled();
    });

    it('does not discard after the save went through', async () => {
      api.confirm.mockResolvedValue({ id: 'r1' } as RecordItem);
      await open([type('t1', true)]);
      await pick(file);
      fill('Name', 'Invoice ACME-009');
      await submit();
      expect(router.navigate).toHaveBeenCalledWith(['/records', 'r1']);
      fixture.destroy();
      expect(api.discard).not.toHaveBeenCalled();
    });
  });
});
