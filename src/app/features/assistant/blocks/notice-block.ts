import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { NoticeBlock } from '../../../core/api/assistant.types';

@Component({
  selector: 'app-assistant-notice-block',
  imports: [MatIconModule],
  host: { role: 'note', '[class.warning]': "block().tone === 'warning'" },
  template: `
    <mat-icon aria-hidden="true">{{ block().tone === 'warning' ? 'warning' : 'info' }}</mat-icon>
    <span
      ><span class="cdk-visually-hidden">{{
        block().tone === 'warning' ? 'Warning: ' : 'Note: '
      }}</span
      >{{ block().text }}</span
    >
  `,
  styles: `
    :host {
      display: flex;
      gap: var(--ct-space-2);
      align-items: flex-start;
      padding: var(--ct-space-2) var(--ct-space-3);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-info-soft);
      color: var(--ct-color-text);
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    :host(.warning) {
      background: var(--ct-color-warning-soft);
    }
    mat-icon {
      flex: none;
      color: var(--ct-color-info);
    }
    :host(.warning) mat-icon {
      color: var(--ct-color-warning);
    }
  `,
})
export class AssistantNoticeBlock {
  readonly block = input.required<NoticeBlock>();
}
