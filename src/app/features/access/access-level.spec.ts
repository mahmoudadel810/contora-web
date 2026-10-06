import { canChangeItself, canEdit, canMoveRecord } from './access-level';

describe('canEdit', () => {
  it('allows changes with Edit access', () => {
    expect(canEdit({ access: 'edit' })).toBe(true);
  });

  it('refuses changes with View access only', () => {
    expect(canEdit({ access: 'view' })).toBe(false);
  });

  it('allows changes when the view carries no access level (the server still decides)', () => {
    expect(canEdit({})).toBe(true);
    expect(canEdit({ access: undefined })).toBe(true);
  });

  it('refuses changes when there is no view yet', () => {
    expect(canEdit(null)).toBe(false);
    expect(canEdit(undefined)).toBe(false);
  });
});

describe('canChangeItself', () => {
  it('allows renaming, moving and trashing a folder with Edit inherited from its parent', () => {
    expect(canChangeItself({ accessItself: 'edit' })).toBe(true);
  });

  it('refuses it with View from the parent, and for an entry point or the root (null)', () => {
    expect(canChangeItself({ accessItself: 'view' })).toBe(false);
    expect(canChangeItself({ accessItself: null })).toBe(false);
  });

  it('allows it when the server sends no level (older servers)', () => {
    expect(canChangeItself({})).toBe(true);
  });

  it('refuses it when there is no folder yet', () => {
    expect(canChangeItself(null)).toBe(false);
  });

  it('does not follow the level on the contents', () => {
    expect(canChangeItself({ access: 'edit', accessItself: null })).toBe(false);
  });
});

describe('canMoveRecord', () => {
  it('allows moving a record with Edit on its current folder', () => {
    expect(canMoveRecord({ folderAccess: 'edit' })).toBe(true);
  });

  it('refuses it with View or no access on the folder', () => {
    expect(canMoveRecord({ folderAccess: 'view' })).toBe(false);
    expect(canMoveRecord({ folderAccess: null })).toBe(false);
  });

  it('refuses it with only a record grant, whatever its level', () => {
    expect(canMoveRecord({ access: 'edit', folderAccess: 'view' })).toBe(false);
  });

  it('allows it when the server sends no level (older servers)', () => {
    expect(canMoveRecord({})).toBe(true);
  });

  it('refuses it when there is no record yet', () => {
    expect(canMoveRecord(undefined)).toBe(false);
  });
});
