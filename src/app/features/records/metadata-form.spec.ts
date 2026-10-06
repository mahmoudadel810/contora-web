import { TestBed } from '@angular/core/testing';
import type { FieldDefinition } from '../../core/models';
import type { AiFieldMark } from '../ai-extraction/ai-field-mark';
import {
  applyMetadataErrors,
  formatMetadataValue,
  buildMetadataGroup,
  MetadataForm,
  metadataFromGroup,
} from './metadata-form';

const fields: FieldDefinition[] = [
  { key: 'supplier', label: 'Supplier', type: 'text', required: true, maxLength: 10 },
  { key: 'amount', label: 'Amount', type: 'number', required: false, min: 0, max: 100 },
  { key: 'paid', label: 'Paid', type: 'boolean', required: false, defaultValue: true },
  { key: 'due', label: 'Due', type: 'date', required: false },
  { key: 'contact', label: 'Contact', type: 'email', required: false },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    required: true,
    options: ['Open', 'Paid'],
    defaultValue: 'Open',
  },
];

describe('metadata form helpers', () => {
  it('applies defaults for new records and validators from field definitions', () => {
    const group = buildMetadataGroup(fields);
    expect(group.controls['status'].value).toBe('Open');
    expect(group.controls['paid'].value).toBe(true);
    expect(group.valid).toBe(false);
    group.patchValue({ supplier: 'Acme', amount: 500, contact: 'nope' });
    expect(group.controls['amount'].valid).toBe(false);
    expect(group.controls['contact'].valid).toBe(false);
    group.patchValue({ amount: 50, contact: 'a@b.io' });
    expect(group.valid).toBe(true);
  });

  it('does not apply defaults when editing existing metadata', () => {
    const group = buildMetadataGroup(fields, { supplier: 'Acme', status: 'Paid' }, false);
    expect(group.controls['paid'].value).toBe(false);
    expect(group.controls['status'].value).toBe('Paid');
  });

  it('serialises values by type and drops blanks', () => {
    const group = buildMetadataGroup(
      fields,
      { supplier: ' Acme ', due: '2026-03-05', status: 'Paid' },
      false,
    );
    group.patchValue({ amount: '12' as unknown as number, contact: '' });
    expect(metadataFromGroup(fields, group)).toEqual({
      supplier: 'Acme',
      amount: 12,
      paid: false,
      due: '2026-03-05',
      status: 'Paid',
    });
  });

  it('maps server errors onto controls', () => {
    const group = buildMetadataGroup(fields);
    applyMetadataErrors(group, [{ path: 'metadata.supplier', message: 'Required' }]);
    expect(group.controls['supplier'].errors).toEqual({ server: 'Required' });
  });
});

describe('MetadataForm', () => {
  it('renders one control per field with the right widget', async () => {
    await TestBed.configureTestingModule({ imports: [MetadataForm] }).compileComponents();
    const fixture = TestBed.createComponent(MetadataForm);
    fixture.componentRef.setInput('fields', fields);
    fixture.componentRef.setInput('group', buildMetadataGroup(fields));
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('mat-form-field, mat-checkbox').length).toBe(6);
    expect(host.querySelector('mat-select')).not.toBeNull();
    expect(host.querySelector('input[type="date"]')).not.toBeNull();
    expect(host.querySelector('input[type="number"]')).not.toBeNull();
  });
});

describe('multi-select, URL and user fields', () => {
  const extra: FieldDefinition[] = [
    {
      key: 'teams',
      label: 'Teams',
      type: 'multiselect',
      required: true,
      options: ['Legal', 'HR'],
      defaultValue: ['Legal'],
    },
    { key: 'link', label: 'Link', type: 'url', required: false },
    { key: 'owner', label: 'Owner', type: 'user', required: false },
  ];

  it('starts multi-selects from their default and sends arrays, links and user ids', () => {
    const group = buildMetadataGroup(extra);
    expect(group.controls['teams'].value).toEqual(['Legal']);
    group.controls['link'].setValue('https://example.com');
    group.controls['owner'].setValue('u1');
    expect(metadataFromGroup(extra, group)).toEqual({
      teams: ['Legal'],
      link: 'https://example.com',
      owner: 'u1',
    });
    group.controls['teams'].setValue([]);
    expect(group.controls['teams'].valid).toBe(false);
    expect(metadataFromGroup(extra, group)['teams']).toBeUndefined();
  });

  it('flags links that are not http or https', () => {
    const group = buildMetadataGroup(extra);
    group.controls['link'].setValue('javascript:alert(1)');
    expect(group.controls['link'].valid).toBe(false);
  });

  it('formats lists and people for display', () => {
    const people = new Map([['u1', 'Ada Admin']]);
    expect(formatMetadataValue(extra[0], ['Legal', 'HR'])).toBe('Legal, HR');
    expect(formatMetadataValue(extra[2], 'u1', people)).toBe('Ada Admin');
    expect(formatMetadataValue(extra[2], 'gone', people)).toBe('Unknown user');
  });
});

