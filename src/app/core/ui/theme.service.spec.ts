import { TestBed } from '@angular/core/testing';
import { THEME_STORAGE_KEY, ThemeService } from './theme.service';

describe('ThemeService', () => {
  const html = document.documentElement;
  const service = () => TestBed.inject(ThemeService);

  beforeEach(() => {
    localStorage.clear();
    html.removeAttribute('data-theme');
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    html.removeAttribute('data-theme');
  });

  it('follows the system when nothing is stored', () => {
    service().init();
    expect(service().choice()).toBe('system');
    expect(html.hasAttribute('data-theme')).toBe(false);
  });

  it('applies and remembers a chosen theme', () => {
    service().set('dark');
    expect(service().choice()).toBe('dark');
    expect(html.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('starts with the remembered theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    service().init();
    expect(service().choice()).toBe('light');
    expect(html.getAttribute('data-theme')).toBe('light');
  });

  it('goes back to the system theme and forgets the choice', () => {
    service().set('dark');
    service().set('system');
    expect(html.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    service().init();
    expect(service().choice()).toBe('system');
    expect(html.hasAttribute('data-theme')).toBe(false);
  });

  it('still works when the browser refuses storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    service().init();
    expect(service().choice()).toBe('system');
    service().set('dark');
    expect(service().choice()).toBe('dark');
    expect(html.getAttribute('data-theme')).toBe('dark');
  });
});
