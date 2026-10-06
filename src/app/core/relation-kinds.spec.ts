import { RELATION_OPTIONS, relationOption } from './relation-kinds';

describe('relation options', () => {
  it('offers the seven labels in display order', () => {
    expect(RELATION_OPTIONS.map((o) => o.label)).toEqual([
      'Related to',
      'References',
      'Referenced by',
      'Supersedes',
      'Superseded by',
      'Part of',
      'Has part',
    ]);
  });

  it('maps each label to a kind and a direction from the current record', () => {
    const pick = (label: string) => {
      const option = relationOption(label);
      return option && { kind: option.kind, direction: option.direction };
    };
    expect(pick('Related to')).toEqual({ kind: 'relatedTo', direction: 'outgoing' });
    expect(pick('References')).toEqual({ kind: 'references', direction: 'outgoing' });
    expect(pick('Referenced by')).toEqual({ kind: 'references', direction: 'incoming' });
    expect(pick('Supersedes')).toEqual({ kind: 'supersedes', direction: 'outgoing' });
    expect(pick('Superseded by')).toEqual({ kind: 'supersedes', direction: 'incoming' });
    expect(pick('Part of')).toEqual({ kind: 'partOf', direction: 'outgoing' });
    expect(pick('Has part')).toEqual({ kind: 'partOf', direction: 'incoming' });
    expect(relationOption('Linked to')).toBeUndefined();
  });

  it('gives every kind exactly one outgoing option', () => {
    const outgoing = RELATION_OPTIONS.filter((o) => o.direction === 'outgoing').map((o) => o.kind);
    expect(outgoing.sort()).toEqual(['partOf', 'references', 'relatedTo', 'supersedes']);
  });
});