describe('phone, date and time, currency, percentage, radio and checkboxes fields', () => {
  const more: FieldDefinition[] = [
    { key: 'phone', label: 'Phone', type: 'phone', required: false },
    {
      key: 'meeting',
      label: 'Meeting',
      type: 'datetime',
      required: false,
      defaultValue: '2026-03-05T10:30:00Z',
    },
    { key: 'opens', label: 'Opens', type: 'time', required: false, defaultValue: '09:00' },
    {
      key: 'price',
      label: 'Price',
      type: 'currency',
      required: false,
      currency: 'EUR',
      min: 0,
      max: 1000,
      defaultValue: 12.5,
    },
    { key: 'share', label: 'Share', type: 'percentage', required: false },
    {
      key: 'priority',
      label: 'Priority',
      type: 'radio',
      required: true,
      options: ['Low', 'High'],
      defaultValue: 'Low',
    },
    {
      key: 'channels',
      label: 'Channels',
      type: 'checkboxes',
      required: true,
      options: ['Mail', 'Phone', 'Web'],
      defaultValue: ['Mail'],
    },
  ];

  it('starts each new type from its default', () => {
    const group = buildMetadataGroup(more);
    expect(group.controls['price'].value).toBe(12.5);
    expect(group.controls['share'].value).toBeNull();
    expect(group.controls['opens'].value).toBe('09:00');
    expect(group.controls['priority'].value).toBe('Low');
    expect(group.controls['channels'].value).toEqual(['Mail']);
    const meeting = group.controls['meeting'].value as string;
    expect(new Date(meeting).getTime()).toBe(Date.UTC(2026, 2, 5, 10, 30));
    expect(group.valid).toBe(true);
  });

  it('validates phone numbers and times', () => {
    const group = buildMetadataGroup(more);
    group.controls['phone'].setValue('call me');
    expect(group.controls['phone'].valid).toBe(false);
    group.controls['phone'].setValue('+20 (100) 123-4567');
    expect(group.controls['phone'].valid).toBe(true);
    group.controls['opens'].setValue('24:00');
    expect(group.controls['opens'].valid).toBe(false);
    group.controls['opens'].setValue('23:59');
    expect(group.controls['opens'].valid).toBe(true);
  });

  it('bounds currency and percentage values and allows at most two decimals', () => {
    const group = buildMetadataGroup(more);
    group.controls['price'].setValue(12.345);
    expect(group.controls['price'].valid).toBe(false);
    group.controls['price'].setValue(1000.01);
    expect(group.controls['price'].valid).toBe(false);
    group.controls['price'].setValue(999.99);
    expect(group.controls['price'].valid).toBe(true);
    group.controls['share'].setValue(100.5);
    expect(group.controls['share'].valid).toBe(false);
    group.controls['share'].setValue(-1);
    expect(group.controls['share'].valid).toBe(false);
    group.controls['share'].setValue(33.33);
    expect(group.controls['share'].valid).toBe(true);
  });

  it('refuses values that are only nearly two decimals, or too large to count in cents', () => {
    const group = buildMetadataGroup(more);
    group.controls['share'].setValue(12.340000001);
    expect(group.controls['share'].valid).toBe(false);
    const unbounded = buildMetadataGroup([{ ...more[3], min: undefined, max: undefined }]);
    unbounded.controls['price'].setValue(9e15);
    expect(unbounded.controls['price'].valid).toBe(false);
    unbounded.controls['price'].setValue(9e12);
    expect(unbounded.controls['price'].valid).toBe(true);
  });

  it('requires a choice for required radio and checkbox fields', () => {
    const group = buildMetadataGroup(more);
    group.controls['priority'].setValue('');
    group.controls['channels'].setValue([]);
    expect(group.controls['priority'].valid).toBe(false);
    expect(group.controls['channels'].valid).toBe(false);
  });

  it('sends numbers, UTC date-times, times, choices and lists', () => {
    const group = buildMetadataGroup(more, {}, false);
    group.patchValue({
      phone: ' +1 555 0100 ',
      meeting: '2026-03-05T10:30',
      opens: '08:15',
      price: '19.9',
      share: 50,
      priority: 'High',
      channels: ['Mail', 'Web'],
    });
    expect(metadataFromGroup(more, group)).toEqual({
      phone: '+1 555 0100',
      meeting: new Date('2026-03-05T10:30').toISOString().replace('.000Z', 'Z'),
      opens: '08:15',
      price: 19.9,
      share: 50,
      priority: 'High',
      channels: ['Mail', 'Web'],
    });
    group.patchValue({ channels: [], meeting: '' });
    const out = metadataFromGroup(more, group);
    expect(out['channels']).toBeUndefined();
    expect(out['meeting']).toBeUndefined();
  });

  it('round-trips a stored date-time unchanged', () => {
    const group = buildMetadataGroup(more, { meeting: '2026-11-01T07:05:00Z' }, false);
    expect(metadataFromGroup(more, group)['meeting']).toBe('2026-11-01T07:05:00Z');
  });

  it('sends a stored date-time back exactly as stored while it is not edited', () => {
    const stored = '2026-03-05T10:30:00.123Z';
    const group = buildMetadataGroup(more, { meeting: stored }, false);
    expect(metadataFromGroup(more, group)['meeting']).toBe(stored);
    const fresh = buildMetadataGroup([{ ...more[1], defaultValue: stored }]);
    expect(metadataFromGroup([more[1]], fresh)['meeting']).toBe(stored);
  });

  it('converts an edited stored date-time from local time', () => {
    const group = buildMetadataGroup(more, { meeting: '2026-03-05T10:30:00.123Z' }, false);
    group.controls['meeting'].setValue('2026-04-01T08:00');
    expect(metadataFromGroup(more, group)['meeting']).toBe(
      new Date('2026-04-01T08:00').toISOString().replace('.000Z', 'Z'),
    );
  });

  it('renders the right widget for each new type', async () => {
    await TestBed.configureTestingModule({ imports: [MetadataForm] }).compileComponents();
    const fixture = TestBed.createComponent(MetadataForm);
    const group = buildMetadataGroup(more);
    fixture.componentRef.setInput('fields', more);
    fixture.componentRef.setInput('group', group);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('input[type="tel"]')).not.toBeNull();
    expect(host.querySelector('input[type="datetime-local"]')).not.toBeNull();
    expect(host.querySelector('input[type="time"]')).not.toBeNull();

    const byLabel = (label: string) =>
      [...host.querySelectorAll('mat-form-field')].find(
        (f) => f.querySelector('mat-label')?.textContent?.trim() === label,
      )!;
    const priceField = byLabel('Price');
    const price = priceField.querySelector('input')!;
    expect(price.type).toBe('number');
    expect(price.step).toBe('0.01');
    expect(priceField.textContent).toContain('EUR');
    const shareField = byLabel('Share');
    const share = shareField.querySelector('input')!;
    expect(share.type).toBe('number');
    expect(shareField.textContent).toContain('%');

    const named = (selector: string, label: string) =>
      [...host.querySelectorAll(selector)].find((el) =>
        host
          .querySelector(`#${CSS.escape(el.getAttribute('aria-labelledby') ?? 'none')}`)
          ?.textContent?.includes(label),
      );
    const radios = named('mat-radio-group', 'Priority');
    expect(radios?.getAttribute('role')).toBe('radiogroup');
    expect(radios?.querySelectorAll('input[type="radio"]').length).toBe(2);

    const channels = named('[role="group"]', 'Channels')!;
    const boxes = [...channels.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes.length).toBe(3);
    expect(boxes.map((b) => b.checked)).toEqual([true, false, false]);
    boxes[2].click();
    fixture.detectChanges();
    expect(group.controls['channels'].value).toEqual(['Mail', 'Web']);
    boxes[0].click();
    fixture.detectChanges();
    expect(group.controls['channels'].value).toEqual(['Web']);
    expect(group.controls['channels'].touched).toBe(true);
  });
});

