import type { BulkResult } from '../../core/api/records.api';
import { bulkSummary, pruneSelection, toggleSelection } from './record-selection';

describe('pruneSelection', () => {
  it('keeps only the ids that are still listed', () => {
    const pruned = pruneSelection(new Set(['a', 'b', 'c']), [{ id: 'b' }, { id: 'd' }]);
    expect([...pruned]).toEqual(['b']);
  });

  it('returns the same set when nothing is dropped, so the selection does not change identity', () => {
    const selected = new Set(['a']);
    expect(pruneSelection(selected, [{ id: 'a' }, { id: 'b' }])).toBe(selected);
    const empty = new Set<string>();
    expect(pruneSelection(empty, [])).toBe(empty);
  });
});

describe('toggleSelection', () => {
  it('adds and removes an id without changing the input', () => {
    const start = new Set(['a']);
    const added = toggleSelection(start, 'b');
    expect([...added]).toEqual(['a', 'b']);
    expect([...toggleSelection(added, 'a')]).toEqual(['b']);
    expect([...start]).toEqual(['a']);
  });
});

describe('bulkSummary', () => {
  const names = new Map([
    ['1', 'Invoice 1'],
    ['2', 'Invoice 2'],
  ]);
  const nameOf = (id: string) => names.get(id);

  it('counts the records when all succeeded', () => {
    const result: BulkResult = {
      succeeded: 2,
      failed: 0,
      results: [
        { id: '1', ok: true },
        { id: '2', ok: true },
      ],
    };
    expect(bulkSummary(result, 'Moved to trash', nameOf)).toEqual({
      ok: true,
      message: 'Moved to trash (2)',
    });
  });

  it('names the skipped records with their reasons', () => {
    const result: BulkResult = {
      succeeded: 1,
      failed: 1,
      results: [
        { id: '1', ok: true },
        { id: '2', ok: false, code: 'CHECKED_OUT', message: 'Checked out by Bob' },
      ],
    };
    expect(bulkSummary(result, 'Moved to trash', nameOf)).toEqual({
      ok: false,
      message: 'Moved to trash: 1 done, 1 skipped (Invoice 2: Checked out by Bob)',
    });
  });

  it('names at most three, falls back to the id and the code, and counts the rest', () => {
    const result: BulkResult = {
      succeeded: 0,
      failed: 5,
      results: [
        { id: '1', ok: false, message: 'Checked out by Bob' },
        { id: 'x', ok: false, code: 'NOT_FOUND' },
        { id: '2', ok: false },
        { id: '3', ok: false },
        { id: '4', ok: false },
      ],
    };
    expect(bulkSummary(result, 'Tagged with "q3"', nameOf).message).toBe(
      'Tagged with "q3": 0 done, 5 skipped (Invoice 1: Checked out by Bob; x: NOT_FOUND; ' +
        'Invoice 2: failed; and 2 more)',
    );
  });
});
