import type { RelationDirection, RelationKind } from './models';

export interface RelationOption {
  label: string;
  kind: RelationKind;
  direction: RelationDirection;
}

export const RELATION_OPTIONS: readonly RelationOption[] = [
  { label: 'Related to', kind: 'relatedTo', direction: 'outgoing' },
  { label: 'References', kind: 'references', direction: 'outgoing' },
  { label: 'Referenced by', kind: 'references', direction: 'incoming' },
  { label: 'Supersedes', kind: 'supersedes', direction: 'outgoing' },
  { label: 'Superseded by', kind: 'supersedes', direction: 'incoming' },
  { label: 'Part of', kind: 'partOf', direction: 'outgoing' },
  { label: 'Has part', kind: 'partOf', direction: 'incoming' },
];

export function relationOption(label: string): RelationOption | undefined {
  return RELATION_OPTIONS.find((option) => option.label === label);
}
