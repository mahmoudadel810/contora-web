import { Pipe, PipeTransform } from '@angular/core';

const EXTERNAL_VIEWER_ACTIONS: ReadonlySet<string> = new Set([
  'SHARE_LINK_ACCESSED',
  'SHARE_LINK_PASSWORD_FAILED',
]);

export function actorName(entry: {
  action: string;
  actor?: { displayName: string } | null;
}): string {
  if (entry.actor) return entry.actor.displayName;
  return EXTERNAL_VIEWER_ACTIONS.has(entry.action) ? 'External viewer' : 'System';
}

@Pipe({ name: 'actorName' })
export class ActorNamePipe implements PipeTransform {
  transform(entry: { action: string; actor?: { displayName: string } | null }): string {
    return actorName(entry);
  }
}
