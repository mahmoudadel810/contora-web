import type { FieldType, InvitationStatus, Role, UserStatus } from './models';

export const ROLE_LABELS = {
  admin: 'Admin',
  member: 'Member',
} as const satisfies Record<Role, string>;

export const MEMBER_STATUS_LABELS = {
  active: 'Active',
  suspended: 'Suspended',
  removed: 'Removed',
} as const satisfies Record<UserStatus, string>;

export const INVITATION_STATUS_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  expired: 'Expired',
  revoked: 'Revoked',
} as const satisfies Record<InvitationStatus, string>;

export const FIELD_TYPE_LABELS = {
  text: 'Text',
  textarea: 'Long text',
  number: 'Number',
  boolean: 'Yes or no',
  date: 'Date',
  email: 'Email',
  select: 'Single choice',
  multiselect: 'Multiple choice',
  url: 'Link (URL)',
  user: 'Person',
  phone: 'Phone',
  datetime: 'Date and time',
  time: 'Time',
  currency: 'Currency',
  percentage: 'Percentage',
  radio: 'Radio buttons',
  checkboxes: 'Checkboxes',
} as const satisfies Record<FieldType, string>;

export type StatusKind =
  'checkedOut' | 'checkedOutByMe' | 'current' | 'archived' | 'suspended' | 'pending' | 'held';

export const STATUS_LABELS = {
  checkedOut: 'Checked out',
  checkedOutByMe: 'Checked out by you',
  current: 'Current',
  archived: 'Archived',
  suspended: MEMBER_STATUS_LABELS.suspended,
  pending: INVITATION_STATUS_LABELS.pending,
  held: 'Held',
} as const satisfies Record<StatusKind, string>;

export function labelOf<K extends string>(
  labels: Readonly<Record<K, string>>,
  value: string,
): string {
  return Object.hasOwn(labels, value) ? labels[value as K] : value;
}
