import { safeReturnUrl } from './sign-in-page';

describe('safeReturnUrl', () => {
  it('keeps a path of this app, with its query', () => {
    expect(safeReturnUrl('/search?q=x')).toBe('/search?q=x');
    expect(safeReturnUrl('/records/1')).toBe('/records/1');
  });

  it('sends anything that could leave the app to the dashboard', () => {
    for (const value of [
      '//evil.example',
      '/\\evil.example',
      '/%2Fevil.example',
      '/%5Cevil.example',
      'https://evil.example',
      'evil.example',
      '/%E0%A4%A',
    ]) {
      expect(safeReturnUrl(value)).toBe('/dashboard');
    }
  });

  it('goes to the dashboard without a return url', () => {
    expect(safeReturnUrl(null)).toBe('/dashboard');
    expect(safeReturnUrl('')).toBe('/dashboard');
  });
});
