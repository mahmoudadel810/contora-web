import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../auth/session.store';
import type { Session } from '../models';
import { AccessApi } from './access.api';
import type { Person } from './access.models';
import { PeopleStore } from './people.store';

const person = (id: string, displayName: string): Person => ({ id, displayName });

const session = (id: string): Session =>
  ({
    user: { id, email: `${id}@x.test`, displayName: id, role: 'admin' },
    tenant: { id: `t-${id}`, name: 'Acme' },
    accessToken: 'token',
    expiresIn: 900,
  }) as Session;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('PeopleStore', () => {
  const list = vi.fn<AccessApi['people']>();
  let store: PeopleStore;
  let sessions: SessionStore;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: AccessApi, useValue: { people: list } }],
    });
    store = TestBed.inject(PeopleStore);
    sessions = TestBed.inject(SessionStore);
  });

  it('loads once per signed-in user and shows only that user its people', async () => {
    sessions.start(session('a'));
    list.mockResolvedValue([person('p1', 'Ada')]);
    await store.load();
    await store.load();
    expect(list).toHaveBeenCalledTimes(1);
    expect(store.names().get('p1')).toBe('Ada');
    sessions.start(session('b'));
    expect(store.names().size).toBe(0);
  });

  it('keeps the current user its people when a late answer for the previous user arrives', async () => {
    const forA = deferred<Person[]>();
    const forB = deferred<Person[]>();
    list.mockReturnValueOnce(forA.promise).mockReturnValueOnce(forB.promise);
    sessions.start(session('a'));
    const loadA = store.load();
    sessions.start(session('b'));
    const loadB = store.load();
    forB.resolve([person('p2', 'Bob')]);
    await loadB;
    forA.resolve([person('p1', 'Ada')]);
    await loadA;
    expect([...store.names()]).toEqual([['p2', 'Bob']]);
    await store.load();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('keeps the current user its load when a late failure for the previous user arrives', async () => {
    const forA = deferred<Person[]>();
    const forB = deferred<Person[]>();
    list.mockReturnValueOnce(forA.promise).mockReturnValueOnce(forB.promise);
    sessions.start(session('a'));
    const loadA = store.load();
    sessions.start(session('b'));
    const loadB = store.load();
    forA.reject(new Error('Cannot reach the server'));
    await expect(loadA).rejects.toThrow('Cannot reach the server');
    const again = store.load();
    expect(list).toHaveBeenCalledTimes(2);
    forB.resolve([person('p2', 'Bob')]);
    await Promise.all([loadB, again]);
    expect(store.names().get('p2')).toBe('Bob');
  });

  it('fetches again after its own failed load', async () => {
    sessions.start(session('a'));
    list.mockRejectedValueOnce(new Error('Boom')).mockResolvedValueOnce([person('p1', 'Ada')]);
    await expect(store.load()).rejects.toThrow('Boom');
    await store.load();
    expect(store.names().get('p1')).toBe('Ada');
  });
});
