import { Marked, type Tokens } from 'marked';

const APP_LINK =
  /^\/(records\/[a-f0-9]{24}|records\/new\?folderId=[a-f0-9]{24}|repository(\/[a-f0-9]{24})?|content-types\/[a-f0-9]{24}|search\?[A-Za-z0-9=&%._~-]*)$/;

export function isAllowedAppLink(href: string): boolean {
  return APP_LINK.test(href);
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function isInlineLink(token: Tokens.Link): boolean {
  return token.raw.startsWith('[') && token.raw.endsWith(')');
}

const answers = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    link(token) {
      const text = this.parser.parseInline(token.tokens);
      if (!isInlineLink(token) || !isAllowedAppLink(token.href)) return text;
      return `<a href="${escapeHtml(token.href)}">${text}</a>`;
    },
    image() {
      return '';
    },
    html() {
      return '';
    },
  },
});

export function renderAnswer(markdown: string): string {
  return answers.parse(markdown, { async: false });
}
