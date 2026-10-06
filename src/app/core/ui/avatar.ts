import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { paletteIndex } from './hash';

export type AvatarSize = 20 | 24 | 28 | 36 | 48;

export type AvatarKind = 'person' | 'system' | 'external';

export const AVATAR_TONES = 8;

export function avatarTone(userId: string): number {
  return paletteIndex(userId, AVATAR_TONES);
}

export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = [...words[0]][0];
  const last = words.length > 1 ? [...words[words.length - 1]][0] : '';
  return (first + last).toLocaleUpperCase();
}

const GLYPHS: Readonly<Record<Exclude<AvatarKind, 'person'>, string>> = {
  system: 'settings',
  external: 'link',
};

@Component({
  selector: 'app-avatar',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.role]': "decorative() ? null : 'img'",
    '[attr.aria-label]': 'decorative() ? null : name()',
    '[attr.aria-hidden]': "decorative() ? 'true' : null",
    '[attr.data-kind]': 'kind()',
  },
  template: `
    @if (glyph(); as icon) {
      <mat-icon aria-hidden="true">{{ icon }}</mat-icon>
    } @else {
      {{ letters() }}
    }
  `,
})
export class Avatar {
  readonly userId = input<string | null | undefined>(null);
  readonly name = input<string | null | undefined>(null);
  readonly size = input<AvatarSize>(28);
  readonly kind = input<AvatarKind>('person');
  readonly decorative = input(true);

  protected readonly glyph = computed(() => {
    const kind = this.kind();
    return kind === 'person' ? null : GLYPHS[kind];
  });
  protected readonly letters = computed(() => initials(this.name()));
  protected readonly classes = computed(() => {
    const kind = this.kind();
    const tone =
      kind === 'person' ? `ct-avatar-tone-${avatarTone(this.userId() ?? '')}` : `ct-avatar-${kind}`;
    return `ct-avatar ct-avatar-${this.size()} ${tone}`;
  });
}

export interface AvatarPerson {
  id: string;
  displayName: string;
}

@Component({
  selector: 'app-avatar-stack',
  imports: [Avatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ct-avatar-stack',
    role: 'img',
    '[attr.aria-label]': 'label()',
  },
  template: `
    @for (person of shown(); track person.id) {
      <app-avatar [userId]="person.id" [name]="person.displayName" [size]="size()" />
    }
    @if (hidden() > 0) {
      <span [class]="'ct-avatar ct-avatar-more ct-avatar-' + size()" aria-hidden="true"
        >+{{ hidden() }}</span
      >
    }
  `,
})
export class AvatarStack {
  readonly users = input.required<readonly AvatarPerson[]>();
  readonly max = input(3);
  readonly size = input<AvatarSize>(24);

  protected readonly shown = computed(() => this.users().slice(0, Math.max(0, this.max())));
  protected readonly hidden = computed(() => this.users().length - this.shown().length);
  protected readonly label = computed(() => avatarStackLabel(this.users(), this.max()));
}

export function avatarStackLabel(users: readonly AvatarPerson[], max: number): string {
  const names = users.slice(0, Math.max(0, max)).map((u) => u.displayName);
  const more = users.length - names.length;
  if (more > 0) return `${names.join(', ')}${names.length > 0 ? ' and ' : ''}${more} more`;
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
