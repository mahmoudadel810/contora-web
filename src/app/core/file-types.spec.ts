import { extensionBadge, fileExtension, fileKind, fileTypeOf } from './file-types';

describe('fileKind', () => {
  it('maps each known MIME type to its tile', () => {
    const rows: [string, string][] = [
      ['application/pdf', 'pdf'],
      ['application/msword', 'word'],
      ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'word'],
      ['application/vnd.oasis.opendocument.text', 'word'],
      ['application/rtf', 'word'],
      ['application/vnd.ms-excel', 'sheet'],
      ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'sheet'],
      ['application/vnd.oasis.opendocument.spreadsheet', 'sheet'],
      ['text/csv', 'sheet'],
      ['application/vnd.ms-powerpoint', 'slides'],
      ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'slides'],
      ['application/vnd.oasis.opendocument.presentation', 'slides'],
      ['image/png', 'image'],
      ['image/svg+xml', 'image'],
      ['video/mp4', 'video'],
      ['audio/mpeg', 'audio'],
      ['application/zip', 'archive'],
      ['application/x-7z-compressed', 'archive'],
      ['application/x-tar', 'archive'],
      ['application/gzip', 'archive'],
      ['application/vnd.rar', 'archive'],
      ['message/rfc822', 'email'],
      ['application/vnd.ms-outlook', 'email'],
      ['text/plain', 'text'],
      ['application/json', 'text'],
      ['application/xml', 'text'],
      ['text/html', 'text'],
      ['text/markdown', 'text'],
    ];
    for (const [mime, kind] of rows) expect([mime, fileKind(mime, 'file')]).toEqual([mime, kind]);
  });

  it('ignores MIME parameters and case', () => {
    expect(fileKind('Application/PDF; charset=binary', 'x')).toBe('pdf');
    expect(fileKind('text/csv;charset=utf-8', 'x')).toBe('sheet');
  });

  it('falls back to the extension when the MIME type is generic or missing', () => {
    const rows: [string, string][] = [
      ['report.pdf', 'pdf'],
      ['letter.docx', 'word'],
      ['letter.doc', 'word'],
      ['notes.odt', 'word'],
      ['memo.rtf', 'word'],
      ['budget.xlsx', 'sheet'],
      ['budget.xls', 'sheet'],
      ['budget.ods', 'sheet'],
      ['export.csv', 'sheet'],
      ['deck.pptx', 'slides'],
      ['deck.ppt', 'slides'],
      ['deck.odp', 'slides'],
      ['photo.JPG', 'image'],
      ['clip.mov', 'video'],
      ['voice.m4a', 'audio'],
      ['bundle.zip', 'archive'],
      ['bundle.7z', 'archive'],
      ['bundle.tar', 'archive'],
      ['bundle.gz', 'archive'],
      ['bundle.rar', 'archive'],
      ['readme.txt', 'text'],
      ['readme.md', 'text'],
      ['data.json', 'text'],
      ['feed.xml', 'text'],
      ['page.html', 'text'],
      ['app.js', 'text'],
      ['app.ts', 'text'],
      ['mail.eml', 'email'],
      ['mail.msg', 'email'],
    ];
    for (const [name, kind] of rows) {
      expect([name, fileKind('application/octet-stream', name)]).toEqual([name, kind]);
      expect([name, fileKind(null, name)]).toEqual([name, kind]);
    }
    expect(fileKind('text/plain', 'export.csv')).toBe('sheet');
  });

  it('shows an unknown file as text and a record without a file as a form', () => {
    expect(fileKind('application/x-unknown', 'blob.bin')).toBe('text');
    expect(fileKind('application/octet-stream', 'no-extension')).toBe('text');
    expect(fileKind(null, null)).toBe('form');
    expect(fileKind(undefined)).toBe('form');
    expect(fileKind('', '')).toBe('form');
  });
});

describe('fileTypeOf', () => {
  it('gives the accessible name and glyph of the tile', () => {
    expect(fileTypeOf('text/plain', 'acme-001.txt')).toEqual({
      kind: 'text',
      glyph: 'article',
      label: 'Text document',
    });
    expect(fileTypeOf('application/pdf', 'a.pdf').label).toBe('PDF document');
    expect(fileTypeOf(null, null)).toEqual({ kind: 'form', glyph: 'dynamic_form', label: 'Form' });
  });
});

describe('fileExtension and extensionBadge', () => {
  it('reads the extension in lower case, and none for dotfiles or a trailing dot', () => {
    expect(fileExtension('Scan.PDF')).toBe('pdf');
    expect(fileExtension('archive.tar.gz')).toBe('gz');
    expect(fileExtension('.env')).toBe('');
    expect(fileExtension('name.')).toBe('');
    expect(fileExtension(null)).toBe('');
  });

  it('badges the file extension, else the kind default, and a form as "Form"', () => {
    expect(extensionBadge('word', 'letter.docx')).toBe('DOCX');
    expect(extensionBadge('text', 'no-extension')).toBe('TXT');
    expect(extensionBadge('image', 'photo.verylongext')).toBe('IMG');
    expect(extensionBadge('form')).toBe('Form');
  });
});
