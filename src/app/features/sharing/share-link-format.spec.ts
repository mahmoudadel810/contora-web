import type { ShareLinkView } from '../../core/api/share-links.models';
import { accessSummary, canRevoke, revokedSummary } from './share-link-format';

const ME = { id: 'u-me', displayName: 'Ada' };
const COLLEAGUE = { id: 'u-other', displayName: 'Bob' };

const link = (id: string, over: Partial<ShareLinkView> = {}): ShareLinkView => ({
  id,
  recordId: 'a',
  status: 'active',
  expiresAt: '2026-10-07T12:00:00.000Z',
  hasPassword: false,
  sharedBy: ME,
  createdAt: '2026-09-30T12:00:00.000Z',
  accessCount: 0,
  lastAccessedAt: null,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  ...over,
});

describe('share link summaries', () => {
  const now = new Date('2026-09-30T12:00:00.000Z');

  it('counts the opens and says when the last one was', () => {
    expect(accessSummary({ accessCount: 0, lastAccessedAt: null }, now)).toBe('Not opened yet');
    expect(accessSummary({ accessCount: 1, lastAccessedAt: '2026-09-30T10:00:00.000Z' }, now)).toBe(
      'Accessed 1 time · last 2 h ago',
    );
    expect(accessSummary({ accessCount: 3, lastAccessedAt: '2026-09-30T11:55:00.000Z' }, now)).toBe(
      'Accessed 3 times · last 5 min ago',
    );
  });

  it('says why and by whom a link was revoked', () => {
    expect(revokedSummary(link('1', { status: 'revoked', revokedBy: COLLEAGUE }))).toBe(
      'Revoked by Bob',
    );
    expect(revokedSummary(link('1', { status: 'revoked', revokeReason: 'SHARER_REMOVED' }))).toBe(
      'Revoked: the sharer left the workspace',
    );
  });

  it('offers Revoke on your own live links, or on all live links when managing all', () => {
    expect(canRevoke(link('1'), ME.id, false)).toBe(true);
    expect(canRevoke(link('1', { sharedBy: COLLEAGUE }), ME.id, false)).toBe(false);
    expect(canRevoke(link('1', { sharedBy: COLLEAGUE }), ME.id, true)).toBe(true);
    expect(canRevoke(link('1', { status: 'expired' }), ME.id, true)).toBe(false);
    expect(canRevoke(link('1', { status: 'revoked' }), ME.id, true)).toBe(false);
    expect(canRevoke(link('1'), null, false)).toBe(false);
  });
});
