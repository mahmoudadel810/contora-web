import { TestBed } from '@angular/core/testing';
import type { AuditEntry } from '../models';
import { Actor, actorOf } from './actor';

const entry = (patch: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 'e1',
  action: 'RECORD_CREATED',
  actor: { id: 'u1', email: 'ada@example.test', displayName: 'Ada Admin' },
  resource: null,
  context: {},
  createdAt: '2026-09-30T10:00:00.000Z',
  ...patch,
});

describe('actorOf', () => {
  it('names the person when the entry has an actor', () => {
    expect(actorOf(entry())).toEqual({
      kind: 'person',
      name: 'Ada Admin',
      id: 'u1',
      email: 'ada@example.test',
    });
    expect(actorOf(entry({ action: 'SHARE_LINK_CREATED', context: { linkId: 'l1' } })).kind).toBe(
      'person',
    );
  });

  it('names an external viewer for a share-link visit or a wrong link password', () => {
    for (const action of ['SHARE_LINK_ACCESSED', 'SHARE_LINK_PASSWORD_FAILED']) {
      expect(actorOf(entry({ action, actor: null, context: { linkId: 'l1' } }))).toEqual({
        kind: 'external',
        name: 'External viewer',
        id: null,
        email: null,
      });
    }
    expect(actorOf(entry({ action: 'SHARE_LINK_ACCESSED', actor: null })).name).toBe(
      'External viewer',
    );
  });

  it('falls back to the linkId for a share-link action it does not know yet', () => {
    expect(
      actorOf(entry({ action: 'SHARE_LINK_EXPIRED_VISIT', actor: null, context: { linkId: 'l1' } }))
        .kind,
    ).toBe('external');
    expect(actorOf(entry({ action: 'SHARE_LINK_SWEPT', actor: null })).kind).toBe('system');
  });

  it('names the system for any other entry without an actor', () => {
    expect(actorOf(entry({ action: 'SIGN_IN_FAILED', actor: null }))).toEqual({
      kind: 'system',
      name: 'System',
      id: null,
      email: null,
    });
    expect(
      actorOf(entry({ action: 'RECORD_PURGED', actor: null, context: { linkId: 'l1' } })).name,
    ).toBe('System');
  });
});

describe('Actor', () => {
  const render = (value: AuditEntry) => {
    const fixture = TestBed.createComponent(Actor);
    fixture.componentRef.setInput('entry', value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('shows a person with a decorative avatar in their colour beside the name', () => {
    const host = render(entry());
    expect(host.querySelector('.ct-who-name')?.textContent?.trim()).toBe('Ada Admin');
    const avatar = host.querySelector('app-avatar');
    expect(avatar?.getAttribute('aria-hidden')).toBe('true');
    expect(avatar?.getAttribute('data-kind')).toBe('person');
    expect(avatar?.textContent?.trim()).toBe('AA');
  });

  it('shows an external viewer and the system with non-person avatars', () => {
    const external = render(entry({ action: 'SHARE_LINK_ACCESSED', actor: null }));
    expect(external.querySelector('.ct-who-name')?.textContent?.trim()).toBe('External viewer');
    expect(external.querySelector('app-avatar')?.getAttribute('data-kind')).toBe('external');
    const system = render(entry({ action: 'SIGN_IN_FAILED', actor: null }));
    expect(system.querySelector('.ct-who-name')?.textContent?.trim()).toBe('System');
    expect(system.querySelector('app-avatar')?.getAttribute('data-kind')).toBe('system');
  });
});
