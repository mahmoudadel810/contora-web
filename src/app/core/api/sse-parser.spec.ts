import { SseParser } from './sse-parser';

describe('SseParser', () => {
  it('dispatches a named frame on the blank line', () => {
    const parser = new SseParser();
    expect(parser.push('event: unread\ndata: {"unread":3}\n\n')).toEqual([
      { event: 'unread', data: '{"unread":3}' },
    ]);
  });

  it('waits for the blank line before dispatching', () => {
    const parser = new SseParser();
    expect(parser.push('event: ready\ndata: {"unread":0}\n')).toEqual([]);
    expect(parser.push('\n')).toEqual([{ event: 'ready', data: '{"unread":0}' }]);
  });

  it('reassembles a frame split across chunks, even inside a line', () => {
    const parser = new SseParser();
    expect(parser.push('eve')).toEqual([]);
    expect(parser.push('nt: notification\nda')).toEqual([]);
    expect(parser.push('ta: {"item":{"id":"n1"},')).toEqual([]);
    expect(parser.push('"unread":1}\n')).toEqual([]);
    expect(parser.push('\nevent: unread\ndata: {"unread":0}\n\n')).toEqual([
      { event: 'notification', data: '{"item":{"id":"n1"},"unread":1}' },
      { event: 'unread', data: '{"unread":0}' },
    ]);
  });

  it('joins several data lines with a line feed', () => {
    const parser = new SseParser();
    expect(parser.push('data: first\ndata: second\ndata:third\n\n')).toEqual([
      { event: 'message', data: 'first\nsecond\nthird' },
    ]);
  });

  it('removes one space after the colon, and only one', () => {
    const parser = new SseParser();
    expect(parser.push('data:  two spaces\n\n')).toEqual([
      { event: 'message', data: ' two spaces' },
    ]);
  });

  it('ignores comments such as the keep-alive ping', () => {
    const parser = new SseParser();
    expect(parser.push(': ping\n\n')).toEqual([]);
    expect(parser.push(': ping\nevent: unread\n: another comment\ndata: {"unread":2}\n\n')).toEqual(
      [{ event: 'unread', data: '{"unread":2}' }],
    );
  });

  it('passes unknown event names through for their subscribers', () => {
    const parser = new SseParser();
    expect(parser.push('event: ai-extraction.status\ndata: {"state":"done"}\n\n')).toEqual([
      { event: 'ai-extraction.status', data: '{"state":"done"}' },
    ]);
  });

  it('ignores id, retry and unknown fields', () => {
    const parser = new SseParser();
    expect(parser.push('id: 7\nretry: 1000\nfoo: bar\nevent: unread\ndata: 1\n\n')).toEqual([
      { event: 'unread', data: '1' },
    ]);
  });

  it('dispatches nothing for a frame without data, and forgets its event name', () => {
    const parser = new SseParser();
    expect(parser.push('event: unread\n\n')).toEqual([]);
    expect(parser.push('data: x\n\n')).toEqual([{ event: 'message', data: 'x' }]);
    expect(parser.push('event: ready\ndata:\n\n')).toEqual([]);
  });

  it('accepts CRLF and CR line breaks, also when a CRLF is split between chunks', () => {
    const parser = new SseParser();
    expect(parser.push('event: unread\r\ndata: 4\r')).toEqual([]);
    expect(parser.push('\n\r')).toEqual([]);
    expect(parser.push('\n')).toEqual([{ event: 'unread', data: '4' }]);
    expect(parser.push('data: cr\r\r:')).toEqual([{ event: 'message', data: 'cr' }]);
  });

  it('ignores a byte order mark at the start of the stream', () => {
    const parser = new SseParser();
    expect(parser.push('﻿event: ready\ndata: {}\n\n')).toEqual([{ event: 'ready', data: '{}' }]);
  });
});
