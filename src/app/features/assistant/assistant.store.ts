import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AssistantApi, toAssistantError, type ConfirmOptions } from '../../core/api/assistant.api';
import { isBlock } from '../../core/api/ndjson';
import {
  STREAM_ENDED,
  type ActionOrigin,
  type ActionResult,
  type ActionStatus,
  type ActionView,
  type AssistantStatus,
  type Block,
  type ChatMode,
  type ConfirmBlock,
  type Frame,
  type MessageView,
  type PlanBlock,
  type SessionSummary,
  type ToolState,
} from '../../core/api/assistant.types';
import { SessionStore } from '../../core/auth/session.store';
import { AssistantContextService } from './assistant-context.service';

export type ChatMessageStatus = 'streaming' | 'done' | 'stopped' | 'error';

export interface ToolRow {
  callId: string;
  origin: string;
  tool: string;
  state: ToolState;
  code: string | null;
}

export interface TurnError {
  code: string;
  message: string;
  retryable: boolean;
  retryAfterSeconds: number | null;
  beforeStream: boolean;
}

export interface ChatMessage {
  key: string;
  id: string | null;
  role: 'user' | 'assistant';
  text: string;
  blocks: Block[];
  tools: ToolRow[];
  status: ChatMessageStatus;
  label: string | null;
  error: TurnError | null;
}

export interface ActionState {
  id: string;
  status: ActionStatus;
  planId: string | null;
  step: number | null;
  destructive: boolean;
  needsFile: boolean;
  reviewEach: boolean;
  origin: ActionOrigin;
  expiresAt: string | null;
  result: ActionResult | null;
  error: { code: string; message: string } | null;
  outcomeUnknown: boolean;
  executingSince: string | null;
  messageKey: string | null;
  described: boolean;
  unavailable: boolean;
}

export interface PlanProgress {
  total: number;
  done: number;
  failed: number;
  pending: number;
  running: boolean;
}

export interface PlanOutcome {
  confirmed: string[];
  skipped: string[];
  failed: string | null;
}

interface State {
  owner: string;
  sessionId: string | null;
  messages: ChatMessage[];
  actions: Record<string, ActionState>;
  sessions: SessionSummary[];
  sessionsTotal: number;
  status: AssistantStatus | null;
  runningPlans: string[];
  refusal: TurnError | null;
}

const fresh = (owner: string): State => ({
  owner,
  sessionId: null,
  messages: [],
  actions: {},
  sessions: [],
  sessionsTotal: 0,
  status: null,
  runningPlans: [],
  refusal: null,
});

const NOT_CLAIMED = new Set([
  'CONFIRMATION_REQUIRED',
  'FILE_REQUIRED',
  'ACTION_DEPENDENCY_PENDING',
  'ACTION_DEPENDENCY_FAILED',
]);

const NO_ANSWER = new Set(['NETWORK', 'TIMEOUT']);

function fromGateway(error: { status: number; code: string }): boolean {
  if (error.status === 502 || error.status === 504) return true;
  return error.status === 503 && (!error.code || error.code === 'HTTP_503');
}

const DEFAULT_ACTION_TIMEOUT_MS = 120_000;

const OUTCOME_UNKNOWN = "The outcome is unknown — check the item's activity.";

const flag = (value: unknown): boolean => value !== false;

const originOf = (value: unknown): ActionOrigin => (value === 'user' ? 'user' : 'derived');

let keys = 0;
const nextKey = (): string => `m${++keys}`;

function message(role: ChatMessage['role'], over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    key: nextKey(),
    id: null,
    role,
    text: '',
    blocks: [],
    tools: [],
    status: 'done',
    label: null,
    error: null,
    ...over,
  };
}

function fromView(view: MessageView): ChatMessage {
  const failed = view.status === 'error';
  return message(view.role, {
    id: view.id,
    text: view.text,
    blocks: Array.isArray(view.blocks) ? view.blocks.filter(isBlock) : [],
    tools: (view.toolTrace ?? []).map((entry, i) => ({
      callId: `${view.id}:${i}`,
      origin: entry.domain,
      tool: entry.tool,
      state: entry.ok ? 'ok' : 'error',
      code: entry.code,
    })),
    status: view.status === 'stopped' ? 'stopped' : failed ? 'error' : 'done',
    error: failed
      ? {
          code: view.errorCode ?? 'AI_UNAVAILABLE',
          message: 'This answer did not finish.',
          retryable: true,
          retryAfterSeconds: null,
          beforeStream: false,
        }
      : null,
  });
}

