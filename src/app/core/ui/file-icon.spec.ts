import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FileIcon } from './file-icon';
import { FolderIcon } from './folder-icon';
import { Skeleton } from './skeleton';

const render = <T>(type: Type<T>, inputs: Record<string, unknown>) => {
  const fixture = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
};

describe('FileIcon', () => {
  it('is an image named after the file type, in its tile colours', () => {
    const host = render(FileIcon, { mime: 'application/pdf', fileName: 'scan.pdf' });
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('PDF document');
    expect(host.classList).toContain('ct-tile');
    expect(host.classList).toContain('ct-tile-32');
    expect(host.classList).toContain('ct-file-pdf');
    expect(host.querySelector('mat-icon')?.textContent?.trim()).toBe('picture_as_pdf');
    expect(host.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows a record without a file as a form, and hides a decorative tile', () => {
    const form = render(FileIcon, {});
    expect(form.getAttribute('aria-label')).toBe('Form');
    const decorative = render(FileIcon, { mime: 'text/plain', decorative: true });
    expect(decorative.getAttribute('aria-hidden')).toBe('true');
    expect(decorative.getAttribute('role')).toBeNull();
    expect(decorative.getAttribute('aria-label')).toBeNull();
  });

  it('adds the extension badge from 48 px, or when asked', () => {
    expect(
      render(FileIcon, { fileName: 'deck.pptx', size: 32 }).querySelector('.ct-tile-ext'),
    ).toBeNull();
    const big = render(FileIcon, { fileName: 'deck.pptx', size: 48 });
    expect(big.querySelector('.ct-tile-ext')?.textContent?.trim()).toBe('PPTX');
    expect(big.querySelector('.ct-tile-ext')?.getAttribute('aria-hidden')).toBe('true');
    expect(
      render(FileIcon, { fileName: 'deck.pptx', size: 96, showExtension: false }).querySelector(
        '.ct-tile-ext',
      ),
    ).toBeNull();
    expect(
      render(FileIcon, { fileName: 'a.csv', size: 20, showExtension: true }).querySelector(
        '.ct-tile-ext',
      )?.textContent,
    ).toBe('CSV');
  });
});

describe('FolderIcon', () => {
  it('draws folder, folder_open and domain (the root), as decoration by default', () => {
    const closed = render(FolderIcon, {});
    expect(closed.querySelector('mat-icon')?.textContent?.trim()).toBe('folder');
    expect(closed.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(render(FolderIcon, { open: true }).getAttribute('data-glyph')).toBe('folder_open');
    expect(render(FolderIcon, { root: true, open: true }).getAttribute('data-glyph')).toBe(
      'domain',
    );
  });

  it('is an image with a name when it stands alone', () => {
    const icon = render(FolderIcon, { root: true, decorative: false }).querySelector('mat-icon');
    expect(icon?.getAttribute('role')).toBe('img');
    expect(icon?.getAttribute('aria-label')).toBe('Repository');
    expect(icon?.getAttribute('aria-hidden')).toBeNull();
  });

  it('sits on a tile when asked and reads out a known count', () => {
    const host = render(FolderIcon, { tile: true, count: 12 });
    expect(host.classList).toContain('ct-tile');
    expect(host.querySelector('.ct-folder-count')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '12 items',
    );
    expect(
      render(FolderIcon, { count: 1 }).querySelector('.ct-folder-count')?.textContent,
    ).toContain('item');
    expect(render(FolderIcon, {}).querySelector('.ct-folder-count')).toBeNull();
  });
});

describe('Skeleton', () => {
  it('is one named loading status with layered placeholder rows', () => {
    const host = render(Skeleton, { count: 4, what: 'records' });
    expect(host.getAttribute('role')).toBe('status');
    expect(host.getAttribute('aria-label')).toBe('Loading records');
    expect(host.getAttribute('aria-busy')).toBe('true');
    const rows = host.querySelectorAll('.ct-skeleton-row');
    expect(rows.length).toBe(4);
    expect(rows[0].getAttribute('aria-hidden')).toBe('true');
    expect(rows[0].querySelectorAll('.ct-skeleton-bar').length).toBe(2);
  });

  it('draws cards, and a record header only once', () => {
    expect(
      render(Skeleton, { shape: 'card', count: 2 }).querySelectorAll('.ct-skeleton-card').length,
    ).toBe(2);
    expect(
      render(Skeleton, { shape: 'recordHeader', count: 5 }).querySelectorAll('.ct-skeleton-header')
        .length,
    ).toBe(1);
  });
});
