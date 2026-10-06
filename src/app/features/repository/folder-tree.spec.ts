import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Folder } from '../../core/models';
import { buildFolderTree, FolderTree, folderPathIds } from './folder-tree';

const folder = (id: string, name: string, parentId: string | null): Folder => ({
  id,
  name,
  parentId,
  isRoot: parentId === null,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
});

const FOLDERS: Folder[] = [
  folder('legal', 'Legal', 'root'),
  folder('root', 'Repository', null),
  folder('inv', 'Invoices', 'fin'),
  folder('fin', 'Finance', 'root'),
  folder('hr', 'HR', 'root'),
  folder('q3', 'Q3', 'inv'),
  folder('arch', 'Archive', 'fin'),
];

describe('buildFolderTree', () => {
  it('nests folders under their parents, sorted by name', () => {
    const [root, ...others] = buildFolderTree(FOLDERS);
    expect(others).toEqual([]);
    expect(root.folder.id).toBe('root');
    expect(root.children.map((n) => n.folder.name)).toEqual(['Finance', 'HR', 'Legal']);
    const finance = root.children[0];
    expect(finance.children.map((n) => n.folder.name)).toEqual(['Archive', 'Invoices']);
    expect(finance.children[1].children.map((n) => n.folder.id)).toEqual(['q3']);
  });

  it('leaves out folders whose parent is not listed', () => {
    const roots = buildFolderTree([folder('root', 'Repository', null), folder('x', 'X', 'gone')]);
    expect(roots).toHaveLength(1);
    expect(roots[0].children).toEqual([]);
  });

  it('is empty for no folders', () => {
    expect(buildFolderTree([])).toEqual([]);
  });
});

describe('folderPathIds', () => {
  it('lists the folder and its ancestors, outermost first', () => {
    expect(folderPathIds(FOLDERS, 'q3')).toEqual(['root', 'fin', 'inv', 'q3']);
    expect(folderPathIds(FOLDERS, 'root')).toEqual(['root']);
  });

  it('is empty for an unknown or missing folder', () => {
    expect(folderPathIds(FOLDERS, 'nope')).toEqual([]);
    expect(folderPathIds(FOLDERS, null)).toEqual([]);
  });

  it('stops on a cycle instead of looping', () => {
    const cyclic = [folder('a', 'A', 'b'), folder('b', 'B', 'a')];
    expect(folderPathIds(cyclic, 'a')).toEqual(['b', 'a']);
  });
});

describe('FolderTree', () => {
  const render = async (currentId: string) => {
    TestBed.configureTestingModule({
      imports: [FolderTree],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(FolderTree);
    fixture.componentRef.setInput('folders', FOLDERS);
    fixture.componentRef.setInput('currentId', currentId);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };
  const names = (el: HTMLElement) =>
    [...el.querySelectorAll('a .name')].map((n) => n.textContent?.trim());

  it('opens the path to the current folder and marks it as the current page', async () => {
    const fixture = await render('inv');
    const el = fixture.nativeElement as HTMLElement;
    expect(names(el)).toEqual([
      'Repository',
      'Finance',
      'Archive',
      'Invoices',
      'Q3',
      'HR',
      'Legal',
    ]);
    const current = el.querySelectorAll('a[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('Invoices');
    expect(el.querySelector('nav')?.getAttribute('aria-label')).toBe('Folder tree');
  });

  it('shows only the first level below the root when the root is current', async () => {
    const fixture = await render('root');
    const el = fixture.nativeElement as HTMLElement;
    expect(names(el)).toEqual(['Repository', 'Finance', 'HR', 'Legal']);
    expect(el.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe(
      '/repository/root',
    );
  });

  it('expands and collapses a folder with its button', async () => {
    const fixture = await render('root');
    const el = fixture.nativeElement as HTMLElement;
    const expand = el.querySelector<HTMLButtonElement>('button[aria-label="Expand Finance"]');
    expect(expand?.getAttribute('aria-expanded')).toBe('false');
    expand?.click();
    fixture.detectChanges();
    expect(names(el)).toEqual(['Repository', 'Finance', 'Archive', 'Invoices', 'HR', 'Legal']);
    const collapse = el.querySelector<HTMLButtonElement>('button[aria-label="Collapse Finance"]');
    expect(collapse?.getAttribute('aria-expanded')).toBe('true');
    collapse?.click();
    fixture.detectChanges();
    expect(names(el)).toEqual(['Repository', 'Finance', 'HR', 'Legal']);
    expect(el.querySelector('button[aria-label$="HR"]')).toBeNull();
  });
});
