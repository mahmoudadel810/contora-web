import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AssistantLinks } from './assistant-links';
import { renderAnswer } from './markdown';

const R = '0123456789abcdef01234567';

@Component({ template: '' })
class Blank {}

@Component({
  imports: [AssistantLinks],
  template: `<div appAssistantLinks (navigated)="went.push($event)" [innerHTML]="html()"></div>`,
})
class Host {
  readonly html = signal('');
  readonly went: string[] = [];
}

describe('AssistantLinks', () => {
  let fixture: ComponentFixture<Host>;
  let router: Router;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  async function show(html: string): Promise<HTMLAnchorElement> {
    fixture.componentInstance.html.set(html);
    fixture.detectChanges();
    await fixture.whenStable();
    const anchor = (fixture.nativeElement as HTMLElement).querySelector('a');
    if (!anchor) throw new Error('no anchor rendered');
    return anchor;
  }

  function click(anchor: Element, init: MouseEventInit = {}, type = 'click'): MouseEvent {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
    anchor.dispatchEvent(event);
    return event;
  }

  it('navigates an allowed link through the Router and never lets the browser load it', async () => {
    const anchor = await show(renderAnswer(`Open [the invoice](/records/${R})`));
    const event = click(anchor);
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(`/records/${R}`);
    expect(fixture.componentInstance.went).toEqual([`/records/${R}`]);
  });

  it('navigates from a click on an element inside the link', async () => {
    const anchor = await show(`<a href="/repository/${R}"><strong>Contracts</strong></a>`);
    const event = click(anchor.querySelector('strong')!);
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(`/repository/${R}`);
  });

  for (const href of [
    '//evil.example/x',
    '/\\evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    'www.evil.example',
    `records/${R}`,
    `/records/${R}?next=//evil`,
    '/admin',
  ]) {
    it(`never navigates to a disallowed href: ${href}`, async () => {
      const anchor = await show('<a>bad</a>');
      anchor.setAttribute('href', href);
      const event = click(anchor);
      expect(event.defaultPrevented).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      expect(fixture.componentInstance.went).toEqual([]);
    });
  }

  it('reads the href attribute, not the absolute URL the property gives', async () => {
    const anchor = await show('<a>bad</a>');
    anchor.setAttribute('href', `http://localhost/records/${R}`);
    click(anchor);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('prevents a middle click and opens nothing', async () => {
    const anchor = await show(`<a href="/records/${R}">x</a>`);
    const event = click(anchor, { button: 1 }, 'auxclick');
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey'] as const) {
    it(`routes a ${modifier} click in place instead of opening the raw href elsewhere`, async () => {
      const anchor = await show(`<a href="/records/${R}">x</a>`);
      const event = click(anchor, { [modifier]: true });
      expect(event.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(`/records/${R}`);
    });

    it(`never navigates a disallowed href on a ${modifier} click`, async () => {
      const anchor = await show('<a>bad</a>');
      anchor.setAttribute('href', '//evil.example');
      const event = click(anchor, { [modifier]: true });
      expect(event.defaultPrevented).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
    });
  }

  it('routes keyboard Enter on a link, which the browser turns into a click', async () => {
    const anchor = await show(`<a href="/repository/${R}">Contracts</a>`);
    anchor.focus();
    anchor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const event = click(anchor, { detail: 0 });
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(`/repository/${R}`);
  });

  it('leaves clicks outside links alone', async () => {
    fixture.componentInstance.html.set('<p>No link here</p>');
    fixture.detectChanges();
    await fixture.whenStable();
    const p = (fixture.nativeElement as HTMLElement).querySelector('p')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    p.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
