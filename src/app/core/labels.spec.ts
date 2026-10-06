import {
  FIELD_TYPE_LABELS,
  INVITATION_STATUS_LABELS,
  labelOf,
  MEMBER_STATUS_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from './labels';
import { FIELD_TYPES } from './models';

describe('labels (G-07)', () => {
  it('names roles and statuses in sentence case', () => {
    expect(ROLE_LABELS).toEqual({ admin: 'Admin', member: 'Member' });
    expect(MEMBER_STATUS_LABELS).toEqual({
      active: 'Active',
      suspended: 'Suspended',
      removed: 'Removed',
    });
    expect(INVITATION_STATUS_LABELS).toEqual({
      pending: 'Pending',
      accepted: 'Accepted',
      expired: 'Expired',
      revoked: 'Revoked',
    });
  });

  it('has a sentence-case label for every field type', () => {
    expect(Object.keys(FIELD_TYPE_LABELS).sort()).toEqual([...FIELD_TYPES].sort());
    expect(FIELD_TYPE_LABELS.multiselect).toBe('Multiple choice');
    expect(FIELD_TYPE_LABELS.textarea).toBe('Long text');
    for (const label of Object.values(FIELD_TYPE_LABELS)) {
      expect(label.charAt(0)).toBe(label.charAt(0).toUpperCase());
    }
  });

  it('words the status chip states', () => {
    expect(STATUS_LABELS).toEqual({
      checkedOut: 'Checked out',
      checkedOutByMe: 'Checked out by you',
      current: 'Current',
      archived: 'Archived',
      suspended: 'Suspended',
      pending: 'Pending',
      held: 'Held',
    });
  });

  it('falls back to the raw value for one it does not know, prototype names included', () => {
    expect(labelOf(ROLE_LABELS, 'admin')).toBe('Admin');
    expect(labelOf(ROLE_LABELS, 'owner')).toBe('owner');
    expect(labelOf(ROLE_LABELS, 'toString')).toBe('toString');
  });
});
