import { TestBed } from '@angular/core/testing';
import { RelativeTime, toInstant } from './relative-time';

describe('RelativeTime', () => {
  const render = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(RelativeTime);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('time');
  };

  it('renders <time> with the ISO instant, the relative text and the exact local time as title', () => {
    const when = new Date(Date.now() - 3 * 3_600_000 - 1_000);
    const time = render({ value: when.toISOString() });
    expect(time?.getAttribute('datetime')).toBe(when.toISOString());
    expect(time?.textContent?.trim()).toBe('3 h ago');
    const title = time?.getAttribute('title') ?? '';
    expect(title).toContain(String(when.getFullYear()));
    expect(title).toContain(String(when.getSeconds()).padStart(2, '0'));
  });

  it('shows the local date and time as text when absolute', () => {
    const time = render({ value: '2026-09-28T10:00:00.000Z', format: 'absolute' });
    expect(time?.getAttribute('datetime')).toBe('2026-09-28T10:00:00.000Z');
    expect(time?.textContent?.trim()).toBe(time?.getAttribute('title'));
    expect(time?.textContent).toContain('2026');
  });

  it('renders nothing for no value or one that does not parse', () => {
    expect(render({ value: null })).toBeNull();
    expect(render({ value: 'not a date' })).toBeNull();
  });
});

describe('toInstant', () => {
  it('accepts dates and ISO strings and refuses the rest', () => {
    const date = new Date('2026-09-28T10:00:00.000Z');
    expect(toInstant(date)).toBe(date);
    expect(toInstant('2026-09-28T10:00:00.000Z')?.getTime()).toBe(date.getTime());
    expect(toInstant('')).toBeNull();
    expect(toInstant(undefined)).toBeNull();
    expect(toInstant(new Date('nope'))).toBeNull();
  });
});
