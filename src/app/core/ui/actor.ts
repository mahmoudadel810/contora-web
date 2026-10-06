import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AuditEntry } from '../models';
import { Avatar, type AvatarKind, type AvatarSize } from './avatar';

export const EXTERNAL_VIEWER_ACTIONS: readonly string[] = [
  'SHARE_LINK_ACCESSED',
  'SHARE_LINK_PASSWORD_FAILED',
];

export interface ActorView {
  kind: AvatarKind;
  name: string;
  id: string | null;
  email: string | null;
}

export function actorOf(entry: Pick<AuditEntry, 'action' | 'actor' | 'context'>): ActorView {
  const actor = entry.actor;
  if (actor) {
    return { kind: 'person', name: actor.displayName, id: actor.id, email: actor.email };
  }
  if (isExternalViewer(entry)) {
    return { kind: 'external', name: 'External viewer', id: null, email: null };
  }
  return { kind: 'system', name: 'System', id: null, email: null };
}

function isExternalViewer(entry: Pick<AuditEntry, 'action' | 'context'>): boolean {
  if (EXTERNAL_VIEWER_ACTIONS.includes(entry.action)) return true;
  const linkId = entry.context?.['linkId'];
  return entry.action.startsWith('SHARE_LINK_') && typeof linkId === 'string' && linkId !== '';
}

@Component({
  selector: 'app-actor',
  imports: [Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ct-who', '[attr.data-kind]': 'view().kind' },
  template: `
    <app-avatar [kind]="view().kind" [userId]="view().id" [name]="view().name" [size]="size()" />
    <span class="ct-who-name">{{ view().name }}</span>
  `,
})
export class Actor {
  readonly entry = input.required<Pick<AuditEntry, 'action' | 'actor' | 'context'>>();
  readonly size = input<AvatarSize>(20);

  protected readonly view = computed(() => actorOf(this.entry()));
}
