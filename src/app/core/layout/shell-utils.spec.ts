import { initials, isTypingTarget } from './shell-utils';

describe('initials', () => {
  it('takes the first letters of the first and last name', () => {
    expect(initials('Alice Admin')).toBe('AA');
    expect(initials('bob')).toBe('B');
    expect(initials('  Maria  de la  Cruz ')).toBe('MC');
    expect(initials('élodie durand')).toBe('ÉD');
  });

  it('has a placeholder for no name', () => {
    expect(initials('')).toBe('?');
    expect(initials(null)).toBe('?');
  });
});

describe('isTypingTarget', () => {
  const make = (html: string, selector: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    const el = host.querySelector(selector);
    return { el, done: () => host.remove() };
  };

  it('is true in fields and editable elements', () => {
    for (const [html, selector] of [
      ['<input />', 'input'],
      ['<textarea></textarea>', 'textarea'],
      ['<select></select>', 'select'],
      ['<div contenteditable="true"><b>x</b></div>', 'b'],
      ['<div role="dialog"><button>OK</button></div>', 'button'],
    ]) {
      const { el, done } = make(html, selector);
      expect(isTypingTarget(el)).toBe(true);
      done();
    }
  });

  it('is false on the page itself', () => {
    const { el, done } = make('<main><button>Go</button></main>', 'button');
    expect(isTypingTarget(el)).toBe(false);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    done();
  });
});
