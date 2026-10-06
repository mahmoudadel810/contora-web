import { isBlock, NdjsonDecoder } from './ndjson';

const encode = (text: string) => new TextEncoder().encode(text);

describe('NdjsonDecoder', () => {
  it('decodes several frames that arrive in one chunk', () => {
    const decoder = new NdjsonDecoder();
    const frames = decoder.push(
      '{"type":"delta","origin":"main","text":"Hel"}\n{"type":"delta","origin":"main","text":"lo"}\n',
    );
    expect(frames).toEqual([
      { type: 'delta', origin: 'main', text: 'Hel' },
      { type: 'delta', origin: 'main', text: 'lo' },
    ]);
  });

  it('joins a line split across chunks', () => {
    const decoder = new NdjsonDecoder();
    expect(decoder.push('{"type":"status","ori')).toEqual([]);
    expect(decoder.push('gin":"search","label":"Searching records…"}')).toEqual([]);
    expect(decoder.push('\n')).toEqual([
      { type: 'status', origin: 'search', label: 'Searching records…' },
    ]);
  });

  it('joins a multi-byte character split across byte chunks', () => {
    const bytes = encode('{"type":"delta","origin":"main","text":"مرحبا"}\n');
    const decoder = new NdjsonDecoder();
    const cut = bytes.indexOf(0xd9) + 1;
    expect(decoder.push(bytes.slice(0, cut))).toEqual([]);
    expect(decoder.push(bytes.slice(cut))).toEqual([
      { type: 'delta', origin: 'main', text: 'مرحبا' },
    ]);
  });

  it('decodes a trailing line without a newline at the end', () => {
    const decoder = new NdjsonDecoder();
    expect(decoder.push('{"type":"finish","usage":{"inputTokens":1,"outputTokens":2},')).toEqual(
      [],
    );
    expect(decoder.push('"stopped":false}')).toEqual([]);
    expect(decoder.end()).toEqual([
      { type: 'finish', usage: { inputTokens: 1, outputTokens: 2 }, stopped: false },
    ]);
  });

  it('skips a bad line and goes on with the next', () => {
    const decoder = new NdjsonDecoder();
    const frames = decoder.push(
      'not json\n{"type":"delta","origin":"main"}\n[1,2]\n{"type":"delta","origin":"main","text":"ok"}\n',
    );
    expect(frames).toEqual([{ type: 'delta', origin: 'main', text: 'ok' }]);
  });

  it('ignores frame types it does not know', () => {
    const decoder = new NdjsonDecoder();
    const frames = decoder.push(
      '{"type":"telemetry","x":1}\n{"type":"error","code":"AI_UNAVAILABLE","message":"Try again","retryable":true}\n',
    );
    expect(frames).toEqual([
      { type: 'error', code: 'AI_UNAVAILABLE', message: 'Try again', retryable: true },
    ]);
  });

  it('accepts CRLF line ends and blank lines', () => {
    const decoder = new NdjsonDecoder();
    const frames = decoder.push(
      '\r\n{"type":"session","sessionId":"s","userMessageId":"u","assistantMessageId":"a"}\r\n\n',
    );
    expect(frames).toEqual([
      { type: 'session', sessionId: 's', userMessageId: 'u', assistantMessageId: 'a' },
    ]);
  });

  it('checks the fields each frame type needs', () => {
    const decoder = new NdjsonDecoder();
    const frames = decoder.push(
      [
        '{"type":"tool","origin":"search","callId":"c1","tool":"search_search_records","state":"running","code":null}',
        '{"type":"tool","origin":"search","callId":"c1","tool":"x","state":"exploded","code":null}',
        '{"type":"block","block":{"kind":"notice","id":"n1","tone":"info","text":"Nothing matched"}}',
        '{"type":"block","block":"<img>"}',
        '{"type":"finish","usage":{},"stopped":"yes"}',
      ].join('\n') + '\n',
    );
    expect(frames.map((f) => f.type)).toEqual(['tool', 'block']);
  });

  it('skips block kinds it does not know', () => {
    const decoder = new NdjsonDecoder();
    const frames = decoder.push(
      '{"type":"block","block":{"kind":"iframe","id":"x","src":"https://evil.example"}}\n' +
        '{"type":"block","block":{"kind":"constructor","id":"y"}}\n',
    );
    expect(frames).toEqual([]);
  });

  describe('confirm and plan blocks, which drive what a click may confirm', () => {
    const confirm = {
      kind: 'confirm',
      id: 'b1',
      actionId: 'a1',
      title: 'Rename',
      summary: '',
      changes: [],
      destructive: false,
      needsFile: false,
      reviewEach: false,
      origin: 'user',
      expiresAt: '2099-01-01T00:00:00.000Z',
    };
    const line = (block: unknown) => JSON.stringify({ type: 'block', block }) + '\n';

    it('accepts a complete confirm block', () => {
      expect(new NdjsonDecoder().push(line(confirm))).toHaveLength(1);
    });

    it.each([
      ['actionId', { actionId: undefined }],
      ['destructive', { destructive: undefined }],
      ['destructive as a string', { destructive: 'false' }],
      ['needsFile', { needsFile: null }],
      ['reviewEach', { reviewEach: undefined }],
      ['reviewEach as a number', { reviewEach: 0 }],
      ['confirmLabel as a number', { confirmLabel: 3 }],
    ])('skips a confirm block without a boolean or id: %s', (_name, over) => {
      expect(new NdjsonDecoder().push(line({ ...confirm, ...over }))).toEqual([]);
    });

    it('accepts a confirm block with or without a confirmLabel', () => {
      expect(new NdjsonDecoder().push(line({ ...confirm, confirmLabel: 'trash' }))).toHaveLength(1);
      expect(new NdjsonDecoder().push(line({ ...confirm, confirmLabel: 'later' }))).toHaveLength(1);
    });

    it('accepts a reduced card for a hidden target: id and flags, no title', () => {
      const reduced = {
        kind: 'confirm',
        id: 'b2',
        actionId: 'a2',
        unavailable: true,
        status: 'pending',
        confirmLabel: 'delete',
        destructive: true,
        needsFile: false,
        reviewEach: false,
        origin: 'user',
      };
      expect(isBlock(reduced)).toBe(true);
      expect(new NdjsonDecoder().push(line(reduced))).toHaveLength(1);
      expect(isBlock({ ...reduced, destructive: undefined })).toBe(false);
      expect(isBlock({ ...reduced, unavailable: 'yes' })).toBe(false);
      expect(isBlock({ ...reduced, status: 3 })).toBe(false);
    });

    it('checks stored blocks with the same rules (isBlock)', () => {
      expect(isBlock(confirm)).toBe(true);
      expect(isBlock({ ...confirm, destructive: 'no' })).toBe(false);
      expect(isBlock({ kind: 'unknown', id: 'x' })).toBe(false);
      expect(isBlock(null)).toBe(false);
    });

    it('needs a plan id and a list of steps on a plan block', () => {
      const plan = { kind: 'plan', id: 'p', planId: 'p1', title: 'Plan', steps: [] };
      expect(new NdjsonDecoder().push(line(plan))).toHaveLength(1);
      expect(new NdjsonDecoder().push(line({ ...plan, planId: undefined }))).toEqual([]);
      expect(new NdjsonDecoder().push(line({ ...plan, steps: 'a1' }))).toEqual([]);
    });

    it('checks every step of a plan block and drops the block if one is malformed', () => {
      const step = { actionId: 'a1', step: 1, title: 'Rename', status: 'pending' };
      const plan = (steps: unknown[]) => ({
        kind: 'plan',
        id: 'p',
        planId: 'p1',
        title: 'Plan',
        steps,
      });
      const good = plan([step, { ...step, actionId: 'a2', step: 2 }]);
      expect(new NdjsonDecoder().push(line(good))).toHaveLength(1);
      for (const bad of [
        { ...step, actionId: 7 },
        { ...step, actionId: undefined },
        { ...step, step: '1' },
        { ...step, step: undefined },
        { ...step, status: null },
        'a1',
        null,
      ]) {
        expect(new NdjsonDecoder().push(line(plan([step, bad]))), JSON.stringify(bad)).toEqual([]);
      }
    });
  });

  it('decodes nothing more once ended', () => {
    const decoder = new NdjsonDecoder();
    expect(decoder.end()).toEqual([]);
  });
});
