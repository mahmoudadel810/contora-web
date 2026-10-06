import { Component, input } from '@angular/core';
import type { ContentTypeBlock } from '../../../core/api/assistant.types';
import { AssistantLink } from './assistant-link';

@Component({
  selector: 'app-assistant-content-type-block',
  imports: [AssistantLink],
  template: `
    @let type = block().contentType;
    <div class="head">
      <app-assistant-link class="name" [link]="type.link" [label]="type.name" />
      <span class="status">{{ type.status }}</span>
    </div>
    @if (type.fields.length) {
      <ul [attr.aria-label]="'Fields of ' + type.name">
        @for (field of type.fields; track field.key) {
          <li>
            <span class="label">{{ field.label }}</span>
            <span class="meta">
              {{ field.type }}{{ field.required ? ' · required' : '' }} · key {{ field.key }}
            </span>
          </li>
        }
      </ul>
    } @else {
      <p class="meta">No fields yet.</p>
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
      flex-wrap: wrap;
      gap: var(--ct-space-2);
      align-items: center;
    }
    .name {
      font: var(--ct-font-body-strong);
    }
    .status {
      padding: 0 var(--ct-space-2);
      border-radius: var(--ct-radius-pill);
      background: var(--ct-color-surface-container-high);
      font: var(--ct-font-meta);
    }
    ul {
      display: grid;
      gap: var(--ct-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      min-inline-size: 0;
    }
    .label {
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    .meta {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
  `,
})
export class AssistantContentTypeBlock {
  readonly block = input.required<ContentTypeBlock>();
}
