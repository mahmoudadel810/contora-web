import type { AuditEntry } from '../../core/models';
import { activityLink } from './activity-link';

const entry = (action: string, resource: AuditEntry['resource']): AuditEntry => ({
  id: 'a1',
  action,
  actor: null,
  resource,
  context: {},
  createdAt: '2026-09-28T10:00:00.000Z',
});

describe('activityLink', () => {
  it('links record entries to the record and folder entries to the folder', () => {
    expect(activityLink(entry('RECORD_CREATED', { type: 'record', id: 'r1' }))).toEqual([
      '/records',
      'r1',
    ]);
    expect(activityLink(entry('FOLDER_RENAMED', { type: 'folder', id: 'f1' }))).toEqual([
      '/repository',
      'f1',
    ]);
  });

  it('does not link purged records and folders, which no longer exist', () => {
    expect(activityLink(entry('RECORD_PURGED', { type: 'record', id: 'r1' }))).toBeNull();
    expect(activityLink(entry('FOLDER_PURGED', { type: 'folder', id: 'f1' }))).toBeNull();
  });

  it('does not link other resources or entries without an id', () => {
    expect(activityLink(entry('MEMBER_INVITED', { type: 'invitation', id: 'i1' }))).toBeNull();
    expect(activityLink(entry('USER_SIGNED_IN', { type: 'user', id: 'u1' }))).toBeNull();
    expect(activityLink(entry('RECORD_CREATED', { type: 'record' }))).toBeNull();
    expect(activityLink(entry('TRASH_EMPTIED', null))).toBeNull();
  });
});
