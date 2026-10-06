import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AssistantApi } from '../../core/api/assistant.api';
import type { AssistantError, AssistantStatus, Frame } from '../../core/api/assistant.types';
import { SessionStore } from '../../core/auth/session.store';
import type { Session } from '../../core/models';
import { AssistantPanel, DISCLOSURE } from './assistant-panel';

const R = '0123456789abcdef01234567';

const sessionFor = (id: string, role: 'admin' | 'member' = 'member'): Session => ({
  user: {
    id,
    email: `${id}@x.io`,
    displayName: id,
    role,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'T', slug: 't' },
  accessToken: `tok-${id}`,
  expiresIn: 900,
});

const status = (over: Partial<AssistantStatus> = {}): AssistantStatus => ({
  enabled: true,
  reason: null,
  model: 'gpt',
  maxMessageChars: 4000,
  actionTimeoutMs: 120_000,
  domains: ['search'],
  ...over,
});

function channel() {
  const queue: Frame[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  const iterable: AsyncIterable<Frame> = {
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (queue.length) yield queue.shift() as Frame;
        if (closed) return;
        await new Promise<void>((resolve) => (wake = resolve));
        wake = null;
      }
    },
  };
  return {
    iterable,
    push(...frames: Frame[]) {
      queue.push(...frames);
      wake?.();
    },
    close() {
      closed = true;
      wake?.();
    },
  };
}

const sessionFrame: Frame = {
  type: 'session',
  sessionId: 's1',
  userMessageId: 'mu',
  assistantMessageId: 'ma',
};
const delta = (text: string): Frame => ({ type: 'delta', origin: 'main', text });
const finish: Frame = {
  type: 'finish',
  usage: { inputTokens: 1, outputTokens: 1 },
  stopped: false,
};

@Component({ template: '' })
class Blank {}

