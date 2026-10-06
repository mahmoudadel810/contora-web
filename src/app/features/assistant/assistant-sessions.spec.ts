import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AssistantApi } from '../../core/api/assistant.api';
import type { SessionSummary } from '../../core/api/assistant.types';
import { SessionStore } from '../../core/auth/session.store';
import type { Session } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { AssistantSessions } from './assistant-sessions';

const signedIn: Session = {
  user: {
    id: 'u1',
    email: 'u1@x.io',
    displayName: 'U1',
    role: 'member',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'T', slug: 't' },
  accessToken: 'tok',
  expiresIn: 900,
};

const summary = (id: string, title: string): SessionSummary => ({
  id,
  title,
  messageCount: 2,
  lastMessageAt: '2026-09-30T10:00:00.000Z',
});

@Component({ template: '' })
class Blank {}

describe('AssistantSessions', () => {
  let fixture: ComponentFixture<AssistantSessions>;
  const dialogs = { confirm: vi.fn(), prompt: vi.fn() };
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  let api: Record<string, ReturnType<typeof vi.fn>>;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const named = (name: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === name);

  beforeEach(async () => {
    vi.resetAllMocks();
    api = {
      sessions: vi.fn().mockResolvedValue({
        items: [summary('s1', 'Invoices'), summary('s2', 'Contracts')],
        total: 2,
        page: 1,
        pageSize: 20,
      }),
      renameSession: vi.fn(),
      deleteSession: vi.fn().mockResolvedValue(undefined),
      session: vi.fn(),
      status: vi.fn(),
      chat: vi.fn(),
      confirm: vi.fn(),
      cancel: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [AssistantSessions],
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: AssistantApi, useValue: api },
        { provide: Dialogs, useValue: dialogs },
        { provide: NotifyService, useValue: notify },
      ],
    });
    TestBed.inject(SessionStore).start(signedIn);
    fixture = TestBed.createComponent(AssistantSessions);
    fixture.detectChanges();
    await settle();
  });

  it('lists the conversations, each with rename and delete', () => {
    const items = el().querySelectorAll('ul[aria-label="Conversations"] li');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('Invoices');
    expect(named('Rename Invoices')).toBeDefined();
    expect(named('Delete Contracts')).toBeDefined();
  });

  it('renames through the prompt, up to 80 characters', async () => {
    dialogs.prompt.mockResolvedValue('Paid invoices');
    api['renameSession'].mockResolvedValue(summary('s1', 'Paid invoices'));
    named('Rename Invoices')!.click();
    await settle();
    expect(dialogs.prompt).toHaveBeenCalledWith(
      expect.objectContaining({ value: 'Invoices', maxLength: 80 }),
    );
    expect(api['renameSession']).toHaveBeenCalledWith('s1', 'Paid invoices');
    expect(el().textContent).toContain('Paid invoices');
  });

  it('deletes only after the danger confirm', async () => {
    dialogs.confirm.mockResolvedValue(false);
    named('Delete Invoices')!.click();
    await settle();
    expect(api['deleteSession']).not.toHaveBeenCalled();

    dialogs.confirm.mockResolvedValue(true);
    named('Delete Invoices')!.click();
    await settle();
    expect(dialogs.confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(api['deleteSession']).toHaveBeenCalledWith('s1');
    expect(el().textContent).not.toContain('Invoices');
  });
});
