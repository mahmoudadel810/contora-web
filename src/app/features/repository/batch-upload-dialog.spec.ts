import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { RecordsApi } from '../../core/api/records.api';
import { BatchUploadDialog, recordNameOf } from './batch-upload-dialog';

describe('recordNameOf', () => {
  it('drops the extension and keeps the rest of the file name', () => {
    expect(recordNameOf('scan-001.pdf')).toBe('scan-001');
    expect(recordNameOf('Invoice 42.final.PDF')).toBe('Invoice 42.final');
    expect(recordNameOf('README')).toBe('README');
    expect(recordNameOf('.env')).toBe('.env');
  });
});

describe('BatchUploadDialog', () => {
  let fixture: ComponentFixture<BatchUploadDialog>;
  const host = () => fixture.nativeElement as HTMLElement;
  const file = (name: string, content = name) =>
    new File([content], name, { type: 'text/plain', lastModified: 1 });

  const dragEvent = (type: 'dragover' | 'drop', files: File[] = []) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files, dropEffect: 'none' } });
    return event;
  };
  const dropZone = () => host().querySelector('.drop') as HTMLElement;
  const fileNames = () =>
    [...host().querySelectorAll('ul[aria-label="Files"] .name')].map((el) => el.textContent);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BatchUploadDialog],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: { folderId: 'f1', folderPath: 'Repository / Finance' },
        },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: ContentTypesApi, useValue: { list: async () => [] } },
        { provide: RecordsApi, useValue: { create: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(BatchUploadDialog);
    await settle();
  });

  it('names the folder once, from the breadcrumb path, and puts the drop zone first', () => {
    expect(host().querySelector('h2')?.textContent?.trim()).toBe(
      'Upload files to Repository / Finance',
    );
    const content = host().querySelector('mat-dialog-content');
    expect(content?.firstElementChild?.classList.contains('drop')).toBe(true);
    expect(dropZone().textContent).toContain('Choose files');
  });

  it('accepts dropped files, keeps the drop from opening them, and skips duplicates', async () => {
    const over = dragEvent('dragover');
    dropZone().dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    await settle();
    expect(dropZone().classList.contains('over')).toBe(true);

    const first = dragEvent('drop', [file('a.txt'), file('b.txt')]);
    dropZone().dispatchEvent(first);
    expect(first.defaultPrevented).toBe(true);
    await settle();
    expect(dropZone().classList.contains('over')).toBe(false);
    expect(fileNames()).toEqual(['a.txt', 'b.txt']);

    dropZone().dispatchEvent(dragEvent('drop', [file('b.txt'), file('c.txt')]));
    await settle();
    expect(fileNames()).toEqual(['a.txt', 'b.txt', 'c.txt']);
  });

  it('keeps only the first 50 files and says so', async () => {
    const many = Array.from({ length: 52 }, (_, i) => file(`f${i}.txt`));
    dropZone().dispatchEvent(dragEvent('drop', many));
    await settle();
    expect(fileNames()).toHaveLength(50);
    expect(host().textContent).toContain('Only the first 50 files were kept.');
  });
});
