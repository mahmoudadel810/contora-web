import { addTag, normaliseTag } from './tag-editor';

describe('tag helpers', () => {
  it('normalises and validates tags like the server', () => {
    expect(normaliseTag('  Legal Hold ')).toBe('legal hold');
    expect(normaliseTag('q3-audit')).toBe('q3-audit');
    expect(normaliseTag('<script>')).toBeNull();
    expect(normaliseTag('')).toBeNull();
    expect(normaliseTag('x'.repeat(41))).toBeNull();
  });

  it('adds unique tags in order and caps at 20', () => {
    expect(addTag(['b'], 'A')).toEqual(['a', 'b']);
    expect(addTag(['a'], 'a')).toEqual(['a']);
    const full = Array.from({ length: 20 }, (_, i) => `t${i}`);
    expect(addTag(full, 'extra')).toBe(full);
  });
});
