const nodeFs = 'node:fs';
let scss = '';
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ nodeFs)) as {
    readFileSync(path: string, encoding: 'utf8'): string;
  };
  scss = fs.readFileSync('src/styles/_tokens.scss', 'utf8');
});

function role(name: string): { light: string; dark: string } {
  const match = new RegExp(
    `--ct-${name}:\\s*(?:light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)|(#[0-9a-f]{6}));`,
    'i',
  ).exec(scss);
  if (!match) throw new Error(`token --ct-${name} not found`);
  return match[3] ? { light: match[3], dark: match[3] } : { light: match[1], dark: match[2] };
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('design tokens', () => {
  it('computes the WCAG ratio of a known pair', () => {
    expect(ratio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });

  const text: [string, string][] = [
    ['color-text', 'color-surface'],
    ['color-text-secondary', 'color-surface-sunken'],
    ['color-text-secondary', 'color-surface-container-high'],
    ['color-on-primary', 'color-primary'],
    ['color-primary-text', 'color-surface'],
    ['color-on-danger', 'color-danger'],
    ['color-danger', 'color-surface'],
    ['color-on-primary-soft', 'color-surface-selected'],
    ['color-b-side-text', 'color-b-side-bg'],
    ['color-b-side-muted', 'color-b-side-bg'],
    ['side-new-fg', 'side-new-bg'],
  ];
  for (const [fg, bg] of text) {
    for (const theme of ['light', 'dark'] as const) {
      it(`--ct-${fg} on --ct-${bg} reaches 4.5:1 in ${theme}`, () => {
        expect(ratio(role(fg)[theme], role(bg)[theme])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  for (const [fg, bg] of [
    ['color-control-border', 'color-bg'],
    ['color-focus', 'color-bg'],
  ] as const) {
    for (const theme of ['light', 'dark'] as const) {
      it(`--ct-${fg} on --ct-${bg} reaches 3:1 in ${theme} (non-text)`, () => {
        expect(ratio(role(fg)[theme], role(bg)[theme])).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
