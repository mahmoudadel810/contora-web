import { actionLabel, fileSize, pluralize, PluralPipe, relativeTime } from './pipes';

describe('relativeTime', () => {
  const now = new Date('2026-09-27T12:00:00.000Z');

  it('formats past instants', () => {
    expect(relativeTime('2026-09-27T11:59:30.000Z', now)).toBe('just now');
    expect(relativeTime('2026-09-27T11:45:00.000Z', now)).toBe('15 min ago');
    expect(relativeTime('2026-09-27T09:00:00.000Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-09-20T12:00:00.000Z', now)).toBe('7 d ago');
    expect(relativeTime(null, now)).toBe('');
  });
});

describe('fileSize', () => {
  const KB = 1024;
  const MB = KB * 1024;
  const GB = MB * 1024;
  const TB = GB * 1024;

  it('uses binary units', () => {
    expect(fileSize(0)).toBe('0 B');
    expect(fileSize(512)).toBe('512 B');
    expect(fileSize(1023)).toBe('1023 B');
    expect(fileSize(2048)).toBe('2.0 KB');
    expect(fileSize(5 * MB)).toBe('5.0 MB');
    expect(fileSize(null)).toBe('');
    expect(fileSize(undefined)).toBe('');
  });

  it('goes up to gigabytes and terabytes', () => {
    expect(fileSize(1.5 * GB)).toBe('1.5 GB');
    expect(fileSize(3 * TB)).toBe('3.0 TB');
    expect(fileSize(1024 * TB)).toBe('1024.0 TB');
  });

  it('never prints 1024.0 of a unit below TB', () => {
    expect(fileSize(MB - 1)).toBe('1.0 MB');
    expect(fileSize(GB - 1)).toBe('1.0 GB');
    expect(fileSize(1000 * KB)).toBe('1000.0 KB');
  });
});

describe('pluralize', () => {
  it('uses the singular for exactly one', () => {
    expect(pluralize(1, 'record')).toBe('1 record');
    expect(pluralize(0, 'record')).toBe('0 records');
    expect(pluralize(2, 'record')).toBe('2 records');
  });

  it('takes an irregular plural', () => {
    expect(pluralize(1, 'entry', 'entries')).toBe('1 entry');
    expect(pluralize(12, 'entry', 'entries')).toBe('12 entries');
  });

  it('is available as the plural pipe', () => {
    const pipe = new PluralPipe();
    expect(pipe.transform(1, 'file')).toBe('1 file');
    expect(pipe.transform(4, 'file')).toBe('4 files');
    expect(pipe.transform(null, 'file')).toBe('0 files');
    expect(pipe.transform(3, 'subfolder')).toBe('3 subfolders');
  });
});

describe('actionLabel', () => {
  it('turns an action code into a sentence', () => {
    expect(actionLabel('VERSION_CREATED')).toBe('Version created');
    expect(actionLabel(undefined)).toBe('');
  });
});
