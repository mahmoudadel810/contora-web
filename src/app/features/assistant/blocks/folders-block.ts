import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { FoldersBlock } from '../../../core/api/assistant.types';
import { AssistantLink } from './assistant-link';

@Component({
  selector: 'app-assistant-folders-block',
  imports: [MatIconModule, AssistantLink],
  template: `
    <ul aria-label="Folders">
      @for (folder of block().items; track folder.id) {
        <li>
          <span class="tile" aria-hidden="true"><mat-icon>folder</mat-icon></span>
          <span class="body">
            <app-assistant-link class="name" [link]="folder.link" [label]="folder.name" />
            <span class="meta">{{ folder.path }}</span>
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    ul {
      display: grid;
      gap: var(--ct-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      gap: var(--ct-space-3);
      align-items: center;
      padding: var(--ct-space-2) var(--ct-space-3);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
      min-inline-size: 0;
    }
    .tile {
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: 32px;
      block-size: 32px;
      border-radius: 8px;
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-primary);
    }
    .body {
      display: grid;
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
  `,
})
export class AssistantFoldersBlock {
  readonly block = input.required<FoldersBlock>();
}