describe('radio and checkboxes accessibility', () => {
  const choices: FieldDefinition[] = [
    { key: 'priority', label: 'Priority', type: 'radio', required: true, options: ['Low', 'High'] },
    { key: 'channels', label: 'Channels', type: 'checkboxes', required: true, options: ['Mail'] },
  ];

  async function render(group = buildMetadataGroup(choices)) {
    await TestBed.configureTestingModule({ imports: [MetadataForm] }).compileComponents();
    const fixture = TestBed.createComponent(MetadataForm);
    fixture.componentRef.setInput('fields', choices);
    fixture.componentRef.setInput('group', group);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, group, host: fixture.nativeElement as HTMLElement };
  }
  const byId = (host: HTMLElement, id: string | null) =>
    id ? host.querySelector(`#${CSS.escape(id)}`) : null;
  const described = (host: HTMLElement, el: Element) =>
    (el.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => byId(host, id)?.textContent?.trim());

  it('names each group by its visible label', async () => {
    const { host } = await render();
    const radios = host.querySelector('[role="radiogroup"]')!;
    const boxes = host.querySelector('[role="group"]')!;
    for (const [el, label] of [
      [radios, 'Priority'],
      [boxes, 'Channels'],
    ] as const) {
      expect(el.hasAttribute('aria-label')).toBe(false);
      const name = byId(host, el.getAttribute('aria-labelledby'));
      expect(name?.textContent).toContain(label);
      expect(name?.closest('[aria-hidden="true"]')).toBeNull();
    }
  });

  it('marks required choices: aria-required on the radio group, a hint on the checkboxes', async () => {
    const { host } = await render();
    expect(host.querySelector('[role="radiogroup"]')!.getAttribute('aria-required')).toBe('true');
    const boxes = host.querySelector('[role="group"]')!;
    expect(described(host, boxes)).toContain('Choose at least one');
  });

  it('ties an error to its group: aria-invalid on the radio group, a described alert on both', async () => {
    const { fixture, group, host } = await render();
    const radios = host.querySelector('[role="radiogroup"]')!;
    const boxes = host.querySelector('[role="group"]')!;
    expect(radios.getAttribute('aria-invalid')).not.toBe('true');
    group.markAllAsTouched();
    fixture.detectChanges();
    expect(radios.getAttribute('aria-invalid')).toBe('true');
    expect(boxes.hasAttribute('aria-invalid')).toBe(false);
    expect(described(host, radios)).toContain('Priority is required');
    expect(described(host, boxes)).toContain('Channels is required');
    const boxesError = [...host.querySelectorAll('[role="alert"]')].find((el) =>
      el.textContent?.includes('Channels is required'),
    );
    expect(boxesError).toBeDefined();
  });

  it('says "At most two decimals" for a currency value with three', async () => {
    await TestBed.configureTestingModule({ imports: [MetadataForm] }).compileComponents();
    const price: FieldDefinition[] = [
      { key: 'price', label: 'Price', type: 'currency', required: false, currency: 'EUR' },
    ];
    const group = buildMetadataGroup(price);
    const fixture = TestBed.createComponent(MetadataForm);
    fixture.componentRef.setInput('fields', price);
    fixture.componentRef.setInput('group', group);
    group.controls['price'].setValue(12.345);
    group.markAllAsTouched();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('mat-error')?.textContent,
    ).toContain('At most two decimals');
  });
});