function blankAction(id: string): ActionState {
  return {
    id,
    status: 'pending',
    planId: null,
    step: null,
    destructive: true,
    needsFile: true,
    reviewEach: true,
    origin: 'derived',
    expiresAt: null,
    result: null,
    error: null,
    outcomeUnknown: false,
    executingSince: null,
    messageKey: null,
    described: false,
    unavailable: false,
  };
}

function withConfirmBlock(
  current: ActionState | undefined,
  block: ConfirmBlock,
  messageKey: string | null,
): ActionState {
  const base = current ?? blankAction(block.actionId);
  const unavailable = block.unavailable === true;
  return {
    ...base,
    status: unavailable && isActionStatus(block.status) ? block.status : base.status,
    destructive: flag(block.destructive),
    needsFile: flag(block.needsFile),
    reviewEach: flag(block.reviewEach),
    origin: originOf(block.origin),
    expiresAt: unavailable ? base.expiresAt : (block.expiresAt ?? base.expiresAt),
    messageKey: messageKey ?? base.messageKey,
    described: true,
    unavailable: unavailable || base.unavailable,
  };
}

const ACTION_STATUSES = new Set<string>([
  'pending',
  'executing',
  'done',
  'partial',
  'failed',
  'cancelled',
  'expired',
]);

const isActionStatus = (value: unknown): value is ActionStatus =>
  typeof value === 'string' && ACTION_STATUSES.has(value);

function withPlanBlock(
  actions: Record<string, ActionState>,
  block: PlanBlock,
): Record<string, ActionState> {
  const next = { ...actions };
  for (const step of block.steps) {
    const base = next[step.actionId] ?? { ...blankAction(step.actionId), status: step.status };
    next[step.actionId] = { ...base, planId: block.planId, step: step.step };
  }
  return next;
}

export function executingTooLong(
  status: ActionStatus,
  executingSince: string | null,
  timeoutMs: number,
  now = Date.now(),
): boolean {
  if (status !== 'executing' || executingSince === null) return false;
  const since = Date.parse(executingSince);
  return Number.isFinite(since) && now - since > timeoutMs;
}

function withView(
  current: ActionState | undefined,
  view: ActionView,
  timeoutMs: number,
): ActionState {
  const base = current ?? blankAction(view.id);
  const executingSince = view.executingSince ?? null;
  return {
    ...base,
    status: view.status,
    planId: view.planId ?? base.planId,
    step: view.step ?? base.step,
    destructive: flag(view.destructive),
    needsFile: flag(view.needsFile),
    reviewEach: flag(view.reviewEach),
    origin: originOf(view.origin),
    expiresAt: typeof view.expiresAt === 'string' ? view.expiresAt : null,
    result: view.result,
    unavailable: view.preview?.unavailable === true || base.unavailable,
    error: view.errorCode ? { code: view.errorCode, message: base.error?.message ?? '' } : null,
    executingSince,
    outcomeUnknown: executingTooLong(view.status, executingSince, timeoutMs),
    described: true,
  };
}

export function confirmableInBulk(action: ActionState): boolean {
  return (
    action.described &&
    !action.unavailable &&
    !action.reviewEach &&
    !action.destructive &&
    !action.needsFile &&
    action.origin === 'user'
  );
}

export function isExpired(action: ActionState, now = Date.now()): boolean {
  return action.expiresAt !== null && Date.parse(action.expiresAt) <= now;
}

type ConfirmResult = 'ran' | 'waiting' | 'refused';

interface Replaced {
  messages: ChatMessage[];
  cancelled: Record<string, ActionState>;
}

interface Turn {
  seq: number;
  owner: string;
  abort: AbortController;
  messageKey: string;
  restore: Replaced | null;
  sessionId: string | null;
  request: Promise<unknown> | null;
  accepted: boolean;
  applied: number;
}

@Injectable({ providedIn: 'root' })
export class AssistantStore {
  private readonly api = inject(AssistantApi);
  private readonly session = inject(SessionStore);
  private readonly context = inject(AssistantContextService);

