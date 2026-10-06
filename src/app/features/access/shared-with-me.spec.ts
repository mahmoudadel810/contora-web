import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MyAccess } from '../../core/api/access.models';
import { SharedWithMe, splitEntryPoints } from './shared-with-me';

const access: MyAccess = {
  unrestricted: false,
  entryPoints: [
    { type: 'folder', id: 'f1', name: 'Finance', level: 'edit' },
    { type: 'folder', id: 'f2', name: 'Legal', level: 'view' },
    { type: 'record', id: 'r1', name: 'Employment contract', level: 'view' },
  ],
};

describe('splitEntryPoints', () => {
  it('separates folders from records and keeps the server order', () => {
    const { folders, records } = splitEntryPoints(access);
    expect(folders.map((f) => f.name)).toEqual(['Finance', 'Legal']);
    expect(records.map((r) => r.name)).toEqual(['Employment contract']);
  });

  it('has nothing for no answer yet', () => {
    expect(splitEntryPoints(null)).toEqual({ folders: [], records: [] });
  });
});

describe('SharedWithMe', () => {
  let fixture: ComponentFixture<SharedWithMe>;
  let backend: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SharedWithMe],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SharedWithMe);
    fixture.detectChanges();
  });

  afterEach(() => backend.verify());

  it('shows progress while loading', () => {
    expect(el().querySelector('mat-progress-bar')?.getAttribute('aria-label')).toBe(
      'Loading what is shared with you',
    );
    backend.expectOne('/api/v1/me/access').flush(access);
  });

  it('lists shared folders and records with their level and links', async () => {
    backend.expectOne('/api/v1/me/access').flush(access);
    await settle();
    const folders = el().querySelector('[aria-label="Shared folders"]');
    const records = el().querySelector('[aria-label="Shared records"]');
    const folderLinks = [...(folders?.querySelectorAll('a') ?? [])];
    expect(folderLinks.map((a) => a.getAttribute('href'))).toEqual([
      '/repository/f1',
      '/repository/f2',
    ]);
    expect(folderLinks[0].textContent).toContain('Finance');
    expect(folderLinks[0].textContent).toContain('Edit');
    expect(folderLinks[1].textContent).toContain('View');
    const recordLinks = [...(records?.querySelectorAll('a') ?? [])];
    expect(recordLinks.map((a) => a.getAttribute('href'))).toEqual(['/records/r1']);
    expect(recordLinks[0].textContent).toContain('Employment contract');
    expect(el().textContent).not.toContain('Nothing has been shared with you yet');
  });

  it('says so when nothing is shared', async () => {
    backend.expectOne('/api/v1/me/access').flush({ unrestricted: false, entryPoints: [] });
    await settle();
    expect(el().textContent).toContain(
      'Nothing has been shared with you yet — ask an admin for access',
    );
    expect(el().querySelector('[aria-label="Shared folders"]')).toBeNull();
  });

  it('points an admin to the whole repository', async () => {
    backend.expectOne('/api/v1/me/access').flush({ unrestricted: true, entryPoints: [] });
    await settle();
    expect(el().textContent).toContain('You can see everything');
    expect(el().querySelector('a')?.getAttribute('href')).toBe('/repository');
    expect(el().textContent).not.toContain('Nothing has been shared with you yet');
  });

  it('shows the server message and retries', async () => {
    backend
      .expectOne('/api/v1/me/access')
      .flush(
        { code: 'INTERNAL', message: 'Something broke' },
        { status: 503, statusText: 'Unavailable' },
      );
    await settle();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load what is shared with you: Something broke',
    );
    expect(el().textContent).not.toContain('Nothing has been shared with you yet');
    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Retry'))?.click();
    backend.expectOne('/api/v1/me/access').flush(access);
    await settle();
    expect(el().querySelector('[role="alert"]')).toBeNull();
    expect(el().textContent).toContain('Finance');
  });
});

describe('SharedWithMe inside a section (level 3)', () => {
  let backend: HttpTestingController;

  const create = (level: 2 | 3) => {
    const fixture = TestBed.createComponent(SharedWithMe);
    fixture.componentRef.setInput('level', level);
    fixture.detectChanges();
    return fixture;
  };

  const settle = async (fixture: ComponentFixture<SharedWithMe>) => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SharedWithMe],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('uses an h3 and puts no second heading level under it when nothing is shared', async () => {
    const fixture = create(3);
    backend.expectOne('/api/v1/me/access').flush({ unrestricted: false, entryPoints: [] });
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('h1, h2, h3, h4')].map((h) => h.tagName)).toEqual(['H3']);
    expect(el.textContent).toContain(
      'Nothing has been shared with you yet — ask an admin for access',
    );
  });

  it('uses an h3 and no second heading for an admin', async () => {
    const fixture = create(3);
    backend.expectOne('/api/v1/me/access').flush({ unrestricted: true, entryPoints: [] });
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('h1, h2, h3, h4')].map((h) => h.tagName)).toEqual(['H3']);
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/repository');
  });

  it('names each section by its own heading, also with two on a page', async () => {
    const first = create(2);
    const second = create(3);
    for (const request of backend.match('/api/v1/me/access')) request.flush(access);
    await settle(first);
    await settle(second);
    const ids = [first, second].map((f) => {
      const section = (f.nativeElement as HTMLElement).querySelector('section');
      const id = section?.getAttribute('aria-labelledby') ?? '';
      expect(section?.querySelector(`[id="${id}"]`)?.textContent).toBe('Shared with you');
      return id;
    });
    expect(new Set(ids).size).toBe(2);
  });
});
