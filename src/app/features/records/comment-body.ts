import { Component, computed, input } from '@angular/core';
import type { MentionRef } from '../../core/models';
import { bodySegments, FORMER_USER } from './mentions';

@Component({
  selector: 'app-comment-body',
  host: { class: 'comment-body' },
  template: `
    @for (segment of segments(); track $index) {
      @if (segment.kind === 'text') {
        <span>{{ segment.text }}</span>
      } @else {
        <!-- prettier-ignore -->
        <span class="mention" [class.inactive]="!segment.active" [attr.data-user-id]="segment.id">{{ '@' + segment.name }}@if (!segment.active && segment.name !== formerUser) {<span class="cdk-visually-hidden"> (inactive)</span>}</span>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .mention {
      padding: 0 4px;
      border-radius: var(--ct-radius-sm);
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-on-primary-soft);
      font-weight: 550;
    }
    .mention.inactive {
      background: var(--ct-color-surface-container-high);
      color: var(--ct-color-text-secondary);
      font-weight: 400;
    }
  `,
})
export class CommentBody {
  readonly body = input.required<string>();
  readonly mentions = input<readonly MentionRef[]>([]);
  protected readonly segments = computed(() => bodySegments(this.body(), this.mentions()));
  protected readonly formerUser = FORMER_USER;
}