  private readonly owner = computed(() => {
    const id = this.session.user()?.id ?? '';
    return `${id}#${this.session.generation}`;
  });
  private readonly state = signal<State>(fresh(''));
  private readonly mine = computed(() => {
    const state = this.state();
    return state.owner === this.owner() ? state : fresh(this.owner());
  });

  private turn: Turn | null = null;
  private turnSeq = 0;
  private openSeq = 0;
  private listSeq = 0;

  readonly sessionId = computed(() => this.mine().sessionId);
  readonly messages = computed(() => this.mine().messages);
  readonly sessions = computed(() => this.mine().sessions);
  readonly sessionsTotal = computed(() => this.mine().sessionsTotal);
  readonly status = computed(() => this.mine().status);
  readonly streaming = computed(() => this.mine().messages.some((m) => m.status === 'streaming'));
  readonly refusal = computed(() => this.mine().refusal);

  constructor() {
    effect(() => {
      const owner = this.owner();
      untracked(() => {
        if (this.turn && this.turn.owner !== owner) this.endTurn();
      });
    });
  }

  actionTimeoutMs(): number {
    const fromStatus = this.mine().status?.actionTimeoutMs;
    return typeof fromStatus === 'number' && Number.isFinite(fromStatus)
      ? fromStatus
      : DEFAULT_ACTION_TIMEOUT_MS;
  }

  action(id: string): ActionState | null {
    return this.mine().actions[id] ?? null;
  }

  planProgress(planId: string): PlanProgress {
    const state = this.mine();
    const steps = Object.values(state.actions).filter((a) => a.planId === planId);
    return {
      total: steps.length,
      done: steps.filter((a) => a.status === 'done' || a.status === 'partial').length,
      failed: steps.filter((a) => a.status === 'failed').length,
      pending: steps.filter((a) => a.status === 'pending' || a.status === 'executing').length,
      running: state.runningPlans.includes(planId),
    };
  }

  async loadStatus(): Promise<void> {
    const owner = this.owner();
    const status = await this.api.status();
    this.change(owner, (state) => ({ ...state, status }));
  }

  async loadSessions(page = 1, pageSize = 20): Promise<void> {
    const owner = this.owner();
    const seq = ++this.listSeq;
    const list = await this.api.sessions(page, pageSize);
    if (seq !== this.listSeq) return;
    this.change(owner, (state) => ({ ...state, sessions: list.items, sessionsTotal: list.total }));
  }

  async open(sessionId: string): Promise<void> {
    const owner = this.owner();
    const seq = ++this.openSeq;
    this.endTurn();
    const detail = await this.api.session(sessionId);
    if (seq !== this.openSeq) return;
    this.change(owner, (state) => {
      const messages = detail.messages.map(fromView);
      const proposedBy = new Map<string, string>();
      for (const m of messages) {
        for (const block of m.blocks) {
          if (block.kind === 'confirm') proposedBy.set(block.actionId, m.key);
        }
      }
      const actions: Record<string, ActionState> = {};
      for (const view of detail.actions ?? []) {
        actions[view.id] = {
          ...withView(undefined, view, this.actionTimeoutMs()),
          messageKey: proposedBy.get(view.id) ?? null,
        };
      }
      return { ...state, sessionId: detail.session.id, messages, actions, refusal: null };
    });
  }

  newChat(): void {
    this.openSeq++;
    this.endTurn();
    this.change(this.owner(), (state) => ({
      ...state,
      sessionId: null,
      messages: [],
      actions: {},
      refusal: null,
    }));
  }

  async rename(sessionId: string, title: string): Promise<void> {
    const owner = this.owner();
    const renamed = await this.api.renameSession(sessionId, title);
    this.change(owner, (state) => ({
      ...state,
      sessions: state.sessions.map((s) => (s.id === sessionId ? { ...s, ...renamed } : s)),
    }));
  }

  async remove(sessionId: string): Promise<void> {
    const owner = this.owner();
    await this.api.deleteSession(sessionId);
    if (owner !== this.owner()) return;
    if (this.mine().sessionId === sessionId) this.newChat();
    this.change(owner, (state) => ({
      ...state,
      sessions: state.sessions.filter((s) => s.id !== sessionId),
      sessionsTotal: Math.max(0, state.sessionsTotal - 1),
    }));
  }

