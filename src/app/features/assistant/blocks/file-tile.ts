import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { fileGlyph, fileKind } from './file-kind';

/** A small decorative file-type tile; the row text next to it already names the file. */
@Component({
  selector: 'app-assistant-file-tile',
  imports: [MatIconModule],
  host: {
    'aria-hidden': 'true',
    '[style.background]': "'var(--ct-file-' + kind() + '-bg)'",
    '[style.color]': "'var(--ct-file-' + kind() + '-fg)'",
  },
  template: `<mat-icon>{{ glyph() }}</mat-icon>`,
  styles: `
    :host {
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: 32px;
      block-size: 32px;
      border-radius: 8px;
    }
    mat-icon {
      font-size: 20px;
      inline-size: 20px;
      block-size: 20px;
    }
  `,
})
export class AssistantFileTile {
  readonly fileName = input<string | null>(null);
  readonly mimeType = input<string | null>(null);

  protected readonly kind = computed(() => fileKind(this.fileName(), this.mimeType()));
  protected readonly glyph = computed(() => fileGlyph(this.kind()));
}
