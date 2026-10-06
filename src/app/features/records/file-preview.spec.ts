import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { RecordsApi } from '../../core/api/records.api';
import type { FileRef } from '../../core/models';
import { FilePreview, previewBlob, previewKind } from './file-preview';

const file = (mimeType: string): FileRef => ({ sha256: 'x', size: 1, mimeType, fileName: 'f' });

describe('previewKind', () => {
  it('previews images, PDFs and text, and nothing else', () => {
    expect(previewKind(file('image/png'))).toBe('image');
    expect(previewKind(file('image/webp'))).toBe('image');
    expect(previewKind(file('application/pdf'))).toBe('pdf');
    expect(previewKind(file('text/plain'))).toBe('text');
    expect(previewKind(file('text/csv'))).toBe('text');
    expect(previewKind(file('application/json'))).toBe('text');
    expect(previewKind(file('image/svg+xml'))).toBe('none');
    expect(previewKind(file('text/html'))).toBe('text');
    expect(previewKind(file('application/zip'))).toBe('none');
    expect(previewKind(null)).toBe('none');
  });
});

describe('previewBlob', () => {
  it('re-types a PDF frame blob as application/pdf, whatever the server sent', async () => {
    const html = new Blob(['<script>alert(1)</script>'], { type: 'text/html' });
    const typed = previewBlob(html, 'pdf');
    expect(typed.type).toBe('application/pdf');
    expect(await typed.text()).toBe('<script>alert(1)</script>');
  });

  it('keeps blobs that already have the right type, and images as they are', () => {
    const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    const png = new Blob(['png'], { type: 'image/png' });
    expect(previewBlob(pdf, 'pdf')).toBe(pdf);
    expect(previewBlob(png, 'image')).toBe(png);
  });
});

describe('FilePreview', () => {
  let fixture: ComponentFixture<FilePreview>;
  const download = vi.fn<RecordsApi['download']>();
  const urls = new Map<Blob, string>();
  const createObjectURL = vi.fn((blob: Blob) => urls.get(blob) ?? 'blob:unknown');
  const revokeObjectURL = vi.fn<(url: string) => void>();
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const blobFor = (name: string, type = 'image/png') => {
    const blob = new Blob([name], { type });
    urls.set(blob, `blob:${name}`);
    return blob;
  };
  const show = async (recordId: string, mimeType = 'image/png') => {
    fixture.componentRef.setInput('recordId', recordId);
    fixture.componentRef.setInput('file', { ...file(mimeType), fileName: `${recordId}.png` });
    await settle();
  };

  beforeEach(() => {
    vi.resetAllMocks();
    urls.clear();
    createObjectURL.mockImplementation((blob: Blob) => urls.get(blob) ?? 'blob:unknown');
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    TestBed.configureTestingModule({
      imports: [FilePreview],
      providers: [{ provide: RecordsApi, useValue: { download } }],
    });
    fixture = TestBed.createComponent(FilePreview);
    fixture.componentRef.setInput('version', 'current');
  });

  afterEach(() => {
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
  });

  it('shows the newer preview when the previous download answers late', async () => {
    const forA = deferred<Blob>();
    const forB = deferred<Blob>();
    download.mockReturnValueOnce(forA.promise).mockReturnValueOnce(forB.promise);
    await show('a');
    await show('b');
    forB.resolve(blobFor('b'));
    await settle();
    expect(host().querySelector('img')?.getAttribute('src')).toBe('blob:b');
    forA.resolve(blobFor('a'));
    await settle();
    expect(host().querySelector('img')?.getAttribute('src')).toBe('blob:b');
    expect(revokeObjectURL).not.toHaveBeenCalledWith('blob:b');
    const made = createObjectURL.mock.results.map((r) => r.value as string);
    for (const url of made.filter((u) => u !== 'blob:b')) {
      expect(revokeObjectURL).toHaveBeenCalledWith(url);
    }
  });

  it('keeps waiting for the newer download when the previous one answers first', async () => {
    const forA = deferred<Blob>();
    const forB = deferred<Blob>();
    download.mockReturnValueOnce(forA.promise).mockReturnValueOnce(forB.promise);
    await show('a', 'text/plain');
    await show('b', 'text/plain');
    forA.resolve(blobFor('Text of A', 'text/plain'));
    await settle();
    expect(host().querySelector('mat-spinner')).not.toBeNull();
    expect(host().textContent).not.toContain('Text of A');
    forB.resolve(blobFor('Text of B', 'text/plain'));
    await settle();
    expect(host().querySelector('pre')?.textContent).toBe('Text of B');
  });

  it('shows no late failure of the previous download', async () => {
    const forA = deferred<Blob>();
    download.mockReturnValueOnce(forA.promise).mockResolvedValueOnce(blobFor('b'));
    await show('a');
    await show('b');
    forA.reject(new Error('Cannot reach the server'));
    await settle();
    expect(host().textContent).not.toContain('Cannot reach the server');
    expect(host().querySelector('img')?.getAttribute('src')).toBe('blob:b');
  });

  it('revokes the object URL it replaces and the one it shows when destroyed', async () => {
    download.mockResolvedValueOnce(blobFor('a')).mockResolvedValueOnce(blobFor('b'));
    await show('a');
    expect(host().querySelector('img')?.getAttribute('src')).toBe('blob:a');
    await show('b');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:a');
    expect(host().querySelector('img')?.getAttribute('src')).toBe('blob:b');
    fixture.destroy();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:b');
  });

  it('keeps no object URL for a download that answers after the preview is gone', async () => {
    const forA = deferred<Blob>();
    download.mockReturnValueOnce(forA.promise);
    await show('a');
    fixture.destroy();
    forA.resolve(blobFor('a'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const made = createObjectURL.mock.results.map((r) => r.value as string);
    for (const url of made) expect(revokeObjectURL).toHaveBeenCalledWith(url);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
