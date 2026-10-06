export type Fold = (text: string) => { folded: string; offsets: number[] };

export interface Segment {
  text: string;
  mark: boolean;
}

export type HighlightRange = [start: number, end: number];

export const HIGHLIGHT_MAX_UNITS = 20_000;
export const HIGHLIGHT_MAX_RANGES = 20;

export function identityFold(text: string): { folded: string; offsets: number[] } {
  let folded = '';
  const offsets: number[] = [];
  let index = 0;
  for (const char of text) {
    const lower = char.toLowerCase();
    folded += lower;
    while (offsets.length < folded.length) offsets.push(index);
    index += char.length;
  }
  offsets.push(text.length);
  return { folded, offsets };
}

function scanned(text: string): string {
  if (text.length <= HIGHLIGHT_MAX_UNITS) return text;
  const last = text.charCodeAt(HIGHLIGHT_MAX_UNITS - 1);
  const cut = last >= 0xd800 && last <= 0xdbff ? HIGHLIGHT_MAX_UNITS - 1 : HIGHLIGHT_MAX_UNITS;
  return text.slice(0, cut);
}

export function highlightRanges(
  text: string,
  q: string,
  fold: Fold = identityFold,
): HighlightRange[] {
  const key = fold(q).folded.trim();
  if (key === '') return [];
  const part = scanned(text);
  const { folded, offsets } = fold(part);
  const at = (i: number) => Math.min(Math.max(offsets[i] ?? part.length, 0), part.length);
  const ranges: HighlightRange[] = [];
  let from = 0;
  while (ranges.length < HIGHLIGHT_MAX_RANGES) {
    const s = folded.indexOf(key, from);
    if (s < 0) break;
    const last = s + key.length - 1;
    let e = last + 1;
    while (e < folded.length && at(e) === at(last)) e++;
    from = s + key.length;
    const previousEnd = ranges.length > 0 ? ranges[ranges.length - 1][1] : 0;
    const start = Math.max(at(s), previousEnd);
    const end = at(e);
    if (end > start) ranges.push([start, end]);
  }
  return ranges;
}

export function highlightSegments(text: string, q: string, fold: Fold = identityFold): Segment[] {
  const ranges = highlightRanges(text, q, fold);
  if (ranges.length === 0) return [{ text, mark: false }];
  const segments: Segment[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) segments.push({ text: text.slice(at, start), mark: false });
    segments.push({ text: text.slice(start, end), mark: true });
    at = end;
  }
  if (at < text.length) segments.push({ text: text.slice(at), mark: false });
  return segments;
}
