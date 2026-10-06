import type { ShareLinkStatus, ShareLinkView } from '../../core/api/share-links.models';
import { pluralize, relativeTime } from '../../core/ui/pipes';

export const SHARE_STATUS_LABELS: Record<ShareLinkStatus, string> = {
  active: 'Active',
  expired: 'Expired',
  revoked: 'Revoked',
};

export function accessSummary(
  link: Pick<ShareLinkView, 'accessCount' | 'lastAccessedAt'>,
  now: Date = new Date(),
): string {
  if (link.accessCount === 0) return 'Not opened yet';
  const count = `Accessed ${pluralize(link.accessCount, 'time')}`;
  return link.lastAccessedAt ? `${count} · last ${relativeTime(link.lastAccessedAt, now)}` : count;
}

export function revokedSummary(link: ShareLinkView): string {
  if (link.revokeReason === 'SHARER_REMOVED') return 'Revoked: the sharer left the workspace';
  return link.revokedBy ? `Revoked by ${link.revokedBy.displayName}` : 'Revoked';
}

export function canRevoke(
  link: ShareLinkView,
  userId: string | null | undefined,
  canManageAll: boolean,
): boolean {
  return link.status === 'active' && (canManageAll || (!!userId && link.sharedBy.id === userId));
}
