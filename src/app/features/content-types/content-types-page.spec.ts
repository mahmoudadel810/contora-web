import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, Session } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { ContentTypesPage } from './content-types-page';

const type = (id: string, name: string): ContentType =>
  ({
    id,
    name,
    description: '',
    fields: [],
    schemaVersion: 1,
    status: 'active',
    createdAt: '2026-09-28T10:00:00.000Z',
    updatedAt: '2026-09-28T10:00:00.000Z',
  }) as ContentType;

const conflict = (message: string) =>
  new HttpErrorResponse({
    status: 409,
    statusText: 'Conflict',
    error: { statusCode: 409, code: 'CONFLICT', message },
  });

interface Actions {
  toggleArchive(type: ContentType): Promise<void>;
  remove(type: ContentType): Promise<void>;
}

describe('ContentTypesPage', () => {
  let fixture: ComponentFixture<ContentTypesPage>;
  const api = {
    list: vi.fn<ContentTypesApi['list']>(),
    setArchived: vi.fn<ContentTypesApi['setArchived']>(),
    remove: vi.fn<ContentTypesApi['remove']>(),
  };
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  const confirm = vi.fn<Dialogs['confirm']>();
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const page = () => fixture.componentInstance as unknown as Actions;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [ContentTypesPage],
      providers: [
        provideRouter([]),
        { provide: ContentTypesApi, useValue: api },
        { provide: NotifyService, useValue: notify },
        { provide: Dialogs, useValue: { confirm } },
      ],
    });
    TestBed.inject(SessionStore).start({
      user: { id: 'u1', email: 'a@x.test', displayName: 'Ada', role: 'admin' },
      tenant: { id: 'x', name: 'Acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    api.list.mockResolvedValueOnce([type('t1', 'Invoice')]);
    fixture = TestBed.createComponent(ContentTypesPage);
    fixture.detectChanges();
    await settle();
    expect(text()).toContain('Invoice');
  });

  it('reloads the list after a failed archive, so the stale row is replaced', async () => {
    api.setArchived.mockRejectedValue(conflict('Already archived'));
    api.list.mockResolvedValueOnce([]);
    await page().toggleArchive(type('t1', 'Invoice'));
    await settle();
    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(text()).not.toContain('Invoice');
    expect(text()).toContain('No active content types');
  });

  it('reloads the list after a failed delete too', async () => {
    confirm.mockResolvedValue(true);
    api.remove.mockRejectedValue(conflict('Records use this content type'));
    api.list.mockResolvedValueOnce([type('t1', 'Invoice (renamed)')]);
    await page().remove(type('t1', 'Invoice'));
    await settle();
    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Invoice (renamed)');
  });

  it('reloads the list after a successful archive', async () => {
    api.setArchived.mockResolvedValue(undefined as never);
    api.list.mockResolvedValueOnce([]);
    await page().toggleArchive(type('t1', 'Invoice'));
    await settle();
    expect(notify.success).toHaveBeenCalledWith('Content type archived');
    expect(api.list).toHaveBeenCalledTimes(2);
  });
});

describe('ContentTypesPage card grid', () => {
  let fixture: ComponentFixture<ContentTypesPage>;
  const list = vi.fn<ContentTypesApi['list']>();
  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const invoice: ContentType = {
    ...type('t1', 'Invoice'),
    description: 'Supplier invoices',
    fields: [
      { key: 'supplier', label: 'Supplier', type: 'text', required: true },
      { key: 'amount', label: 'Amount', type: 'currency', required: false, currency: 'EUR' },
    ],
    schemaVersion: 3,
  };
  const contract: ContentType = { ...type('t2', 'Contract'), status: 'archived' };

  async function render(role: 'admin' | 'member') {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [ContentTypesPage],
      providers: [
        provideRouter([]),
        { provide: ContentTypesApi, useValue: { list, setArchived: vi.fn(), remove: vi.fn() } },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        { provide: Dialogs, useValue: { confirm: vi.fn() } },
      ],
    });
    TestBed.inject(SessionStore).start({
      user: { id: 'u1', email: 'a@x.test', displayName: 'Ada', role },
      tenant: { id: 'x', name: 'Acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    list.mockResolvedValue([invoice, contract]);
    fixture = TestBed.createComponent(ContentTypesPage);
    fixture.detectChanges();
    await settle();
  }
  const cards = () => [
    ...host().querySelectorAll<HTMLElement>('ul[aria-label="Content types"] > li'),
  ];
  const menuItems = () =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((el) =>
      el.textContent?.replace(/\s+/g, ' ').trim(),
    );

  it('shows each type as a card with its name, description, fields, schema and status', async () => {
    await render('admin');
    expect(host().querySelector('table')).toBeNull();
    const [first, second] = cards();
    expect(cards()).toHaveLength(2);
    const link = first.querySelector<HTMLAnchorElement>('a.type-link')!;
    expect(link.textContent?.trim()).toBe('Invoice');
    expect(link.getAttribute('href')).toBe('/content-types/t1');
    expect(first.textContent).toContain('Supplier invoices');
    expect(first.textContent).toContain('2 fields');
    expect(first.textContent).toContain('Schema v3');
    expect(first.querySelector('.status-chip')?.textContent).toContain('Active');
    expect(second.querySelector('.status-chip')?.textContent).toContain('Archived');
    expect(second.textContent).toContain('No description');
    const tile = first.querySelector<HTMLElement>('.type-tile')!;
    expect(tile.getAttribute('aria-hidden')).toBe('true');
    expect(tile.getAttribute('style')).toContain('var(--ct-file-');
  });

  it('gives admins a card menu with Edit, Archive or Unarchive, and Delete', async () => {
    await render('admin');
    const [first, second] = cards();
    first.querySelector<HTMLButtonElement>('button[aria-label="Actions for Invoice"]')!.click();
    await settle();
    expect(menuItems()).toEqual(['edit Edit', 'archive Archive', 'delete Delete']);
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    await settle();
    second.querySelector<HTMLButtonElement>('button[aria-label="Actions for Contract"]')!.click();
    await settle();
    expect(menuItems()).toContain('unarchive Unarchive');
  });

  it('gives members the cards without a menu; the name opens the read-only field list', async () => {
    await render('member');
    expect(cards()).toHaveLength(2);
    expect(host().querySelector('button[aria-label^="Actions for"]')).toBeNull();
    expect(cards()[0].querySelector('a.type-link')?.getAttribute('href')).toBe('/content-types/t1');
  });
});
