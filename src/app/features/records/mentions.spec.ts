import { HttpErrorResponse } from '@angular/common/http';
import {
  activeMention,
  bodySegments,
  mentionAccessProblem,
  presentPicks,
  sameNameAsOtherPick,
  toCommentBody,
  unlinkPick,
  type MentionPick,
} from './mentions';

const BOB = 'b0b0b0b0b0b0b0b0b0b0b0b0';
const BOBBY = 'b0bb1eb0bb1eb0bb1eb0bb1e';
const MAX = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const bob: MentionPick = { id: BOB, displayName: 'Bob' };
const bobSmith: MentionPick = { id: BOBBY, displayName: 'Bob Smith' };
const max: MentionPick = { id: MAX, displayName: 'Max Member' };
const TOKEN = /@\{user:([0-9a-f]{24})\}/g;

describe('activeMention', () => {
  it('opens on an @ at the start of the text or of a word', () => {
    expect(activeMention('@', 1)).toEqual({ start: 0, query: '' });
    expect(activeMention('Hi @Ma', 6)).toEqual({ start: 3, query: 'Ma' });
    expect(activeMention('(see @bo', 8)).toEqual({ start: 5, query: 'bo' });
  });

  it('does not open inside a word, such as an email address', () => {
    expect(activeMention('mail ada@example', 16)).toBeNull();
  });

  it('allows a name of up to three words, and closes on a line break or a double space', () => {
    expect(activeMention('@Max Mem', 8)).toEqual({ start: 0, query: 'Max Mem' });
    expect(activeMention('@Max ', 5)).toEqual({ start: 0, query: 'Max ' });
    expect(activeMention('@a b c d', 8)).toBeNull();
    expect(activeMention('@Max  x', 7)).toBeNull();
    expect(activeMention('@Max\nnext', 9)).toBeNull();
  });

  it('only looks at the text before the caret', () => {
    expect(activeMention('@Ma and more', 3)).toEqual({ start: 0, query: 'Ma' });
  });

  it('is not a query in or right after a picked name that is still whole', () => {
    expect(activeMention('@Max Member ', 12, [max])).toBeNull();
    expect(activeMention('@Max Member', 4, [max])).toBeNull();
    expect(activeMention('@Max Membe', 10, [max])).toEqual({ start: 0, query: 'Max Membe' });
  });

  it('refuses a query longer than the server accepts', () => {
    const long = `@${'a'.repeat(65)}`;
    expect(activeMention(long, long.length)).toBeNull();
  });
});

describe('toCommentBody', () => {
  it('turns each picked name still present into its token', () => {
    const { body, mentioned } = toCommentBody('Hi @Max Member, see @Bob.', [max, bob]);
    expect(body).toBe(`Hi @{user:${MAX}}, see @{user:${BOB}}.`);
    expect(mentioned).toEqual([max, bob]);
  });

  it('leaves a pick whose name was edited away as plain text, and does not report it', () => {
    const { body, mentioned } = toCommentBody('Hi @Max Membr', [max]);
    expect(body).toBe('Hi @Max Membr');
    expect(mentioned).toEqual([]);
  });

  it('does not match a picked name that runs into a longer word', () => {
    expect(toCommentBody('@Bobby is not Bob', [bob]).body).toBe('@Bobby is not Bob');
  });

  it('prefers the longer of two names that start alike', () => {
    expect(toCommentBody('@Bob Smith and @Bob', [bob, bobSmith]).body).toBe(
      `@{user:${BOBBY}} and @{user:${BOB}}`,
    );
  });

  it('escapes a literal @{ so typed or pasted text can never become a token', () => {
    const forged = `@{user:${BOB}} and @@{user:${MAX}}`;
    const { body, mentioned } = toCommentBody(forged, []);
    expect(body).toBe(`@ {user:${BOB}} and @@ {user:${MAX}}`);
    expect([...body.matchAll(TOKEN)]).toHaveLength(0);
    expect(mentioned).toEqual([]);
  });

  it('escapes a literal @{ next to a real pick without touching the pick', () => {
    const { body } = toCommentBody(`@Bob @{user:${MAX}}`, [bob]);
    expect([...body.matchAll(TOKEN)].map((m) => m[1])).toEqual([BOB]);
  });

  it('ignores a pick whose id is not a user id', () => {
    const odd: MentionPick = { id: 'not-an-id', displayName: 'Odd' };
    expect(toCommentBody('@Odd', [odd])).toEqual({ body: '@Odd', mentioned: [] });
  });
});

