import { TestBed } from '@angular/core/testing';
import { StatusChip } from './status-chip';

describe('StatusChip', () => {
  const render = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(StatusChip);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('always shows an icon and words for each state, never colour alone', () => {
    const rows: [string, string, string, string][] = [
      ['checkedOut', 'lock', 'Checked out', 'ct-chip-warn'],
      ['checkedOutByMe', 'lock_person', 'Checked out by you', 'ct-chip-mine'],
      ['current', 'check_circle', 'Current', 'ct-chip-ok'],
      ['archived', 'inventory_2', 'Archived', 'ct-chip-neutral'],
      ['suspended', 'block', 'Suspended', 'ct-chip-danger'],
      ['pending', 'schedule', 'Pending', 'ct-chip-info'],
      ['held', 'timer', 'Held', 'ct-chip-warn'],
    ];
    for (const [kind, icon, text, tone] of rows) {
      const host = render({ kind });
      const glyph = host.querySelector('mat-icon');
      expect([kind, glyph?.textContent?.trim()]).toEqual([kind, icon]);
      expect(glyph?.getAttribute('aria-hidden')).toBe('true');
      expect([kind, host.querySelector('span')?.textContent?.trim()]).toEqual([kind, text]);
      expect(host.classList).toContain('ct-chip');
      expect(host.classList).toContain(tone);
    }
  });

  it('takes other words and says how long ago the state began', () => {
    const host = render({
      kind: 'checkedOut',
      label: 'Checked out by Bob Member',
      since: new Date(Date.now() - 3 * 3_600_000 - 1_000),
    });
    expect(host.querySelector('span')?.textContent?.trim()).toBe(
      'Checked out by Bob Member · 3 h ago',
    );
  });
});
