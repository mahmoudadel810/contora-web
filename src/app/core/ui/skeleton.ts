import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type SkeletonShape = 'row' | 'card' | 'recordHeader';

@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ct-skeleton',
    role: 'status',
    '[attr.aria-label]': "'Loading ' + what()",
    'aria-busy': 'true',
    '[attr.data-shape]': 'shape()',
  },
  template: `
    @for (item of items(); track item) {
      <div
        class="ct-skeleton-item"
        [class.ct-skeleton-row]="shape() === 'row'"
        [class.ct-skeleton-card]="shape() === 'card'"
        [class.ct-skeleton-header]="shape() === 'recordHeader'"
        aria-hidden="true"
      >
        <span class="ct-skeleton-block"></span>
        <span class="ct-skeleton-lines">
          <span class="ct-skeleton-bar"></span>
          <span class="ct-skeleton-bar"></span>
        </span>
      </div>
    }
  `,
})
export class Skeleton {
  readonly shape = input<SkeletonShape>('row');
  readonly count = input(3);
  readonly what = input('content');

  protected readonly items = computed(() => {
    const n = this.shape() === 'recordHeader' ? 1 : Math.max(1, Math.floor(this.count()));
    return Array.from({ length: n }, (_, i) => i);
  });
}
