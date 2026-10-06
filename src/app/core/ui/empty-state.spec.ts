import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyState } from './empty-state';
import {
  Illustration,
  ILLUSTRATION_NAMES,
  ILLUSTRATIONS,
  type IllustrationName,
} from './illustrations';

@Component({
  imports: [EmptyState],
  template: `
    <app-empty-state
      icon="folder_open"
      heading="This folder is empty"
      message="Upload files or create a record."
      [illustration]="illustration"
      [level]="level"
    >
      <button type="button">Upload files</button>
    </app-empty-state>
  `,
})
class Host {
  illustration: IllustrationName | null = null;
  level: 2 | 3 = 2;
}

describe('EmptyState', () => {
  const render = async (patch: Partial<Host> = {}) => {
    const fixture = TestBed.createComponent(Host);
    Object.assign(fixture.componentInstance, patch);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };

  it('keeps the icon, heading, message and projected actions without an illustration', async () => {
    const host = await render();
    expect(host.querySelector('mat-icon.icon')?.textContent?.trim()).toBe('folder_open');
    expect(host.querySelector('svg')).toBeNull();
    const section = host.querySelector('section');
    const heading = host.querySelector('h2');
    expect(heading?.textContent?.trim()).toBe('This folder is empty');
    expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(host.querySelector('p')?.textContent?.trim()).toBe('Upload files or create a record.');
    expect(host.querySelector('.actions button')?.textContent?.trim()).toBe('Upload files');
  });

  it('draws the illustration instead of the icon, hidden from assistive technology', async () => {
    const host = await render({ illustration: 'emptyFolder', level: 3 });
    expect(host.querySelector('mat-icon.icon')).toBeNull();
    expect(host.querySelector('app-empty-state')?.classList).toContain('illustrated');
    const svg = host.querySelector('svg.ct-illus');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.querySelectorAll('rect').length).toBe(2);
    expect(svg?.querySelector('path.l1')?.classList).toContain('dashed');
    expect(host.querySelector('h3')?.textContent?.trim()).toBe('This folder is empty');
    expect(host.querySelector('.actions button')?.textContent?.trim()).toBe('Upload files');
  });
});

describe('Illustration', () => {
  it('has the eight illustrations, each with its own glyph on the shared layer stack', () => {
    expect([...ILLUSTRATION_NAMES].sort()).toEqual(
      [
        'emptyFolder',
        'emptyTrash',
        'noActivity',
        'noContentTypes',
        'noFavorites',
        'noNotifications',
        'noResults',
        'welcome',
      ].sort(),
    );
    const glyphs = new Set(ILLUSTRATION_NAMES.map((name) => ILLUSTRATIONS[name].glyph));
    expect(glyphs.size).toBe(8);
  });

  it('renders each one as inline SVG with the three planes and the action disc', () => {
    for (const name of ILLUSTRATION_NAMES) {
      const fixture = TestBed.createComponent(Illustration);
      fixture.componentRef.setInput('name', name);
      fixture.detectChanges();
      const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
      expect([name, svg?.getAttribute('viewBox')]).toEqual([name, '0 0 160 120']);
      expect(svg?.querySelector('rect.l3')).not.toBeNull();
      expect(svg?.querySelector('rect.l2')).not.toBeNull();
      expect(svg?.querySelector('path.l1')).not.toBeNull();
      expect(svg?.querySelector('circle.acc')?.getAttribute('r')).toBe('16');
      expect(svg?.querySelector('path.glyph')?.getAttribute('d')).toBe(ILLUSTRATIONS[name].glyph);
    }
  });

  it('dashes the front plane only where the emptiness is a place to fill', () => {
    const dashed = ILLUSTRATION_NAMES.filter((name) => ILLUSTRATIONS[name].dashed).sort();
    expect(dashed).toEqual(['emptyFolder', 'noContentTypes', 'noFavorites']);
  });
});
