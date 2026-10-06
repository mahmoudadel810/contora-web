import { TestBed } from '@angular/core/testing';
import { VersionBadge, versionLayers } from './version-badge';

describe('versionLayers', () => {
  it('draws 1, 2, or 3 layers for three versions and more', () => {
    expect(versionLayers(1)).toBe(1);
    expect(versionLayers(2)).toBe(2);
    expect(versionLayers(3)).toBe(3);
    expect(versionLayers(40)).toBe(3);
    expect(versionLayers(0)).toBe(1);
    expect(versionLayers(Number.NaN)).toBe(1);
  });
});

describe('VersionBadge', () => {
  const render = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(VersionBadge);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('is one image named "Version N" with the short text and layers hidden', () => {
    const host = render({ version: 4 });
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Version 4');
    expect(host.textContent?.trim()).toBe('v4');
    const parts = [...host.children];
    expect(parts.length).toBe(2);
    expect(parts.every((part) => part.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('shows the depth as 1, 2 or 3 layers', () => {
    expect(render({ version: 1 }).classList).toContain('ct-version-1');
    expect(render({ version: 2 }).classList).toContain('ct-version-2');
    expect(render({ version: 3 }).classList).toContain('ct-version-3');
    expect(render({ version: 9 }).getAttribute('data-layers')).toBe('3');
  });

  it('counts the versions when told, not the current number', () => {
    const host = render({ version: 5, count: 2 });
    expect(host.getAttribute('aria-label')).toBe('Version 5');
    expect(host.classList).toContain('ct-version-2');
  });
});