  send(text: string): Promise<void> {
    const message = text.trim();
    if (!message || this.turn) return Promise.resolve();
    this.change(this.owner(), (state) => ({
      ...state,
      messages: [...state.messages, this.newUserMessage(message)],
    }));
    return this.run(message, 'send');
  }

  regenerate(): Promise<void> {
    if (this.turn) return Promise.resolve();
    const state = this.mine();
    const index = state.messages.map((m) => m.role).lastIndexOf('user');
    if (index < 0 || state.sessionId === null || state.messages[index].id === null) {
      return Promise.resolve();
    }
    const text = state.messages[index].text;
    const dropped = new Set(state.messages.slice(index + 1).map((m) => m.key));
    const cancelled: Record<string, ActionState> = {};
    for (const [id, a] of Object.entries(state.actions)) {
      if (a.messageKey !== null && dropped.has(a.messageKey) && a.status === 'pending') {
        cancelled[id] = a;
      }
    }
    this.change(this.owner(), (s) => ({
      ...s,
      messages: s.messages.slice(0, index + 1),
      actions: Object.fromEntries(
        Object.entries(s.actions).map(([id, a]) => [
          id,
          Object.hasOwn(cancelled, id) ? { ...a, status: 'cancelled' as const } : a,
        ]),
      ),
    }));
    return this.run(text, 'regenerate', { messages: state.messages, cancelled });
  }

  retry(): Promise<void> {
    if (this.turn) return Promise.resolve();
    const { messages, refusal } = this.mine();
    if (refusal) return this.regenerate();
    const answer = messages[messages.length - 1];
    const question = messages[messages.length - 2];
    if (answer?.error && question?.role === 'user' && question.id === null) {
      this.change(this.owner(), (state) => ({ ...state, messages: state.messages.slice(0, -2) }));
      return this.send(question.text);
    }
    return this.regenerate();
  }

  stop(): void {
    this.endTurn(true);
  }

  async confirm(actionId: string, options: ConfirmOptions = {}): Promise<boolean> {
    return (await this.confirmOne(actionId, options)) === 'ran';
  }

  private async confirmOne(actionId: string, options: ConfirmOptions): Promise<ConfirmResult> {
    const owner = this.owner();
    const action = this.action(actionId);
    if (!action || action.unavailable || action.status !== 'pending') return 'refused';
    this.setAction(owner, actionId, (a) => ({ ...a, status: 'executing', error: null }));
    const ran = (status: ActionStatus) => status === 'done' || status === 'partial';
    try {
      const view = await this.api.confirm(actionId, options);
      this.setAction(owner, actionId, (a) => ({
        ...withView(a, view, this.actionTimeoutMs()),
        error: null,
      }));
      return ran(view.status) ? 'ran' : 'refused';
    } catch (caught) {
      const error = toAssistantError(caught);
      const reason = { code: error.code, message: error.message };
      const lifted = error.action;
      if (lifted) {
        this.setAction(owner, actionId, (a) => ({
          ...withView(a, lifted, this.actionTimeoutMs()),
          error: ran(lifted.status) ? null : reason,
        }));
        return ran(lifted.status) ? 'ran' : 'refused';
      }
      if (NO_ANSWER.has(error.code) || fromGateway(error)) {
        this.setAction(owner, actionId, (a) => ({
          ...a,
          status: 'executing',
          outcomeUnknown: true,
          error: { code: error.code, message: OUTCOME_UNKNOWN },
        }));
        return 'refused';
      }
      const status: ActionStatus =
        error.code === 'ACTION_EXPIRED'
          ? 'expired'
          : NOT_CLAIMED.has(error.code)
            ? 'pending'
            : 'failed';
      this.setAction(owner, actionId, (a) => ({ ...a, status, error: reason }));
      return error.code === 'ACTION_DEPENDENCY_PENDING' ? 'waiting' : 'refused';
    }
  }

  async cancel(actionId: string): Promise<void> {
    const owner = this.owner();
    try {
      const view = await this.api.cancel(actionId);
      this.setAction(owner, actionId, (a) => ({
        ...withView(a, view, this.actionTimeoutMs()),
        error: null,
      }));
    } catch (caught) {
      const error = toAssistantError(caught);
      this.setAction(owner, actionId, (a) => ({
        ...(error.action ? withView(a, error.action, this.actionTimeoutMs()) : a),
        error: { code: error.code, message: error.message },
      }));
    }
  }

