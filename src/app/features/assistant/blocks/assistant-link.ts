import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { routeLinkClick } from '../assistant-links';
import { isAllowedAppLink } from '../markdown';

/**
 * A link from a block (server data): an `<a>` only when the path passes the §15.2 allowlist,
 * plain text otherwise. It routes its own clicks (`routeLinkClick`), so it is safe outside an
 * `appAssistantLinks` container too; inside one, the container sees the same click as already
 * routed and only reports it.
 */
@Component({
  selector: 'app-assistant-link',
  template: `
    @if (href(); as path) {
      <a
        [attr.href]="path"
        [attr.aria-label]="ariaLabel()"
        (click)="follow($event)"
        (auxclick)="follow($event)"
        >{{ label() }}</a
      >
    } @else {
      <span>{{ label() }}</span>
    }
  `,
  styles: `
    :host {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    a {
      color: var(--ct-color-primary-text);
    }
  `,
})
export class AssistantLink {
  readonly link = input<string | null>(null);
  readonly label = input.required<string>();
  readonly ariaLabel = input<string | null>(null);

  private readonly router = inject(Router);

  protected readonly href = computed(() => {
    const link = this.link();
    return link && isAllowedAppLink(link) ? link : null;
  });

  protected follow(event: MouseEvent): void {
    routeLinkClick(event, event.currentTarget as Element, this.router);
  }
}
