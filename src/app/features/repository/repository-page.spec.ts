import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { FoldersApi } from '../../core/api/folders.api';
import { RecordsApi } from '../../core/api/records.api';
import type { Folder, FolderDetail } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { FolderPicker } from './folder-picker';
import { RepositoryPage } from './repository-page';

const folder = (id: string, name: string): Folder => ({
  id,
  name,
  parentId: 'root',
  isRoot: false,
  createdAt: '2026-09-28T10:00:00.000Z',
  updatedAt: '2026-09-28T10:00:00.000Z',
});

const detail = (id: string, name: string): FolderDetail => ({
  folder: folder(id, name),
  breadcrumbs: [
    { id: 'root', name: 'Repository' },
    { id, name },
  ],
  folders: [],
});

describe('RepositoryPage', () => {
  let fixture: ComponentFixture<RepositoryPage>;
  const folders = {
    get: vi.fn<FoldersApi['get']>(),
    root: vi.fn<FoldersApi['root']>(),
    tree: vi.fn<FoldersApi['tree']>(),
    rename: vi.fn<FoldersApi['rename']>(),
  };
  const list = vi.fn<RecordsApi['list']>();
  const prompt = vi.fn<Dialogs['prompt']>();
  const open = vi.fn();
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  let names: Record<string, string>;

  const host = () => fixture.nativeElement as HTMLElement;
  const title = () => host().querySelector('h1')?.textContent?.trim();
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const button = (label: string) =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.includes(label));

  beforeEach(async () => {
    vi.resetAllMocks();
    names = { a: 'Alpha', b: 'Beta' };
    folders.get.mockImplementation(async (id) => detail(id, names[id]));
    folders.tree.mockResolvedValue([]);
    list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
    TestBed.configureTestingModule({
      imports: [RepositoryPage],
      providers: [
        provideRouter([]),
        { provide: FoldersApi, useValue: folders },
        { provide: RecordsApi, useValue: { list } },
        { provide: Dialogs, useValue: { prompt, confirm: vi.fn() } },
        { provide: FolderPicker, useValue: { pick: vi.fn() } },
        { provide: MatDialog, useValue: { open } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(RepositoryPage);
    fixture.componentRef.setInput('folderId', 'a');
    fixture.detectChanges();
    await settle();
    expect(title()).toBe('Alpha');
  });

  it('after a batch upload, reloads the folder shown now, not the one it was opened in', async () => {
    const closed = new Subject<number>();
    open.mockReturnValue({ afterClosed: () => closed });
    button('Upload files here')?.click();
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][1].data.folderId).toBe('a');
    fixture.componentRef.setInput('folderId', 'b');
    await settle();
    expect(title()).toBe('Beta');
    closed.next(2);
    closed.complete();
    await settle();
    expect(notify.success).toHaveBeenCalledWith('2 records created');
    expect(folders.get).toHaveBeenLastCalledWith('b');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ folderId: 'b', page: 1 }));
    expect(title()).toBe('Beta');
  });

  it('reloads the folder and the tree after a failed rename, so a stale name is replaced', async () => {
    names['a'] = 'Alpha (renamed)';
    prompt.mockResolvedValue('Alpha 2');
    folders.rename.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        statusText: 'Conflict',
        error: { statusCode: 409, code: 'FOLDER_NAME_TAKEN', message: 'Name taken' },
      }),
    );
    const treeCalls = folders.tree.mock.calls.length;
    await (fixture.componentInstance as unknown as { rename(f: Folder): Promise<void> }).rename(
      folder('a', 'Alpha'),
    );
    await settle();
    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(notify.success).not.toHaveBeenCalled();
    expect(folders.tree.mock.calls.length).toBe(treeCalls + 1);
    expect(title()).toBe('Alpha (renamed)');
  });
});
