import { dayRange } from './day-range';

describe('dayRange', () => {
  it('turns empty inputs into no bounds', () => {
    expect(dayRange('', '')).toEqual({ from: undefined, to: undefined });
  });

  it('covers the whole of each local day', () => {
    const { from, to } = dayRange('2026-09-01', '2026-09-02');
    expect(from).toBe(new Date(2026, 8, 1, 0, 0, 0, 0).toISOString());
    expect(to).toBe(new Date(2026, 8, 2, 23, 59, 59, 999).toISOString());
  });

  it('bounds one side only when only one date is set', () => {
    expect(dayRange('2026-09-01', '').to).toBeUndefined();
    expect(dayRange('', '2026-09-02').from).toBeUndefined();
  });
});
