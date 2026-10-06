import { HttpErrorResponse } from '@angular/common/http';
import type { MentionRef } from '../../core/models';

const MENTION_TOKEN = /@\{user:([0-9a-f]{24})\}/g;
const USER_ID = /^[0-9a-f]{24}$/;
export const FORMER_USER = 'Former user';
export const MAX_MENTION_QUERY = 64;
export const MAX_COMMENT_BODY = 4000;

export interface MentionPick {
  id: string;
  displayName: string;
}

export interface MentionTrigger {
  start: number;
  query: string;
}

export type BodySegment =
  { kind: 'text'; text: string } | { kind: 'mention'; id: string; name: string; active: boolean };

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const BEFORE_TRIGGER = /[\s([{"'«“‘]/u;
const QUERY = /^(?:[^\s@{}]+(?: [^\s@{}]+){0,2} ?)?$/u;

const labelOf = (pick: MentionPick): string => `@${pick.displayName}`;

export function activeMention(
  text: string,
  caret: number,
  picks: readonly MentionPick[] = [],
): MentionTrigger | null {
  const before = text.slice(0, caret);
  const start = before.lastIndexOf('@');
  if (start === -1) return null;
  if (start > 0 && !BEFORE_TRIGGER.test(before[start - 1] ?? '')) return null;
  const query = before.slice(start + 1);
  if (query.length > MAX_MENTION_QUERY || !QUERY.test(query)) return null;
  const picked = picks.some((pick) => {
    const label = labelOf(pick);
    return text.startsWith(label, start) && !WORD_CHAR.test(text.charAt(start + label.length));
  });
  return picked ? null : { start, query };
}

export function toCommentBody(
  text: string,
  picks: readonly MentionPick[],
): { body: string; mentioned: MentionPick[] } {
  const candidates = candidatesOf(picks);
  const used = new Set<string>();
  let body = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '@') {
      const hit = pickAt(text, i, candidates);
      if (hit) {
        body += `@{user:${hit.pick.id}}`;
        used.add(hit.pick.id);
        i += hit.label.length;
        continue;
      }
      if (text[i + 1] === '{') {
        body += '@ ';
        i += 1;
        continue;
      }
    }
    body += text[i];
    i += 1;
  }
  return { body, mentioned: picks.filter((pick) => used.has(pick.id)) };
}

interface Candidate {
  pick: MentionPick;
  label: string;
}

function candidatesOf(picks: readonly MentionPick[]): Candidate[] {
  return picks
    .filter((pick) => USER_ID.test(pick.id) && pick.displayName.length > 0)
    .map((pick) => ({ pick, label: labelOf(pick) }))
    .sort((a, b) => b.label.length - a.label.length);
}

function pickAt(text: string, i: number, candidates: readonly Candidate[]): Candidate | undefined {
  return candidates.find(
    ({ label }) => text.startsWith(label, i) && !WORD_CHAR.test(text.charAt(i + label.length)),
  );
}

export function sameNameAsOtherPick(person: MentionPick, picks: readonly MentionPick[]): boolean {
  return picks.some((pick) => pick.id !== person.id && pick.displayName === person.displayName);
}

export function unlinkPick(
  text: string,
  picks: readonly MentionPick[],
  id: string,
): { text: string; removed: number[] } {
  const candidates = candidatesOf(picks);
  const removed: number[] = [];
  let out = '';
  let i = 0;
  while (i < text.length) {
    const hit = text[i] === '@' ? pickAt(text, i, candidates) : undefined;
    if (hit) {
      if (hit.pick.id === id) removed.push(i);
      out += hit.pick.id === id ? hit.label.slice(1) : hit.label;
      i += hit.label.length;
      continue;
    }
    out += text[i];
    i += 1;
  }
  return { text: out, removed };
}

export function presentPicks(text: string, picks: readonly MentionPick[]): MentionPick[] {
  return toCommentBody(text, picks).mentioned;
}

export function bodySegments(body: string, mentions: readonly MentionRef[] = []): BodySegment[] {
  const byId = new Map(mentions.map((mention) => [mention.id, mention]));
  const segments: BodySegment[] = [];
  let last = 0;
  for (const match of body.matchAll(MENTION_TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ kind: 'text', text: body.slice(last, index) });
    const id = match[1] as string;
    const ref = byId.get(id);
    segments.push({
      kind: 'mention',
      id,
      name: ref?.displayName || FORMER_USER,
      active: ref?.active === true,
    });
    last = index + match[0].length;
  }
  if (last < body.length) segments.push({ kind: 'text', text: body.slice(last) });
  return segments;
}

export interface RefusedMention {
  id: string;
  reason: 'no_access' | 'unavailable';
}

export interface MentionAccessProblem {
  mentions: RefusedMention[];
  canGrant: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function mentionAccessProblem(error: unknown): MentionAccessProblem | null {
  if (!(error instanceof HttpErrorResponse) || !isObject(error.error)) return null;
  if (error.error['code'] !== 'MENTION_NO_ACCESS') return null;
  const details = isObject(error.error['details']) ? error.error['details'] : {};
  const list = Array.isArray(details['mentions']) ? (details['mentions'] as unknown[]) : [];
  const seen = new Set<string>();
  const mentions: RefusedMention[] = [];
  for (const entry of list) {
    if (!isObject(entry) || typeof entry['id'] !== 'string' || seen.has(entry['id'])) continue;
    seen.add(entry['id']);
    mentions.push({
      id: entry['id'],
      reason: entry['reason'] === 'no_access' ? 'no_access' : 'unavailable',
    });
  }
  return { mentions, canGrant: details['canGrant'] === true };
}
