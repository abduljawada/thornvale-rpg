import { describe, expect, it } from 'vitest';
import type { TalkStreamMsg } from '@rpg/shared';
import { ReplySplitter, streamNpcReply, type TalkDeps } from './talk.ts';

describe('ReplySplitter', () => {
  it('streams text and parses trailing actions even when the marker is split across chunks', () => {
    let out = '';
    const s = new ReplySplitter((t) => (out += t));
    for (const c of ['Hello th', 'ere, friend.\n#', '##\n{"actions":[{"type":"relationship","delta":1},{"type":"bogus"}],', '"suggestions":["a","b"]}']) s.push(c);
    const r = s.finish();
    expect(out.trim()).toBe('Hello there, friend.');
    expect(r.actions).toEqual([{ type: 'relationship', delta: 1 }]);
    expect(r.suggestions).toEqual(['a', 'b']);
  });

  it('keeps the reply when there is no marker', () => {
    let out = '';
    const s = new ReplySplitter((t) => (out += t));
    s.push('Just talking.');
    expect(s.finish().actions).toEqual([]);
    expect(out).toBe('Just talking.');
  });
});

describe('streamNpcReply fallback', () => {
  const roll = { d20: 10, mod: 0, total: 10 };
  const mock = () => ({ reply: 'Offline hello.', actions: [{ type: 'relationship' as const, delta: 1 }], suggestions: ['hi'] });
  const deadlines = { firstTokenMs: 40, idleMs: 40, totalMs: 500 };
  const run = async (llm: TalkDeps['llm']) => {
    const msgs: TalkStreamMsg[] = [];
    const r = await streamNpcReply({ send: (m) => msgs.push(m), roll, mock, deadlines, llm });
    const text = msgs.filter((m) => m.t === 'token').map((m) => (m as { v: string }).v).join('');
    return { r, msgs, text, last: msgs[msgs.length - 1] };
  };

  it('uses the AI reply and its actions when the stream is healthy', async () => {
    async function* ok() { yield 'Well met. '; yield '###{"actions":[{"type":"relationship","delta":2}],"suggestions":["x"]}'; }
    const { r, text, last } = await run(ok);
    expect(r.source).toBe('ai');
    expect(text.trim()).toBe('Well met.');
    expect(last).toEqual({ t: 'done', actions: [{ type: 'relationship', delta: 2 }], suggestions: ['x'], roll });
  });

  it('falls back to the offline AI when the API errors before any text', async () => {
    async function* boom(): AsyncGenerator<string> { throw Object.assign(new Error('502'), { status: 502 }); }
    const { r, msgs, text, last } = await run(boom);
    expect(r.source).toBe('fallback');
    expect(text).toBe('Offline hello.');
    expect(msgs.some((m) => m.t === 'error')).toBe(false);
    expect(last).toMatchObject({ t: 'done', actions: [{ type: 'relationship', delta: 1 }] });
  });

  it('falls back quickly when the API never answers', async () => {
    async function* hang(s: AbortSignal) { await new Promise((_, rej) => s.addEventListener('abort', () => rej(new Error('aborted')))); yield ''; }
    const t0 = Date.now();
    const { r, text } = await run(hang);
    expect(r.source).toBe('fallback');
    expect(text).toBe('Offline hello.');
    expect(Date.now() - t0).toBeLessThan(300);
  });

  it('falls back when the API returns an empty reply', async () => {
    async function* empty() { yield '###{"actions":[{"type":"become_hostile"}]}'; }
    const { r, last } = await run(empty);
    expect(r.source).toBe('fallback');
    expect(last).toMatchObject({ t: 'done', actions: [{ type: 'relationship', delta: 1 }] });
  });

  it('keeps partial text and drops unfinished actions when the stream dies mid-reply', async () => {
    async function* dies() { yield 'I was saying something important '; yield 'and then###{"actions":[{"type":"give_item"'; throw new Error('reset'); }
    const { r, text, last, msgs } = await run(dies);
    expect(r.source).toBe('partial');
    expect(text.trim()).toBe('I was saying something important and then');
    expect(last).toEqual({ t: 'done', actions: [], suggestions: [], roll });
    expect(msgs.some((m) => m.t === 'error')).toBe(false);
  });

  it('goes straight to the offline AI when the API is unavailable', async () => {
    const { r, text } = await run(null);
    expect(r.source).toBe('mock');
    expect(text).toBe('Offline hello.');
  });
});
