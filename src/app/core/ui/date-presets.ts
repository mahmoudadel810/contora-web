export interface DateRangeValue {
  from: string;
  to: string;
}

export type DatePreset = 'any' | 'today' | 'last7' | 'last30' | 'year';

export const DATE_PRESETS: readonly { key: DatePreset; label: string }[] = [
  { key: 'any', label: 'Any time' },
  { key: 'today', label: 'Today' },
  { key: 'last7', label: 'Last 7 days' },
  { key: 'last30', label: 'Last 30 days' },
  { key: 'year', label: 'This year' },
];

export const NO_RANGE: DateRangeValue = { from: '', to: '' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number): string => String(n).padStart(2, '0');

export function isoLocalDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDay(day: string | null | undefined): Date | null {
  const match = DAY.exec(day ?? '');
  if (!match) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const parsed = new Date(year, month, date);
  return parsed.getFullYear() === year && parsed.getMonth() === month && parsed.getDate() === date
    ? parsed
    : null;
}

export function dayParam(value: string | null | undefined): string {
  return parseLocalDay(value) ? (value as string) : '';
}

export type DayClock = 'local' | 'utc';

function dayOf(now: Date, clock: DayClock, days = 0): string {
  const [year, month, date] =
    clock === 'utc'
      ? [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()]
      : [now.getFullYear(), now.getMonth(), now.getDate()];
  const day = new Date(Date.UTC(year, month, date - days));
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
}

export function presetRange(
  preset: DatePreset,
  now: Date = new Date(),
  clock: DayClock = 'local',
): DateRangeValue {
  const today = dayOf(now, clock);
  switch (preset) {
    case 'any':
      return { ...NO_RANGE };
    case 'today':
      return { from: today, to: today };
    case 'last7':
      return { from: dayOf(now, clock, 6), to: today };
    case 'last30':
      return { from: dayOf(now, clock, 29), to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

const WIDEST_FIRST: readonly DatePreset[] = ['any', 'year', 'last30', 'last7', 'today'];

export function presetOf(
  range: DateRangeValue,
  now: Date = new Date(),
  clock: DayClock = 'local',
  preferred: DatePreset | null = null,
): DatePreset | null {
  const fits = (key: DatePreset) => {
    const preset = presetRange(key, now, clock);
    return preset.from === range.from && preset.to === range.to;
  };
  if (preferred && fits(preferred)) return preferred;
  return WIDEST_FIRST.find(fits) ?? null;
}

function formatDay(day: string, withYear: boolean): string {
  const date = parseLocalDay(day);
  if (!date) return day;
  const text = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return withYear ? `${text} ${date.getFullYear()}` : text;
}

export function describeRange(
  range: DateRangeValue,
  now: Date = new Date(),
  clock: DayClock = 'local',
  preferred: DatePreset | null = null,
): string {
  const preset = presetOf(range, now, clock, preferred);
  if (preset) return DATE_PRESETS.find((p) => p.key === preset)?.label ?? preset;
  const { from, to } = range;
  if (from && to) {
    if (from === to) return formatDay(from, true);
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    return `${formatDay(from, !sameYear)} – ${formatDay(to, true)}`;
  }
  return from ? `From ${formatDay(from, true)}` : `Until ${formatDay(to, true)}`;
}
