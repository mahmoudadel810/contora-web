import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { extensionBadge, fileKind, FILE_TYPES } from '../file-types';

export type FileIconSize = 20 | 32 | 40 | 48 | 96;

@Component({
  selector: 'app-file-icon',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'ct-tile ct-tile-' + size() + ' ct-file-' + kind()",
    '[attr.role]': "decorative() ? null : 'img'",
    '[attr.aria-label]': 'decorative() ? null : info().label',
    '[attr.aria-hidden]': "decorative() ? 'true' : null",
    '[attr.data-kind]': 'kind()',
  },
  template: `
    <mat-icon class="filled" aria-hidden="true">{{ info().glyph }}</mat-icon>
    @if (badge(); as text) {
      <span class="ct-tile-ext" aria-hidden="true">{{ text }}</span>
    }
  `,
})
export class FileIcon {
  readonly mime = input<string | null | undefined>(null);
  readonly fileName = input<string | null | undefined>(null);
  readonly size = input<FileIconSize>(32);
  readonly showExtension = input<boolean | null>(null);
  readonly decorative = input(false);

  protected readonly kind = computed(() => fileKind(this.mime(), this.fileName()));
  protected readonly info = computed(() => FILE_TYPES[this.kind()]);
  protected readonly badge = computed(() => {
    const show = this.showExtension() ?? this.size() >= 48;
    return show ? extensionBadge(this.kind(), this.fileName()) : null;
  });
}
