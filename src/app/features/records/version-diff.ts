import type { FieldDefinition, FileRef, Version } from '../../core/models';

export interface FieldChange {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
  changed: boolean;
}

export interface VersionDiff {
  from: number;
  to: number;
  fields: FieldChange[];
  fileChanged: boolean;
  fileBefore: FileRef | null;
  fileAfter: FileRef | null;
  schemaChanged: boolean;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function diffVersions(fields: FieldDefinition[], from: Version, to: Version): VersionDiff {
  const labels = new Map(fields.map((f) => [f.key, f.label]));
  const keys = [...fields.map((f) => f.key)];
  for (const key of [...Object.keys(from.metadata), ...Object.keys(to.metadata)]) {
    if (!keys.includes(key)) keys.push(key);
  }
  return {
    from: from.versionNumber,
    to: to.versionNumber,
    fields: keys.map((key) => ({
      key,
      label: labels.get(key) ?? key,
      before: from.metadata[key],
      after: to.metadata[key],
      changed: !same(from.metadata[key], to.metadata[key]),
    })),
    fileChanged: (from.file?.sha256 ?? null) !== (to.file?.sha256 ?? null),
    fileBefore: from.file,
    fileAfter: to.file,
    schemaChanged: from.schemaVersion !== to.schemaVersion,
  };
}
