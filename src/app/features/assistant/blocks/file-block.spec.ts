import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import type { FileBlock } from '../../../core/api/assistant.types';
import { AssistantFileBlock } from './file-block';

const R = '0123456789abcdef01234567';

const file = (over: Partial<FileBlock> = {}): FileBlock => ({
  kind: 'file',
  id: 'f1',
  recordId: R,
  fileName: 'scan.pdf',
  mimeType: 'application/pdf',
  size: 2048,
  previewable: true,
  link: `/records/${R}`,
  ...over,
});

describe('AssistantFileBlock', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AssistantFileBlock],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  function render(block: FileBlock): HTMLElement {
    const fixture = TestBed.createComponent(AssistantFileBlock);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const toggle = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('preview'));

  it('offers a preview for a previewable file of a well-formed record', () => {
    expect(toggle(render(file()))).toBeDefined();
  });

  it('offers no preview when the file is not previewable', () => {
    expect(toggle(render(file({ previewable: false })))).toBeUndefined();
  });

  it('never mounts a preview for a record id that is not an object id', () => {
    for (const recordId of ['../admin', `${R}/versions/1`, 'abc', '', R.toUpperCase()]) {
      expect(toggle(render(file({ recordId })))).toBeUndefined();
    }
  });
});
