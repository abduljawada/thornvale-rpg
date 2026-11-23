import { describe, expect, it } from 'vitest';
import { ReplySplitter } from './talk.ts';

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
