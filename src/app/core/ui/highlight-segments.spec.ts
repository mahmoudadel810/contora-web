import { foldWithOffsets } from '../search/arabic-normalize';
import { RANGE_VECTORS } from '../search/arabic-normalize.vectors';
import {
  type Fold,
  HIGHLIGHT_MAX_RANGES,
  HIGHLIGHT_MAX_UNITS,
  highlightRanges,
  highlightSegments,
  identityFold,
} from './highlight-segments';

const CONTRACT_RANGES: { text: string; q: string; ranges: [number, number][] }[] = [
  { text: 'مُحَمَّدٌ', q: 'محمد', ranges: [[0, 9]] },
  { text: 'أَحْمَد علي', q: 'احمد', ranges: [[0, 7]] },
  { text: 'مدرسة 2026', q: 'مدرسه', ranges: [[0, 5]] },
  { text: 'Invoice ACME', q: 'acme', ranges: [[8, 12]] },
  { text: 'a(b', q: '(', ranges: [[1, 2]] },
  { text: 'İx', q: 'x', ranges: [[1, 2]] },
  { text: 'İx', q: 'i', ranges: [[0, 1]] },
  { text: '😀احمد', q: 'احمد', ranges: [[2, 6]] },
];

const joined = (text: string, q: string, fold?: Fold) =>
  highlightSegments(text, q, fold)
    .map((s) => s.text)
    .join('');

function expectWellFormed(text: string, ranges: [number, number][]): void {
  let previousEnd = 0;
  for (const [start, end] of ranges) {
    expect(start).toBeGreaterThanOrEqual(previousEnd);
    expect(end).toBeGreaterThan(start);
    expect(end).toBeLessThanOrEqual(text.length);
    previousEnd = end;
  }
}

describe('highlightRanges with the Arabic fold', () => {
  it.each(CONTRACT_RANGES)('finds $q in $text at $ranges', ({ text, q, ranges }) => {
    expect(highlightRanges(text, q, foldWithOffsets)).toEqual(ranges);
  });

  it('matches every range vector of the shared vectors file', () => {
    expect(RANGE_VECTORS.length).toBeGreaterThanOrEqual(CONTRACT_RANGES.length);
    for (const { text, q, ranges } of RANGE_VECTORS) {
      expect(highlightRanges(text, q, foldWithOffsets), `${q} in ${text}`).toEqual(ranges);
      expectWellFormed(text, highlightRanges(text, q, foldWithOffsets));
      expect(joined(text, q, foldWithOffsets)).toBe(text);
    }
  });

  it('marks the original letters, harakat included, for a query without them', () => {
    expect(highlightSegments('فاتورة مؤسسة أَحْمَد للتجارة', 'احمد', foldWithOffsets)).toEqual([
      { text: 'فاتورة مؤسسة ', mark: false },
      { text: 'أَحْمَد', mark: true },
      { text: ' للتجارة', mark: false },
    ]);
    expect(highlightSegments('مؤسسة أحمد', 'احمد', foldWithOffsets)).toEqual([
      { text: 'مؤسسة ', mark: false },
      { text: 'أحمد', mark: true },
    ]);
  });

  it('folds the query the same way as the text: letter forms, digits and tatweel', () => {
    expect(highlightRanges('إحمد وآحمد', 'أحمد', foldWithOffsets)).toEqual([
      [0, 4],
      [6, 10],
    ]);
    expect(highlightRanges('فاتورة ١٢٣', '123', foldWithOffsets)).toEqual([[7, 10]]);
    expect(highlightRanges('كتــــاب', 'كتاب', foldWithOffsets)).toEqual([[0, 8]]);
  });

  it('matches across a collapsed run of spaces', () => {
    expect(highlightRanges('ملف   جديد', 'ملف جديد', foldWithOffsets)).toEqual([[0, 10]]);
  });

  it('has nothing to mark for a query that folds to nothing', () => {
    expect(highlightSegments('كتاب', 'ـــ', foldWithOffsets)).toEqual([
      { text: 'كتاب', mark: false },
    ]);
    expect(highlightSegments('كتاب', '‏', foldWithOffsets)).toEqual([
      { text: 'كتاب', mark: false },
    ]);
  });
});

describe('identityFold', () => {
  it('lower-cases each character and maps every unit back to it, with an end sentinel', () => {
    expect(identityFold('AbC')).toEqual({ folded: 'abc', offsets: [0, 1, 2, 3] });
    expect(identityFold('İx')).toEqual({ folded: 'i̇x', offsets: [0, 0, 1, 2] });
    expect(identityFold('😀a')).toEqual({ folded: '😀a', offsets: [0, 0, 2, 3] });
    expect(identityFold('')).toEqual({ folded: '', offsets: [0] });
  });
});

