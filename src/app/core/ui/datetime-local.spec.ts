import { localInputToUtc, rememberStoredUtc, utcForSave, utcToLocalInput } from './datetime-local';

describe('datetime-local conversion', () => {
  it('shows a UTC instant as a local datetime-local value of the same instant', () => {
    const local = utcToLocalInput('2026-03-05T10:30:00Z');
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(new Date(local).getTime()).toBe(Date.UTC(2026, 2, 5, 10, 30));
  });

  it('keeps seconds when the instant has them', () => {
    const local = utcToLocalInput('2026-03-05T10:30:45.000Z');
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:45$/);
    expect(new Date(local).getTime()).toBe(Date.UTC(2026, 2, 5, 10, 30, 45));
  });

  it('turns a local value into a UTC ISO string ending in Z', () => {
    const iso = localInputToUtc('2026-03-05T10:30');
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(new Date(iso!).getTime()).toBe(new Date('2026-03-05T10:30').getTime());
  });

  it('round-trips an instant', () => {
    expect(localInputToUtc(utcToLocalInput('2026-12-31T23:59:00Z'))).toBe('2026-12-31T23:59:00Z');
  });

  it('gives empty or null for values it cannot read', () => {
    expect(utcToLocalInput('not a date')).toBe('');
    expect(utcToLocalInput('')).toBe('');
    expect(localInputToUtc('')).toBeNull();
    expect(localInputToUtc('nonsense')).toBeNull();
  });
});

describe('stored date-time pass-through', () => {
  it('gives back the stored string while the local value is unchanged, else converts', () => {
    const control = {};
    const stored = '2026-03-05T10:30:00.123Z';
    rememberStoredUtc(control, stored);
    expect(utcForSave(control, utcToLocalInput(stored))).toBe(stored);
    expect(utcForSave(control, '2026-04-01T08:00')).toBe(localInputToUtc('2026-04-01T08:00'));
    expect(utcForSave(control, '')).toBeNull();
    expect(utcForSave({}, '2026-04-01T08:00')).toBe(localInputToUtc('2026-04-01T08:00'));
  });

  it('keeps an untouched instant in the repeated hour when clocks fall back', () => {
    const c = {};
    rememberStoredUtc(c, '2026-10-25T01:30:00.000Z');
    expect(utcForSave(c, utcToLocalInput('2026-10-25T01:30:00.000Z'))).toBe(
      '2026-10-25T01:30:00.000Z',
    );
  });
});