  async confirmAll(planId: string): Promise<PlanOutcome> {
    const owner = this.owner();
    const outcome: PlanOutcome = { confirmed: [], skipped: [], failed: null };
    if (this.mine().runningPlans.includes(planId)) return outcome;
    this.change(owner, (s) => ({ ...s, runningPlans: [...s.runningPlans, planId] }));
    try {
      const steps = Object.values(this.mine().actions)
        .filter((a) => a.planId === planId)
        .sort((a, b) => (a.step ?? 0) - (b.step ?? 0))
        .map((a) => a.id);
      for (const id of steps) {
        if (owner !== this.owner()) break;
        const action = this.action(id);
        if (!action || action.status !== 'pending') continue;
        if (!confirmableInBulk(action) || isExpired(action)) {
          outcome.skipped.push(id);
          continue;
        }
        const result = await this.confirmOne(id, {});
        if (result === 'waiting') {
          outcome.skipped.push(id);
          continue;
        }
        if (result === 'refused') {
          outcome.failed = id;
          break;
        }
        outcome.confirmed.push(id);
      }
    } finally {
      this.change(owner, (s) => ({
        ...s,
        runningPlans: s.runningPlans.filter((p) => p !== planId),
      }));
    }
    return outcome;
  }

  private newUserMessage(text: string): ChatMessage {
    return message('user', { text });
  }

  private async run(text: string, mode: ChatMode, restore?: Replaced): Promise<void> {
    const owner = this.owner();
    const answer = message('assistant', { status: 'streaming' });
    this.openSeq++;
    const turn: Turn = {
      seq: ++this.turnSeq,
      owner,
      abort: new AbortController(),
      messageKey: answer.key,
      restore: restore ?? null,
      sessionId: this.mine().sessionId,
      request: null,
      accepted: false,
      applied: 0,
    };
    this.turn = turn;
    this.change(owner, (state) => ({
      ...state,
      messages: [...state.messages, answer],
      refusal: null,
    }));
    const current = () => this.turn === turn && this.owner() === owner;
    const cutOff: TurnError = {
      code: STREAM_ENDED,
      message: 'The answer was cut off.',
      retryable: true,
      retryAfterSeconds: null,
      beforeStream: false,
    };
    try {
      const request = this.api.chat(
        { sessionId: this.mine().sessionId, message: text, mode, context: this.context.snapshot() },
        turn.abort.signal,
      );
      turn.request = request;
      const frames = await request;
      turn.accepted = true;
      let ended = false;
      for await (const frame of frames) {
        if (!current()) break;
        ended = this.apply(owner, answer.key, frame);
        turn.applied++;
        if (ended) break;
      }
      if (current() && !ended) {
        this.fail(owner, answer.key, cutOff);
        if (restore && turn.applied === 0) this.resyncLater(turn, cutOff);
      }
    } catch (caught) {
      if (!current()) return;
      if (turn.applied > 0) {
        this.fail(owner, answer.key, cutOff);
        return;
      }
      const error = toAssistantError(caught);
      const refusal: TurnError = {
        code: error.code,
        message: error.message,
        retryable: error.status === 0 || error.status === 429 || error.status >= 500,
        retryAfterSeconds: error.retryAfterSeconds,
        beforeStream: true,
      };
      if (!restore) {
        this.fail(owner, answer.key, refusal);
      } else if (!turn.accepted && error.status >= 400) {
        this.putBack(owner, restore, refusal);
      } else {
        const failure: TurnError = { ...refusal, beforeStream: false };
        this.fail(owner, answer.key, failure);
        this.resyncLater(turn, failure);
      }
    } finally {
      if (this.turn === turn) this.turn = null;
    }
  }

