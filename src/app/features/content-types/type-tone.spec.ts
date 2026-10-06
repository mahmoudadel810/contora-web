import { TYPE_TONES, typeTone } from './type-tone';

describe('typeTone', () => {
  it('gives the same id the same tone', () => {
    expect(typeTone('66f1c0ffee0000000000abcd')).toBe(typeTone('66f1c0ffee0000000000abcd'));
  });

  it('always picks one of the tile tones, never PDF red', () => {
    const ids = [
      '',
      'a',
      'b',
      '66f1c0ffee0000000000abcd',
      '66f1c0ffee0000000000abce',
      'x'.repeat(200),
    ];
    for (const id of ids) expect(TYPE_TONES).toContain(typeTone(id));
    expect(TYPE_TONES as readonly string[]).not.toContain('pdf');
  });

  it('spreads different ids over several tones', () => {
    const tones = new Set(Array.from({ length: 40 }, (_, i) => typeTone(`type-${i}`)));
    expect(tones.size).toBeGreaterThan(3);
  });
});
