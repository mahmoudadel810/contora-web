import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, type ParamMap } from '@angular/router';
import { BehaviorSubject, of, type Observable } from 'rxjs';
import type { MentionRef, RecordCommentItem } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';
import { CommentsPanel } from './comments-panel';
import type { MentionAccessData, MentionAccessResult } from './mention-access-dialog';
import { MENTION_DEBOUNCE_MS } from './mention-input';

const comment = (id: string, body: string, mentions: MentionRef[] = []): RecordCommentItem => ({
  id,
  body,
  mentions,
  author: { id: 'u1', displayName: 'Ada' },
  createdAt: '2026-09-28T10:00:00.000Z',
});

const BOB = 'b0b0b0b0b0b0b0b0b0b0b0b0';

describe('CommentsPanel', () => {
  let fixture: ComponentFixture<CommentsPanel>;
  let backend: HttpTestingController;
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  let query: BehaviorSubject<ParamMap>;
  let dialogResult: MentionAccessResult | undefined;
  const dialog = {
    open: vi.fn<
      (
        component: unknown,
        config: { data: MentionAccessData },
      ) => { afterClosed: () => Observable<MentionAccessResult | undefined> }
    >(),
  };

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    vi.resetAllMocks();
    dialog.open.mockImplementation(() => ({ afterClosed: () => of(dialogResult) }));
    dialogResult = undefined;
    query = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [CommentsPanel],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotifyService, useValue: notify },
        { provide: MatDialog, useValue: dialog },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: query,
            snapshot: {
              get queryParamMap() {
                return query.value;
              },
            },
          },
        },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CommentsPanel);
    fixture.componentRef.setInput('recordId', 'a');
    await settle();
  });

  afterEach(() => backend.verify());

  it('shows the comments of the record', async () => {
    backend.expectOne('/api/v1/records/a/comments').flush([comment('1', 'First note')]);
    await settle();
    expect(text()).toContain('Comments (1)');
    expect(text()).toContain('First note');
  });

  it('ignores a late answer for the previous record', async () => {
    const first = backend.expectOne('/api/v1/records/a/comments');
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    backend.expectOne('/api/v1/records/b/comments').flush([comment('2', 'Note on B')]);
    await settle();
    first.flush([comment('1', 'Note on A')]);
    await settle();
    expect(text()).toContain('Note on B');
    expect(text()).not.toContain('Note on A');
  });

  it('posts to the record it was written on and reloads that record, even after moving on', async () => {
    backend.expectOne('/api/v1/records/a/comments').flush([]);
    await settle();
    const form = (fixture.nativeElement as HTMLElement).querySelector('form')!;
    const box = form.querySelector('textarea')!;
    box.value = 'Note on A';
    box.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    const post = backend.expectOne({ method: 'POST', url: '/api/v1/records/a/comments' });
    expect(post.request.body).toEqual({ body: 'Note on A' });
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    backend.expectOne('/api/v1/records/b/comments').flush([comment('2', 'Note on B')]);
    post.flush(comment('1', 'Note on A'));
    await settle();
    backend.expectOne('/api/v1/records/a/comments').flush([comment('1', 'Note on A')]);
    await settle();
    expect(text()).toContain('Note on B');
    expect(text()).not.toContain('Note on A');
  });

  it('drops the previous record’s comments at once and reports no late failure for it', async () => {
    backend.expectOne('/api/v1/records/a/comments').flush([comment('1', 'Note on A')]);
    await settle();
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    expect(text()).not.toContain('Note on A');
    const second = backend.expectOne('/api/v1/records/b/comments');
    fixture.componentRef.setInput('recordId', 'c');
    await settle();
    second.flush({ statusCode: 500, message: 'Boom' }, { status: 500, statusText: 'Error' });
    backend.expectOne('/api/v1/records/c/comments').flush([]);
    await settle();
    expect(notify.error).not.toHaveBeenCalled();
    expect(text()).toContain('No comments yet.');
  });

  describe('mentions', () => {
    const box = () => (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    const form = () => (fixture.nativeElement as HTMLElement).querySelector('form')!;

    async function type(value: string): Promise<void> {
      box().value = value;
      box().setSelectionRange(value.length, value.length);
      box().dispatchEvent(new Event('input'));
      await settle();
    }

    async function mentionBob(): Promise<void> {
      await type('Hi @Bo');
      await new Promise((resolve) => setTimeout(resolve, MENTION_DEBOUNCE_MS + 20));
      await settle();
      backend
        .expectOne(
          (req) =>
            req.url === '/api/v1/records/a/mentionable-users' && req.params.get('q') === 'Bo',
        )
        .flush({ items: [{ id: BOB, displayName: 'Bob Builder', collaborator: false }] });
      await settle();
      box().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await settle();
      await type(`${box().value}please check`);
    }

    async function submit(): Promise<void> {
      form().dispatchEvent(new Event('submit'));
      await settle();
    }

    const postTo = (id: string) =>
      backend.expectOne({ method: 'POST', url: `/api/v1/records/${id}/comments` });

    beforeEach(async () => {
      backend.expectOne('/api/v1/records/a/comments').flush([]);
      await settle();
    });

    it('renders mentions in comments as chips named from the view', async () => {
      fixture.componentRef.setInput('recordId', 'b');
      await settle();
      backend
        .expectOne('/api/v1/records/b/comments')
        .flush([
          comment('1', `Thanks @{user:${BOB}}!`, [
            { type: 'user', id: BOB, displayName: 'Bob Builder', active: true },
          ]),
        ]);
      await settle();
      const chip = (fixture.nativeElement as HTMLElement).querySelector('.comments .mention')!;
      expect(chip.textContent).toBe('@Bob Builder');
      expect(text()).toContain('Thanks @Bob Builder!');
      expect(text()).not.toContain('@{user:');
    });

    it('posts a pick as its token and clears the composer', async () => {
      await mentionBob();
      expect(text()).toContain('Will notify: Bob Builder');
      await submit();
      const post = postTo('a');
      expect(post.request.body).toEqual({ body: `Hi @{user:${BOB}} please check` });
      post.flush(comment('1', `Hi @{user:${BOB}} please check`));
      await settle();
      backend.expectOne('/api/v1/records/a/comments').flush([]);
      await settle();
      expect(box().value).toBe('');
      expect(text()).not.toContain('Will notify');
    });

    it('shows MENTION_SELF under the composer with the server message, and keeps the text', async () => {
      await type('Note');
      await submit();
      postTo('a').flush(
        { statusCode: 400, code: 'MENTION_SELF', message: 'You cannot mention yourself' },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
      ).toContain('You cannot mention yourself');
      expect(notify.error).not.toHaveBeenCalled();
      expect(box().value).toBe('Note');
      await type('Note 2');
      expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).toBeNull();
    });

    it('shows MENTION_LIMIT_EXCEEDED and RATE_LIMITED under the composer too', async () => {
      await type('Note');
      await submit();
      postTo('a').flush(
        {
          statusCode: 400,
          code: 'MENTION_LIMIT_EXCEEDED',
          message: 'At most 50 people can be mentioned',
          details: { max: 50 },
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();
      expect(text()).toContain('At most 50 people can be mentioned');
      await submit();
      postTo('a').flush(
        { statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests, try again later' },
        { status: 429, statusText: 'Too Many Requests' },
      );
      await settle();
      expect(text()).toContain('Too many requests, try again later');
      expect(notify.error).not.toHaveBeenCalled();
    });

    it('explains MENTION_NO_ACCESS with the picked name, and posts again without the removed mention', async () => {
      await mentionBob();
      dialogResult = { removed: [BOB], granted: [] };
      await submit();
      postTo('a').flush(
        {
          statusCode: 400,
          code: 'MENTION_NO_ACCESS',
          message: 'Some people cannot be mentioned',
          details: { mentions: [{ id: BOB, reason: 'unavailable' }], canGrant: false },
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();
      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(dialog.open.mock.calls[0][1].data).toEqual({
        recordId: 'a',
        canGrant: false,
        people: [{ id: BOB, reason: 'unavailable', name: 'Bob Builder' }],
      });
      const again = postTo('a');
      expect(again.request.body).toEqual({ body: 'Hi Bob Builder please check' });
      again.flush(comment('1', 'Hi Bob Builder please check'));
      await settle();
      backend.expectOne('/api/v1/records/a/comments').flush([]);
      await settle();
      expect(notify.error).not.toHaveBeenCalled();
    });

    it('keeps the comment unsent when the mention dialog is cancelled', async () => {
      await mentionBob();
      await submit();
      postTo('a').flush(
        {
          statusCode: 400,
          code: 'MENTION_NO_ACCESS',
          message: 'Some people cannot be mentioned',
          details: { mentions: [{ id: BOB, reason: 'unavailable' }], canGrant: false },
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();
      backend.expectNone({ method: 'POST', url: '/api/v1/records/a/comments' });
      expect(box().value).toBe('Hi @Bob Builder please check');
      expect(text()).toContain('Will notify: Bob Builder');
    });
  });

  describe('deep link ?comment=', () => {
    it('highlights the comment it names', async () => {
      query.next(convertToParamMap({ comment: '2' }));
      backend
        .expectOne('/api/v1/records/a/comments')
        .flush([comment('1', 'First'), comment('2', 'Second')]);
      await settle();
      const item = (fixture.nativeElement as HTMLElement).querySelector('#comment-2')!;
      expect(item.classList).toContain('highlight');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('#comment-1')!.classList,
      ).not.toContain('highlight');
      expect(text()).not.toContain('Comment not found');
    });

    it('says so when the record has no such comment, after loading the list once more', async () => {
      query.next(convertToParamMap({ comment: 'gone' }));
      backend.expectOne('/api/v1/records/a/comments').flush([comment('1', 'First')]);
      await settle();
      expect(text()).not.toContain('Comment not found');
      backend.expectOne('/api/v1/records/a/comments').flush([comment('1', 'First')]);
      await settle();
      expect(text()).toContain('Comment not found');
      backend.expectNone('/api/v1/records/a/comments');
    });

    it('finds a comment newer than the list of the record already open', async () => {
      backend.expectOne('/api/v1/records/a/comments').flush([comment('1', 'First')]);
      await settle();
      query.next(convertToParamMap({ comment: '9' }));
      await settle();
      backend
        .expectOne('/api/v1/records/a/comments')
        .flush([comment('1', 'First'), comment('9', 'Just mentioned you')]);
      await settle();
      expect(text()).toContain('Just mentioned you');
      expect(text()).not.toContain('Comment not found');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('#comment-9')!.classList,
      ).toContain('highlight');
    });
  });
});
