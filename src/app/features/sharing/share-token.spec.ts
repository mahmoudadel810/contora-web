import { tokenFromHash } from './share-token';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';

describe('tokenFromHash', () => {
  it('reads a 43-character token from the fragment', () => {
    expect(TOKEN).toHaveLength(43);
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
  });

  it('accepts the fragment without its leading #', () => {
    expect(tokenFromHash(TOKEN)).toBe(TOKEN);
  });

  it('rejects a token one character short or long', () => {
    expect(tokenFromHash(`#${TOKEN.slice(0, 42)}`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN}x`)).toBeNull();
  });

  it('rejects characters outside the base64url alphabet', () => {
    expect(tokenFromHash(`#${TOKEN.slice(0, 42)}+`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN.slice(0, 42)}/`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN.slice(0, 42)}=`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN.slice(0, 42)} `)).toBeNull();
  });

  it('rejects an empty fragment', () => {
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash('#')).toBeNull();
  });

  it('rejects a token with anything around it', () => {
    expect(tokenFromHash(`##${TOKEN}`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN}&x=1`)).toBeNull();
  });
});
