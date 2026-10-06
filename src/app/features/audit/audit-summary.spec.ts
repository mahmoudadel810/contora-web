import type { AuditEntry } from '../../core/models';
import { auditSummary } from './audit-summary';

const entry = (action: string, context: Record<string, unknown>): AuditEntry => ({
  id: 'a1',
  action,
  actor: { id: 'u1', email: 'ada@example.test', displayName: 'Ada' },
  resource: { type: 'record', id: 'r1', label: 'Invoice' },
  context,
  createdAt: '2026-09-28T10:00:00.000Z',
});

describe('auditSummary', () => {
  it('summarises record creation, renames and tag changes', () => {
    expect(
      auditSummary(
        entry('RECORD_CREATED', { contentType: 'Invoice', file: { name: 'a.pdf', size: 3 } }),
      ),
    ).toBe('Invoice · a.pdf');
    expect(auditSummary(entry('RECORD_CREATED', { contentType: 'Invoice', file: null }))).toBe(
      'Invoice',
    );
    expect(auditSummary(entry('RECORD_UPDATED', { previousName: 'Old' }))).toBe(
      'Renamed from "Old"',
    );
    expect(auditSummary(entry('RECORD_TAGS_CHANGED', { added: ['a'], removed: ['b'] }))).toBe(
      '+a · −b',
    );
  });

  it('summarises versions and restores', () => {
    expect(
      auditSummary(entry('VERSION_CREATED', { version: 3, newFile: null, comment: 'Marked paid' })),
    ).toBe('v3 · Marked paid');
    expect(
      auditSummary(
        entry('VERSION_CREATED', { version: 2, newFile: { name: 'v2.txt' }, comment: '' }),
      ),
    ).toBe('v2 · v2.txt');
    expect(auditSummary(entry('VERSION_RESTORED', { restoredFrom: 1, newVersion: 4 }))).toBe(
      'v1 restored as v4',
    );
  });

  it('shows a comment excerpt only when the server sends one', () => {
    expect(auditSummary(entry('COMMENT_ADDED', { commentId: 'c1', excerpt: 'Checked' }))).toBe(
      '"Checked"',
    );
    expect(auditSummary(entry('COMMENT_ADDED', { commentId: 'c1' }))).toBe('');
    expect(auditSummary(entry('COMMENT_DELETED', { commentId: 'c1' }))).toBe('');
  });

  it('summarises relations, check-in and the security actions', () => {
    expect(
      auditSummary(entry('RELATION_ADDED', { label: 'Part of', otherName: 'Invoice ACME-001' })),
    ).toBe('Part of · Invoice ACME-001');
    expect(auditSummary(entry('RECORD_FORCE_RELEASED', { heldBy: 'Max' }))).toBe('Held by Max');
    expect(
      auditSummary(entry('SIGN_IN_FAILED', { email: 'max@example.test', reason: 'credentials' })),
    ).toBe('Wrong email or password');
    expect(auditSummary(entry('SIGN_IN_FAILED', { reason: 'inactive' }))).toBe(
      'Account not active',
    );
    expect(auditSummary(entry('SIGN_IN_FAILED', { reason: 'toString' }))).toBe('');
    expect(auditSummary(entry('SIGN_IN_FAILED', { email: 'max@example.test' }))).toBe('');
    expect(auditSummary(entry('ACCESS_DENIED', { attemptedAction: 'admin.overview' }))).toBe(
      'Tried admin.overview',
    );
    expect(auditSummary(entry('MEMBER_ROLE_CHANGED', { from: 'member', to: 'admin' }))).toBe(
      'member → admin',
    );
  });

  it('shows nothing for unknown actions and for missing or malformed keys', () => {
    expect(auditSummary(entry('RECORD_MOVED', { fromFolderId: 'f1', toFolderId: 'f2' }))).toBe('');
    expect(auditSummary(entry('VERSION_CREATED', { version: 'x' }))).toBe('');
    expect(auditSummary(entry('RECORD_TAGS_CHANGED', { added: 'a' }))).toBe('');
    expect(auditSummary({ ...entry('RECORD_UPDATED', {}), context: undefined as never })).toBe('');
  });

  it('summarises suspensions, reactivations and rejoining', () => {
    expect(auditSummary(entry('MEMBER_SUSPENDED', { role: 'member' }))).toBe('As member');
    expect(auditSummary(entry('MEMBER_REACTIVATED', { role: 'admin' }))).toBe('As admin');
    expect(auditSummary(entry('MEMBER_SUSPENDED', {}))).toBe('');
    expect(auditSummary(entry('INVITATION_ACCEPTED', { role: 'member', rejoined: true }))).toBe(
      'As member · Rejoined',
    );
    expect(auditSummary(entry('INVITATION_ACCEPTED', { role: 'admin' }))).toBe('As admin');
  });

  it('summarises access grants by grantee and level', () => {
    expect(
      auditSummary(
        entry('ACCESS_GRANTED', {
          userId: 'u2',
          userEmail: 'max@example.test',
          level: 'edit',
          previousLevel: null,
        }),
      ),
    ).toBe('max@example.test · Edit');
    expect(
      auditSummary(
        entry('ACCESS_GRANTED', {
          userId: 'u2',
          userEmail: 'max@example.test',
          level: 'edit',
          previousLevel: 'view',
        }),
      ),
    ).toBe('max@example.test · View → Edit');
    expect(auditSummary(entry('ACCESS_GRANTED', { level: 'owner' }))).toBe('');
  });

  it('summarises revoked access, with the check-outs still held', () => {
    expect(
      auditSummary(
        entry('ACCESS_REVOKED', {
          userId: 'u2',
          userEmail: 'max@example.test',
          level: 'view',
          heldCheckouts: 0,
        }),
      ),
    ).toBe('max@example.test · Was View');
    expect(
      auditSummary(
        entry('ACCESS_REVOKED', { userEmail: 'max@example.test', level: 'edit', heldCheckouts: 2 }),
      ),
    ).toBe('max@example.test · Was Edit · 2 check-outs still held');
    expect(
      auditSummary(entry('ACCESS_REVOKED', { userEmail: null, level: 'edit', heldCheckouts: 1 })),
    ).toBe('Was Edit · 1 check-out still held');
  });

  it('says which access level a refused change needed', () => {
    expect(
      auditSummary(
        entry('ACCESS_DENIED', {
          attemptedAction: 'access.edit',
          attemptedAccess: 'edit',
          level: 'view',
          role: 'member',
        }),
      ),
    ).toBe('Needs Edit · Has View');
    expect(
      auditSummary(
        entry('ACCESS_DENIED', {
          attemptedAction: 'access.view',
          attemptedAccess: 'view',
          level: null,
        }),
      ),
    ).toBe('Needs View · No access');
    expect(auditSummary(entry('ACCESS_DENIED', { attemptedAction: 'members.read' }))).toBe(
      'Tried members.read',
    );
  });

  it('says which sessions were ended', () => {
    const revoked = (context: Record<string, unknown>) =>
      auditSummary(entry('SESSION_REVOKED', context));
    expect(revoked({ sessionId: 's1', scope: 'one', count: 1 })).toBe('One session');
    expect(revoked({ sessionId: null, scope: 'others', count: 2 })).toBe('Other sessions (2)');
    expect(revoked({ sessionId: null, scope: 'all', count: 1 })).toBe('All sessions (1)');
    expect(revoked({ scope: 'all' })).toBe('All sessions');
    expect(revoked({ count: 3 })).toBe('3 sessions');
    expect(revoked({})).toBe('');
  });
});
