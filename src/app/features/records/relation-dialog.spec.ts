import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatSelectionListHarness } from '@angular/material/list/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import type { Page, RecordItem } from '../../core/models';
import { RelationDialog, SEARCH_DEBOUNCE_MS } from './relation-dialog';

const person = { id: 'u1', displayName: 'Ada' };

const record = (id: string, name: string): RecordItem => ({
  id,
  name,
  contentTypeId: 'ct1',
  contentTypeName: 'Invoice',
  folderId: 'f1',
  folderName: 'Invoices',
  currentVersion: 1,
  schemaVersion: 1,
  metadata: {},
  tags: [],
  file: null,
  checkedOut: null,
  createdBy: person,
  updatedBy: person,
  createdAt: '2026-09-28T10:00:00.000Z',
  updatedAt: '2026-09-28T10:00:00.000Z',
});

const page = (items: RecordItem[]): Page<RecordItem> => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 11,
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('RelationDialog', () => {
  let fixture: ComponentFixture<RelationDialog>;
  let backend: HttpTestingController;
  let closed: unknown[];

  beforeEach(async () => {
    closed = [];
    TestBed.configureTestingModule({
      imports: [RelationDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { recordId: 'self' } },
        { provide: MatDialogRef, useValue: { close: (value: unknown) => closed.push(value) } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RelationDialog);
    await settle();
  });

  afterEach(() => backend.verify());

  const settle = async () => {
    await fixture.whenStable();
    await wait(0);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const loader = () => TestbedHarnessEnvironment.loader(fixture);
  const addButton = () => loader().getHarness(MatButtonHarness.with({ text: 'Add' }));
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  async function answerSearch(q: string | null, items: RecordItem[]): Promise<void> {
    const request = backend.expectOne(
      (r) => r.url === '/api/v1/records' && r.params.get('q') === q,
    );
    expect(request.request.params.get('pageSize')).toBe('11');
    request.flush(page(items));
    await settle();
  }

  async function choose(label: string, recordName: string): Promise<void> {
    const select = await loader().getHarness(MatSelectHarness);
    await select.open();
    await select.clickOptions({ text: label });
    const list = await loader().getHarness(MatSelectionListHarness);
    await list.selectItems({ title: recordName });
    await settle();
  }

  it('lists the newest records without the current one and waits for both choices', async () => {
    await answerSearch(null, [record('self', 'This record'), record('r2', 'Contract W-1')]);
    expect(text()).toContain('Contract W-1');
    expect(text()).not.toContain('This record');
    expect(await (await addButton()).isDisabled()).toBe(true);

    const select = await loader().getHarness(MatSelectHarness);
    await select.open();
    await select.clickOptions({ text: 'Part of' });
    expect(await (await addButton()).isDisabled()).toBe(true);

    const list = await loader().getHarness(MatSelectionListHarness);
    await list.selectItems({ title: 'Contract W-1' });
    expect(await (await addButton()).isDisabled()).toBe(false);
  });

  it('sends the chosen option as kind and direction and closes with the relation', async () => {
    await answerSearch(null, [record('r2', 'Contract W-1')]);
    await choose('Has part', 'Contract W-1');
    await (await addButton()).click();

    const request = backend.expectOne('/api/v1/records/self/relations');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ kind: 'partOf', otherId: 'r2', direction: 'incoming' });

    request.flush({ id: 'rel1' }, { status: 201, statusText: 'Created' });
    await settle();
    expect(closed).toEqual([{ label: 'Has part', otherId: 'r2', otherName: 'Contract W-1' }]);
  });

  it('shows the server message when the relation already exists', async () => {
    await answerSearch(null, [record('r2', 'Contract W-1')]);
    await choose('Related to', 'Contract W-1');
    await (await addButton()).click();

    backend.expectOne('/api/v1/records/self/relations').flush(
      {
        statusCode: 409,
        code: 'RELATION_EXISTS',
        message: 'These records are already related this way',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(closed).toEqual([]);
    expect(text()).toContain('These records are already related this way');
    expect(await (await addButton()).isDisabled()).toBe(false);
  });

  it('keeps only the answer to the latest search', async () => {
    await answerSearch(null, []);
    const input = await loader().getHarness(MatInputHarness);
    await input.setValue('old');
    await wait(SEARCH_DEBOUNCE_MS + 50);
    const old = backend.expectOne((r) => r.params.get('q') === 'old');
    await input.setValue('new');
    await wait(SEARCH_DEBOUNCE_MS + 50);
    await answerSearch('new', [record('r3', 'Newer match')]);
    old.flush(page([record('r4', 'Stale match')]));
    await settle();
    expect(text()).toContain('Newer match');
    expect(text()).not.toContain('Stale match');
  });
});
