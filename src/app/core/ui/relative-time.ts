import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
} from '@angular/core';
import { relativeTime } from './pipes';

export type TimeFormat = 'relative' | 'absolute';

@Component({
  selector: 'app-relative-time',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (instant(); as when) {
      <time [attr.datetime]="when.toISOString()" [title]="exact()">{{ text() }}</time>
    }
  `,
})
export class RelativeTime {
  readonly value = input<string | Date | null | undefined>(null);
  readonly format = input<TimeFormat>('relative');

  private readonly locale = inject(LOCALE_ID);

  protected readonly instant = computed(() => toInstant(this.value()));
  protected readonly exact = computed(() => {
    const when = this.instant();
    return when ? formatDate(when, 'medium', this.locale) : '';
  });
  protected readonly text = computed(() => {
    const when = this.instant();
    if (!when) return '';
    return this.format() === 'absolute' ? this.exact() : relativeTime(when);
  });
}

export function toInstant(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const when = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(when.getTime()) ? null : when;
}
