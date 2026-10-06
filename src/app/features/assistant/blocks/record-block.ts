import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { RecordBlock } from '../../../core/api/assistant.types';
import { RelativeTimePipe } from '../../../core/ui/pipes';
import { AssistantLink } from './assistant-link';
import { AssistantFileTile } from './file-tile';

@Component({
  selector: 'app-assistant-record-block',
  imports: [MatIconModule, AssistantLink, AssistantFileTile, RelativeTimePipe],
  template: `
    @let record = block().record;
    <div class="head">
      <app-assistant-file-tile [fileName]="record.fileName" />
      <div class="body">
        <app-assistant-link class="name" [link]="record.link" [label]="record.name" />
        <span class="meta">
          {{ record.contentTypeName }}
          @if (record.folderName) {
            · {{ record.folderName }}
          }
          · v{{ record.versions }} · updated {{ record.updatedAt | relativeTime }}
        </span>
      </div>
    </div>
    @if (record.checkedOutBy) {
      <p class="chip">
        <mat-icon aria-hidden="true">lock</mat-icon>Checked out by {{ record.checkedOutBy }}
      </p>
    }
    @if (record.metadata.length) {
      <dl>
        @for (field of record.metadata; track $index) {
          <dt>{{ field.label }}</dt>
          <dd>{{ field.value || '—' }}</dd>
        }
      </dl>
    }
    @if (record.tags.length) {
      <p class="meta">Tags: {{ record.tags.join(', ') }}</p>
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
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: var(--ct-space-1);
      justify-self: start;
      margin: 0;
      padding: var(--ct-space-1) var(--ct-space-2);
      border-radius: var(--ct-radius-pill);
      background: var(--ct-color-warning-soft);
      color: var(--ct-color-warning);
      font: var(--ct-font-meta);
    }
    .chip mat-icon {
      font-size: 16px;
      inline-size: 16px;
      block-size: 16px;
    }
    dl {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      gap: var(--ct-space-1) var(--ct-space-3);
      margin: 0;
      font: var(--ct-font-body);
    }
    dt {
      color: var(--ct-color-text-secondary);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class AssistantRecordBlock {
  readonly block = input.required<RecordBlock>();
}
