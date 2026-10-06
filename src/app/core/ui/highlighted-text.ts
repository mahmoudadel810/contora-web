import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { foldWithOffsets } from '../search/arabic-normalize';
import { highlightSegments } from './highlight-segments';

@Component({
  selector: 'app-highlighted-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (segment of segments(); track $index) {
      @if (segment.mark) {
        <mark>{{ segment.text }}</mark>
      } @else {
        <span>{{ segment.text }}</span>
      }
    }
  `,
  styles: `
    mark {
      padding: 0;
      border-radius: 2px;
      background: var(--ct-color-warning-soft);
      color: var(--ct-color-text);
    }
  `,
})
export class HighlightedText {
  readonly text = input.required<string>();
  readonly query = input('');

  protected readonly segments = computed(() =>
    highlightSegments(this.text(), this.query(), foldWithOffsets),
  );
}
