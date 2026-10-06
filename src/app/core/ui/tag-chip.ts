import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TAG_TONES } from '../file-types';
import { paletteIndex } from './hash';

export function tagTone(tag: string): (typeof TAG_TONES)[number] {
  return TAG_TONES[paletteIndex(tag.trim().toLowerCase(), TAG_TONES.length)];
}

@Component({
  selector: 'app-tag-chip',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'ct-tag ct-file-' + tone() + (removable() ? ' ct-tag-removable' : '')",
    '[attr.title]': 'tag()',
  },
  template: `
    <span class="ct-tag-text">{{ tag() }}</span>
    @if (removable()) {
      <button
        type="button"
        class="ct-tag-remove"
        [attr.aria-label]="'Remove tag ' + tag()"
        (click)="remove.emit(tag())"
      >
        <mat-icon aria-hidden="true">close</mat-icon>
      </button>
    }
  `,
})
export class TagChip {
  readonly tag = input.required<string>();
  readonly removable = input(false);
  readonly remove = output<string>();

  protected readonly tone = computed(() => tagTone(this.tag()));
}
