export type GrantLevel = 'view' | 'edit';

export type AccessLevel = GrantLevel;

export type GrantTargetType = 'folder' | 'record';

export const GRANT_LEVELS: readonly GrantLevel[] = ['view', 'edit'];

export const GRANT_LEVEL_LABELS: Record<GrantLevel, string> = { view: 'View', edit: 'Edit' };

export interface GrantTarget {
  type: GrantTargetType;
  id: string;
  name: string;
}

export interface GrantView {
  id: string;
  userId: string;
  userName: string | null;
  targetType: GrantTargetType;
  targetId: string;
  targetName: string | null;
  level: GrantLevel;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface InheritedGrantView extends GrantView {
  from: { type: 'folder'; id: string; name: string };
}

export interface TargetGrants {
  target: GrantTarget;
  direct: GrantView[];
  inherited: InheritedGrantView[];
}

export interface PutGrantInput {
  userId: string;
  targetType: GrantTargetType;
  targetId: string;
  level: GrantLevel;
}

export type PutGrantResult = GrantView & { created: boolean };

export interface RevokeGrantResult {
  heldCheckouts: { id: string; name: string }[];
}

export interface EntryPoint {
  type: GrantTargetType;
  id: string;
  name: string;
  level: GrantLevel;
}

export interface MyAccess {
  unrestricted: boolean;
  entryPoints: EntryPoint[];
}

export interface Person {
  id: string;
  displayName: string;
}
