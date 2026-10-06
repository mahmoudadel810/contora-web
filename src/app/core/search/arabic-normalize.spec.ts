import {
  foldDigits,
  foldWithOffsets,
  normalizeArabic,
  searchKey,
  stripInvisibles,
} from './arabic-normalize';
import {
  FOLD_DIGITS_VECTORS,
  NORMALIZE_VECTORS,
  SEARCH_KEY_VECTORS,
  STRIP_INVISIBLES_VECTORS,
} from './arabic-normalize.vectors';

describe('arabic-normalize (frontend copy)', () => {
  it.each(NORMALIZE_VECTORS)('normalizeArabic: $input', ({ input, expected }) => {
    expect(normalizeArabic(input)).toBe(expected);
    expect(normalizeArabic(expected)).toBe(expected);
  });

  it.each(STRIP_INVISIBLES_VECTORS)('stripInvisibles: $proves', ({ input, expected }) => {
    expect(stripInvisibles(input)).toBe(expected);
  });

  it.each(SEARCH_KEY_VECTORS)('searchKey: $proves', ({ input, expected }) => {
    expect(searchKey(input)).toBe(expected);
  });

  it.each(FOLD_DIGITS_VECTORS)('foldDigits: $proves', ({ input, expected }) => {
    expect(foldDigits(input)).toBe(expected);
  });

  it.each([...NORMALIZE_VECTORS, ...SEARCH_KEY_VECTORS])(
    'foldWithOffsets agrees with searchKey: $input',
    ({ input }) => {
      const { folded, offsets } = foldWithOffsets(input);
      expect(folded).toBe(searchKey(input));
      expect(offsets.length).toBe(folded.length + 1);
      expect(offsets[offsets.length - 1]).toBe(input.length);
      for (let i = 1; i < offsets.length; i += 1) {
        expect(offsets[i]).toBeGreaterThanOrEqual(offsets[i - 1]);
      }
    },
  );
});
