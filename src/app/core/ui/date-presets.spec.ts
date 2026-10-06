import {
  dayParam,
  describeRange,
  isoLocalDay,
  parseLocalDay,
  presetOf,
  presetRange,
} from './date-presets';

const now = new Date(2026, 8, 30, 10, 0, 0);

describe('date presets', () => {
  it('gives each preset as local yyyy-mm-dd days ending today', () => {
    expect(presetRange('any', now)).toEqual({ from: '', to: '' });
    expect(presetRange('today', now)).toEqual({ from: '2026-09-30', to: '2026-09-30' });
    expect(presetRange('last7', now)).toEqual({ from: '2026-09-24', to: '2026-09-30' });
    expect(presetRange('last30', now)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(presetRange('year', now)).toEqual({ from: '2026-01-01', to: '2026-09-30' });
  });

  it('counts back across a month and a year', () => {
    const early = new Date(2026, 0, 3, 8, 0, 0);
    expect(presetRange('last7', early)).toEqual({ from: '2025-12-28', to: '2026-01-03' });
    expect(presetRange('last30', early)).toEqual({ from: '2025-12-05', to: '2026-01-03' });
  });

  it('uses the local day, also just before midnight', () => {
    const late = new Date(2026, 8, 30, 23, 59, 59);
    expect(isoLocalDay(late)).toBe('2026-09-30');
    expect(presetRange('today', late).from).toBe('2026-09-30');
  });

  it('recognises a preset range and calls any other range custom', () => {
    expect(presetOf({ from: '', to: '' }, now)).toBe('any');
    expect(presetOf({ from: '2026-09-24', to: '2026-09-30' }, now)).toBe('last7');
    expect(presetOf({ from: '2026-09-12', to: '2026-09-30' }, now)).toBeNull();
    expect(presetOf({ from: '2026-09-24', to: '' }, now)).toBeNull();
  });

  it('describes a range in words', () => {
    expect(describeRange({ from: '', to: '' }, now)).toBe('Any time');
    expect(describeRange({ from: '2026-09-24', to: '2026-09-30' }, now)).toBe('Last 7 days');
    expect(describeRange({ from: '2026-09-12', to: '2026-09-30' }, now)).toBe(
      '12 Sep – 30 Sep 2026',
    );
    expect(describeRange({ from: '2025-12-30', to: '2026-01-03' }, now)).toBe(
      '30 Dec 2025 – 3 Jan 2026',
    );
    expect(describeRange({ from: '2026-09-12', to: '2026-09-12' }, now)).toBe('12 Sep 2026');
    expect(describeRange({ from: '2026-09-12', to: '' }, now)).toBe('From 12 Sep 2026');
    expect(describeRange({ from: '', to: '2026-09-12' }, now)).toBe('Until 12 Sep 2026');
  });

  it('parses only real yyyy-mm-dd days, as local midnight', () => {
    expect(parseLocalDay('2026-09-12')).toEqual(new Date(2026, 8, 12));
    expect(parseLocalDay('2026-02-30')).toBeNull();
    expect(parseLocalDay('12/09/2026')).toBeNull();
    expect(parseLocalDay(null)).toBeNull();
    expect(dayParam('2026-09-12')).toBe('2026-09-12');
    expect(dayParam('yesterday')).toBe('');
    expect(dayParam(null)).toBe('');
  });
});

describe('date presets when presets coincide', () => {
  const newYear = new Date(2026, 0, 1, 10, 0, 0);
  const firstDay = { from: '2026-01-01', to: '2026-01-01' };

  it('names the range by the widest preset that fits', () => {
    expect(presetOf(firstDay, newYear)).toBe('year');
    expect(describeRange(firstDay, newYear)).toBe('This year');
  });

  it('keeps the preset just picked when it fits', () => {
    expect(presetOf(firstDay, newYear, 'local', 'today')).toBe('today');
    expect(describeRange(firstDay, newYear, 'local', 'today')).toBe('Today');
    expect(presetOf({ from: '2025-12-26', to: '2026-01-01' }, newYear, 'local', 'today')).toBe(
      'last7',
    );
  });
});

describe('date presets on the local or the UTC clock', () => {
  const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } })
    .process?.env;
  let savedZone: string | undefined;

  beforeEach(() => {
    savedZone = env?.['TZ'];
    if (env) env['TZ'] = 'America/New_York';
  });

  afterEach(() => {
    if (!env) return;
    if (savedZone === undefined) delete env['TZ'];
    else env['TZ'] = savedZone;
  });

  it('counts the days of each clock at 23:30 local time', () => {
    const lateEvening = new Date(Date.UTC(2026, 9, 1, 3, 30, 0));
    expect([lateEvening.getDate(), lateEvening.getHours()]).toEqual([30, 23]);

    expect(presetRange('today', lateEvening)).toEqual({ from: '2026-09-30', to: '2026-09-30' });
    expect(presetRange('last7', lateEvening, 'local')).toEqual({
      from: '2026-09-24',
      to: '2026-09-30',
    });

    expect(presetRange('today', lateEvening, 'utc')).toEqual({
      from: '2026-10-01',
      to: '2026-10-01',
    });
    expect(presetRange('last7', lateEvening, 'utc')).toEqual({
      from: '2026-09-25',
      to: '2026-10-01',
    });
    expect(presetRange('last30', lateEvening, 'utc')).toEqual({
      from: '2026-09-02',
      to: '2026-10-01',
    });
    expect(presetOf({ from: '2026-09-02', to: '2026-10-01' }, lateEvening, 'utc')).toBe('last30');
    expect(presetOf({ from: '2026-09-02', to: '2026-10-01' }, lateEvening, 'local')).toBeNull();
  });
});
