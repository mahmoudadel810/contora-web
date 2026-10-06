import { actorName } from './actor-name';

describe('actorName', () => {
  it('names the user who acted', () => {
    expect(actorName({ action: 'SHARE_LINK_CREATED', actor: { displayName: 'Alice' } })).toBe(
      'Alice',
    );
  });

  it('calls share-link access without a user an external viewer', () => {
    expect(actorName({ action: 'SHARE_LINK_ACCESSED', actor: null })).toBe('External viewer');
    expect(actorName({ action: 'SHARE_LINK_PASSWORD_FAILED', actor: null })).toBe(
      'External viewer',
    );
  });

  it('keeps "System" for every other action without a user', () => {
    expect(actorName({ action: 'SIGN_IN_FAILED', actor: null })).toBe('System');
    expect(actorName({ action: 'SHARE_LINK_REVOKED' })).toBe('System');
  });
});
