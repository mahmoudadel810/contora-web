import type { Block, Frame } from './assistant.types';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isStringOrNull = (value: unknown): boolean => value === null || isString(value);

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

const isPlanStep = (step: unknown): boolean =>
  isObject(step) &&
  isString(step['actionId']) &&
  typeof step['step'] === 'number' &&
  Number.isFinite(step['step']) &&
  isString(step['status']);

const BLOCK_SHAPES: Record<Block['kind'], (block: Json) => boolean> = {
  records: () => true,
  record: () => true,
  file: () => true,
  folders: () => true,
  contentType: () => true,
  table: () => true,
  notice: () => true,
  confirm: (b) =>
    isString(b['actionId']) &&
    isBoolean(b['destructive']) &&
    isBoolean(b['needsFile']) &&
    isBoolean(b['reviewEach']) &&
    (b['confirmLabel'] === undefined || isString(b['confirmLabel'])) &&
    (b['unavailable'] === undefined || isBoolean(b['unavailable'])) &&
    (b['status'] === undefined || isString(b['status'])),
  plan: (b) => isString(b['planId']) && Array.isArray(b['steps']) && b['steps'].every(isPlanStep),
};

export function isBlock(value: unknown): value is Block {
  if (!isObject(value) || !isString(value['kind']) || !isString(value['id'])) return false;
  if (!Object.hasOwn(BLOCK_SHAPES, value['kind'])) return false;
  return BLOCK_SHAPES[value['kind'] as Block['kind']](value);
}

const FRAME_SHAPES: Record<Frame['type'], (value: Json) => boolean> = {
  session: (v) =>
    isString(v['sessionId']) && isString(v['userMessageId']) && isString(v['assistantMessageId']),
  status: (v) => isString(v['origin']) && isString(v['label']),
  delta: (v) => isString(v['origin']) && isString(v['text']),
  tool: (v) =>
    isString(v['origin']) &&
    isString(v['callId']) &&
    isString(v['tool']) &&
    (v['state'] === 'running' || v['state'] === 'ok' || v['state'] === 'error') &&
    isStringOrNull(v['code'] ?? null),
  block: (v) => isBlock(v['block']),
  finish: (v) => isObject(v['usage']) && typeof v['stopped'] === 'boolean',
  error: (v) =>
    isString(v['code']) && isString(v['message']) && typeof v['retryable'] === 'boolean',
};

export function parseFrame(line: string): Frame | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObject(value) || !isString(value['type'])) return null;
  if (!Object.hasOwn(FRAME_SHAPES, value['type'])) return null;
  if (!FRAME_SHAPES[value['type'] as Frame['type']](value)) return null;
  return value as unknown as Frame;
}

export class NdjsonDecoder {
  private readonly text = new TextDecoder();
  private buffer = '';

  push(chunk: Uint8Array | string): Frame[] {
    this.buffer += typeof chunk === 'string' ? chunk : this.text.decode(chunk, { stream: true });
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';
    return this.frames(lines);
  }

  end(): Frame[] {
    const rest = this.buffer + this.text.decode();
    this.buffer = '';
    return this.frames([rest]);
  }

  private frames(lines: string[]): Frame[] {
    const frames: Frame[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const frame = parseFrame(line);
      if (frame) frames.push(frame);
    }
    return frames;
  }
}
