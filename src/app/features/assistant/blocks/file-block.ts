import { Component, computed, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { FileBlock } from '../../../core/api/assistant.types';
import type { FileRef } from '../../../core/models';
import { FileSizePipe } from '../../../core/ui/pipes';
import { FilePreview } from '../../records/file-preview';
import { AssistantLink } from './assistant-link';
import { AssistantFileTile } from './file-tile';

const RECORD_ID = /^[a-f0-9]{24}$/;

/**
 * A file card. When the server says the file is previewable, "Show preview" opens the existing
 * record preview, which reads the file through the existing content route of this API with the
 * user's token (§5.3): never another host, and nothing in this feature trusts a URL.
 */
@Component({
  selector: 'app-assistant-file-block',
  imports: [MatButtonModule, AssistantLink, AssistantFileTile, FilePreview, FileSizePipe],
  template: `
    <div class="head">
      <app-assistant-file-tile [fileName]="block().fileName" [mimeType]="block().mimeType" />
      <div class="body">
        <app-assistant-link class="name" [link]="block().link" [label]="block().fileName" />
        <span class="meta">{{ block().mimeType }} · {{ block().size | fileSize }}</span>
      </div>
    </div>
    @if (canPreview()) {
      <button
        mat-button
        type="button"
        class="toggle"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="previewId()"
        (click)="open.set(!open())"
      >
        {{ open() ? 'Hide preview' : 'Show preview' }}
      </button>
      @if (open()) {
        <div class="preview" [id]="previewId()">
          <app-file-preview [recordId]="block().recordId" [version]="'current'" [file]="file()" />
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--ct-space-2);
      padding: var(--ct-space-3);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
      min-inline-size: 0;
    }
    .head {
      display: flex;
      gap: var(--ct-space-3);
      min-inline-size: 0;
    }
    .body {
      display: grid;
      gap: var(--ct-space-1);
      min-inline-size: 0;
    }
    .name {
      font: var(--ct-font-body-strong);
    }
    .meta {
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
    .toggle {
      justify-self: start;
    }
    .preview {
      max-block-size: 360px;
      overflow: auto;
      border-radius: var(--ct-radius-sm);
      background: var(--ct-color-surface-sunken);
    }
  `,
})
export class AssistantFileBlock {
  readonly block = input.required<FileBlock>();
  protected readonly open = signal(false);
  protected readonly previewId = computed(() => `assistant-preview-${this.block().id}`);
  /**
   * Only a well-formed record id reaches the preview's content request (§17.13): the id is
   * server data, but it is placed into a path, so it is checked before use.
   */
  protected readonly canPreview = computed(
    () => this.block().previewable === true && RECORD_ID.test(this.block().recordId ?? ''),
  );
  /** The preview needs no hash; the block carries none (FileRef.sha256 stays empty). */
  protected readonly file = computed<FileRef>(() => ({
    sha256: '',
    size: this.block().size,
    mimeType: this.block().mimeType,
    fileName: this.block().fileName,
  }));
}
