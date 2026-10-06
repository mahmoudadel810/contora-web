import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type FolderIconSize = 20 | 24 | 32 | 40 | 48;

@Component({
  selector: 'app-folder-icon',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'classes()',
    '[attr.data-glyph]': 'glyph()',
  },
  template: `
    <mat-icon
      class="filled"
      [attr.aria-hidden]="decorative() ? 'true' : null"
      [attr.role]="decorative() ? null : 'img'"
      [attr.aria-label]="decorative() ? null : name()"
      >{{ glyph() }}</mat-icon
    >
    @if (count() !== null && count() !== undefined) {
      <span class="ct-folder-count"
        >{{ count()
        }}<span class="cdk-visually-hidden"> {{ count() === 1 ? 'item' : 'items' }}</span></span
      >
    }
  `,
})
export class FolderIcon {
  readonly open = input(false);
  readonly root = input(false);
  readonly size = input<FolderIconSize>(24);
  readonly tile = input(false);
  readonly count = input<number | null | undefined>(null);
  readonly decorative = input(true);

  protected readonly glyph = computed(() =>
    this.root() ? 'domain' : this.open() ? 'folder_open' : 'folder',
  );
  protected readonly name = computed(() =>
    this.root() ? 'Repository' : this.open() ? 'Open folder' : 'Folder',
  );
  private readonly tileSize = computed(() => (this.size() === 24 ? 32 : this.size()));
  protected readonly classes = computed(() =>
    this.tile()
      ? `ct-folder ct-tile ct-tile-${this.tileSize()}`
      : `ct-folder ct-folder-${this.size()}`,
  );
}
