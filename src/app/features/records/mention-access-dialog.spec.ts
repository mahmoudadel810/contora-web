import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MentionAccessDialog, type MentionAccessData } from './mention-access-dialog';

const BOB = 'b0b0b0b0b0b0b0b0b0b0b0b0';
const SUE = 'cccccccccccccccccccccccc';

describe('MentionAccessDialog', () => {
  let fixture: ComponentFixture<MentionAccessDialog>;
  let backend: HttpTestingController;
  const ref = { close: vi.fn() };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const button = (label: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };

  async function open(data: MentionAccessData): Promise<void> {
    TestBed.configureTestingModule({
      imports: [MentionAccessDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: ref },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MentionAccessDialog);
    await settle();
  }

  beforeEach(() => vi.resetAllMocks());
  afterEach(() => backend.verify());

  it('offers an admin to give access, one click per person, then closes to post again', async () => {
    await open({
      recordId: 'r1',
      canGrant: true,
      people: [{ id: BOB, name: 'Bob Builder', reason: 'no_access' }],
    });
    expect(text()).toContain(
      "Bob Builder can't see this record. Give Bob Builder View access to it?",
    );
    button('Give access to Bob Builder')!.click();
    await settle();
    const put = backend.expectOne({ method: 'PUT', url: '/api/v1/access/grants' });
    expect(put.request.body).toEqual({
      userId: BOB,
      targetType: 'record',
      targetId: 'r1',
      level: 'view',
    });
    expect(ref.close).not.toHaveBeenCalled();
    put.flush({});
    await settle();
    expect(ref.close).toHaveBeenCalledWith({ removed: [], granted: [BOB] });
  });

  it('tells a member to ask an admin, and offers only to remove the mention', async () => {
    await open({
      recordId: 'r1',
      canGrant: false,
      people: [{ id: BOB, name: 'Bob Builder', reason: 'no_access' }],
    });
    expect(text()).toContain(
      "Bob Builder can't see this record. Ask an admin to give access, or remove the mention.",
    );
    expect(button('Give access to Bob Builder')).toBeNull();
    button('Remove mention of Bob Builder')!.click();
    await settle();
    expect(ref.close).toHaveBeenCalledWith({ removed: [BOB], granted: [] });
  });

  it('never offers a grant for someone who cannot be mentioned at all', async () => {
    await open({
      recordId: 'r1',
      canGrant: true,
      people: [{ id: SUE, name: 'Sue', reason: 'unavailable' }],
    });
    expect(text()).toContain("Sue can't be mentioned.");
    expect(button('Give access to Sue')).toBeNull();
    expect(button('Remove mention of Sue')).not.toBeNull();
  });

  it('closes only once everybody is dealt with', async () => {
    await open({
      recordId: 'r1',
      canGrant: true,
      people: [
        { id: BOB, name: 'Bob Builder', reason: 'no_access' },
        { id: SUE, name: 'Sue', reason: 'unavailable' },
      ],
    });
    button('Remove mention of Sue')!.click();
    await settle();
    expect(ref.close).not.toHaveBeenCalled();
    expect(text()).toContain('Mention of Sue removed');
    button('Give access to Bob Builder')!.click();
    await settle();
    backend.expectOne({ method: 'PUT', url: '/api/v1/access/grants' }).flush({});
    await settle();
    expect(ref.close).toHaveBeenCalledWith({ removed: [SUE], granted: [BOB] });
  });

  it('shows the server message when the grant fails, and stays open', async () => {
    await open({
      recordId: 'r1',
      canGrant: true,
      people: [{ id: BOB, name: 'Bob Builder', reason: 'no_access' }],
    });
    button('Give access to Bob Builder')!.click();
    await settle();
    backend
      .expectOne({ method: 'PUT', url: '/api/v1/access/grants' })
      .flush(
        { statusCode: 403, code: 'FORBIDDEN', message: 'You may not manage access' },
        { status: 403, statusText: 'Forbidden' },
      );
    await settle();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'You may not manage access',
    );
    expect(ref.close).not.toHaveBeenCalled();
    expect(button('Give access to Bob Builder')).not.toBeNull();
  });

  it('moves focus to the next person’s action and announces what happened in one live region', async () => {
    await open({
      recordId: 'r1',
      canGrant: false,
      people: [
        { id: SUE, name: 'Sue', reason: 'unavailable' },
        { id: BOB, name: 'Bob Builder', reason: 'no_access' },
      ],
    });
    expect(el().querySelectorAll('[role="status"]')).toHaveLength(1);
    button('Remove mention of Sue')!.click();
    await settle();
    await settle();
    expect(el().querySelector('[role="status"]')?.textContent).toContain('Mention of Sue removed');
    expect(el().querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(document.activeElement).toBe(button('Remove mention of Bob Builder'));
  });

  it('never shows a raw id for a person the composer could not name', async () => {
    await open({
      recordId: 'r1',
      canGrant: false,
      people: [{ id: BOB, name: null, reason: 'no_access' }],
    });
    expect(text()).toContain("This person can't see this record.");
    expect(text()).not.toContain(BOB);
  });
});
