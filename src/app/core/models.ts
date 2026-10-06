import type { AccessLevel } from './api/access.models';

export type Role = 'admin' | 'member';

export type UserStatus = 'active' | 'suspended' | 'removed';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
  lastSignInAt?: string | null;
}

export interface SessionView {
  id: string;
  startedAt: string;
  lastRefreshedAt: string;
  expiresAt: string;
  userAgent: string | null;
  current: boolean;
}

export interface SessionList {
  items: SessionView[];
  accessTokenTtlSeconds: number;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
}

export interface Me {
  user: User;
  tenant: Tenant;
}

export interface Session {
  user: User;
  tenant: Tenant;
  accessToken: string;
  expiresIn: number;
}

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'date'
  | 'email'
  | 'select'
  | 'multiselect'
  | 'url'
  | 'user'
  | 'phone'
  | 'datetime'
  | 'time'
  | 'currency'
  | 'percentage'
  | 'radio'
  | 'checkboxes';

export const FIELD_TYPES: FieldType[] = [
  'text',
  'textarea',
  'number',
  'boolean',
  'date',
  'email',
  'select',
  'multiselect',
  'url',
  'user',
  'phone',
  'datetime',
  'time',
  'currency',
  'percentage',
  'radio',
  'checkboxes',
];

export type FieldValue = string | number | boolean | string[];

export interface FieldDefinition {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  defaultValue?: FieldValue;
  min?: number;
  max?: number;
  maxLength?: number;
  currency?: string;
}

export type ContentTypeStatus = 'active' | 'archived';

export interface ContentType {
  id: string;
  name: string;
  description: string;
  fields: FieldDefinition[];
  schemaVersion: number;
  status: ContentTypeStatus;
  aiExtraction?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ContentTypeBody {
  name: string;
  description: string;
  fields: FieldDefinition[];
  aiExtraction?: boolean;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  isRoot: boolean;
  createdAt: string;
  updatedAt: string;
  access?: AccessLevel;
  accessItself?: AccessLevel | null;
}

export interface FolderCrumb {
  id: string;
  name: string;
}

export interface FolderDetail {
  folder: Folder;
  breadcrumbs: FolderCrumb[];
  folders: Folder[];
  accessItself?: AccessLevel | null;
}

export interface FileRef {
  sha256: string;
  size: number;
  mimeType: string;
  fileName: string;
}

export interface PersonRef {
  id: string;
  displayName: string;
}

export interface RecordItem {
  id: string;
  name: string;
  contentTypeId: string;
  contentTypeName: string | null;
  folderId: string;
  folderName: string | null;
  currentVersion: number;
  schemaVersion: number;
  metadata: Record<string, unknown>;
  tags: string[];
  file: FileRef | null;
  checkedOut: (PersonRef & { at: string }) | null;
  createdBy: PersonRef;
  updatedBy: PersonRef;
  createdAt: string;
  updatedAt: string;
}

export interface RecordDetail {
  record: RecordItem;
  contentType: ContentType;
  breadcrumbs: FolderCrumb[];
  access?: AccessLevel;
  folderAccess?: AccessLevel | null;
}

export interface Version {
  versionNumber: number;
  comment: string;
  restoredFrom: number | null;
  schemaVersion: number;
  metadata: Record<string, unknown>;
  file: FileRef | null;
  size: number | null;
  createdBy: PersonRef;
  createdAt: string;
  isCurrent: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TrashedRecord extends RecordItem {
  deletedAt: string;
  deletedBy: PersonRef | null;
  trashedWithFolder: boolean;
}

export interface TrashedFolder {
  id: string;
  name: string;
  deletedAt: string;
  deletedBy: PersonRef | null;
  folderCount: number;
  recordCount: number;
}

export interface Trash {
  folders: TrashedFolder[];
  records: TrashedRecord[];
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  status: InvitationStatus;
  invitedBy: PersonRef;
  expiresAt: string;
  createdAt: string;
  acceptUrl: string | null;
}

export interface InvitationPreview {
  tenantName: string;
  email: string;
  role: Role;
  status: InvitationStatus;
  expiresAt: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  actor: { id: string; email: string; displayName: string } | null;
  resource: { type: string; id?: string; label?: string } | null;
  context: Record<string, unknown>;
  createdAt: string;
}

export interface AuditPage extends Page<AuditEntry> {
  scope: 'tenant' | 'own';
}

export interface Dashboard {
  counts: {
    records: number;
    versions: number;
    folders: number;
    contentTypes: number;
    members: number;
    trashed: number;
  };
  storage: { storedBytes: number; storedFiles: number; versionBytes: number };
  myCheckouts: RecordItem[];
  recentRecords: RecordItem[];
  recentActivity: AuditEntry[];
  activityScope: 'tenant' | 'own';
}

export interface TagCount {
  tag: string;
  count: number;
}

export type RelationKind = 'relatedTo' | 'references' | 'supersedes' | 'partOf';

export type RelationDirection = 'outgoing' | 'incoming';

export interface RelationView {
  id: string;
  kind: RelationKind;
  direction: RelationDirection;
  label: string;
  other: {
    id: string;
    name: string;
    contentTypeName: string | null;
    folderId: string;
    folderPath: FolderCrumb[];
  };
  createdBy: PersonRef;
  createdAt: string;
}

export interface RelationList {
  items: RelationView[];
  total: number;
}

export type AuditActivityPage = Page<AuditEntry>;

export interface MentionRef {
  type: 'user';
  id: string;
  displayName: string;
  active: boolean;
}

export interface MentionCandidate {
  id: string;
  displayName: string;
  collaborator: boolean;
}

export interface RecordCommentItem {
  id: string;
  body: string;
  mentions?: MentionRef[];
  author: PersonRef;
  createdAt: string;
}

export interface ActivityReport {
  from: string;
  to: string;
  total: number;
  denied: number;
  perDay: { day: string; count: number }[];
  byAction: { action: string; count: number }[];
  topUsers: { id: string; displayName: string; count: number }[];
}

export const SIGN_IN_ACTIONS = ['SIGN_IN', 'SIGN_OUT'] as const;

export const SECURITY_ACTIONS = [
  'SIGN_IN_FAILED',
  'TOKEN_REUSE_DETECTED',
  'ACCESS_DENIED',
  'ACCESS_GRANTED',
  'ACCESS_REVOKED',
  'PASSWORD_CHANGED',
  'MEMBER_ROLE_CHANGED',
  'MEMBER_REMOVED',
  'MEMBER_SUSPENDED',
  'MEMBER_REACTIVATED',
  'SESSION_REVOKED',
] as const;

export type SecurityAction = (typeof SECURITY_ACTIONS)[number];

export interface AdminOverview {
  generatedAt: string;
  members: { active: number; suspended: number; removed: number; activeAdmins: number };
  invitations: { pending: number };
  records: { live: number; trashed: number; createdLast7Days: number; createdLast30Days: number };
  folders: { live: number; trashed: number };
  contentTypes: { active: number; archived: number };
  storage: { bytes: number; files: number };
  security: {
    last7Days: { signInFailed: number; accessDenied: number; tokenReuse: number };
    recent: AuditEntry[];
  };
}
