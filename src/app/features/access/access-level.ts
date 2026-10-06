import type { AccessLevel } from '../../core/api/access.models';

export function canEdit(view: { access?: AccessLevel } | null | undefined): boolean {
  if (!view) return false;
  return view.access === undefined || view.access === 'edit';
}

export function canChangeItself(
  folder: { access?: AccessLevel; accessItself?: AccessLevel | null } | null | undefined,
): boolean {
  if (!folder) return false;
  return folder.accessItself === undefined || folder.accessItself === 'edit';
}

export function canMoveRecord(
  record: { access?: AccessLevel; folderAccess?: AccessLevel | null } | null | undefined,
): boolean {
  if (!record) return false;
  return record.folderAccess === undefined || record.folderAccess === 'edit';
}
