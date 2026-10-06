import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { SessionList } from '../../core/models';
import { MemberSessionsDialog } from './member-sessions-dialog';

const list = (n: number): SessionList => ({
  items: Array.from({ length: n }, (_, i) => ({
    id: `0000000${i}-0000-4000-8000-000000000000`,
    startedAt: '2026-09-28T10:00:00.000Z',
    lastRefreshedAt: '2026-09-28T10:30:00.000Z',
    expiresAt: '2099-01-01T00:00:00.000Z',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0',
    current: false,
  })),
  accessTokenTtlSeconds: 900,
});

describe('MemberSessionsDialog', () => {
  let fixture: ComponentFixture<MemberSessionsDialog>;
  let backend: HttpTestingController;
  let snacks: string[];
  const el = () => fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes(text));

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    snacks = [];
    TestBed.configureTestingModule({
      imports: [MemberSessionsDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { member: { id: 'u2', displayName: 'Max' } } },
        { provide: MatSnackBar, useValue: { open: (message: string) => snacks.push(message) } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MemberSessionsDialog);
    fixture.detectChanges();
    backend.expectOne('/api/v1/members/u2/sessions').flush(list(2));
    await settle();
  });

  afterEach(() => backend.verify());

  it('lists the sessions and says what each sign-out does', () => {
    expect(el().querySelectorAll('li').length).toBe(2);
    expect(el().textContent).toContain('signed out within 15 minutes');
    expect(el().textContent).toContain('takes effect immediately');
    expect(el().textContent).not.toContain('This device');
  });

  it('signs out one session and reloads', async () => {
    el().querySelector<HTMLButtonElement>('li button')?.click();
    const request = backend.expectOne(
      '/api/v1/members/u2/sessions/00000000-0000-4000-8000-000000000000',
    );
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    backend.expectOne('/api/v1/members/u2/sessions').flush(list(1));
    await settle();
    expect(snacks[0]).toContain('Firefox on Windows is signed out');
    expect(el().querySelectorAll('li').length).toBe(1);
  });

  it('signs the member out everywhere', async () => {
    button('Sign out everywhere')?.click();
    const request = backend.expectOne('/api/v1/members/u2/sessions');
    expect(request.request.method).toBe('DELETE');
    request.flush({ revoked: 2 });
    await settle();
    backend.expectOne('/api/v1/members/u2/sessions').flush(list(0));
    await settle();
    expect(snacks).toEqual(['Max is signed out everywhere (2 sessions).']);
    expect(el().textContent).toContain('Max is not signed in anywhere.');
    expect(button('Sign out everywhere')).toBeUndefined();
  });
});