describe('MetadataForm AI marks', () => {
  const marked: FieldDefinition[] = [
    { key: 'supplier', label: 'Supplier', type: 'text', required: true },
    { key: 'due', label: 'Due', type: 'date', required: true },
    { key: 'summary', label: 'Summary', type: 'textarea', required: false },
  ];

  async function render(aiMarks?: Record<string, AiFieldMark>): Promise<HTMLElement> {
    await TestBed.configureTestingModule({ imports: [MetadataForm] }).compileComponents();
    const fixture = TestBed.createComponent(MetadataForm);
    fixture.componentRef.setInput('fields', marked);
    fixture.componentRef.setInput('group', buildMetadataGroup(marked));
    if (aiMarks) fixture.componentRef.setInput('aiMarks', aiMarks);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const cellOf = (host: HTMLElement, label: string) =>
    [...host.querySelectorAll('.field-cell')].find((cell) =>
      cell.querySelector('mat-label')?.textContent?.includes(label),
    );

  it('renders no mark without AI marks', async () => {
    const host = await render();
    expect(host.querySelector('app-ai-field-mark')).toBeNull();
    expect(host.querySelector('.ai-warn')).toBeNull();
  });

  it('puts the mark in the marked field’s cell and outlines the warned fields', async () => {
    const host = await render({
      supplier: {
        band: 'high',
        snippet: 'Acme Corp',
        suggestion: null,
        rejected: null,
        warn: false,
      },
      due: { band: null, snippet: null, suggestion: null, rejected: null, warn: true },
    });
    const supplier = cellOf(host, 'Supplier');
    expect(supplier?.querySelector('app-ai-field-mark')?.textContent).toContain('AI · High');
    expect(supplier?.classList.contains('ai-warn')).toBe(false);
    expect(cellOf(host, 'Due')?.classList.contains('ai-warn')).toBe(true);
    expect(cellOf(host, 'Summary')?.querySelector('app-ai-field-mark')).toBeNull();
  });

  it('keeps a textarea spanning the row', async () => {
    const host = await render();
    expect(cellOf(host, 'Summary')?.classList.contains('span')).toBe(true);
    expect(cellOf(host, 'Supplier')?.classList.contains('span')).toBe(false);
  });

  it('shows a rejected AI value as helper text', async () => {
    const host = await render({
      due: {
        band: null,
        snippet: null,
        suggestion: null,
        rejected: 'AI value rejected (not a valid date)',
        warn: true,
      },
    });
    expect(cellOf(host, 'Due')?.textContent).toContain('AI value rejected (not a valid date)');
  });
});
