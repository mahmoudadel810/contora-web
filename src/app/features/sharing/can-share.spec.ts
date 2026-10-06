import { canShare } from './can-share';

describe('canShare', () => {
  it('lets an admin share whatever their access', () => {
    expect(canShare('admin', 'edit')).toBe(true);
    expect(canShare('admin', 'view')).toBe(true);
    expect(canShare('admin', null)).toBe(true);
    expect(canShare('admin', undefined)).toBe(true);
  });

  it('lets a member share only with Edit access', () => {
    expect(canShare('member', 'edit')).toBe(true);
    expect(canShare('member', 'view')).toBe(false);
    expect(canShare('member', null)).toBe(false);
    expect(canShare('member', undefined)).toBe(false);
  });

  it('without a known role, goes by the access level alone', () => {
    expect(canShare(null, 'edit')).toBe(true);
    expect(canShare(undefined, 'view')).toBe(false);
  });
});
