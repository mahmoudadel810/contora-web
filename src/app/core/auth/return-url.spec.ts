import { returnUrlOf } from './return-url';

describe('returnUrlOf', () => {
  it('keeps the path and the query', () => {
    expect(returnUrlOf('/records/1?tab=versions')).toBe('/records/1?tab=versions');
  });

  it('drops the #fragment, so a share token never reaches the query string', () => {
    expect(returnUrlOf('/s#secret-token')).toBe('/s');
    expect(returnUrlOf('/s?x=1#secret-token')).toBe('/s?x=1');
  });

  it('gives none for the start page or no url', () => {
    expect(returnUrlOf('/')).toBeUndefined();
    expect(returnUrlOf('/#top')).toBeUndefined();
    expect(returnUrlOf('')).toBeUndefined();
    expect(returnUrlOf(null)).toBeUndefined();
  });
});
