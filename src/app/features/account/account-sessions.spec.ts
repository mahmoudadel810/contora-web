import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { SessionList, SessionView } from '../../core/models';
import { Dialogs, type ConfirmOptions } from '../../core/ui/dialogs';
import { AccountSessions } from './account-sessions';

const session = (id: string, current: boolean, userAgent: string): SessionView => ({
  id,
  startedAt: '2026-09-28T10:00:00.000Z',
  lastRefreshedAt: '2026-09-28T10:30:00.000Z',
  expiresAt: '2099-01-01T00:00:00.000Z',
  userAgent,
  current,
});

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1';

const both: SessionList = {
  items: [
    session('11111111-1111-4111-8111-111111111111', true, CHROME),
    session('22222222-2222-4222-8222-222222222222', false, IPHONE),
  ],
  accessTokenTtlSeconds: 600,
};
const onlyThis: SessionList = { items: [both.items[0]], accessTokenTtlSeconds: 600 };

describe('AccountSessions', () => {
  let fixture: ComponentFixture<AccountSessions>;
  let backend: HttpTestingController;
  let snacks: string[];
  let asked: ConfirmOptions[];
  let answer: boolean;
  const el = () => fixture.nativeElement as HTMLElement;
  const othersButton = () =>
    [...el().querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Sign out other sessions'),
    );

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    snacks = [];
    asked = [];
    answer = true;
    TestBed.configureTestingModule({
      imports: [AccountSessions],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: { open: (message: string) => snacks.push(message) } },
        {
          provide: Dialogs,
          useValue: {
            confirm: (options: ConfirmOptions) => {
              asked.push(options);
              return Promise.resolve(answer);
            },
          },
        },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountSessions);
    fixture.detectChanges();
    const request = backend.expectOne('/api/v1/auth/sessions');
    expect(request.request.withCredentials).toBe(true);
    request.flush(both);
    await settle();
  });

  afterEach(() => backend.verify());

  it('marks this device and says how soon a signed-out tab stops working', () => {
    expect(el().textContent).toContain('This device');
    expect(el().textContent).toContain('signed out within 10 minutes');
    expect(el().querySelectorAll('li button').length).toBe(1);
  });

  it('signs out another session', async () => {
    el().querySelector<HTMLButtonElement>('li button')?.click();
    const request = backend.expectOne('/api/v1/auth/sessions/22222222-2222-4222-8222-222222222222');
    expect(request.request.method).toBe('DELETE');
    expect(request.request.withCredentials).toBe(true);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    backend.expectOne('/api/v1/auth/sessions').flush(onlyThis);
    await settle();
    expect(snacks).toEqual([
      'Safari on iOS is signed out. A tab open there stops working within 10 minutes.',
    ]);
    expect(othersButton()).toBeUndefined();
  });

  it('asks before signing out the other sessions, with honest timing', async () => {
    othersButton()?.click();
    await settle();
    expect(asked[0].message).toContain('Sign out 1 other session?');
    expect(asked[0].message).toContain('They are signed out within 10 minutes.');
    const request = backend.expectOne(
      (r) => r.url === '/api/v1/auth/sessions' && r.method === 'DELETE',
    );
    request.flush({ revoked: 1 });
    await settle();
    backend.expectOne('/api/v1/auth/sessions').flush(onlyThis);
    await settle();
    expect(snacks).toEqual(['1 session signed out. They stop working within 10 minutes.']);
  });

  it('does nothing when the question is cancelled', async () => {
    answer = false;
    othersButton()?.click();
    await settle();
    backend.expectNone((r) => r.method === 'DELETE');
  });

  it('shows the server message when a sign-out is refused', async () => {
    el().querySelector<HTMLButtonElement>('li button')?.click();
    backend
      .expectOne('/api/v1/auth/sessions/22222222-2222-4222-8222-222222222222')
      .flush(
        { code: 'CURRENT_SESSION', message: 'This is the session you are using; sign out instead' },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();
    backend.expectOne('/api/v1/auth/sessions').flush(both);
    await settle();
    expect(snacks).toEqual(['This is the session you are using; sign out instead']);
  });
});
