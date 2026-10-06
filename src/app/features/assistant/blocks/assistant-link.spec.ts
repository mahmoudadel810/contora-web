import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AssistantLinks } from '../assistant-links';
import { AssistantLink } from './assistant-link';

const R = '0123456789abcdef01234567';

@Component({ template: '' })
class Blank {}

@Component({
  imports: [AssistantLink],
  template: `<app-assistant-link [link]="link()" label="Invoice" />`,
})
class Alone {
  readonly link = signal<string | null>(`/records/${R}`);
}

@Component({
  imports: [AssistantLink, AssistantLinks],
  template: `<div appAssistantLinks (navigated)="went.push($event)">
    <app-assistant-link [link]="link" label="Invoice" />
  </div>`,
})
class Inside {
  readonly link = `/records/${R}`;
  readonly went: string[] = [];
}

describe('AssistantLink', () => {
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  const click = (anchor: Element, init: MouseEventInit = {}, type = 'click') => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
    anchor.dispatchEvent(event);
    return event;
  };

  it('routes its own click through the Router outside any container', () => {
    const fixture = TestBed.createComponent(Alone);
    fixture.detectChanges();
    const anchor = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    const event = click(anchor);
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(`/records/${R}`);
  });

  it('routes Ctrl, Meta and Shift clicks in place, and opens nothing on a middle click', () => {
    const fixture = TestBed.createComponent(Alone);
    fixture.detectChanges();
    const anchor = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey'] as const) {
      expect(click(anchor, { [modifier]: true }).defaultPrevented).toBe(true);
    }
    expect(navigate).toHaveBeenCalledTimes(3);
    expect(click(anchor, { button: 1 }, 'auxclick').defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(3);
  });

  it('re-checks the href at click time and never navigates a changed one', () => {
    const fixture = TestBed.createComponent(Alone);
    fixture.detectChanges();
    const anchor = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    anchor.setAttribute('href', 'javascript:alert(1)');
    expect(click(anchor).defaultPrevented).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('renders a disallowed link as text only', () => {
    const fixture = TestBed.createComponent(Alone);
    fixture.componentInstance.link.set('https://evil.example');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a')).toBeNull();
    expect(el.textContent).toContain('Invoice');
  });

  it('navigates once inside a container, which still reports the path', () => {
    const fixture = TestBed.createComponent(Inside);
    fixture.detectChanges();
    const anchor = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    click(anchor);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.went).toEqual([`/records/${R}`]);
  });
});
