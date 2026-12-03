import { describe, expect, it } from 'vitest';
import { Breaker, TimeoutError, TokenBudget, withDeadlines, withTimeout } from './resilience.ts';

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const never = () => new Promise<never>(() => {});

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const v of it) out.push(v);
  return out;
}

describe('withDeadlines', () => {
  const d = { firstTokenMs: 40, idleMs: 40, totalMs: 500 };

  it('passes a healthy stream through', async () => {
    async function* ok() { yield 'a'; await sleep(5); yield 'b'; }
    expect(await collect(withDeadlines(ok, d))).toEqual(['a', 'b']);
  });

  it('times out and aborts the request when the first token never comes', async () => {
    let signal!: AbortSignal;
    async function* stalled(s: AbortSignal) { signal = s; await never(); yield 'x'; }
    const err = await collect(withDeadlines(stalled, d)).catch((e) => e);
    expect(err).toBeInstanceOf(TimeoutError);
    expect(err.phase).toBe('first');
    expect(signal.aborted).toBe(true);
  });

  it('times out when the stream stalls mid-reply', async () => {
    const got: string[] = [];
    async function* stallsLater() { yield 'a'; await never(); }
    const err = await (async () => { for await (const v of withDeadlines(stallsLater, d)) got.push(v); })().catch((e) => e);
    expect(got).toEqual(['a']);
    expect(err.phase).toBe('idle');
  });

  it('enforces the total deadline on a slow trickle', async () => {
    async function* trickle() { for (;;) { await sleep(15); yield '.'; } }
    const t0 = Date.now();
    const err = await collect(withDeadlines(trickle, { firstTokenMs: 40, idleMs: 40, totalMs: 100 })).catch((e) => e);
    expect(err.phase).toBe('total');
    expect(Date.now() - t0).toBeLessThan(300);
  });
});

describe('withTimeout', () => {
  it('rejects a slow request and aborts it', async () => {
    let signal!: AbortSignal;
    const err = await withTimeout((s) => { signal = s; return never(); }, 30).catch((e) => e);
    expect(err).toBeInstanceOf(TimeoutError);
    expect(signal.aborted).toBe(true);
  });
});

describe('Breaker', () => {
  it('opens after consecutive failures, then closes after the cooldown', () => {
    let now = 0;
    const b = new Breaker(2, 1000, () => now);
    b.failure();
    expect(b.open).toBe(false);
    b.failure();
    expect(b.open).toBe(true);
    now = 1001;
    expect(b.open).toBe(false);
  });

  it('a success resets the failure count', () => {
    const b = new Breaker(2, 1000, () => 0);
    b.failure();
    b.success();
    b.failure();
    expect(b.open).toBe(false);
  });
});

describe('TokenBudget', () => {
  it('cuts a session off at the cap and leaves others alone', () => {
    const b = new TokenBudget(100);
    b.add('a', 60);
    expect(b.allows('a')).toBe(true);
    b.add('a', 50);
    expect(b.allows('a')).toBe(false);
    expect(b.allows('b')).toBe(true);
  });

  it('cap 0 means unlimited', () => {
    const b = new TokenBudget(0);
    b.add('a', 1e9);
    expect(b.allows('a')).toBe(true);
  });
});
