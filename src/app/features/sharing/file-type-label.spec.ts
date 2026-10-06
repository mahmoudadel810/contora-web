import { fileTypeLabel } from './file-type-label';

describe('fileTypeLabel', () => {
  it('names the common types briefly', () => {
    expect(fileTypeLabel('application/pdf')).toBe('PDF');
    expect(fileTypeLabel('image/png')).toBe('PNG image');
    expect(fileTypeLabel('image/jpeg')).toBe('JPEG image');
    expect(fileTypeLabel('image/svg+xml')).toBe('SVG image');
    expect(fileTypeLabel('text/plain')).toBe('Text');
    expect(fileTypeLabel('text/csv')).toBe('CSV');
    expect(
      fileTypeLabel('application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    ).toBe('Word document');
  });

  it('ignores parameters and case', () => {
    expect(fileTypeLabel('Text/Plain; charset=utf-8')).toBe('Text');
    expect(fileTypeLabel('APPLICATION/PDF')).toBe('PDF');
  });

  it('calls any other text type Text, and other images by their subtype', () => {
    expect(fileTypeLabel('text/x-log')).toBe('Text');
    expect(fileTypeLabel('image/avif')).toBe('AVIF image');
  });

  it('shows an unknown type as it is, and nothing for no type', () => {
    expect(fileTypeLabel('application/x-custom')).toBe('application/x-custom');
    expect(fileTypeLabel('')).toBe('');
    expect(fileTypeLabel(null)).toBe('');
    expect(fileTypeLabel(undefined)).toBe('');
  });

  it('does not treat inherited object keys as types', () => {
    expect(fileTypeLabel('constructor')).toBe('constructor');
    expect(fileTypeLabel('__proto__')).toBe('__proto__');
  });
});
