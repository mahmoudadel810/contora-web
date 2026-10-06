import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../auth/session.store';
import type { Session } from '../models';
import { NotificationsStore, type AppNotification } from './notifications.api';

const sessionFor = (id: string): Session => ({
  user: {
    id,
    email: `${id}@x.io`,
    displayName: id,
    role: 'member',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: `t-${id}`, name: 'T', slug: 't' },
  accessToken: 'token',
  expiresIn: 900,
});

const item = (id: string, read: boolean): AppNotification => ({
  id,
  kind: 'COMMENT_ON_RECORD',
  title: `Note ${id}`,
  body: '',
  recordId: 'r1',
  actor: { id: 'u2', displayName: 'Bob' },
  read,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('NotificationsStore', () => {
  let store: NotificationsStore;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    store = TestBed.inject(NotificationsStore);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  async function load(): Promise<void> {
    const loading = store.refresh();
    backend
      .expectOne('/api/v1/notifications')
      .flush({ items: [item('a', false), item('b', true)], unread: 1 });
    await loading;
  }

  it('loads the inbox and marks one as read without refetching', async () => {
    await load();
    expect(store.unread()).toBe(1);
    const marking = store.markRead(store.items()[0]);
    backend.expectOne({ method: 'POST', url: '/api/v1/notifications/a/read' }).flush(null);
    await marking;
    expect(store.unread()).toBe(0);
    expect(store.items().every((n) => n.read)).toBe(true);
  });

  it('does not call the API for an item that is already read', async () => {
    await load();
    await store.markRead(store.items()[1]);
    backend.expectNone('/api/v1/notifications/b/read');
    expect(store.unread()).toBe(1);
  });

  it('never shows one user’s inbox to the next user in the same tab', async () => {
    const session = TestBed.inject(SessionStore);
    session.start(sessionFor('u1'));
    await load();
    expect(store.items()).toHaveLength(2);
    session.clear();
    session.start(sessionFor('u2'));
    expect(store.items()).toEqual([]);
    expect(store.unread()).toBe(0);
  });

  it('asks only for unread items when filtering', async () => {
    const loading = store.refresh(true);
    backend
      .expectOne(
        (req) => req.url === '/api/v1/notifications' && req.params.get('unread') === 'true',
      )
      .flush({ items: [], unread: 0 });
    await loading;
    expect(store.items()).toEqual([]);
  });
});
