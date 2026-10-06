import type { FieldDefinition, Version } from '../../core/models';
import { diffVersions } from './version-diff';

const fields: FieldDefinition[] = [
  { key: 'supplier', label: 'Supplier', type: 'text', required: true },
  { key: 'amount', label: 'Amount', type: 'number', required: false },
];

const version = (
  n: number,
  metadata: Record<string, unknown>,
  sha: string | null,
  schemaVersion = 1,
): Version => ({
  versionNumber: n,
  comment: '',
  restoredFrom: null,
  schemaVersion,
  metadata,
  file: sha ? { sha256: sha, size: 1, mimeType: 'text/plain', fileName: `${sha}.txt` } : null,
  size: sha ? 1 : null,
  createdBy: { id: 'u', displayName: 'U' },
  createdAt: '2026-01-01T00:00:00.000Z',
  isCurrent: false,
});

describe('diffVersions', () => {
  it('marks changed fields and file changes', () => {
    const diff = diffVersions(
      fields,
      version(1, { supplier: 'Acme', amount: 1 }, 'aaa'),
      version(2, { supplier: 'Acme', amount: 2 }, 'bbb'),
    );
    expect(diff.fields).toEqual([
      { key: 'supplier', label: 'Supplier', before: 'Acme', after: 'Acme', changed: false },
      { key: 'amount', label: 'Amount', before: 1, after: 2, changed: true },
    ]);
    expect(diff.fileChanged).toBe(true);
    expect(diff.schemaChanged).toBe(false);
  });

  it('includes keys that are no longer in the content type and detects schema changes', () => {
    const diff = diffVersions(
      fields,
      version(1, { supplier: 'A', legacy: 'x' }, 'aaa'),
      version(3, { supplier: 'A' }, 'aaa', 2),
    );
    expect(diff.fields.find((f) => f.key === 'legacy')).toEqual({
      key: 'legacy',
      label: 'legacy',
      before: 'x',
      after: undefined,
      changed: true,
    });
    expect(diff.fileChanged).toBe(false);
    expect(diff.schemaChanged).toBe(true);
  });

  it('treats a missing and an added file as a change', () => {
    expect(diffVersions(fields, version(1, {}, null), version(2, {}, 'aaa')).fileChanged).toBe(
      true,
    );
    expect(diffVersions(fields, version(1, {}, null), version(2, {}, null)).fileChanged).toBe(
      false,
    );
  });
});
