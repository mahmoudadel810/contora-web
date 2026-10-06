import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { STATUS_LABELS, type StatusKind } from '../labels';
import { relativeTime } from './pipes';

export type StatusTone = 'neutral' | 'warn' | 'mine' | 'ok' | 'info' | 'danger';

export const STATUS_STYLES = {
  checkedOut: { icon: 'lock', tone: 'warn' },
  checkedOutByMe: { icon: 'lock_person', tone: 'mine' },
  current: { icon: 'check_circle', tone: 'ok' },
  archived: { icon: 'inventory_2', tone: 'neutral' },
  suspended: { icon: 'block', tone: 'danger' },
  pending: { icon: 'schedule', tone: 'info' },
  held: { icon: 'timer', tone: 'warn' },
} as const satisfies Record<StatusKind, { icon: string; tone: StatusTone }>;

@Component({
  selector: 'app-status-chip',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'ct-chip ct-chip-' + style().tone",
    '[attr.data-kind]': 'kind()',
  },
  template: `
    <mat-icon aria-hidden="true">{{ style().icon }}</mat-icon>
    <span>{{ text() }}</span>
  `,
})
export class StatusChip {
  readonly kind = input.required<StatusKind>();
  readonly label = input<string | null>(null);
  readonly since = input<string | Date | null>(null);

  protected readonly style = computed(() => STATUS_STYLES[this.kind()]);
  protected readonly text = computed(() => {
    const words = this.label() ?? STATUS_LABELS[this.kind()];
    const since = this.since();
    return since ? `${words} · ${relativeTime(since)}` : words;
  });
}
