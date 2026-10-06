import { activeDays, axisTicks, formatDay } from './activity-chart';

describe('formatDay', () => {
  it('uses the locale numeric date format', () => {
    expect(formatDay('2026-08-30', 'en-US')).toBe('08/30/2026');
    expect(formatDay('2026-08-30', 'en-GB')).toBe('30/08/2026');
    expect(formatDay('2026-08-30', 'de-DE')).toBe('30.08.2026');
  });

  it('keeps the UTC day whatever the local time zone', () => {
    expect(formatDay('2026-01-01', 'en-US')).toBe('01/01/2026');
    expect(formatDay('2026-12-31', 'en-US')).toBe('12/31/2026');
  });

  it('leaves an unreadable value as it is', () => {
    expect(formatDay('not-a-day', 'en-US')).toBe('not-a-day');
  });
});

describe('axisTicks', () => {
  it('spreads five ticks over a month, first and last included', () => {
    const ticks = axisTicks(30);
    expect(ticks.map((t) => t.index)).toEqual([0, 7, 15, 22, 29]);
    expect(ticks.map((t) => t.align)).toEqual(['start', 'center', 'center', 'center', 'end']);
    expect(ticks.filter((t) => t.major).map((t) => t.index)).toEqual([0, 15, 29]);
  });

  it('ticks every day of a short range', () => {
    expect(axisTicks(3).map((t) => t.index)).toEqual([0, 1, 2]);
    expect(axisTicks(2)).toEqual([
      { index: 0, align: 'start', major: true },
      { index: 1, align: 'end', major: true },
    ]);
  });

  it('handles a single day and no days', () => {
    expect(axisTicks(1)).toEqual([{ index: 0, align: 'start', major: true }]);
    expect(axisTicks(0)).toEqual([]);
  });

  it('never repeats a day', () => {
    for (let count = 1; count <= 60; count++) {
      const indices = axisTicks(count).map((t) => t.index);
      expect(new Set(indices).size).toBe(indices.length);
      expect(indices[0]).toBe(0);
      expect(indices.at(-1)).toBe(count - 1);
    }
  });
});

describe('activeDays', () => {
  it('counts the days with activity', () => {
    expect(activeDays([{ count: 0 }, { count: 3 }, { count: 0 }, { count: 1 }])).toBe(2);
    expect(activeDays([])).toBe(0);
  });
});
