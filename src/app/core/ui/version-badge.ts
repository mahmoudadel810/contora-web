import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export function versionLayers(count: number): 1 | 2 | 3 {
  if (!Number.isFinite(count) || count <= 1) return 1;
  return count >= 3 ? 3 : 2;
}

@Component({
  selector: 'app-version-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'ct-version ct-version-' + layers()",
    role: 'img',
    '[attr.aria-label]': "'Version ' + version()",
    '[attr.data-layers]': 'layers()',
  },
  template: `
    <span class="ct-version-layers" aria-hidden="true"></span>
    <span aria-hidden="true">v{{ version() }}</span>
  `,
})
export class VersionBadge {
  readonly version = input.required<number>();
  readonly count = input<number | null>(null);

  protected readonly layers = computed(() => versionLayers(this.count() ?? this.version()));
}
