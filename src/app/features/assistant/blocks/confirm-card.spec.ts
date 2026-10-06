import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { ConfirmOptions } from '../../../core/api/assistant.api';
import type { ConfirmBlock } from '../../../core/api/assistant.types';
import { ASSISTANT_TICK_MS } from '../assistant-clock';
import type { ActionState } from '../assistant.store';
import { AssistantConfirmCard } from './confirm-card';

const R = '0123456789abcdef01234567';

function block(over: Partial<ConfirmBlock> = {}): ConfirmBlock {
  return {
    kind: 'confirm',
    id: 'b1',
    actionId: 'a1',
    title: 'Rename "Invoice 1"',
    summary: 'Renames one record in Finance.',
    changes: [{ label: 'Name', before: 'Invoice 1', after: 'Invoice 2' }],
    destructive: false,
    needsFile: false,
    expiresAt: '2099-01-01T00:00:00.000Z',
    reviewEach: false,
    origin: 'user',
    confirmLabel: 'confirm',
    ...over,
  };
}

function action(over: Partial<ActionState> = {}): ActionState {
  return {
    id: 'a1',
    status: 'pending',
    planId: null,
    step: null,
    destructive: false,
    needsFile: false,
    reviewEach: false,
    origin: 'user',
    expiresAt: '2099-01-01T00:00:00.000Z',
    result: null,
    error: null,
    outcomeUnknown: false,
    executingSince: null,
    messageKey: 'm1',
    described: true,
    unavailable: false,
    ...over,
  };
}

