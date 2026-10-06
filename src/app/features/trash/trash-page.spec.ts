import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TrashApi } from '../../core/api/admin.api';
import { SessionStore } from '../../core/auth/session.store';
import type { Trash } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { TrashPage } from './trash-page';

const trash: Trash = {
  folders: [
    {
      id: 'f1',
      name: 'Old',
      deletedAt: '2026-09-28T10:00:00.000Z',
      deletedBy: null,
      folderCount: 1,
      recordCount: 0,
    },
  ],
  records: [],
};

describe('TrashPage', () => {
  let fixture: ComponentFixture<TrashPage>;
  const list = vi.fn<TrashApi['list']>();
  const empty = vi.fn<TrashApi['empty']>();
  const confirm = vi.fn<Dialogs['confirm']>();
  const host = () => fixture.nativeElement as HTMLElement;
  const emptyButton = () =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.includes('Empty trash'));
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [TrashPage],
      providers: [
        { provide: TrashApi, useValue: { list, empty } },
        { provide: Dialogs, useValue: { confirm } },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    });
    TestBed.inject(SessionStore).start({
      user: { id: 'u1', email: 'a@x.test', displayName: 'Ada', role: 'admin' },
      tenant: { id: 't1', name: 'Acme' },
      accessToken: 'token',
    } as Parameters<SessionStore['start']>[0]);
    list.mockResolvedValue(trash);
    fixture = TestBed.createComponent(TrashPage);
    fixture.detectChanges();
    await settle();
  });

  it('offers Empty trash to admins when the trash has items', () => {
    expect(emptyButton()).toBeDefined();
    expect(host().textContent).toContain('Restore them, or purge them permanently.');
  });

  it('hides Empty trash when a reload fails, so it never acts on a stale list', async () => {
    confirm.mockResolvedValue(true);
    empty.mockRejectedValue(new Error('Cannot reach the server'));
    list.mockRejectedValue(new Error('Cannot reach the server'));
    emptyButton()?.click();
    await settle();
    expect(host().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load the trash',
    );
    expect(emptyButton()).toBeUndefined();
  });

  it('disables Empty trash while a reload runs', async () => {
    let finish!: (value: Trash) => void;
    list.mockReturnValue(new Promise<Trash>((resolve) => (finish = resolve)));
    confirm.mockResolvedValue(true);
    empty.mockResolvedValue({ records: 0, versions: 0, blobsReleased: 0 });
    emptyButton()?.click();
    await settle();
    expect(emptyButton()?.disabled).toBe(true);
    finish(trash);
    await settle();
    expect(emptyButton()?.disabled).toBe(false);
  });
});
