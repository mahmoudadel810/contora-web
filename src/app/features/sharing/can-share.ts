import type { Role } from '../../core/models';

export type AccessLevel = 'view' | 'edit';

export function canShare(
  role: Role | null | undefined,
  access: AccessLevel | null | undefined,
): boolean {
  return role === 'admin' || access === 'edit';
}