describe('sameNameAsOtherPick', () => {
  it('flags another person with the same visible name', () => {
    const twin: MentionPick = { id: MAX, displayName: 'Bob' };
    expect(sameNameAsOtherPick(twin, [bob])).toBe(true);
  });

  it('allows the same person again and people with other names', () => {
    expect(sameNameAsOtherPick(bob, [bob])).toBe(false);
    expect(sameNameAsOtherPick(bobSmith, [bob])).toBe(false);
  });
});

describe('unlinkPick', () => {
  it('drops the @ from every occurrence of the removed pick, and says where', () => {
    expect(unlinkPick('Hi @Bob, and @Bob.', [bob], BOB)).toEqual({
      text: 'Hi Bob, and Bob.',
      removed: [3, 13],
    });
  });

  it('leaves other picks alone, including a longer name that starts alike', () => {
    expect(unlinkPick('@Bob Smith and @Bob', [bob, bobSmith], BOB)).toEqual({
      text: '@Bob Smith and Bob',
      removed: [15],
    });
  });

  it('leaves typed text that is no whole picked name alone', () => {
    expect(unlinkPick('@Bobby and @Bo', [bob], BOB)).toEqual({
      text: '@Bobby and @Bo',
      removed: [],
    });
  });

  it('keeps a removed name from becoming a later same-named pick’s token', () => {
    const { text } = unlinkPick('@Bob asked', [bob], BOB);
    const twin: MentionPick = { id: MAX, displayName: 'Bob' };
    expect(toCommentBody(`${text} @Bob`, [twin]).body).toBe(`Bob asked @{user:${MAX}}`);
  });
});

describe('presentPicks', () => {
  it('drops the picks whose name is no longer whole', () => {
    expect(presentPicks('@Max Membe and @Bob', [max, bob])).toEqual([bob]);
  });
});

describe('bodySegments', () => {
  it('splits a body into text and mentions named from the view', () => {
    expect(
      bodySegments(`Hi @{user:${MAX}}!`, [
        { type: 'user', id: MAX, displayName: 'Max Member', active: true },
      ]),
    ).toEqual([
      { kind: 'text', text: 'Hi ' },
      { kind: 'mention', id: MAX, name: 'Max Member', active: true },
      { kind: 'text', text: '!' },
    ]);
  });

  it('renders a token the view does not describe as an inactive "Former user"', () => {
    expect(bodySegments(`@{user:${BOB}}`)).toEqual([
      { kind: 'mention', id: BOB, name: 'Former user', active: false },
    ]);
  });

  it('keeps anything that is not a whole token as text', () => {
    expect(bodySegments('@{user:123} @{department:x} @Bob')).toEqual([
      { kind: 'text', text: '@{user:123} @{department:x} @Bob' },
    ]);
  });
});

describe('mentionAccessProblem', () => {
  const refusal = (body: unknown) =>
    new HttpErrorResponse({ status: 400, error: body, url: '/api/v1/records/r/comments' });

  it('reads the refused people and whether the caller may grant', () => {
    expect(
      mentionAccessProblem(
        refusal({
          statusCode: 400,
          code: 'MENTION_NO_ACCESS',
          message: 'Some mentioned people cannot see this record',
          details: {
            mentions: [
              { id: BOB, reason: 'no_access' },
              { id: MAX, reason: 'unavailable' },
            ],
            canGrant: true,
          },
        }),
      ),
    ).toEqual({
      mentions: [
        { id: BOB, reason: 'no_access' },
        { id: MAX, reason: 'unavailable' },
      ],
      canGrant: true,
    });
  });

  it('survives malformed details, and treats an unknown reason as unavailable', () => {
    expect(
      mentionAccessProblem(
        refusal({
          code: 'MENTION_NO_ACCESS',
          message: 'x',
          details: { mentions: [{ id: BOB, reason: 'weird' }, 'junk', { reason: 'no_access' }] },
        }),
      ),
    ).toEqual({ mentions: [{ id: BOB, reason: 'unavailable' }], canGrant: false });
    expect(
      mentionAccessProblem(refusal({ code: 'MENTION_NO_ACCESS', message: 'x', details: [] })),
    ).toEqual({ mentions: [], canGrant: false });
  });

  it('is null for any other error', () => {
    expect(mentionAccessProblem(refusal({ code: 'MENTION_SELF', message: 'x' }))).toBeNull();
    expect(mentionAccessProblem(new Error('boom'))).toBeNull();
  });
});
