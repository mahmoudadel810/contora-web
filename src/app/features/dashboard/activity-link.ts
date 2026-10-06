import type { AuditEntry } from '../../core/models';

export function activityLink(entry: AuditEntry): string[] | null {
  const resource = entry.resource;
  if (!resource?.id || entry.action.endsWith('_PURGED')) return null;
  if (resource.type === 'record') return ['/records', resource.id];
  if (resource.type === 'folder') return ['/repository', resource.id];
  return null;
}
