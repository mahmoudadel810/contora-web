import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, Session } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';
import { ContentTypeEditorPage } from './content-type-editor-page';

const LABEL = 'Suggest field values from uploaded files (AI)';

const type = (overrides: Partial<ContentType> = {}): ContentType => ({
  id: 't1',
  name: 'Invoice',
  description: '',
  fields: [{ key: 'supplier', label: 'Supplier', type: 'text', required: false }],
  schemaVersion: 1,
  status: 'active',
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-01T09:00:00.000Z',
  ...overrides,
});

describe('ContentTypeEditorPage AI toggle', () => {
  let fixture: ComponentFixture<ContentTypeEditorPage>;
  const api = {
    get: vi.fn<ContentTypesApi['get']>(),
    update: vi.fn<ContentTypesApi['update']>(),
    create: vi.fn<ContentTypesApi['create']>(),
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const toggle = () =>
    [...host().querySelectorAll('mat-checkbox')].find((box) => box.textContent?.includes(LABEL)) as
      HTMLElement | undefined;
  const save = async () => {
    const button = [...host().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Save changes',
    );
    button?.click();
    await settle();
  };

  async function open(loaded: ContentType): Promise<void> {
    api.get.mockResolvedValue(loaded);
    api.update.mockImplementation(async (_id, body) => ({ ...loaded, ...body }) as ContentType);
    TestBed.inject(SessionStore).start({
      user: { id: 'u1', email: 'a@x.test', displayName: 'Ada', role: 'admin' },
      tenant: { id: 'x', name: 'Acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    fixture = TestBed.createComponent(ContentTypeEditorPage);
    fixture.componentRef.setInput('id', 't1');
    fixture.detectChanges();
    await settle();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [ContentTypeEditorPage],
      providers: [
        provideRouter([]),
        { provide: ContentTypesApi, useValue: api },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    });
  });

  it('shows the toggle with an accessible name and the loaded value', async () => {
    await open(type({ aiExtraction: true }));
    const input = toggle()?.querySelector('input[type=checkbox]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.checked).toBe(true);
  });

  it('saves the toggle turned on', async () => {
    await open(type({ aiExtraction: false }));
    (toggle()?.querySelector('input[type=checkbox]') as HTMLInputElement).click();
    await settle();
    await save();
    expect(api.update).toHaveBeenCalledWith('t1', expect.objectContaining({ aiExtraction: true }));
  });

  it('sends the flag off when the server knows it', async () => {
    await open(type({ aiExtraction: true }));
    (toggle()?.querySelector('input[type=checkbox]') as HTMLInputElement).click();
    await settle();
    await save();
    expect(api.update).toHaveBeenCalledWith('t1', expect.objectContaining({ aiExtraction: false }));
  });

  it('leaves the key out for a server without the feature, whose schema is strict', async () => {
    await open(type());
    await save();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('aiExtraction');
  });
});
