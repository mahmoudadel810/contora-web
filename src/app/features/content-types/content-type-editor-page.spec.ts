import { CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, Session } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';
import { ContentTypeEditorPage } from './content-type-editor-page';

const type: ContentType = {
  id: 't1',
  name: 'Invoice',
  description: '',
  fields: [{ key: 'supplier', label: 'Supplier', type: 'text', required: false }],
  schemaVersion: 1,
  status: 'active',
  createdAt: '2026-09-28T10:00:00.000Z',
  updatedAt: '2026-09-28T10:00:00.000Z',
} as ContentType;

describe('ContentTypeEditorPage', () => {
  let fixture: ComponentFixture<ContentTypeEditorPage>;
  const get = vi.fn<ContentTypesApi['get']>();
  const update = vi.fn<ContentTypesApi['update']>();
  const create = vi.fn<ContentTypesApi['create']>();
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const start = async (role: 'admin' | 'member', id: string | null = 't1') => {
    TestBed.inject(SessionStore).start({
      user: { id: 'u1', email: 'a@x.test', displayName: 'Ada', role },
      tenant: { id: 'x', name: 'Acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    fixture = TestBed.createComponent(ContentTypeEditorPage);
    if (id) fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await settle();
  };
  const cards = () => [...host().querySelectorAll<HTMLElement>('mat-card')];
  const panel = () => host().querySelector<HTMLElement>('section.properties')!;
  const select = async (card: HTMLElement) => {
    card.querySelector<HTMLButtonElement>('button.select-field')!.click();
    await settle();
  };
  const labelInput = () =>
    panel().querySelector<HTMLInputElement>('input[formcontrolname="label"]')!;
  const labelOf = (card: HTMLElement) =>
    card.querySelector('button.select-field')?.textContent?.trim();
  const keyOf = (card: HTMLElement) => card.querySelector('.key-meta')?.textContent?.trim();
  const panelKey = () =>
    [...panel().querySelectorAll<HTMLElement>('[role="textbox"]')].find((el) => {
      const name = el.getAttribute('aria-labelledby');
      return name && host().querySelector(`#${name}`)?.textContent?.trim() === 'Key';
    });
  const typeLabel = async (card: HTMLElement, text: string) => {
    await select(card);
    const input = labelInput();
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const clickButton = async (text: string) => {
    const button = [...host().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim().endsWith(text) || b.getAttribute('aria-label') === text,
    );
    button!.click();
    await settle();
  };
  const setName = (name: string) => {
    const input = host().querySelector<HTMLInputElement>('input[formcontrolname="name"]')!;
    input.value = name;
    input.dispatchEvent(new Event('input'));
  };
  const reload = async () => {
    await (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    await settle();
  };
  const dropLists = () =>
    fixture.debugElement
      .queryAll(By.directive(CdkDropList))
      .map((el) => [el.nativeElement.id as string, el.injector.get(CdkDropList)] as const);
  const dropList = (id: 'field-canvas' | 'field-palette') =>
    dropLists().find(([listId]) => listId === id)![1];
  const dropOnCanvas = async (
    from: CdkDropList,
    previousIndex: number,
    currentIndex: number,
    data: unknown,
    isPointerOverContainer = true,
  ) => {
    const canvas = dropList('field-canvas');
    canvas.dropped.emit({
      previousContainer: from,
      container: canvas,
      previousIndex,
      currentIndex,
      item: { data },
      isPointerOverContainer,
    } as unknown as CdkDragDrop<unknown>);
    await settle();
  };

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [ContentTypeEditorPage],
      providers: [
        provideRouter([]),
        { provide: ContentTypesApi, useValue: { get, update, create } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    get.mockResolvedValue(type);
  });

  it('shows the form to admins once the type has loaded', async () => {
    await start('admin');
    expect(host().querySelector('form')).not.toBeNull();
  });

  it('hides the form after a failed reload, so a stale copy cannot be saved', async () => {
    await start('admin');
    get.mockRejectedValue(new Error('Cannot reach the server'));
    await reload();
    expect(host().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load this content type',
    );
    expect(host().querySelector('form')).toBeNull();
    expect(host().querySelector('table')).toBeNull();
  });

  it('hides the read-only field list after a failed reload too', async () => {
    await start('member');
    expect(host().querySelector('table')).not.toBeNull();
    get.mockRejectedValue(new Error('Cannot reach the server'));
    await reload();
    expect(host().querySelector('table')).toBeNull();
  });

  it('names field types in sentence case in the read-only field list', async () => {
    await start('member');
    const typeCell = host().querySelector('td[data-label="Type"]');
    expect(typeCell?.textContent?.trim()).toBe('Text');
  });

  it('edits a long text field’s default value in a multi-line box', async () => {
    get.mockResolvedValue({
      ...type,
      fields: [
        { key: 'notes', label: 'Notes', type: 'textarea', required: false },
        { key: 'supplier', label: 'Supplier', type: 'text', required: false },
      ],
    } as ContentType);
    await start('admin');
    expect(cards()).toHaveLength(2);
    const [notes, supplier] = cards();
    await select(notes);
    expect(panel().querySelector('textarea[formcontrolname="defaultValue"]')).not.toBeNull();
    expect(panel().querySelector('input[formcontrolname="defaultValue"]')).toBeNull();
    await select(supplier);
    expect(panel().querySelector('input[formcontrolname="defaultValue"]')).not.toBeNull();
    expect(panel().querySelector('textarea[formcontrolname="defaultValue"]')).toBeNull();
  });

  describe('settings of the newer field types', () => {
    const newer = {
      ...type,
      fields: [
        {
          key: 'price',
          label: 'Price',
          type: 'currency',
          required: false,
          currency: 'EUR',
          min: 0,
          max: 500,
          defaultValue: 10.5,
        },
        { key: 'share', label: 'Share', type: 'percentage', required: false, max: 50 },
        {
          key: 'priority',
          label: 'Priority',
          type: 'radio',
          required: false,
          options: ['Low', 'High'],
          defaultValue: 'Low',
        },
        {
          key: 'channels',
          label: 'Channels',
          type: 'checkboxes',
          required: false,
          options: ['Mail', 'Web'],
          defaultValue: ['Web'],
        },
        {
          key: 'meeting',
          label: 'Meeting',
          type: 'datetime',
          required: false,
          defaultValue: '2026-03-05T10:30:00Z',
        },
        { key: 'opens', label: 'Opens', type: 'time', required: false, defaultValue: '09:00' },
        { key: 'phone', label: 'Phone', type: 'phone', required: false, defaultValue: '+1 555' },
      ],
    } as ContentType;
    const input = (name: string) =>
      panel().querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`);
    const setInput = async (el: HTMLInputElement, value: string) => {
      el.value = value;
      el.dispatchEvent(new Event('input'));
      await settle();
    };

    beforeEach(() => {
      get.mockResolvedValue(newer);
      update.mockImplementation(async (_id, body) => ({ ...newer, ...body, schemaVersion: 2 }));
    });

    it('offers a currency code, bounds and a number default for currency fields', async () => {
      await start('admin');
      await select(cards()[0]);
      expect(input('currency')?.value).toBe('EUR');
      expect(input('min')?.type).toBe('number');
      expect(input('max')?.value).toBe('500');
      expect(input('defaultValue')?.type).toBe('number');
      expect(input('defaultValue')?.step).toBe('0.01');
    });

    it('offers bounds for percentage fields and options for radio and checkboxes', async () => {
      await start('admin');
      const [, share, priority, channels] = cards();
      await select(share);
      expect(input('max')?.value).toBe('50');
      expect(input('currency')).toBeNull();
      await select(priority);
      expect(input('options')?.value).toBe('Low, High');
      await select(channels);
      expect(input('options')?.value).toBe('Mail, Web');
    });

    it('edits date-time, time and phone defaults with matching inputs', async () => {
      await start('admin');
      const [, , , , meeting, opens, phone] = cards();
      await select(meeting);
      const local = input('defaultValue')!;
      expect(local.type).toBe('datetime-local');
      expect(new Date(local.value).getTime()).toBe(Date.UTC(2026, 2, 5, 10, 30));
      await select(opens);
      expect(input('defaultValue')?.type).toBe('time');
      await select(phone);
      expect(input('defaultValue')?.type).toBe('tel');
    });

    it('saves each type with its own settings', async () => {
      await start('admin');
      await select(cards()[0]);
      await setInput(input('currency')!, 'usd');
      await clickButton('Save changes');
      expect(update).toHaveBeenCalledOnce();
      expect(update.mock.calls[0][1].fields).toEqual([
        {
          key: 'price',
          label: 'Price',
          type: 'currency',
          required: false,
          currency: 'USD',
          min: 0,
          max: 500,
          defaultValue: 10.5,
        },
        { key: 'share', label: 'Share', type: 'percentage', required: false, max: 50 },
        {
          key: 'priority',
          label: 'Priority',
          type: 'radio',
          required: false,
          options: ['Low', 'High'],
          defaultValue: 'Low',
        },
        {
          key: 'channels',
          label: 'Channels',
          type: 'checkboxes',
          required: false,
          options: ['Mail', 'Web'],
          defaultValue: ['Web'],
        },
        {
          key: 'meeting',
          label: 'Meeting',
          type: 'datetime',
          required: false,
          defaultValue: '2026-03-05T10:30:00Z',
        },
        { key: 'opens', label: 'Opens', type: 'time', required: false, defaultValue: '09:00' },
        { key: 'phone', label: 'Phone', type: 'phone', required: false, defaultValue: '+1 555' },
      ]);
    });

    it('saves an untouched date-time default exactly as stored, and converts an edited one', async () => {
      const stored = '2026-03-05T10:30:00.123Z';
      get.mockResolvedValue({
        ...newer,
        fields: newer.fields.map((f) => (f.key === 'meeting' ? { ...f, defaultValue: stored } : f)),
      } as ContentType);
      await start('admin');
      await clickButton('Save changes');
      const meeting = () => update.mock.calls.at(-1)![1].fields.find((f) => f.key === 'meeting');
      expect(meeting()?.defaultValue).toBe(stored);
      await select(cards()[4]);
      await setInput(input('defaultValue')!, '2026-04-01T08:00');
      await clickButton('Save changes');
      expect(meeting()?.defaultValue).toBe(
        new Date('2026-04-01T08:00').toISOString().replace('.000Z', 'Z'),
      );
    });

    it('shows the server’s messages for bounds and keys on the field', async () => {
      const minMessage = "min must not exceed max (a percentage's max defaults to 100)";
      const maxMessage = "max must not be below min (a percentage's min defaults to 0)";
      update.mockRejectedValue({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'Invalid content type',
        details: [
          { path: 'fields.1.min', message: minMessage },
          { path: 'fields.1.max', message: maxMessage },
          { path: 'fields.0.key', message: 'This key is reserved; choose another label' },
        ],
      });
      await start('admin');
      await clickButton('Save changes');
      const [price, share] = cards();
      expect(share.textContent).toContain(minMessage);
      expect(share.textContent).toContain(maxMessage);
      expect(price.textContent).toContain('This key is reserved; choose another label');
      expect(price.getAttribute('aria-current')).toBe('true');
      expect(panel().textContent).toContain('This key is reserved; choose another label');
    });

    it('does not save a currency field without a three-letter code', async () => {
      await start('admin');
      await select(cards()[0]);
      await setInput(input('currency')!, 'EURO');
      await clickButton('Save changes');
      expect(update).not.toHaveBeenCalled();
      expect(panel().querySelector('mat-error')?.textContent).toContain(
        'Currency code has an invalid format',
      );
      expect(cards()[0].textContent).toContain('Currency code has an invalid format');
      await setInput(input('currency')!, '');
      await clickButton('Save changes');
      expect(update).not.toHaveBeenCalled();
    });
  });

  it('asks for a currency code only while a field is a currency field', async () => {
    await start('admin', null);
    setName('Invoice');
    await typeLabel(cards()[0], 'Price');
    const chooseType = async (wanted: string) => {
      panel().querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
      await settle();
      [...document.querySelectorAll<HTMLElement>('mat-option')]
        .find((o) => o.textContent?.trim() === wanted)!
        .click();
      await settle();
    };
    await chooseType('Currency');
    await clickButton('Create');
    expect(create).not.toHaveBeenCalled();
    expect(panel().querySelector('mat-error')?.textContent).toContain('Currency code is required');
    create.mockImplementation(async (body) => ({ ...type, ...body, id: 't2' }));
    await chooseType('Text');
    await clickButton('Create');
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0].fields[0]).toEqual({
      key: 'price',
      label: 'Price',
      type: 'text',
      required: false,
    });
  });

  describe('generated keys', () => {
    it('shows the key as read-only text, not an input', async () => {
      await start('admin', null);
      expect(host().querySelector('input[formcontrolname="key"]')).toBeNull();
      const [field] = cards();
      await typeLabel(field, 'Invoice date');
      expect(keyOf(field)).toBe('invoiceDate');
      const key = panelKey();
      expect(key?.textContent?.trim()).toBe('invoiceDate');
      expect(key?.getAttribute('aria-readonly')).toBe('true');
      expect(panel().querySelector('button[aria-label="Copy key"]')).not.toBeNull();
    });

    it('generates the key of a new field from its label as it is typed', async () => {
      await start('admin', null);
      const [field] = cards();
      await typeLabel(field, 'Invoice');
      expect(keyOf(field)).toBe('invoice');
      await typeLabel(field, 'Invoice date');
      expect(keyOf(field)).toBe('invoiceDate');
    });

    it('gives a second field with the same label a numbered key', async () => {
      await start('admin', null);
      await clickButton('Add Text field');
      const [first, second] = cards();
      await typeLabel(first, 'Invoice date');
      await typeLabel(second, 'Invoice date');
      expect(keyOf(first)).toBe('invoiceDate');
      expect(keyOf(second)).toBe('invoiceDate2');
    });

    it('gives a label without Latin letters the key field1', async () => {
      await start('admin', null);
      await typeLabel(cards()[0], 'تاريخ');
      expect(keyOf(cards()[0])).toBe('field1');
    });

    it('keeps the key of a saved field when its label changes', async () => {
      await start('admin');
      const [supplier] = cards();
      await typeLabel(supplier, 'Vendor name');
      expect(keyOf(supplier)).toBe('supplier');
      expect(panelKey()?.textContent?.trim()).toBe('supplier');
      expect(labelOf(supplier)).toBe('Vendor name');
      expect(labelInput().value).toBe('Vendor name');
    });

    it('does not reuse a saved field’s key for a new field', async () => {
      await start('admin');
      await clickButton('Add Text field');
      const added = cards()[1];
      await typeLabel(added, 'Supplier');
      expect(keyOf(added)).toBe('supplier2');
    });

    it('locks the key of a field added on the edit page once it is saved', async () => {
      update.mockImplementation(async (_id, body) => ({ ...type, ...body, schemaVersion: 2 }));
      await start('admin');
      await clickButton('Add Text field');
      await typeLabel(cards()[1], 'Amount');
      await clickButton('Save changes');
      expect(update).toHaveBeenCalledOnce();
      expect(update.mock.calls[0][1].fields.map((f) => f.key)).toEqual(['supplier', 'amount']);
      await typeLabel(cards()[1], 'Total');
      expect(keyOf(cards()[1])).toBe('amount');
    });

    it('does not give a re-added field the key of a saved field that was removed', async () => {
      await start('admin');
      await clickButton('Remove field');
      await clickButton('Add Text field');
      const [added] = cards();
      await typeLabel(added, 'Supplier');
      expect(keyOf(added)).toBe('supplier2');
      await typeLabel(added, 'Vendor');
      expect(keyOf(added)).toBe('vendor');
    });

    it('stops following the label of a removed field', async () => {
      await start('admin', null);
      await clickButton('Add Text field');
      const page = fixture.componentInstance as unknown as {
        fields: {
          at(i: number): { controls: Record<string, { value: string; setValue(v: string): void }> };
        };
      };
      const removed = page.fields.at(1);
      await typeLabel(cards()[1], 'Amount');
      cards()[1].querySelector<HTMLButtonElement>('button[aria-label="Remove field"]')!.click();
      await settle();
      removed.controls['label'].setValue('Total');
      expect(removed.controls['key'].value).toBe('amount');
    });

    it('does not report a missing key while the label itself is missing', async () => {
      await start('admin', null);
      await clickButton('Create');
      const [field] = cards();
      expect(field.textContent).toContain('Label is required');
      expect(field.textContent).not.toContain('Key is required');
    });

    it('treats a label of only spaces as missing, not as a missing key', async () => {
      await start('admin', null);
      setName('Invoice');
      await typeLabel(cards()[0], '   ');
      await clickButton('Create');
      expect(create).not.toHaveBeenCalled();
      const [field] = cards();
      expect(field.textContent).toContain('Label is required');
      expect(field.textContent).not.toContain('Key is required');
      expect(panel().querySelector('mat-error')?.textContent).toContain('Label is required');
    });

    it('says how to copy the key by hand when the clipboard is not available', async () => {
      await start('admin', null);
      await typeLabel(cards()[0], 'Amount');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('denied')) },
      });
      try {
        await clickButton('Copy key');
        expect(notify.info).toHaveBeenCalledWith('Select the key and copy it manually');
        expect(notify.success).not.toHaveBeenCalled();
      } finally {
        delete (navigator as unknown as { clipboard?: unknown }).clipboard;
      }
    });

    it('reorders fields and keeps each key with its field', async () => {
      create.mockImplementation(async (body) => ({ ...type, ...body, id: 't2' }));
      await start('admin', null);
      await clickButton('Add Text field');
      setName('Invoice');
      await typeLabel(cards()[0], 'Due date');
      await typeLabel(cards()[1], 'Amount');
      cards()[0].querySelector<HTMLButtonElement>('button[aria-label="Move down"]')!.click();
      await settle();
      expect(cards().map(keyOf)).toEqual(['amount', 'dueDate']);
      expect(cards().map(labelOf)).toEqual(['Amount', 'Due date']);
      await typeLabel(cards()[1], 'Amount');
      expect(keyOf(cards()[1])).toBe('amount2');
      await clickButton('Create');
      expect(create.mock.calls[0][0].fields.map((f) => [f.key, f.label])).toEqual([
        ['amount', 'Amount'],
        ['amount2', 'Amount'],
      ]);
    });
  });

  describe('form builder', () => {
    const three = {
      ...type,
      fields: [
        { key: 'supplier', label: 'Supplier', type: 'text', required: false },
        { key: 'amount', label: 'Amount', type: 'number', required: true },
        { key: 'due', label: 'Due', type: 'date', required: false },
      ],
    } as ContentType;

    it('adds a field of the clicked palette type at the end and selects it', async () => {
      await start('admin', null);
      await clickButton('Add Currency field');
      expect(cards()).toHaveLength(2);
      const added = cards()[1];
      expect(added.querySelector('.field-meta')?.textContent).toContain('Currency');
      expect(added.getAttribute('aria-current')).toBe('true');
      expect(cards()[0].getAttribute('aria-current')).toBeNull();
      expect(panel().querySelector('.mat-mdc-select-trigger')?.textContent).toContain('Currency');
      expect(panel().querySelector('input[formcontrolname="currency"]')).not.toBeNull();
    });

    it('offers every field type in the palette, each named "Add <type> field"', async () => {
      await start('admin', null);
      const names = [...host().querySelectorAll('.palette-list button')].map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(names).toHaveLength(17);
      expect(names).toContain('Add Radio buttons field');
      expect(names).toContain('Add Checkboxes field');
      expect(names).toContain('Add Date and time field');
    });

    it('adds a field where a palette type is dropped on the canvas', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await dropOnCanvas(dropList('field-palette'), 11, 1, 'radio');
      expect(cards()).toHaveLength(4);
      expect(cards()[1].querySelector('.field-meta')?.textContent).toContain('Radio buttons');
      expect(cards()[1].getAttribute('aria-current')).toBe('true');
      expect(
        cards()
          .map(keyOf)
          .filter((k) => k !== 'no key yet'),
      ).toEqual(['supplier', 'amount', 'due']);
    });

    it('ignores a drop from the palette that carries no field type', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await dropOnCanvas(dropList('field-palette'), 0, 0, 'nonsense');
      expect(cards()).toHaveLength(3);
    });

    it('reorders by drag, and the buttons give the same order back', async () => {
      get.mockResolvedValue(three);
      update.mockImplementation(async (_id, body) => ({ ...three, ...body, schemaVersion: 2 }));
      await start('admin');
      const canvas = dropList('field-canvas');
      await dropOnCanvas(canvas, 0, 2, three.fields[0]);
      expect(cards().map(keyOf)).toEqual(['amount', 'due', 'supplier']);
      await clickButton('Save changes');
      expect(update.mock.calls[0][1].fields.map((f) => f.key)).toEqual([
        'amount',
        'due',
        'supplier',
      ]);
      for (let i = 0; i < 2; i++) {
        const supplier = cards().find((card) => keyOf(card) === 'supplier')!;
        supplier.querySelector<HTMLButtonElement>('button[aria-label="Move up"]')!.click();
        await settle();
      }
      expect(cards().map(keyOf)).toEqual(['supplier', 'amount', 'due']);
    });

    describe('retrying after the server refused bounds', () => {
      const minMessage = 'min must not exceed max';
      const maxMessage = 'max must not be below min';
      const bounded = {
        ...three,
        fields: three.fields.map((f) => (f.key === 'amount' ? { ...f, min: 10, max: 5 } : f)),
      } as ContentType;
      beforeEach(() => {
        get.mockResolvedValue(bounded);
        update.mockRejectedValueOnce({
          status: 400,
          code: 'VALIDATION_FAILED',
          message: 'Invalid content type',
          details: [
            { path: 'fields.1.min', message: minMessage },
            { path: 'fields.1.max', message: maxMessage },
          ],
        });
        update.mockImplementation(async (_id, body) => ({ ...bounded, ...body, schemaVersion: 2 }));
      });

      it('sends a second save without an edit, and the messages go once it succeeds', async () => {
        await start('admin');
        await clickButton('Save changes');
        expect(cards()[1].textContent).toContain(minMessage);
        expect(cards()[1].textContent).toContain(maxMessage);
        await clickButton('Save changes');
        expect(update).toHaveBeenCalledTimes(2);
        expect(cards()[1].textContent).not.toContain(minMessage);
        expect(cards()[1].textContent).not.toContain(maxMessage);
      });

      it('sends the retry after an edit of max only, and both messages go', async () => {
        await start('admin');
        await clickButton('Save changes');
        await select(cards()[1]);
        const max = panel().querySelector<HTMLInputElement>('input[formcontrolname="max"]')!;
        max.value = '50';
        max.dispatchEvent(new Event('input'));
        await settle();
        expect(cards()[1].textContent).not.toContain(maxMessage);
        expect(cards()[1].textContent).toContain(minMessage);
        await clickButton('Save changes');
        expect(update).toHaveBeenCalledTimes(2);
        expect(update.mock.calls[1][1].fields[1]).toMatchObject({ min: 10, max: 50 });
        expect(cards()[1].textContent).not.toContain(minMessage);
      });

      it('drops the old type’s messages when the field’s type changes', async () => {
        await start('admin');
        await clickButton('Save changes');
        await select(cards()[1]);
        expect(cards()[1].textContent).toContain(minMessage);
        panel().querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
        await settle();
        [...document.querySelectorAll<HTMLElement>('mat-option')]
          .find((o) => o.textContent?.trim() === 'Text')!
          .click();
        await settle();
        expect(cards()[1].textContent).not.toContain(minMessage);
        expect(cards()[1].textContent).not.toContain(maxMessage);
      });
    });

    it('ignores a palette type released outside the canvas', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await dropOnCanvas(dropList('field-palette'), 3, 1, 'radio', false);
      expect(cards()).toHaveLength(3);
    });

    it('keeps a server message on a field through reselection and the preview, until the value changes', async () => {
      const message = 'Default value must be at least 0';
      get.mockResolvedValue({
        ...three,
        fields: three.fields.map((f) =>
          f.key === 'amount' ? { ...f, min: 0, defaultValue: -5 } : f,
        ),
      } as ContentType);
      update.mockRejectedValue({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'Invalid content type',
        details: [{ path: 'fields.1.defaultValue', message }],
      });
      await start('admin');
      expect(cards()[0].getAttribute('aria-current')).toBe('true');
      await clickButton('Save changes');
      const panelError = () => panel().querySelector('mat-error')?.textContent ?? '';
      expect(cards()[1].textContent).toContain(message);
      await select(cards()[1]);
      expect(panelError()).toContain(message);
      await select(cards()[0]);
      expect(cards()[1].textContent).toContain(message);
      await select(cards()[1]);
      expect(panelError()).toContain(message);
      await clickButton('Preview');
      await clickButton('Fields');
      expect(cards()[1].textContent).toContain(message);
      await select(cards()[1]);
      expect(panelError()).toContain(message);
      const input = panel().querySelector<HTMLInputElement>(
        'input[formcontrolname="defaultValue"]',
      )!;
      input.value = '5';
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(cards()[1].textContent).not.toContain(message);
      expect(panelError()).not.toContain(message);
    });

    it('keeps focus on the moved card’s button, or on its other one at an end', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      const button = (card: HTMLElement, name: string) =>
        card.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
      button(cards()[0], 'Move down').click();
      await settle();
      expect(keyOf(cards()[1])).toBe('supplier');
      expect(document.activeElement).toBe(button(cards()[1], 'Move down'));
      button(cards()[1], 'Move down').click();
      await settle();
      expect(keyOf(cards()[2])).toBe('supplier');
      expect(button(cards()[2], 'Move down').disabled).toBe(true);
      expect(document.activeElement).toBe(button(cards()[2], 'Move up'));
      button(cards()[2], 'Move up').click();
      await settle();
      expect(document.activeElement).toBe(button(cards()[1], 'Move up'));
    });

    it('moves focus to the next field after Remove, and to the palette when none is left', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      const remove = (card: HTMLElement) =>
        card.querySelector<HTMLButtonElement>('button[aria-label="Remove field"]')!.click();
      remove(cards()[1]);
      await settle();
      expect(labelOf(cards()[1])).toBe('Due');
      expect(document.activeElement).toBe(cards()[1].querySelector('button.select-field'));
      expect(cards()[1].getAttribute('aria-current')).toBe('true');
      remove(cards()[1]);
      await settle();
      expect(document.activeElement).toBe(cards()[0].querySelector('button.select-field'));
      remove(cards()[0]);
      await settle();
      expect(cards()).toHaveLength(0);
      const palette = [
        host().querySelector('.palette-list button'),
        host().querySelector('button.palette-menu'),
      ];
      expect(palette).toContain(document.activeElement);
    });

    it('selects a field when its select button gets focus, not when another card button does', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      cards()[2].querySelector<HTMLButtonElement>('button[aria-label="Move up"]')!.focus();
      await settle();
      expect(cards()[0].getAttribute('aria-current')).toBe('true');
      cards()[2].querySelector<HTMLButtonElement>('button.select-field')!.focus();
      await settle();
      expect(cards()[2].getAttribute('aria-current')).toBe('true');
      expect(labelInput().value).toBe('Due');
    });

    it('describes a card’s select button by its type line and its errors', async () => {
      await start('admin', null);
      await clickButton('Create');
      const button = cards()[0].querySelector('button.select-field')!;
      const described = (button.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => host().querySelector(`#${id}`)?.textContent?.trim());
      expect(described[0]).toContain('Text');
      expect(described).toContain('Label is required');
    });

    it('ignores a drag that ends where it started', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await dropOnCanvas(dropList('field-canvas'), 1, 1, three.fields[1]);
      expect(cards().map(keyOf)).toEqual(['supplier', 'amount', 'due']);
      expect(host().querySelector('.schema-banner')).toBeNull();
    });

    it('edits the selected field in the properties panel', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      expect(cards()[0].getAttribute('aria-current')).toBe('true');
      expect(labelInput().value).toBe('Supplier');
      await select(cards()[1]);
      expect(cards()[1].getAttribute('aria-current')).toBe('true');
      expect(cards()[0].getAttribute('aria-current')).toBeNull();
      expect(labelInput().value).toBe('Amount');
      expect(
        panel().querySelector<HTMLInputElement>('mat-checkbox input[type="checkbox"]')?.checked,
      ).toBe(true);
      expect(panel().querySelector('input[formcontrolname="min"]')).not.toBeNull();
      await typeLabel(cards()[1], 'Total');
      expect(cards().map(labelOf)).toEqual(['Supplier', 'Total', 'Due']);
    });

    it('selects a neighbour when the selected field is removed', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await select(cards()[1]);
      cards()[1].querySelector<HTMLButtonElement>('button[aria-label="Remove field"]')!.click();
      await settle();
      expect(cards().map(keyOf)).toEqual(['supplier', 'due']);
      expect(cards()[1].getAttribute('aria-current')).toBe('true');
      expect(labelInput().value).toBe('Due');
    });

    it('previews the current fields as the record form people fill in', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await typeLabel(cards()[0], 'Vendor');
      await clickButton('Preview');
      const tab = host().querySelector('[role="tab"][aria-selected="true"]');
      expect(tab?.textContent?.trim()).toBe('Preview');
      const preview = host().querySelector<HTMLElement>('[role="tabpanel"]')!;
      expect(preview.querySelector('app-metadata-form')).not.toBeNull();
      const labels = [...preview.querySelectorAll('mat-label')].map((l) => l.textContent?.trim());
      expect(labels).toEqual(['Vendor', 'Amount', 'Due']);
      expect(preview.querySelector('input[type="date"]')).not.toBeNull();
      expect(cards()).toHaveLength(0);
      await clickButton('Fields');
      expect(cards().map(labelOf)).toEqual(['Vendor', 'Amount', 'Due']);
    });

    it('does not save when Enter is pressed in a preview input', async () => {
      get.mockResolvedValue(three);
      await start('admin');
      await clickButton('Preview');
      const input = host().querySelector<HTMLInputElement>('[role="tabpanel"] input')!;
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
    });

    it('moves between the tabs with the arrow keys', async () => {
      await start('admin', null);
      const fieldsTab = host().querySelector<HTMLElement>('#builder-tab-fields')!;
      fieldsTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await settle();
      expect(host().querySelector('#builder-tab-preview')?.getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(host().querySelector('#builder-tab-fields')?.getAttribute('tabindex')).toBe('-1');
    });

    describe('schema-version banner', () => {
      const banner = () =>
        host().querySelector('.schema-banner > span')?.textContent?.replace(/\s+/g, ' ').trim();

      it('keeps its live region in the page and only fills or empties it', async () => {
        get.mockResolvedValue(three);
        await start('admin');
        const region = host().querySelector('.schema-status');
        expect(region?.getAttribute('role')).toBe('status');
        expect(region?.textContent?.trim()).toBe('');
        await typeLabel(cards()[0], 'Vendor');
        expect(host().querySelector('.schema-status')).toBe(region);
        expect(region?.textContent).toContain('Saving changes creates schema version 2');
        await typeLabel(cards()[0], 'Supplier');
        expect(host().querySelector('.schema-status')).toBe(region);
        expect(region?.textContent?.trim()).toBe('');
      });

      it('is absent while the saved type is unchanged', async () => {
        get.mockResolvedValue({ ...three, schemaVersion: 2 });
        await start('admin');
        expect(banner()).toBeUndefined();
      });

      it('appears when fields change, names both versions, and goes when the change is undone', async () => {
        get.mockResolvedValue({ ...three, schemaVersion: 2 });
        await start('admin');
        await typeLabel(cards()[0], 'Vendor');
        expect(banner()).toBe(
          'Saving changes creates schema version 3; existing records keep version 2.',
        );
        await typeLabel(cards()[0], 'Supplier');
        expect(banner()).toBeUndefined();
      });

      it('appears for a reordered field too, and goes once saved', async () => {
        get.mockResolvedValue(three);
        update.mockImplementation(async (_id, body) => ({ ...three, ...body, schemaVersion: 2 }));
        await start('admin');
        cards()[0].querySelector<HTMLButtonElement>('button[aria-label="Move down"]')!.click();
        await settle();
        expect(banner()).toContain('creates schema version 2; existing records keep version 1');
        await clickButton('Save changes');
        expect(update).toHaveBeenCalledOnce();
        expect(banner()).toBeUndefined();
      });

      it('does not appear for a change of name only', async () => {
        get.mockResolvedValue(three);
        await start('admin');
        setName('Supplier invoice');
        await settle();
        expect(banner()).toBeUndefined();
      });

      it('never appears for a new type', async () => {
        await start('admin', null);
        await typeLabel(cards()[0], 'Amount');
        await clickButton('Add Number field');
        expect(banner()).toBeUndefined();
      });
    });
  });
});