  private apply(owner: string, key: string, frame: Frame): boolean {
    switch (frame.type) {
      case 'session':
        this.change(owner, (state) => {
          const index = state.messages.findIndex((m) => m.key === key);
          return {
            ...state,
            sessionId: frame.sessionId,
            messages: state.messages.map((m, i) =>
              m.key === key
                ? { ...m, id: frame.assistantMessageId }
                : i === index - 1 && m.role === 'user'
                  ? { ...m, id: frame.userMessageId }
                  : m,
            ),
          };
        });
        return false;
      case 'status':
        this.patch(owner, key, (m) => ({ ...m, label: frame.label }));
        return false;
      case 'delta':
        if (frame.origin === 'main')
          this.patch(owner, key, (m) => ({ ...m, text: m.text + frame.text }));
        return false;
      case 'tool': {
        const row: ToolRow = {
          callId: frame.callId,
          origin: frame.origin,
          tool: frame.tool,
          state: frame.state,
          code: frame.code ?? null,
        };
        this.patch(owner, key, (m) => ({
          ...m,
          tools: m.tools.some((t) => t.callId === row.callId)
            ? m.tools.map((t) => (t.callId === row.callId ? row : t))
            : [...m.tools, row],
        }));
        return false;
      }
      case 'block': {
        const block = frame.block;
        this.change(owner, (state) => ({
          ...state,
          messages: state.messages.map((m) =>
            m.key === key
              ? {
                  ...m,
                  blocks: m.blocks.some((b) => b.id === block.id)
                    ? m.blocks.map((b) => (b.id === block.id ? block : b))
                    : [...m.blocks, block],
                }
              : m,
          ),
          actions:
            block.kind === 'confirm'
              ? {
                  ...state.actions,
                  [block.actionId]: withConfirmBlock(state.actions[block.actionId], block, key),
                }
              : block.kind === 'plan'
                ? withPlanBlock(state.actions, block)
                : state.actions,
        }));
        return false;
      }
      case 'finish':
        this.patch(owner, key, (m) => ({
          ...m,
          status: frame.stopped ? 'stopped' : 'done',
          label: null,
        }));
        return true;
      case 'error':
        this.fail(owner, key, {
          code: frame.code,
          message: frame.message,
          retryable: frame.retryable,
          retryAfterSeconds: null,
          beforeStream: false,
        });
        return true;
    }
  }

  private fail(owner: string, key: string, error: TurnError): void {
    this.patch(owner, key, (m) => ({ ...m, status: 'error', label: null, error }));
  }

  private endTurn(resync = false): void {
    const turn = this.turn;
    if (!turn) return;
    this.turn = null;
    turn.abort.abort();
    this.patch(turn.owner, turn.messageKey, (m) =>
      m.status === 'streaming' ? { ...m, status: 'stopped', label: null } : m,
    );
    if (resync && turn.restore && turn.applied === 0) this.resyncLater(turn, null);
  }

  private resyncLater(turn: Turn, notice: TurnError | null): void {
    const sessionId = turn.sessionId;
    if (sessionId === null) return;
    const seq = this.openSeq;
    const go = () => void this.resync(turn.owner, sessionId, seq, notice);
    if (turn.accepted || !turn.request) go();
    else turn.request.then(go, go);
  }

  private async resync(
    owner: string,
    sessionId: string,
    seq: number,
    notice: TurnError | null,
  ): Promise<void> {
    await Promise.resolve();
    const moot = () =>
      owner !== this.owner() ||
      this.turn !== null ||
      this.openSeq !== seq ||
      this.mine().sessionId !== sessionId;
    if (moot()) return;
    try {
      await this.open(sessionId);
    } catch {
      return;
    }
    if (!notice) return;
    if (owner !== this.owner() || this.turn !== null || this.openSeq !== seq + 1) return;
    this.change(owner, (state) =>
      state.sessionId === sessionId ? { ...state, refusal: notice } : state,
    );
  }

  private putBack(owner: string, restore: Replaced, refusal: TurnError | null): void {
    this.change(owner, (state) => ({
      ...state,
      messages: restore.messages,
      actions: Object.fromEntries(
        Object.entries(state.actions).map(([id, a]) => [
          id,
          Object.hasOwn(restore.cancelled, id) && a.status === 'cancelled'
            ? restore.cancelled[id]
            : a,
        ]),
      ),
      refusal,
    }));
  }

  private patch(owner: string, key: string, apply: (m: ChatMessage) => ChatMessage): void {
    this.change(owner, (state) => ({
      ...state,
      messages: state.messages.map((m) => (m.key === key ? apply(m) : m)),
    }));
  }

  private setAction(owner: string, id: string, apply: (a: ActionState) => ActionState): void {
    this.change(owner, (state) => ({
      ...state,
      actions: { ...state.actions, [id]: apply(state.actions[id] ?? blankAction(id)) },
    }));
  }

  private change(owner: string, apply: (state: State) => State): void {
    if (owner !== this.owner()) return;
    this.state.set(apply(this.mine()));
  }
}
