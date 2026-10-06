import type { BulkResult } from '../../core/api/records.api';

export function pruneSelection(
  selected: ReadonlySet<string>,
  items: readonly { id: string }[],
): ReadonlySet<string> {
  if (selected.size === 0) return selected;
  const shown = new Set(items.map((item) => item.id));
  const kept = [...selected].filter((id) => shown.has(id));
  return kept.length === selected.size ? selected : new Set(kept);
}

export function toggleSelection(selected: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

const FAILURES_NAMED = 3;

export function bulkSummary(
  result: BulkResult,
  success: string,
  nameOf: (id: string) => string | undefined,
): { ok: boolean; message: string } {
  const failures = result.results.filter((r) => !r.ok);
  if (failures.length === 0) return { ok: true, message: `${success} (${result.succeeded})` };
  const named = failures
    .slice(0, FAILURES_NAMED)
    .map((f) => `${nameOf(f.id) ?? f.id}: ${f.message ?? f.code ?? 'failed'}`);
  const more = failures.length - named.length;
  const detail = named.join('; ') + (more > 0 ? `; and ${more} more` : '');
  return {
    ok: false,
    message: `${success}: ${result.succeeded} done, ${result.failed} skipped (${detail})`,
  };
}
