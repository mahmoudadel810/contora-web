import { isAllowedAppLink, renderAnswer } from './markdown';

const ID = '0123456789abcdef01234567';

describe('isAllowedAppLink', () => {
  it.each([
    `/records/${ID}`,
    `/records/new?folderId=${ID}`,
    '/repository',
    `/repository/${ID}`,
    `/content-types/${ID}`,
    '/search?q=invoice&tag=finance',
    '/search?saved=abc123',
    '/search?q=a%20b',
    '/search?',
  ])('keeps the app path %s', (href) => {
    expect(isAllowedAppLink(href)).toBe(true);
  });

  it.each([
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    'http://localhost:4300/records/' + ID,
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,x',
    'www.evil.example',
    'records/' + ID,
    '/records/' + ID + '/../../x',
    '/records/' + ID.toUpperCase(),
    '/records/123',
    '/records/' + ID + '?x=1',
    '/records/new?folderId=' + ID + '&next=//evil',
    '/repository/' + ID + '/',
    '/content-types/new',
    '/admin',
    '/search?q=<script>',
    '/search?q="x"',
    '/search?q=a b',
    `/records/${ID}\n`,
    '',
  ])('rejects %j', (href) => {
    expect(isAllowedAppLink(href)).toBe(false);
  });
});

describe('renderAnswer', () => {
  it('renders ordinary markdown', () => {
    const html = renderAnswer('**Found** 2 records:\n\n- one\n- two');
    expect(html).toContain('<strong>Found</strong>');
    expect(html).toContain('<li>one</li>');
  });

  it('keeps a link to an allowed app path', () => {
    expect(renderAnswer(`See [Invoice 7](/records/${ID}).`)).toContain(
      `<a href="/records/${ID}">Invoice 7</a>`,
    );
    expect(renderAnswer('[Search](/search?q=a&tag=b)')).toContain(
      '<a href="/search?q=a&amp;tag=b">Search</a>',
    );
    expect(renderAnswer('[Root](/repository)')).toContain('<a href="/repository">Root</a>');
  });

  it.each([
    ['protocol-relative', '[x](//evil.example)'],
    ['backslash', '[x](/\\evil.example)'],
    ['https', '[x](https://evil.example)'],
    ['javascript', '[x](javascript:alert(1))'],
    ['www', '[x](www.evil.example)'],
    ['relative', `[x](records/${ID})`],
  ])('renders a %s link as text', (_name, source) => {
    const html = renderAnswer(source);
    expect(html).not.toContain('<a');
    expect(html).toContain('x');
    expect(html).not.toContain('evil');
    expect(html).not.toContain('javascript');
  });

  it('renders a reference-style link as text, even to an allowed path', () => {
    const bad = renderAnswer('[click][1]\n\n[1]: https://evil.example');
    expect(bad).not.toContain('<a');
    expect(bad).not.toContain('evil');
    expect(bad).toContain('click');
    const good = renderAnswer(`[click][r]\n\n[r]: /records/${ID}`);
    expect(good).not.toContain('<a');
    expect(renderAnswer(`[click]\n\n[click]: /records/${ID}`)).not.toContain('<a');
  });

  it('renders autolinks and bare URLs as text', () => {
    for (const source of [
      '<https://evil.example>',
      'https://evil.example',
      'www.evil.example',
      '<mailto:a@evil.example>',
      'a@evil.example',
    ]) {
      const html = renderAnswer(source);
      expect(html, source).not.toContain('<a');
      expect(html, source).toContain('evil.example');
    }
  });

  it('drops images, also inside a link', () => {
    expect(renderAnswer('![pixel](https://evil.example/p.png)')).not.toMatch(/<img|evil/);
    expect(renderAnswer(`[![p](/x.png)](/records/${ID})`)).not.toContain('<img');
  });

  it('drops raw HTML, as a block and inline', () => {
    const block = renderAnswer('<div onclick="x()">hi</div>\n\nafter');
    expect(block).not.toContain('<div');
    expect(block).toContain('after');
    const inline = renderAnswer('a <img src=x onerror=alert(1)> b <script>alert(1)</script> c');
    expect(inline).not.toMatch(/<img|<script|onerror/);
    expect(inline).toContain('a');
    expect(inline).toContain('c');
    expect(renderAnswer('<a href="https://evil.example">x</a>')).not.toContain('<a');
  });

  it('escapes text so that it can never become markup', () => {
    expect(renderAnswer('5 < 6 & "q"')).toContain('5 &lt; 6 &amp; &quot;q&quot;');
    expect(renderAnswer('`<b>`')).toContain('<code>&lt;b&gt;</code>');
  });

  it('never keeps a title attribute on a link', () => {
    expect(renderAnswer(`[x](/records/${ID} "t\\" onmouseover=\\"y")`)).toBe(
      `<p><a href="/records/${ID}">x</a></p>\n`,
    );
  });
});
