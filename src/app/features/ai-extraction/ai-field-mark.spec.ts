import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { of } from 'rxjs';
import { AiFieldMarkChip, type AiFieldMark } from './ai-field-mark';

const HOSTILE = '<img src=x onerror="alert(1)"> Total: 1250';

const mark = (overrides: Partial<AiFieldMark> = {}): AiFieldMark => ({
  band: 'high',
  snippet: 'Supplier: Acme Corp',
  suggestion: null,
  rejected: null,
  warn: false,
  ...overrides,
});

describe('AiFieldMarkChip', () => {
  let fixture: ComponentFixture<AiFieldMarkChip>;
  const sheets = { open: vi.fn(), dismiss: vi.fn() };
  const host = () => fixture.nativeElement as HTMLElement;
  const chip = () => host().querySelector<HTMLButtonElement>('button.chip');
  const buttonNamed = (name: string) =>
    [...host().querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name);

  async function render(value: AiFieldMark, narrow = false): Promise<void> {
    vi.resetAllMocks();
    await TestBed.configureTestingModule({
      imports: [AiFieldMarkChip],
      providers: [
        { provide: MatBottomSheet, useValue: sheets },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: narrow }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AiFieldMarkChip);
    fixture.componentRef.setInput('mark', value);
    fixture.componentRef.setInput('field', 'Supplier');
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('says the band in words and describes the chip with the snippet', async () => {
    await render(mark({ band: 'medium' }));
    expect(chip()?.textContent).toContain('AI · Medium');
    const describedBy = chip()?.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const description = host().querySelector(`#${describedBy}`);
    expect(description?.textContent).toBe('From the document: “Supplier: Acme Corp”');
    expect(description?.getAttribute('dir')).toBe('auto');
  });

  it('names the chip with its field for screen readers', async () => {
    await render(mark({ band: 'low' }));
    expect(chip()?.textContent?.replace(/\s+/g, ' ').trim()).toContain('AI · Low for Supplier');
  });

  it('renders a hostile snippet as text, never as markup', async () => {
    await render(mark({ snippet: HOSTILE }));
    chip()?.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    expect(host().querySelector('img')).toBeNull();
    const popover = host().querySelector('.popover');
    expect(popover?.textContent).toContain(HOSTILE);
    expect(popover?.getAttribute('dir')).toBe('auto');
  });

  it('opens the popover on focus and keeps it open on the click that follows', async () => {
    await render(mark());
    chip()?.dispatchEvent(new Event('focus'));
    chip()?.click();
    fixture.detectChanges();
    expect(host().querySelector('.popover')?.textContent).toContain('Supplier: Acme Corp');
    chip()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(host().querySelector('.popover')).toBeNull();
  });

  it('opens a bottom sheet instead on phones', async () => {
    await render(mark(), true);
    chip()?.click();
    fixture.detectChanges();
    expect(host().querySelector('.popover')).toBeNull();
    expect(sheets.open).toHaveBeenCalledTimes(1);
    expect(sheets.open.mock.calls[0][1]).toEqual({
      ariaLabel: 'Source of the AI value for Supplier',
    });
  });

  it('clears the value with ×', async () => {
    const clear = vi.fn();
    await render(mark({ clear }));
    buttonNamed('Clear AI value for Supplier')?.click();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('offers a low suggestion with Use', async () => {
    const use = vi.fn();
    await render(mark({ band: 'low', suggestion: 'Acme Corp', warn: true, use }));
    expect(host().textContent).toContain('Suggested: Acme Corp');
    buttonNamed('Use suggested value for Supplier')?.click();
    expect(use).toHaveBeenCalledTimes(1);
    expect(host().querySelector('.mark')?.classList).toContain('warn');
  });

  it('shows a rejected value as helper text without a chip', async () => {
    await render(
      mark({ band: null, snippet: null, rejected: 'AI value rejected (not one of the options)' }),
    );
    expect(chip()).toBeNull();
    expect(host().textContent).toContain('AI value rejected (not one of the options)');
  });
});
