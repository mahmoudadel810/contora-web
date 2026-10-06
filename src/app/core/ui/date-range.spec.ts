import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import type { DateRangeValue } from './date-presets';
import { DateRange } from './date-range';

@Component({
  imports: [ReactiveFormsModule, DateRange],
  template: `
    <app-date-range [formControl]="range" [label]="label" [allowAnyTime]="allowAnyTime" />
  `,
})
class Host {
  range = new FormControl<DateRangeValue>({ from: '', to: '' }, { nonNullable: true });
  label = 'Updated';
  allowAnyTime = true;
}

describe('DateRange', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 8, 30, 10, 0, 0));
  });

  afterEach(() => vi.useRealTimers());

  const render = async (patch: Partial<Host> = {}, value?: DateRangeValue) => {
    TestBed.configureTestingModule({ imports: [Host], providers: [provideNativeDateAdapter()] });
    fixture = TestBed.createComponent(Host);
    Object.assign(fixture.componentInstance, patch);
    if (value) fixture.componentInstance.range.setValue(value);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const trigger = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.trigger')!;
  const clearButton = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.clear');
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container [role="dialog"]');
  const options = () => [...(panel()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  const optionLabel = (o: HTMLElement) => o.querySelector('.label')?.textContent?.trim();
  const option = (label: string) => options().find((o) => optionLabel(o) === label);
  const open = async () => {
    trigger().click();
    await settle();
  };
  const type = async (label: 'From' | 'To', value: string) => {
    const field = panel()?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    if (!field) throw new Error(`no ${label} input`);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  };

  it('names the trigger with its label and the range in words', async () => {
    await render();
    expect(trigger().getAttribute('aria-label')).toBe('Updated: Any time');
    fixture.componentInstance.range.setValue({ from: '2026-09-24', to: '2026-09-30' });
    await settle();
    expect(trigger().getAttribute('aria-label')).toBe('Updated: Last 7 days');
    expect(trigger().textContent).toContain('Last 7 days');
  });

  it('lists the presets and Custom…, and a preset sets its yyyy-mm-dd days', async () => {
    await render();
    await open();
    expect(panel()?.getAttribute('aria-label')).toBe('Updated dates');
    expect(options().map(optionLabel)).toEqual([
      'Any time',
      'Today',
      'Last 7 days',
      'Last 30 days',
      'This year',
      'Custom…',
    ]);
    option('Last 7 days')?.click();
    await settle();
    expect(fixture.componentInstance.range.value).toEqual({ from: '2026-09-24', to: '2026-09-30' });
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger());

    await open();
    option('This year')?.click();
    await settle();
    expect(fixture.componentInstance.range.value).toEqual({ from: '2026-01-01', to: '2026-09-30' });
  });

  it('clears the range with a labelled button, shown only while there is one', async () => {
    await render({}, { from: '2026-09-30', to: '2026-09-30' });
    expect(clearButton()?.getAttribute('aria-label')).toBe('Clear dates');
    clearButton()?.click();
    await settle();
    expect(fixture.componentInstance.range.value).toEqual({ from: '', to: '' });
    expect(clearButton()).toBeNull();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('takes a custom range typed as days', async () => {
    await render();
    await open();
    option('Custom…')?.click();
    await settle();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('From');
    await type('From', '2026-09-12');
    await type('To', '2026-09-20');
    expect(fixture.componentInstance.range.value).toEqual({ from: '2026-09-12', to: '2026-09-20' });
    expect(trigger().getAttribute('aria-label')).toBe('Updated: 12 Sep – 20 Sep 2026');
  });

  it('shows a range from the URL as Custom with its days', async () => {
    await render({}, { from: '2026-09-12', to: '2026-09-30' });
    expect(trigger().getAttribute('aria-label')).toBe('Updated: 12 Sep – 30 Sep 2026');
    await open();
    expect(option('Custom…')?.getAttribute('aria-selected')).toBe('true');
    const from = panel()?.querySelector<HTMLInputElement>('input[aria-label="From"]');
    const to = panel()?.querySelector<HTMLInputElement>('input[aria-label="To"]');
    expect(from?.value).toBe('9/12/2026');
    expect(to?.value).toBe('9/30/2026');
  });

  it('keeps the custom fields while the days typed match a preset', async () => {
    await render({}, { from: '2026-09-12', to: '2026-09-30' });
    await open();
    await type('From', '2026-09-24');
    expect(fixture.componentInstance.range.value).toEqual({ from: '2026-09-24', to: '2026-09-30' });
    expect(panel()?.querySelector('input[aria-label="From"]')).not.toBeNull();
    expect(option('Custom…')?.getAttribute('aria-selected')).toBe('true');
  });

  it('names the range after the preset picked when two presets cover the same days', async () => {
    vi.setSystemTime(new Date(2026, 0, 1, 10, 0, 0));
    await render({}, { from: '2026-01-01', to: '2026-01-01' });
    expect(trigger().getAttribute('aria-label')).toBe('Updated: This year');
    await open();
    option('Today')?.click();
    await settle();
    expect(trigger().getAttribute('aria-label')).toBe('Updated: Today');
  });

  it('keeps the range where some days are always covered, when both days are emptied', async () => {
    await render(
      { allowAnyTime: false, label: 'Period' },
      { from: '2026-09-12', to: '2026-09-20' },
    );
    await open();
    await type('From', '');
    expect(fixture.componentInstance.range.value).toEqual({ from: '', to: '2026-09-20' });
    await type('To', '');
    expect(fixture.componentInstance.range.value).toEqual({ from: '', to: '2026-09-20' });
  });

  it('closes on Escape and gives the focus back to the trigger', async () => {
    await render();
    await open();
    expect(panel()).not.toBeNull();
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    await settle();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(fixture.componentInstance.range.value).toEqual({ from: '', to: '' });
  });

  it('leaves out Any time and Clear where some days are always covered', async () => {
    await render(
      { allowAnyTime: false, label: 'Period' },
      { from: '2026-09-01', to: '2026-09-30' },
    );
    expect(trigger().getAttribute('aria-label')).toBe('Period: Last 30 days');
    expect(clearButton()).toBeNull();
    await open();
    expect(option('Any time')).toBeUndefined();
    expect(option('Last 30 days')?.getAttribute('aria-selected')).toBe('true');
  });
});
