import type {
  ActionStatus,
  AssistantPage,
  ConfirmLabel,
  ToolState,
} from '../../core/api/assistant.types';
import {
  confirmableInBulk,
  type ActionState,
  type ChatMessage,
  type TurnError,
} from './assistant.store';
import { renderAnswer } from './markdown';

export function suggestedPrompts(page: AssistantPage, isAdmin: boolean): string[] {
  switch (page) {
    case 'record':
      return ['Summarize what this record contains', 'Show the version history', 'Add a comment'];
    case 'repository':
      return ["What's in this folder?", 'Create a subfolder'];
    case 'search':
      return ['Narrow these results to …'];
    case 'dashboard':
      return ['What changed this week?'];
    case 'content-types':
    case 'content-type':
      return isAdmin ? ['Create a content type for invoices'] : [];
    default:
      return [];
  }
}

export function isOpenPrompt(prompt: string): boolean {
  return prompt.endsWith('…');
}

const LIMIT_CODES = new Set(['AI_RATE_LIMITED', 'AI_USER_LIMIT', 'AI_TENANT_LIMIT']);

export function isLimit(error: Pick<TurnError, 'code'>): boolean {
  return LIMIT_CODES.has(error.code);
}

const firstSeen = new WeakMap<TurnError, number>();

export function retryDeadline(error: TurnError, now = Date.now()): number | null {
  if (error.retryAfterSeconds === null || !Number.isFinite(error.retryAfterSeconds)) return null;
  let seen = firstSeen.get(error);
  if (seen === undefined) {
    seen = now;
    firstSeen.set(error, seen);
  }
  return seen + Math.max(0, error.retryAfterSeconds) * 1000;
}

export function waitText(deadline: number, now = Date.now()): string {
  const seconds = Math.ceil((deadline - now) / 1000);
  if (seconds <= 0) return 'You can try again now.';
  if (seconds < 60) return `Try again in ${seconds} s.`;
  return `Try again in ${Math.ceil(seconds / 60)} min.`;
}

export function toolName(tool: string): string {
  const words = tool.replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Tool';
}

export function toolStateText(state: ToolState, code: string | null): string {
  switch (state) {
    case 'running':
      return 'Running';
    case 'ok':
      return 'Done';
    case 'error':
      return code ? `Failed (${code})` : 'Failed';
  }
}

const CONFIRM_TEXT: Record<ConfirmLabel, string> = {
  trash: 'Move to trash',
  delete: 'Delete',
  remove: 'Remove',
  move: 'Move',
  create: 'Create',
  update: 'Save changes',
  confirm: 'Confirm',
};

export const GENERIC_CONFIRM_TEXT = 'Yes, make this change';

export function confirmButtonText(label: unknown): string {
  return typeof label === 'string' && Object.hasOwn(CONFIRM_TEXT, label)
    ? CONFIRM_TEXT[label as ConfirmLabel]
    : GENERIC_CONFIRM_TEXT;
}

export function actionStatusText(status: ActionStatus): string {
  switch (status) {
    case 'pending':
      return 'Waiting for you';
    case 'executing':
      return 'Working…';
    case 'done':
      return 'Done';
    case 'partial':
      return 'Partly done';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Expired';
  }
}

export function ownClickReason(action: ActionState | null): string | null {
  if (action && confirmableInBulk(action)) return null;
  if (!action || !action.described) return 'Confirm it on its card';
  if (action.unavailable) return 'No longer available';
  if (action.destructive) return 'Destructive: confirm it on its card';
  if (action.needsFile) return 'Needs a file: pick it on its card';
  if (action.origin !== 'user') return 'Suggested from document content: confirm it on its card';
  return 'Review it on its card';
}

export function announcementOf(message: ChatMessage): string {
  const text = plainText(message.text);
  switch (message.status) {
    case 'done':
      return text || 'The answer is ready.';
    case 'stopped':
      return text ? `Stopped. ${text}` : 'Stopped.';
    case 'error':
      return message.error?.message ?? 'The answer did not finish.';
    case 'streaming':
      return '';
  }
}

export function plainText(markdown: string): string {
  const html = renderAnswer(markdown);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}