describe('highlightRanges with the default fold', () => {
  it('matches case-insensitively and literally', () => {
    expect(highlightRanges('Invoice ACME-001', 'acme')).toEqual([[8, 12]]);
    expect(highlightRanges('a.*b', '.*')).toEqual([[1, 3]]);
    expect(highlightRanges('abc', '.*')).toEqual([]);
    expect(highlightRanges('a[b', '[')).toEqual([[1, 2]]);
  });

  it('marks every hit, without overlaps', () => {
    expect(highlightRanges('abcABC', 'bc')).toEqual([
      [1, 3],
      [4, 6],
    ]);
    expect(highlightRanges('aaaa', 'aa')).toEqual([
      [0, 2],
      [2, 4],
    ]);
    expect(highlightRanges('aaa', 'aa')).toEqual([[0, 2]]);
  });

  it('never cuts a character whose lower case is longer', () => {
    expect(highlightRanges('İx', 'i')).toEqual([[0, 1]]);
    expect(highlightRanges('İx', 'x')).toEqual([[1, 2]]);
    expect(highlightRanges('XİX', 'İ')).toEqual([[1, 2]]);
  });

  it('trims the query and ignores an empty one', () => {
    expect(highlightRanges('Invoice ACME', '  acme ')).toEqual([[8, 12]]);
    expect(highlightRanges('Invoice ACME', '')).toEqual([]);
    expect(highlightRanges('Invoice ACME', '   ')).toEqual([]);
  });

  it('highlights at most 20 matches', () => {
    const text = 'a'.repeat(25_000);
    const ranges = highlightRanges(text, 'a');
    expect(ranges).toHaveLength(HIGHLIGHT_MAX_RANGES);
    expect(ranges[HIGHLIGHT_MAX_RANGES - 1]).toEqual([19, 20]);
    expect(joined(text, 'a')).toBe(text);
  });

  it('scans only the first 20,000 units and shows the rest unmarked', () => {
    const text = 'x'.repeat(HIGHLIGHT_MAX_UNITS) + 'needle';
    expect(highlightRanges(text, 'needle')).toEqual([]);
    expect(highlightSegments(text, 'needle')).toEqual([{ text, mark: false }]);
    const inside = 'x'.repeat(HIGHLIGHT_MAX_UNITS - 6) + 'needle' + 'y'.repeat(10);
    expect(highlightRanges(inside, 'needle')).toEqual([
      [HIGHLIGHT_MAX_UNITS - 6, HIGHLIGHT_MAX_UNITS],
    ]);
  });

  it('does not split a surrogate pair at the scan limit', () => {
    const text = 'a'.repeat(HIGHLIGHT_MAX_UNITS - 1) + '😀b';
    const fold = vi.fn(identityFold);
    expect(highlightRanges(text, '😀', fold)).toEqual([]);
    expect(fold.mock.calls[1][0]).toHaveLength(HIGHLIGHT_MAX_UNITS - 1);
    expect(joined(text, '😀', fold)).toBe(text);
  });

  it('keeps ranges inside the text even when a fold reports offsets past its end', () => {
    const broken: Fold = () => ({ folded: 'abc', offsets: [0, 5, 99, 100] });
    const ranges = highlightRanges('ab', 'abc', broken);
    expect(ranges).toEqual([[0, 2]]);
    expectWellFormed('ab', ranges);
  });
});

describe('highlightSegments', () => {
  it('cuts the text into plain and marked segments that join back to it', () => {
    expect(highlightSegments('Invoice ACME for acme', 'acme')).toEqual([
      { text: 'Invoice ', mark: false },
      { text: 'ACME', mark: true },
      { text: ' for ', mark: false },
      { text: 'acme', mark: true },
    ]);
  });

  it('is one plain segment for an empty query, no match or an empty text', () => {
    expect(highlightSegments('Invoice', '')).toEqual([{ text: 'Invoice', mark: false }]);
    expect(highlightSegments('Invoice', 'zzz')).toEqual([{ text: 'Invoice', mark: false }]);
    expect(highlightSegments('', 'a')).toEqual([{ text: '', mark: false }]);
  });

  it('keeps markup in the text as text', () => {
    expect(highlightSegments('<b>ACME</b>', 'acme')).toEqual([
      { text: '<b>', mark: false },
      { text: 'ACME', mark: true },
      { text: '</b>', mark: false },
    ]);
  });

  it('joins back to the original text for every fixture', () => {
    const fixtures: [string, string][] = [
      ['مُحَمَّدٌ بن أَحْمَد', 'احمد'],
      ['  مدرسة‏  الأمل  ', 'مدرسه'],
      ['😀احمد😀', 'احمد'],
      ['İstanbul İzmir', 'i'],
      ['Report_Q3.PDF', 'q3.pdf'],
      ['a\u0000b', 'ab'],
    ];
    for (const [text, q] of fixtures) {
      expect(joined(text, q, foldWithOffsets), `${q} in ${text}`).toBe(text);
      expect(joined(text, q), `${q} in ${text}`).toBe(text);
      expectWellFormed(text, highlightRanges(text, q, foldWithOffsets));
      expectWellFormed(text, highlightRanges(text, q));
    }
  });
});
