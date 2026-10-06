import { Directive, ElementRef, inject, output } from '@angular/core';
import { Router } from '@angular/router';
import { isAllowedAppLink } from './markdown';

const routed = new WeakMap<Event, string | null>();

export function routeLinkClick(event: MouseEvent, anchor: Element, router: Router): string | null {
  if (routed.has(event)) return routed.get(event) ?? null;
  event.preventDefault();
  let path: string | null = null;
  const href = anchor.getAttribute('href');
  if (event.type === 'click' && event.button === 0 && href !== null && isAllowedAppLink(href)) {
    path = href;
    void router.navigateByUrl(href);
  }
  routed.set(event, path);
  return path;
}

@Directive({
  selector: '[appAssistantLinks]',
  host: {
    '(click)': 'onClick($event)',
    '(auxclick)': 'onClick($event)',
  },
})
export class AssistantLinks {
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly navigated = output<string>();

  protected onClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a');
    if (!anchor || !this.host.nativeElement.contains(anchor)) return;
    const path = routeLinkClick(event, anchor, this.router);
    if (path !== null) this.navigated.emit(path);
  }
}