describe('AssistantConfirmCard', () => {
  let fixture: ComponentFixture<AssistantConfirmCard>;
  let confirmed: ConfirmOptions[];
  let cancelled: number;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AssistantConfirmCard],
      providers: [{ provide: ASSISTANT_TICK_MS, useValue: 15_000 }],
    });
  });

  function render(b: ConfirmBlock, a: ActionState | null, timeoutMs = 120_000) {
    fixture = TestBed.createComponent(AssistantConfirmCard);
    fixture.componentRef.setInput('block', b);
    fixture.componentRef.setInput('action', a);
    fixture.componentRef.setInput('timeoutMs', timeoutMs);
    confirmed = [];
    cancelled = 0;
    fixture.componentInstance.confirmAction.subscribe((o) => confirmed.push(o));
    fixture.componentInstance.cancelAction.subscribe(() => cancelled++);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const buttons = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim());
  const button = (el: HTMLElement, label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;

  afterEach(() => vi.useRealTimers());

  it('shows the title, the summary and every change with before and after', () => {
    const el = render(
      block({
        changes: [
          { label: 'Name', before: 'Invoice 1', after: 'Invoice 2' },
          { label: 'Tag', before: null, after: 'paid' },
        ],
      }),
      action(),
    );
    expect(el.textContent).toContain('Rename "Invoice 1"');
    expect(el.textContent).toContain('Renames one record in Finance.');
    const items = el.querySelectorAll('ul[aria-label="Changes"] li');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('Before: Invoice 1');
    expect(items[0].textContent).toContain('After: Invoice 2');
    expect(items[1].textContent).not.toContain('Before:');
    expect(el.textContent).toContain('Expires in');
  });

  it('confirms a normal action with Confirm and without the destructive acknowledgement', () => {
    const el = render(block(), action());
    expect(buttons(el)).toEqual(['Cancel', 'Confirm']);
    button(el, 'Confirm').click();
    expect(confirmed).toEqual([{}]);
  });

  it('needs the explicit destructive button, and sends acknowledgeDestructive', () => {
    const el = render(
      block({ title: 'Move 3 records to trash', destructive: true, confirmLabel: 'trash' }),
      action({ destructive: true }),
    );
    expect(el.querySelector('article')?.classList.contains('danger')).toBe(true);
    // No bare "Confirm": the button says what happens.
    expect(buttons(el)).toEqual(['Cancel', 'Move to trash']);
    const go = button(el, 'Move to trash');
    expect(go.getAttribute('type')).toBe('button');
    expect(document.activeElement).not.toBe(go);
    go.click();
    expect(confirmed).toEqual([{ acknowledgeDestructive: true }]);
  });

  it('takes the button text from confirmLabel, never from the title (§17.13)', () => {
    const el = render(
      block({ title: 'Move 3 records to trash', destructive: true, confirmLabel: 'delete' }),
      action({ destructive: true }),
    );
    expect(buttons(el)).toEqual(['Cancel', 'Delete']);
  });

  it('says "Yes, make this change" for a missing or unknown confirmLabel', () => {
    const el = render(
      block({ title: 'Move to trash', destructive: true, confirmLabel: undefined }),
      action({ destructive: true }),
    );
    expect(buttons(el)).toEqual(['Cancel', 'Yes, make this change']);
    const odd = render(
      block({ confirmLabel: 'purge' as unknown as ConfirmBlock['confirmLabel'] }),
      action(),
    );
    expect(buttons(odd)).toEqual(['Cancel', 'Yes, make this change']);
  });

  it('never confirms on Enter', () => {
    const el = render(block({ destructive: true }), action({ destructive: true }));
    el.querySelector('article')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(el.querySelector('form')).toBeNull();
    expect(confirmed).toEqual([]);
  });

  it('offers no Confirm at all for a card without an action state (fail closed)', () => {
    const el = render(
      block({ destructive: undefined as unknown as boolean, title: 'Move to trash' }),
      null,
    );
    // Without an action state it is never confirmable at all.
    expect(buttons(el)).toEqual([]);
    expect(el.textContent).toContain('no longer available');
  });

  it('shows a reduced card for a hidden target as no longer available, with no buttons', () => {
    // The reduced shape: id, flags and status only; no title, summary, changes or expiry.
    const reduced: ConfirmBlock = {
      kind: 'confirm',
      id: 'b9',
      actionId: 'a9',
      unavailable: true,
      status: 'pending',
      confirmLabel: 'delete',
      destructive: true,
      needsFile: false,
      reviewEach: false,
      origin: 'user',
    };
    // Even an action state that still says pending offers nothing to click.
    const el = render(reduced, action({ id: 'a9', destructive: true, expiresAt: null }));
    expect(el.querySelector('h3')?.textContent?.trim()).toBe('This item is no longer available');
    expect(buttons(el)).toEqual([]);
    expect(el.textContent).not.toContain('Expires');
    expect(el.querySelector('ul[aria-label="Changes"]')).toBeNull();
    expect(el.querySelector('article')?.classList.contains('danger')).toBe(false);
    expect(fixture.componentInstance.state()).toBe('gone');
  });

  it('treats a card whose action state is unavailable the same way', () => {
    const el = render(block(), action({ unavailable: true }));
    expect(el.textContent).toContain('This item is no longer available');
    expect(el.textContent).not.toContain('Rename "Invoice 1"');
    expect(buttons(el)).toEqual([]);
  });

  it('links to a result that has no name with a generic label', () => {
    const el = render(
      block(),
      action({
        status: 'done',
        result: { resourceType: 'record', id: R, link: `/records/${R}` },
      }),
    );
    expect(el.querySelector('a')?.textContent).toContain('Open the result');
  });

  it('cancels', () => {
    const el = render(block(), action());
    button(el, 'Cancel').click();
    expect(cancelled).toBe(1);
  });

  it('says a derived suggestion came from document content', () => {
    const el = render(block({ origin: 'derived' }), action({ origin: 'derived' }));
    expect(el.textContent).toContain('Suggested from document content');
    const plain = render(block(), action());
    expect(plain.textContent).not.toContain('Suggested from document content');
  });

  it('asks for the file of a needsFile action and sends it', () => {
    const el = render(block({ needsFile: true }), action({ needsFile: true }));
    const go = button(el, 'Confirm');
    expect(go.disabled).toBe(true);
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(el.querySelector(`label[for="${input.id}"]`)?.textContent).toContain('File');
    const file = new File(['x'], 'scan.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(go.disabled).toBe(false);
    go.click();
    expect(confirmed).toEqual([{ file }]);
  });

  it('shows outcome unknown when the confirm got no answer, and offers no confirm', () => {
    const el = render(block(), action({ status: 'executing', outcomeUnknown: true }));
    expect(el.textContent).toContain("The outcome is unknown — check the item's activity.");
    expect(buttons(el)).toEqual([]);
  });

  it('turns an executing action into outcome unknown once it runs past the timeout (15 s tick)', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2026-09-30T12:00:00.000Z'));
    const el = render(
      block(),
      action({ status: 'executing', executingSince: '2026-09-30T11:59:50.000Z' }),
      20_000,
    );
    expect(el.textContent).toContain('Working…');
    expect(el.textContent).not.toContain('outcome is unknown');
    vi.advanceTimersByTime(15_000);
    fixture.detectChanges();
    expect(el.textContent).toContain("The outcome is unknown — check the item's activity.");
    expect(buttons(el)).toEqual([]);
  });

  it('shows an expired card as "Expired — ask again", also a pending one past its time', () => {
    const el = render(block(), action({ status: 'expired' }));
    expect(el.textContent).toContain('Expired — ask again');
    expect(buttons(el)).toEqual([]);
    const stale = render(
      block({ expiresAt: '2020-01-01T00:00:00.000Z' }),
      action({ expiresAt: '2020-01-01T00:00:00.000Z' }),
    );
    expect(stale.textContent).toContain('Expired — ask again');
    expect(buttons(stale)).toEqual([]);
  });

  it('links to the result when done', () => {
    const el = render(
      block(),
      action({
        status: 'done',
        result: { resourceType: 'record', id: R, name: 'Invoice 2', link: `/records/${R}` },
      }),
    );
    expect(el.textContent).toContain('Done');
    expect(el.querySelector('a')?.getAttribute('href')).toBe(`/records/${R}`);
    expect(el.querySelector('a')?.textContent).toContain('Open Invoice 2');
  });

  it('shows the error of a failed action and the state of a cancelled one', () => {
    const el = render(
      block(),
      action({
        status: 'failed',
        error: { code: 'ACTION_STALE', message: 'It changed since I prepared this — ask again' },
      }),
    );
    expect(el.textContent).toContain('It changed since I prepared this — ask again');
    const gone = render(block(), action({ status: 'cancelled' }));
    expect(gone.textContent).toContain('Cancelled');
    expect(buttons(gone)).toEqual([]);
  });
});
