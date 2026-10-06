import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BulkApi, type BulkResult } from '../../core/api/records.api';
import type { Page, RecordItem } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { FolderPicker } from '../repository/folder-picker';
import type { RecordSort } from './record-sort';
import { RecordsTable } from './records-table';

const person = { id: 'u1', displayName: 'Ada' };
const record = (id: string, name: string): RecordItem => ({
  id,
  name,
  contentTypeId: 't1',
  contentTypeName: 'Invoice',
  folderId: 'f1',
  folderName: 'Finance',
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
  pageSize: 20,
});

describe('RecordsTable', () => {
  let fixture: ComponentFixture<RecordsTable>;
  const host = () => fixture.nativeElement as HTMLElement;
  const prompt = vi.fn<Dialogs['prompt']>();
  const confirm = vi.fn<Dialogs['confirm']>();
  const tags = vi.fn<BulkApi['tags']>();
  const trash = vi.fn<BulkApi['trash']>();
  const success = vi.fn<NotifyService['success']>();
  const error = vi.fn<NotifyService['error']>();
  const sorts: RecordSort[] = [];
  let changes = 0;

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const button = (text: string) =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  const checkbox = (label: string) =>
    host().querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${label}"]`);

  beforeEach(async () => {
    vi.resetAllMocks();
    sorts.length = 0;
    changes = 0;
    TestBed.configureTestingModule({
      imports: [RecordsTable],
      providers: [
        provideRouter([]),
        { provide: Dialogs, useValue: { prompt, confirm } },
        { provide: BulkApi, useValue: { tags, trash, move: vi.fn() } },
        { provide: NotifyService, useValue: { success, error, info: vi.fn() } },
        { provide: FolderPicker, useValue: { pick: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(RecordsTable);
    fixture.componentRef.setInput('page', page([record('1', 'Alpha'), record('2', 'Beta')]));
    fixture.componentRef.setInput('columns', ['select', 'name', 'updated']);
    fixture.componentRef.setInput('sort', { active: 'name', direction: 'asc' });
    fixture.componentInstance.sortChange.subscribe((s) => sorts.push(s));
    fixture.componentInstance.changed.subscribe(() => changes++);
    await settle();
  });

  it('marks the active sort on its header and asks for the other direction on click', async () => {
    const [, nameHeader, updatedHeader] = [...host().querySelectorAll('th')];
    expect(nameHeader.getAttribute('aria-sort')).toBe('ascending');
    expect(updatedHeader.getAttribute('aria-sort')).toBe('none');
    (nameHeader.querySelector('.mat-sort-header-container') as HTMLElement).click();
    await settle();
    expect(sorts).toEqual([{ active: 'name', direction: 'desc' }]);
    (updatedHeader.querySelector('.mat-sort-header-container') as HTMLElement).click();
    await settle();
    expect(sorts[1]).toEqual({ active: 'updatedAt', direction: 'desc' });
  });

  it('selects all rows and shows the bulk toolbar', async () => {
    expect(host().querySelector('[role="toolbar"]')).toBeNull();
    checkbox('Select all records')?.click();
    await settle();
    expect(host().querySelector('[role="toolbar"]')?.textContent).toContain('2 selected');
    expect(checkbox('Select Alpha')?.checked).toBe(true);
    checkbox('Select Alpha')?.click();
    await settle();
    expect(host().querySelector('[role="toolbar"]')?.textContent).toContain('1 selected');
  });

  it('adds a tag to the selected records, reports the count and asks for a reload', async () => {
    const result: BulkResult = {
      succeeded: 2,
      failed: 0,
      results: [
        { id: '1', ok: true },
        { id: '2', ok: true },
      ],
    };
    prompt.mockResolvedValue('Q3');
    tags.mockResolvedValue(result);
    checkbox('Select all records')?.click();
    await settle();
    button('Add tag')?.click();
    await settle();
    expect(tags).toHaveBeenCalledWith(['1', '2'], ['Q3'], []);
    expect(success).toHaveBeenCalledWith('Tagged with "q3" (2)');
    expect(changes).toBe(1);
    expect(host().querySelector('[role="toolbar"]')).toBeNull();
  });

  it('names the records a bulk trash skipped', async () => {
    confirm.mockResolvedValue(true);
    trash.mockResolvedValue({
      succeeded: 0,
      failed: 1,
      results: [{ id: '2', ok: false, code: 'CHECKED_OUT', message: 'Checked out by Bob' }],
    });
    checkbox('Select Beta')?.click();
    await settle();
    button('Move to trash')?.click();
    await settle();
    expect(trash).toHaveBeenCalledWith(['2']);
    expect(error).toHaveBeenCalledTimes(1);
    expect((error.mock.calls[0][0] as Error).message).toBe(
      'Moved to trash: 0 done, 1 skipped (Beta: Checked out by Bob)',
    );
  });

  it('drops selected rows that a new page no longer lists', async () => {
    checkbox('Select all records')?.click();
    await settle();
    fixture.componentRef.setInput('page', page([record('2', 'Beta'), record('3', 'Gamma')]));
    await settle();
    expect(host().querySelector('[role="toolbar"]')?.textContent).toContain('1 selected');
    expect(checkbox('Select Beta')?.checked).toBe(true);
    expect(checkbox('Select Gamma')?.checked).toBe(false);
  });

  const nameLinks = () => [...host().querySelectorAll<HTMLAnchorElement>('td.mat-column-name a')];
  const ownText = (a: Element) =>
    [...a.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join('');

  it('shows names as plain text, without marks, when nothing is highlighted', () => {
    expect(host().querySelector('mark')).toBeNull();
    expect(host().querySelector('app-highlighted-text')).toBeNull();
    expect(nameLinks().map(ownText)).toEqual(['Alpha', 'Beta']);
  });

  it('sets the name link direction from the name', async () => {
    fixture.componentRef.setInput('page', page([record('1', 'فاتورة مؤسسة أحمد للتجارة')]));
    await settle();
    const [link] = nameLinks();
    expect(link.getAttribute('dir')).toBe('auto');
  });

  it('marks the highlight text in the names, Arabic letter forms folded', async () => {
    fixture.componentRef.setInput(
      'page',
      page([record('1', 'فاتورة مؤسسة أَحْمَد للتجارة'), record('2', 'Beta')]),
    );
    fixture.componentRef.setInput('highlight', 'احمد');
    await settle();
    const [arabic, beta] = nameLinks();
    expect([...arabic.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['أَحْمَد']);
    expect(arabic.querySelector('app-highlighted-text')?.textContent).toBe(
      'فاتورة مؤسسة أَحْمَد للتجارة',
    );
    expect(arabic.getAttribute('dir')).toBe('auto');
    expect(beta.querySelector('mark')).toBeNull();
    expect(beta.querySelector('app-highlighted-text')?.textContent).toBe('Beta');
    fixture.componentRef.setInput('highlight', '');
    await settle();
    expect(host().querySelector('mark')).toBeNull();
    expect(nameLinks().map(ownText)).toEqual(['فاتورة مؤسسة أَحْمَد للتجارة', 'Beta']);
  });

  it('has no selection column or toolbar without the select column', async () => {
    fixture.componentRef.setInput('columns', ['name', 'updated']);
    await settle();
    expect(checkbox('Select all records')).toBeNull();
  });

  it('shows each row a tile named after its file type beside the name, and its version badge', async () => {
    const withFile: RecordItem = {
      ...record('3', 'Scan'),
      currentVersion: 4,
      file: { sha256: 'x', size: 10, mimeType: 'application/pdf', fileName: 'scan.pdf' },
    };
    fixture.componentRef.setInput('page', page([withFile, record('1', 'Alpha')]));
    fixture.componentRef.setInput('columns', ['name', 'version']);
    await settle();
    const tiles = [...host().querySelectorAll('app-file-icon')];
    expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual(['PDF document', 'Form']);
    expect(tiles.every((t) => t.getAttribute('role') === 'img')).toBe(true);
    const links = [...host().querySelectorAll('td a')].map((a) => a.textContent?.trim());
    expect(links).toEqual(['Scan', 'Alpha']);
    const badges = [...host().querySelectorAll('app-version-badge')];
    expect(badges.map((b) => b.getAttribute('aria-label'))).toEqual(['Version 4', 'Version 1']);
    expect(badges[0].textContent?.trim()).toBe('v4');
  });
});