describe('AssistantPanel', () => {
  let fixture: ComponentFixture<AssistantPanel>;
  let router: Router;
  let session: SessionStore;
  let closed: number;
  let navigated: string[];
  let api: {
    status: ReturnType<typeof vi.fn>;
    chat: ReturnType<typeof vi.fn>;
    sessions: ReturnType<typeof vi.fn>;
    session: ReturnType<typeof vi.fn>;
    renameSession: ReturnType<typeof vi.fn>;
    deleteSession: ReturnType<typeof vi.fn>;
    confirm: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
  };

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const buttonNamed = (name: string) =>
    Array.from(el().querySelectorAll('button')).find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name,
    );

  beforeEach(() => {
    api = {
      status: vi.fn().mockResolvedValue(status()),
      chat: vi.fn(),
      sessions: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
      session: vi.fn(),
      renameSession: vi.fn(),
      deleteSession: vi.fn(),
      confirm: vi.fn(),
      cancel: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: AssistantApi, useValue: api },
      ],
    });
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionStore);
  });

  afterEach(() => {
    document.querySelectorAll('[data-test-trigger]').forEach((n) => n.remove());
  });

  async function open(url = '/dashboard', role: 'admin' | 'member' = 'member') {
    session.start(sessionFor('u1', role));
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(AssistantPanel);
    closed = 0;
    navigated = [];
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.componentInstance.navigated.subscribe((u) => navigated.push(u));
    fixture.detectChanges();
    await settle();
  }

  describe('states', () => {
    it('says AI is not set up, and offers no composer, when /ai/status is disabled', async () => {
      api.status.mockResolvedValue(
        status({ enabled: false, reason: 'NOT_CONFIGURED', model: null, domains: [] }),
      );
      await open();
      expect(text()).toContain("AI isn't set up yet");
      expect(el().querySelector('textarea')).toBeNull();
      expect(text()).not.toContain('How can I help?');
    });

    it('shows the empty chat with the disclosure', async () => {
      await open();
      expect(text()).toContain('How can I help?');
      expect(DISCLOSURE).toBe(
        'Your questions and the content the assistant reads are sent to Azure OpenAI.',
      );
      expect(text()).toContain(
        'Your questions and the content the assistant reads are sent to Azure OpenAI',
      );
      expect(el().querySelector('textarea')?.getAttribute('aria-label')).toBe(
        'Message the assistant',
      );
    });

    it('takes the message limit from /ai/status', async () => {
      api.status.mockResolvedValue(status({ maxMessageChars: 500 }));
      await open();
      expect(el().querySelector('textarea')?.getAttribute('maxlength')).toBe('500');
    });
  });

  describe('suggested prompts', () => {
    const prompts = () =>
      Array.from(el().querySelectorAll('ul[aria-label="Suggestions"] button')).map((b) =>
        b.textContent?.trim(),
      );

    it('on a record page', async () => {
      await open(`/records/${R}`);
      expect(prompts()).toEqual([
        'Summarize what this record contains',
        'Show the version history',
        'Add a comment',
      ]);
    });

    it('in a folder', async () => {
      await open(`/repository/${R}`);
      expect(prompts()).toEqual(["What's in this folder?", 'Create a subfolder']);
    });

    it('on search', async () => {
      await open('/search?q=invoice');
      expect(prompts()).toEqual(['Narrow these results to …']);
    });

    it('on the dashboard', async () => {
      await open('/dashboard');
      expect(prompts()).toEqual(['What changed this week?']);
    });

    it('on content types, for admins only', async () => {
      await open('/content-types', 'admin');
      expect(prompts()).toEqual(['Create a content type for invoices']);
    });

    it('none on content types for a member', async () => {
      await open('/content-types', 'member');
      expect(el().querySelector('ul[aria-label="Suggestions"]')).toBeNull();
    });

    it('sends a finished prompt as it is', async () => {
      const stream = channel();
      api.chat.mockResolvedValueOnce(stream.iterable);
      await open('/dashboard');
      buttonNamed('What changed this week?')!.click();
      await settle();
      expect(api.chat.mock.calls[0][0]).toMatchObject({ message: 'What changed this week?' });
      stream.close();
    });

    it('fills the composer with an unfinished prompt instead of sending it', async () => {
      await open('/search?q=invoice');
      buttonNamed('Narrow these results to …')!.click();
      await settle();
      expect(api.chat).not.toHaveBeenCalled();
      const box = el().querySelector('textarea')!;
      expect(box.value).toBe('Narrow these results to ');
      expect(document.activeElement).toBe(box);
    });
  });

  describe('focus', () => {
    function trigger(): HTMLButtonElement {
      const button = document.createElement('button');
      button.textContent = 'Assistant';
      button.setAttribute('data-test-trigger', '');
      document.body.appendChild(button);
      button.focus();
      return button;
    }

    it('moves focus into the panel on open', async () => {
      trigger();
      await open();
      expect(el().contains(document.activeElement)).toBe(true);
      expect(document.activeElement).toBe(el().querySelector('textarea'));
    });

    it('focuses the title when there is no composer', async () => {
      api.status.mockResolvedValue(status({ enabled: false, reason: 'NOT_CONFIGURED' }));
      trigger();
      await open();
      expect(document.activeElement).toBe(el().querySelector('h2'));
    });

    it('closes on Esc and gives focus back to the trigger', async () => {
      const button = trigger();
      await open();
      el()
        .querySelector('textarea')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(closed).toBe(1);
      expect(document.activeElement).toBe(button);
    });

    it('gives focus back to the trigger from the close button', async () => {
      const button = trigger();
      await open();
      buttonNamed('Close assistant')!.click();
      expect(closed).toBe(1);
      expect(document.activeElement).toBe(button);
    });

    it('gives focus back when its host removes it', async () => {
      const button = trigger();
      await open();
      fixture.destroy();
      expect(document.activeElement).toBe(button);
    });

    it('names every header control', async () => {
      await open();
      for (const name of ['Conversations', 'New chat', 'Close assistant']) {
        expect(buttonNamed(name)).toBeDefined();
      }
    });
  });

  describe('answers', () => {
    it('announces only the final answer, not each delta', async () => {
      const stream = channel();
      api.chat.mockResolvedValueOnce(stream.iterable);
      await open();
      const live = el().querySelector('[aria-live="polite"]')!;
      const box = el().querySelector('textarea')!;
      box.value = 'Hello';
      box.dispatchEvent(new Event('input'));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      stream.push(sessionFrame, delta('Hel'));
      await settle();
      expect(live.textContent?.trim()).toBe('');
      stream.push(delta('lo there'), finish);
      stream.close();
      await settle();
      expect(live.textContent?.trim()).toBe('Hello there');
      expect(el().querySelectorAll('[aria-live]').length).toBe(1);
    });

    it('routes an answer link through the Router and tells the host', async () => {
      const stream = channel();
      api.chat.mockResolvedValueOnce(stream.iterable);
      await open();
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const box = el().querySelector('textarea')!;
      box.value = 'Find it';
      box.dispatchEvent(new Event('input'));
      await settle();
      buttonNamed('Send')!.click();
      await settle();
      stream.push(sessionFrame, delta(`Here: [Invoice](/records/${R})`), finish);
      stream.close();
      await settle();
      const link = el().querySelector<HTMLAnchorElement>('.text a')!;
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      link.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenCalledWith(`/records/${R}`);
      expect(navigated).toEqual([`/records/${R}`]);
    });

    it('goes to the sign-in page when the chat says the session ended', async () => {
      const ended: AssistantError = {
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Your session has ended. Sign in again.',
        details: [],
        retryAfterSeconds: null,
        action: null,
      };
      api.chat.mockRejectedValueOnce(ended);
      await open(`/records/${R}`);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      const box = el().querySelector('textarea')!;
      box.value = 'Hello';
      box.dispatchEvent(new Event('input'));
      await settle();
      buttonNamed('Send')!.click();
      await settle();
      expect(navigate).toHaveBeenCalledWith(['/sign-in'], {
        queryParams: { returnUrl: `/records/${R}` },
      });
      expect(closed).toBe(1);
    });

    it('goes to the sign-in page when the session is cleared while it is open', async () => {
      await open('/dashboard');
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      session.clear();
      await settle();
      expect(navigate).toHaveBeenCalledWith(['/sign-in'], {
        queryParams: { returnUrl: '/dashboard' },
      });
      expect(closed).toBe(1);
    });

    it('shows the wait of a rate-limited message with Retry disabled until then', async () => {
      const limited: AssistantError = {
        status: 429,
        code: 'AI_RATE_LIMITED',
        message: 'Too many messages. Wait a moment.',
        details: [],
        retryAfterSeconds: 45,
        action: null,
      };
      api.chat.mockRejectedValueOnce(limited);
      await open();
      const box = el().querySelector('textarea')!;
      box.value = 'Hello';
      box.dispatchEvent(new Event('input'));
      await settle();
      buttonNamed('Send')!.click();
      await settle();
      expect(text()).toContain('Too many messages. Wait a moment.');
      expect(text()).toContain('Try again in 45 s.');
      expect(buttonNamed('Retry')?.disabled).toBe(true);
    });
  });
});
