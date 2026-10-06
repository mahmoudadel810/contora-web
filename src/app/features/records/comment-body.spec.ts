import { TestBed } from '@angular/core/testing';
import type { MentionRef } from '../../core/models';
import { CommentBody } from './comment-body';

const MAX = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SUE = 'cccccccccccccccccccccccc';
const GONE = 'dddddddddddddddddddddddd';

function render(body: string, mentions: MentionRef[] = []): HTMLElement {
  const fixture = TestBed.createComponent(CommentBody);
  fixture.componentRef.setInput('body', body);
  fixture.componentRef.setInput('mentions', mentions);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('CommentBody', () => {
  it('renders a mention as a chip-like @Name between the text', () => {
    const el = render(`Hi @{user:${MAX}}, please check`, [
      { type: 'user', id: MAX, displayName: 'Max Member', active: true },
    ]);
    expect(el.textContent).toBe('Hi @Max Member, please check');
    const chip = el.querySelector('.mention')!;
    expect(chip.textContent).toBe('@Max Member');
    expect(chip.classList).not.toContain('inactive');
  });

  it('mutes an inactive user and says so to screen readers', () => {
    const el = render(`@{user:${SUE}}`, [
      { type: 'user', id: SUE, displayName: 'Sue Suspended', active: false },
    ]);
    const chip = el.querySelector('.mention')!;
    expect(chip.classList).toContain('inactive');
    expect(chip.textContent).toBe('@Sue Suspended (inactive)');
  });

  it('shows "Former user" for a token the server did not name', () => {
    const el = render(`Ask @{user:${GONE}}`);
    const chip = el.querySelector('.mention')!;
    expect(chip.textContent).toBe('@Former user');
    expect(chip.classList).toContain('inactive');
  });

  it('shows markup in a body or a name as text, never as HTML', () => {
    const el = render(`<b>bold</b> @{user:${MAX}}`, [
      { type: 'user', id: MAX, displayName: '<img src=x onerror=alert(1)>', active: true },
    ]);
    expect(el.querySelector('b')).toBeNull();
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('<b>bold</b> @<img src=x onerror=alert(1)>');
  });

  it('keeps line breaks and adds no spaces between the pieces', () => {
    const el = render(`one\ntwo @{user:${MAX}}!`, [
      { type: 'user', id: MAX, displayName: 'Max', active: true },
    ]);
    expect(el.textContent).toBe('one\ntwo @Max!');
  });
});
