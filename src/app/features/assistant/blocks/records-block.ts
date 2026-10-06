import { Component, computed, input } from '@angular/core';
import type { RecordsBlock } from '../../../core/api/assistant.types';
import { RelativeTimePipe } from '../../../core/ui/pipes';
import { AssistantLink } from './assistant-link';
import { AssistantFileTile } from './file-tile';

/** Up to this many records show as cards; more (7–20) show as a table (§5.3). */
export const MAX_RECORD_CARDS = 6;

@Component({
  selector: 'app-assistant-records-block',
  imports: [AssistantLink, AssistantFileTile, RelativeTimePipe],
  template: `
    <h3 class="title">{{ block().title }}</h3>
    @if (asCards()) {
      <ul class="cards" [attr.aria-label]="block().title">
        @for (item of block().items; track item.id) {
          <li class="card">
            <app-assistant-file-tile [fileName]="item.fileName" />
            <div class="body">
              <app-assistant-link class="name" [link]="item.link" [label]="item.name" />
              <span class="meta">
                {{ item.contentTypeName }}
                @if (item.folderName) {
                  · {{ item.folderName }}
                }
                · {{ item.updatedAt | relativeTime }}
              </span>
              @if (item.tags.length) {
                <span class="meta">Tags: {{ item.tags.join(', ') }}</span>
              }
            </div>
          </li>
        }
      </ul>
    } @else {
      <div
        class="scroll"
        tabindex="0"
        role="region"
        [attr.aria-label]="block().title + ', table, scrolls sideways'"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Type</th>
              <th scope="col">Folder</th>
              <th scope="col">Updated</th>
              <th scope="col">Tags</th>
            </tr>
          </thead>
          <tbody>
            @for (item of block().items; track item.id) {
              <tr>
                <td><app-assistant-link [link]="item.link" [label]="item.name" /></td>
                <td>{{ item.contentTypeName }}</td>
                <td>{{ item.folderName ?? '—' }}</td>
                <td>{{ item.updatedAt | relativeTime }}</td>
                <td>{{ item.tags.join(', ') }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
    @if (moreThanShown()) {
      <p class="meta">Showing {{ block().items.length }} of {{ block().total }}.</p>
    }
    @if (block().link) {
      <app-assistant-link [link]="block().link" label="Open these results in search" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--ct-space-2);
      min-inline-size: 0;
    }
    .title {
      margin: 0;
      font: var(--ct-font-body-strong);
    }
    .cards {
      display: grid;
      gap: var(--ct-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .card {
      display: flex;
      gap: var(--ct-space-3);
      align-items: flex-start;
      padding: var(--ct-space-3);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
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
    .scroll {
      overflow-x: auto;
      max-inline-size: 100%;
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
    }
    .scroll:focus-visible {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: var(--ct-focus-offset);
    }
    table {
      border-collapse: collapse;
      font: var(--ct-font-body);
      white-space: nowrap;
    }
    th,
    td {
      padding: var(--ct-space-2) var(--ct-space-3);
      text-align: start;
      border-block-end: 1px solid var(--ct-color-border);
    }
    th {
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
  `,
})
export class AssistantRecordsBlock {
  readonly block = input.required<RecordsBlock>();

  protected readonly asCards = computed(() => this.block().items.length <= MAX_RECORD_CARDS);
  protected readonly moreThanShown = computed(
    () => this.block().truncated || this.block().total > this.block().items.length,
  );
}
