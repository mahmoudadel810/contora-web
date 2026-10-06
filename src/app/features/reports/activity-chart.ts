export function formatDay(day: string, locale?: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'UTC',
  }).format(date);
}

export interface AxisTick {
  index: number;
  align: 'start' | 'center' | 'end';
  major: boolean;
}

export function axisTicks(count: number): AxisTick[] {
  if (count <= 0) return [];
  if (count === 1) return [{ index: 0, align: 'start', major: true }];
  const slots = Math.min(5, count);
  const indices = [
    ...new Set(
      Array.from({ length: slots }, (_, i) => Math.round((i * (count - 1)) / (slots - 1))),
    ),
  ];
  const middle = indices.length % 2 === 1 ? indices[(indices.length - 1) / 2] : -1;
  return indices.map((index, i) => ({
    index,
    align: i === 0 ? 'start' : i === indices.length - 1 ? 'end' : 'center',
    major: i === 0 || i === indices.length - 1 || index === middle,
  }));
}

export function activeDays(perDay: readonly { count: number }[]): number {
  return perDay.filter((day) => day.count > 0).length;
}
