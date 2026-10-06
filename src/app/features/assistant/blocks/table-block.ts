import { Component, input } from '@angular/core';
import type { TableBlock } from '../../../core/api/assistant.types';

/** A results table (audit, members, activity): it scrolls sideways inside itself, never the page. */
@Component({
  selector: 'app-assistant-table-block',
  template: `
    <h3 class="title">{{ block().title }}</h3>
    <div
      class="scroll"
      tabindex="0"
      role="region"
      [attr.aria-label]="block().title + ', table, scrolls sideways'"
    >
      <table>
        <thead>
          <tr>
            @for (column of block().columns; track $index) {
              <th scope="col">{{ column }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of block().rows; track $index) {
            <tr>
              @for (cell of row; track $index) {
                <td>{{ cell }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (block().truncated) {
      <p class="meta">Only the first {{ block().rows.length }} rows are shown.</p>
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
    .meta {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
  `,
})
export class AssistantTableBlock {
  readonly block = input.required<TableBlock>();
}
