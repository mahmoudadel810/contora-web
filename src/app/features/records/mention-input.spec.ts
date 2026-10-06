import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { MentionCandidate } from '../../core/models';
import { MENTION_DEBOUNCE_MS, MentionInput } from './mention-input';

const URL = '/api/v1/records/r1/mentionable-users';
const BOB = 'b0b0b0b0b0b0b0b0b0b0b0b0';
const MAX = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const people: MentionCandidate[] = [
  { id: BOB, displayName: 'Bob Builder', collaborator: true },
  { id: MAX, displayName: 'Max Member', collaborator: false },
];
const TOKEN = /@\{user:([0-9a-f]{24})\}/g;

describe('MentionInput', () => {
  let fixture: ComponentFixture<MentionInput>;
  let composer: MentionInput;
  let backend: HttpTestingController;

  const el = () => fixture.nativeElement as HTMLElement;
  const box = () => el().querySelector('textarea')!;
  const options = () => Array.from(el().querySelectorAll<HTMLElement>('[role="option"]'));
  const status = () => el().querySelector('[role="status"]')?.textContent?.trim() ?? '';
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const debounce = async () => {
    await new Promise((resolve) => setTimeout(resolve, MENTION_DEBOUNCE_MS + 20));
    await settle();
  };

  async function type(value: string, caret = value.length): Promise<void> {
    box().value = value;
    box().setSelectionRange(caret, caret);
    box().dispatchEvent(new Event('input'));
    await settle();
  }

  async function press(key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    box().dispatchEvent(event);
    await settle();
    return event;
  }

  const search = (q: string | null): TestRequest =>
    backend.expectOne((req) => req.url === URL && req.params.get('q') === q);

  async function openWith(value: string, q: string | null, answer = people): Promise<void> {
    await type(value);
    await debounce();
    search(q).flush({ items: answer });
    await settle();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [MentionInput],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MentionInput);
    composer = fixture.componentInstance;
    fixture.componentRef.setInput('recordId', 'r1');
    await settle();
  });

  afterEach(() => backend.verify());

  it('has an accessible name', () => {
    expect(el().querySelector('mat-label')?.textContent).toContain('Add a comment');
    expect(box().getAttribute('aria-autocomplete')).toBe('list');
  });

  it('opens the list on @ at the start of a word, after a pause, and announces the count', async () => {
    await type('Hi @');
    expect(el().textContent).toContain('Searching people…');
    backend.expectNone(URL);
    await debounce();
    search(null).flush({ items: people });
    await settle();
    expect(options().map((o) => o.textContent?.trim())).toEqual([
      'Bob Builder, Collaborator',
      'Max Member',
    ]);
    expect(el().querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe(
      'People to mention',
    );
    expect(box().getAttribute('aria-controls')).toBe(el().querySelector('[role="listbox"]')?.id);
    expect(status()).toBe('2 suggestions');
  });

  it('does not open for an @ inside a word', async () => {
    await type('mail ada@exa');
    await debounce();
    backend.expectNone(URL);
    expect(options()).toHaveLength(0);
  });

  it('filters with what follows the @, asking once per pause', async () => {
    await type('@M');
    await type('@Ma');
    await debounce();
    search('Ma').flush({ items: [people[1]] });
    await settle();
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Max Member']);
    expect(status()).toBe('1 suggestion');
  });

  it('ignores a late answer for an earlier query', async () => {
    await type('@B');
    await debounce();
    const first = search('B');
    await type('@Ma');
    await debounce();
    search('Ma').flush({ items: [people[1]] });
    await settle();
    first.flush({ items: [people[0]] });
    await settle();
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Max Member']);
  });

  it('says when nobody matches', async () => {
    await openWith('@zz', 'zz', []);
    expect(el().textContent).toContain('No one with access matches');
    expect(options()).toHaveLength(0);
    expect(status()).toBe('No one with access matches');
  });

  it('offers Retry after a failed search, and searches again', async () => {
    await type('@Bo');
    await debounce();
    search('Bo').flush({ message: 'Boom' }, { status: 500, statusText: 'Error' });
    await settle();
    expect(el().textContent).toContain("Couldn't load people.");
    const retry = Array.from(el().querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Retry',
    )!;
    retry.click();
    await debounce();
    search('Bo').flush({ items: [people[0]] });
    await settle();
    expect(options()).toHaveLength(1);
  });

  it('moves with the arrow keys and picks with Enter', async () => {
    await openWith('Hi @', null);
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    expect(box().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    await press('ArrowDown');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    expect(box().getAttribute('aria-activedescendant')).toBe(options()[1].id);
    await press('ArrowDown');
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    await press('ArrowUp');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    const enter = await press('Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(box().value).toBe('Hi @Max Member ');
    expect(box().selectionStart).toBe('Hi @Max Member '.length);
    expect(options()).toHaveLength(0);
    expect(el().textContent).toContain('Will notify: Max Member');
    expect(composer.picks()).toEqual([{ id: MAX, displayName: 'Max Member' }]);
  });

  it('picks with Tab as well', async () => {
    await openWith('@Bo', 'Bo', [people[0]]);
    const tab = await press('Tab');
    expect(tab.defaultPrevented).toBe(true);
    expect(box().value).toBe('@Bob Builder ');
  });

  it('picks with the pointer', async () => {
    await openWith('@', null);
    options()[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await settle();
    expect(box().value).toBe('@Max Member ');
  });

  it('closes on Escape, keeps the text, and stays closed while the caret is in that @word', async () => {
    await openWith('@Ma', 'Ma');
    const escape = await press('Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(options()).toHaveLength(0);
    expect(box().value).toBe('@Ma');
    await type('@Max');
    await debounce();
    backend.expectNone(URL);
    expect(options()).toHaveLength(0);
  });

  it('does not reopen right after a pick', async () => {
    await openWith('@Ma', 'Ma', [people[1]]);
    await press('Enter');
    await type(`${box().value}thanks`);
    await debounce();
    backend.expectNone(URL);
  });

  it('turns each pick whose name is still present into a token on submit', async () => {
    await openWith('Please check @', null);
    await press('Enter');
    await type(`${box().value}and @`);
    await debounce();
    backend.expectNone(URL);
    await press('ArrowDown');
    await press('Enter');
    expect(composer.serialize()).toEqual({
      body: `Please check @{user:${BOB}} and @{user:${MAX}}`,
      mentioned: [
        { id: BOB, displayName: 'Bob Builder' },
        { id: MAX, displayName: 'Max Member' },
      ],
    });
  });

  it('escapes a literal @{ so typed text never becomes a token', async () => {
    await type(`see @{user:${BOB}}`);
    const { body, mentioned } = composer.serialize();
    expect(body).toBe(`see @ {user:${BOB}}`);
    expect([...body.matchAll(TOKEN)]).toHaveLength(0);
    expect(mentioned).toEqual([]);
  });

  it('removes a whole picked name, and its pick, with one Backspace', async () => {
    await openWith('Hi @Bo', 'Bo', [people[0]]);
    await press('Enter');
    await type('Hi @Bob Builder');
    expect(composer.picks()).toHaveLength(1);
    const backspace = await press('Backspace');
    expect(backspace.defaultPrevented).toBe(true);
    expect(box().value).toBe('Hi ');
    expect(composer.picks()).toEqual([]);
    expect(el().textContent).not.toContain('Will notify');
  });

  it('drops a pick once an edit breaks its name', async () => {
    await openWith('@Bo', 'Bo', [people[0]]);
    await press('Enter');
    await type('@Bob Buil');
    expect(composer.picks()).toEqual([]);
    expect(composer.serialize().body).toBe('@Bob Buil');
  });

  it('removes a pick with its chip, keeping the name as plain words without the @', async () => {
    await openWith('@Bo', 'Bo', [people[0]]);
    await press('Enter');
    const remove = el().querySelector<HTMLButtonElement>(
      'button[aria-label="Do not notify Bob Builder"]',
    )!;
    remove.click();
    await settle();
    expect(composer.picks()).toEqual([]);
    expect(box().value).toBe('Bob Builder ');
    expect(composer.serialize().body).toBe('Bob Builder');
  });

  it('refuses a second person with the same name, and says why', async () => {
    const twin: MentionCandidate = { id: MAX, displayName: 'Bob Builder', collaborator: false };
    await openWith('@Bo', 'Bo', [people[0]]);
    await press('Enter');
    await type(`${box().value}and @Bob`);
    await debounce();
    search('Bob').flush({ items: [twin] });
    await settle();
    await press('Enter');
    expect(box().value).toBe('@Bob Builder and @Bob');
    expect(composer.picks()).toEqual([{ id: BOB, displayName: 'Bob Builder' }]);
    expect(el().querySelector('.notice')?.textContent).toContain(
      'Two people share this name — mention one at a time.',
    );
    await type(`${box().value}!`);
    expect(el().querySelector('.notice')).toBeNull();
  });

  it('does not let a later pick take over the text of a removed one', async () => {
    const twin: MentionCandidate = { id: MAX, displayName: 'Bob Builder', collaborator: false };
    await openWith('@Bo', 'Bo', [people[0]]);
    await press('Enter');
    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Do not notify Bob Builder"]')!
      .click();
    await settle();
    await type(`${box().value}and @Bob`);
    await debounce();
    search('Bob').flush({ items: [twin] });
    await settle();
    await press('Enter');
    expect(composer.serialize()).toEqual({
      body: `Bob Builder and @{user:${MAX}}`,
      mentioned: [{ id: MAX, displayName: 'Bob Builder' }],
    });
  });

  it('clears the text and the picks', async () => {
    await openWith('@Bo', 'Bo', [people[0]]);
    await press('Enter');
    composer.clear();
    await settle();
    expect(box().value).toBe('');
    expect(composer.blank()).toBe(true);
    expect(composer.picks()).toEqual([]);
  });
});
