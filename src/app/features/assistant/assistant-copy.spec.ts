import type { ActionState, ChatMessage, TurnError } from './assistant.store';
import {
  announcementOf,
  confirmButtonText,
  isLimit,
  isOpenPrompt,
  ownClickReason,
  plainText,
  retryDeadline,
  suggestedPrompts,
  toolName,
  toolStateText,
  waitText,
} from './assistant-copy';

const action = (over: Partial<ActionState> = {}): ActionState => ({
  id: 'a1',
  status: 'pending',
  planId: 'p1',
  step: 1,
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
});

const turnError = (over: Partial<TurnError> = {}): TurnError => ({
  code: 'AI_RATE_LIMITED',
  message: 'Too many messages',
  retryable: true,
  retryAfterSeconds: 30,
  beforeStream: true,
  ...over,
});

describe('suggestedPrompts', () => {
  it('offers the record prompts on a record page', () => {
    expect(suggestedPrompts('record', false)).toEqual([
      'Summarize what this record contains',
      'Show the version history',
      'Add a comment',
    ]);
  });

  it('offers the folder prompts in the repository', () => {
    expect(suggestedPrompts('repository', false)).toEqual([
      "What's in this folder?",
      'Create a subfolder',
    ]);
  });

  it('offers one prompt on search and one on the dashboard', () => {
    expect(suggestedPrompts('search', false)).toEqual(['Narrow these results to …']);
    expect(suggestedPrompts('dashboard', false)).toEqual(['What changed this week?']);
  });

  it('offers the content-type prompt to admins only', () => {
    expect(suggestedPrompts('content-types', true)).toEqual(['Create a content type for invoices']);
    expect(suggestedPrompts('content-type', true)).toEqual(['Create a content type for invoices']);
    expect(suggestedPrompts('content-types', false)).toEqual([]);
  });

  it('offers nothing on pages the contract names no prompts for', () => {
    for (const page of ['my-records', 'trash', 'audit', 'admin', 'members', 'other'] as const) {
      expect(suggestedPrompts(page, true)).toEqual([]);
    }
  });

  it('tells an unfinished prompt from one that can be sent as it is', () => {
    expect(isOpenPrompt('Narrow these results to …')).toBe(true);
    expect(isOpenPrompt('Add a comment')).toBe(false);
  });
});

describe('waits', () => {
  it('counts the wait of a refusal from when it was first seen', () => {
    const error = turnError({ retryAfterSeconds: 30 });
    expect(retryDeadline(error, 1_000)).toBe(31_000);
    expect(retryDeadline(error, 20_000)).toBe(31_000);
    expect(retryDeadline(turnError({ retryAfterSeconds: null }), 1_000)).toBeNull();
  });

  it('says how long to wait', () => {
    expect(waitText(46_000, 1_000)).toBe('Try again in 45 s.');
    expect(waitText(181_000, 1_000)).toBe('Try again in 3 min.');
    expect(waitText(1_000, 1_000)).toBe('You can try again now.');
  });

  it('knows the limit codes', () => {
    expect(isLimit({ code: 'AI_RATE_LIMITED' })).toBe(true);
    expect(isLimit({ code: 'AI_USER_LIMIT' })).toBe(true);
    expect(isLimit({ code: 'AI_TENANT_LIMIT' })).toBe(true);
    expect(isLimit({ code: 'AI_UNAVAILABLE' })).toBe(false);
  });
});

describe('work-done rows', () => {
  it('names a tool and gives its status as text', () => {
    expect(toolName('records_search')).toBe('Records search');
    expect(toolName('')).toBe('Tool');
    expect(toolStateText('running', null)).toBe('Running');
    expect(toolStateText('ok', null)).toBe('Done');
    expect(toolStateText('error', 'NOT_FOUND')).toBe('Failed (NOT_FOUND)');
    expect(toolStateText('error', null)).toBe('Failed');
  });
});

describe('confirmButtonText', () => {
  it('maps each server confirmLabel to its button text', () => {
    expect(confirmButtonText('trash')).toBe('Move to trash');
    expect(confirmButtonText('delete')).toBe('Delete');
    expect(confirmButtonText('remove')).toBe('Remove');
    expect(confirmButtonText('move')).toBe('Move');
    expect(confirmButtonText('create')).toBe('Create');
    expect(confirmButtonText('update')).toBe('Save changes');
    expect(confirmButtonText('confirm')).toBe('Confirm');
  });

  it('falls back to the explicit generic text for a missing or unknown label', () => {
    expect(confirmButtonText(undefined)).toBe('Yes, make this change');
    expect(confirmButtonText('purge')).toBe('Yes, make this change');
    expect(confirmButtonText('toString')).toBe('Yes, make this change');
    expect(confirmButtonText(3)).toBe('Yes, make this change');
  });
});

describe('ownClickReason', () => {
  it('is null only for a step "Confirm all" may confirm', () => {
    expect(ownClickReason(action())).toBeNull();
  });

  it('names why a step needs its own click', () => {
    expect(ownClickReason(null)).toBe('Confirm it on its card');
    expect(ownClickReason(action({ described: false }))).toBe('Confirm it on its card');
    expect(ownClickReason(action({ unavailable: true }))).toBe('No longer available');
    expect(ownClickReason(action({ destructive: true }))).toBe(
      'Destructive: confirm it on its card',
    );
    expect(ownClickReason(action({ needsFile: true }))).toBe('Needs a file: pick it on its card');
    expect(ownClickReason(action({ origin: 'derived' }))).toBe(
      'Suggested from document content: confirm it on its card',
    );
    expect(ownClickReason(action({ reviewEach: true }))).toBe('Review it on its card');
  });
});

describe('announcementOf', () => {
  const answer = (over: Partial<ChatMessage>): ChatMessage => ({
    key: 'k',
    id: 'ma',
    role: 'assistant',
    text: '',
    blocks: [],
    tools: [],
    status: 'done',
    label: null,
    error: null,
    ...over,
  });

  it('announces only a finished answer', () => {
    expect(announcementOf(answer({ text: 'Found **2**' }))).toBe('Found 2');
    expect(announcementOf(answer({ text: '' }))).toBe('The answer is ready.');
    expect(announcementOf(answer({ text: 'So far', status: 'stopped' }))).toBe('Stopped. So far');
    expect(announcementOf(answer({ text: 'Hal', status: 'streaming' }))).toBe('');
    expect(
      announcementOf(answer({ status: 'error', error: turnError({ message: 'Too many' }) })),
    ).toBe('Too many');
  });
});

describe('plainText', () => {
  it('reads the rendered answer as text, for the live region', () => {
    expect(
      plainText('Found **2** records:\n\n- [Invoice](/records/0123456789abcdef01234567)'),
    ).toBe('Found 2 records: Invoice');
  });
});
