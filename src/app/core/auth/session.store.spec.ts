import { TestBed } from '@angular/core/testing';
import type { Session } from '../models';
import { SessionStore } from './session.store';

const session: Session = {
  user: {
    id: 'u1',
    email: 'a@b.io',
    displayName: 'A',
    role: 'admin',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'Acme', slug: 'acme' },
  accessToken: 'token-1',
  expiresIn: 900,
};

describe('SessionStore', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  it('starts empty', () => {
    const store = TestBed.inject(SessionStore);
    expect(store.isSignedIn()).toBe(false);
    expect(store.accessToken()).toBeNull();
    expect(store.isAdmin()).toBe(false);
  });

  it('holds the session in memory only', () => {
    const store = TestBed.inject(SessionStore);
    store.start(session);
    expect(store.isSignedIn()).toBe(true);
    expect(store.accessToken()).toBe('token-1');
    expect(store.tenant()?.name).toBe('Acme');
    expect(store.isAdmin()).toBe(true);
    expect(sessionStorage.length + localStorage.length).toBe(0);
  });

  it('updates the user and clears', () => {
    const store = TestBed.inject(SessionStore);
    store.setUser(session.user);
    expect(store.isSignedIn()).toBe(false);
    store.start(session);
    store.setUser({ ...session.user, role: 'member', displayName: 'B' });
    expect(store.isAdmin()).toBe(false);
    expect(store.user()?.displayName).toBe('B');
    store.clear();
    expect(store.isSignedIn()).toBe(false);
  });

  it('counts local user writes, and nothing else, in the user version', () => {
    const store = TestBed.inject(SessionStore);
    store.start(session);
    const version = store.userVersion;
    store.setUser({ ...session.user, displayName: 'Read' });
    store.start({ ...session, accessToken: 'token-2' });
    expect(store.userVersion).toBe(version);
    store.applyWrite({ ...session.user, displayName: 'Written' });
    expect(store.user()?.displayName).toBe('Written');
    expect(store.userVersion).toBe(version + 1);
  });

  it('keeps the signed-in user when a set or a write brings another user', () => {
    const store = TestBed.inject(SessionStore);
    const next = { ...session.user, id: 'u2', displayName: 'B', role: 'member' as const };
    store.start({ ...session, user: next, accessToken: 'token-b' });
    const version = store.userVersion;
    store.setUser(session.user);
    store.applyWrite(session.user);
    expect(store.user()).toEqual(next);
    expect(store.isAdmin()).toBe(false);
    expect(store.accessToken()).toBe('token-b');
    expect(store.userVersion).toBe(version);
  });

  it('ignores a write when no one is signed in', () => {
    const store = TestBed.inject(SessionStore);
    const version = store.userVersion;
    store.applyWrite(session.user);
    expect(store.isSignedIn()).toBe(false);
    expect(store.userVersion).toBe(version);
  });

  it('still applies a set and a write of the signed-in user', () => {
    const store = TestBed.inject(SessionStore);
    store.start(session);
    const version = store.userVersion;
    store.setUser({ ...session.user, role: 'member' });
    expect(store.isAdmin()).toBe(false);
    store.applyWrite({ ...session.user, displayName: 'Written' });
    expect(store.user()?.displayName).toBe('Written');
    expect(store.isAdmin()).toBe(true);
    expect(store.userVersion).toBe(version + 1);
  });
});
