import type { ApiError } from './api-error';

export type AssistantPage =
  | 'dashboard'
  | 'repository'
  | 'record'
  | 'search'
  | 'my-records'
  | 'trash'
  | 'content-types'
  | 'content-type'
  | 'audit'
  | 'admin'
  | 'members'
  | 'other';

export const MAX_SELECTED_RECORDS = 20;

export interface AssistantContext {
  page: AssistantPage;
  recordId: string | null;
  folderId: string | null;
  contentTypeId: string | null;
  search: { q: string | null; tag: string | null } | null;
  selectedRecordIds: string[];
}

export interface AssistantStatus {
  enabled: boolean;
  reason: 'NOT_CONFIGURED' | null;
  model: string | null;
  maxMessageChars: number;
  actionTimeoutMs: number;
  domains: string[];
}

export type ChatMode = 'send' | 'regenerate';

export interface ChatRequest {
  sessionId: string | null;
  message: string;
  mode: ChatMode;
  context: AssistantContext;
}

export interface RecordCard {
  id: string;
  name: string;
  contentTypeName: string;
  folderName: string | null;
  tags: string[];
  updatedAt: string;
  fileName: string | null;
  link: string;
}

export interface RecordsBlock {
  kind: 'records';
  id: string;
  title: string;
  total: number;
  truncated: boolean;
  items: RecordCard[];
  link: string | null;
}

export interface RecordBlock {
  kind: 'record';
  id: string;
  record: RecordCard & {
    metadata: { label: string; value: string }[];
    versions: number;
    checkedOutBy: string | null;
  };
}

export interface FileBlock {
  kind: 'file';
  id: string;
  recordId: string;
  fileName: string;
  mimeType: string;
  size: number;
  previewable: boolean;
  link: string;
}

export interface FoldersBlock {
  kind: 'folders';
  id: string;
  items: { id: string; name: string; path: string; link: string }[];
}

export interface ContentTypeBlock {
  kind: 'contentType';
  id: string;
  contentType: {
    id: string;
    name: string;
    status: string;
    fields: { key: string; label: string; type: string; required: boolean }[];
    link: string;
  };
}

export interface TableBlock {
  kind: 'table';
  id: string;
  title: string;
  columns: string[];
  rows: string[][];
  truncated: boolean;
}

export interface ConfirmBlock {
  kind: 'confirm';
  id: string;
  actionId: string;
  unavailable?: true;
  status?: ActionStatus;
  title?: string;
  summary?: string;
  changes?: { label: string; before: string | null; after: string | null }[];
  destructive: boolean;
  needsFile: boolean;
  expiresAt?: string;
  reviewEach: boolean;
  origin: ActionOrigin;
  confirmLabel?: ConfirmLabel;
}

export type ConfirmLabel = 'trash' | 'delete' | 'remove' | 'move' | 'create' | 'update' | 'confirm';

export interface PlanBlock {
  kind: 'plan';
  id: string;
  planId: string;
  title: string;
  steps: { actionId: string; step: number; title: string; status: ActionStatus }[];
}

export interface NoticeBlock {
  kind: 'notice';
  id: string;
  tone: 'info' | 'warning';
  text: string;
}

export type Block =
  | RecordsBlock
  | RecordBlock
  | FileBlock
  | FoldersBlock
  | ContentTypeBlock
  | TableBlock
  | ConfirmBlock
  | PlanBlock
  | NoticeBlock;

export type FrameOrigin = string;

export interface SessionFrame {
  type: 'session';
  sessionId: string;
  userMessageId: string;
  assistantMessageId: string;
}

export interface StatusFrame {
  type: 'status';
  origin: FrameOrigin;
  label: string;
}

export interface DeltaFrame {
  type: 'delta';
  origin: FrameOrigin;
  text: string;
}

export type ToolState = 'running' | 'ok' | 'error';

export interface ToolFrame {
  type: 'tool';
  origin: FrameOrigin;
  callId: string;
  tool: string;
  state: ToolState;
  code: string | null;
}

export interface BlockFrame {
  type: 'block';
  block: Block;
}

export interface FinishFrame {
  type: 'finish';
  usage: { inputTokens: number | null; outputTokens: number | null };
  stopped: boolean;
}

export interface ErrorFrame {
  type: 'error';
  code: string;
  message: string;
  retryable: boolean;
}

export type Frame =
  SessionFrame | StatusFrame | DeltaFrame | ToolFrame | BlockFrame | FinishFrame | ErrorFrame;

export type ActionStatus =
  'pending' | 'executing' | 'done' | 'partial' | 'failed' | 'cancelled' | 'expired';

export type ActionOrigin = 'user' | 'derived';

export interface ActionResourceResult {
  resourceType: string;
  id: string;
  name?: string;
  link: string | null;
}

export interface ActionBulkResult {
  resourceType: 'records';
  count: number;
  failed: { id: string; code: string }[];
}

export type ActionResult = ActionResourceResult | ActionBulkResult;

export interface ActionView {
  id: string;
  tool: string;
  domain: string;
  status: ActionStatus;
  preview: ConfirmBlock;
  planId: string | null;
  step: number | null;
  dependsOn: string | null;
  needsFile: boolean;
  destructive: boolean;
  reviewEach: boolean;
  origin: ActionOrigin;
  result: ActionResult | null;
  errorCode: string | null;
  executingSince: string | null;
  confirmLabel?: ConfirmLabel;
  expiresAt: string;
}

export interface ToolTraceEntry {
  domain: string;
  tool: string;
  ok: boolean;
  code: string | null;
}

export interface MessageView {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  blocks: Block[];
  toolTrace: ToolTraceEntry[];
  status: 'complete' | 'stopped' | 'error';
  errorCode?: string | null;
  createdAt: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  messageCount: number;
  lastMessageAt: string | null;
}

export type SessionView = SessionSummary;

export interface SessionPage {
  items: SessionSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SessionDetail {
  session: SessionView;
  messages: MessageView[];
  actions: ActionView[];
}

export const STREAM_ENDED = 'AI_STREAM_ENDED';
export const UNAUTHENTICATED = 'UNAUTHENTICATED';

export interface AssistantError extends ApiError {
  retryAfterSeconds: number | null;
  action: ActionView | null;
}
