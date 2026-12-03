/** Deadlines, a circuit breaker and per-session token budgets so an AI call can never hang the game. */

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : d;
};

export const AI_CFG = {
  /** Max wait for the first streamed NPC token before switching to the offline AI. */
  firstTokenMs: num(process.env.AI_FIRST_TOKEN_MS, 3500),
  /** Max gap between streamed tokens once the reply has started. */
  idleMs: num(process.env.AI_IDLE_MS, 4000),
  /** Hard cap on a whole NPC reply. */
  totalMs: num(process.env.AI_TOTAL_MS, 15000),
  /** Timeout for non-streamed calls (Game Master, battle talk, narration). */
  requestMs: num(process.env.AI_REQUEST_MS, 8000),
  /** max_output_tokens for one NPC reply (reasoning tokens count toward this on reasoning models). */
  npcMaxTokens: num(process.env.NPC_MAX_TOKENS, 600),
  /** Total tokens one browser session may spend before it gets the offline AI. 0 = unlimited. */
  sessionTokenCap: num(process.env.SESSION_TOKEN_CAP, 0),
  /** Consecutive failures that trip the breaker, and how long it stays open. */
  breakerFailures: num(process.env.AI_BREAKER_FAILURES, 2),
  breakerCooldownMs: num(process.env.AI_BREAKER_COOLDOWN_MS, 30000),
};

export class TimeoutError extends Error {
  constructor(public phase: 'first' | 'idle' | 'total' | 'request') {
    super(`AI ${phase} timeout`);
    this.name = 'TimeoutError';
  }
}

function race<T>(p: Promise<T>, ms: number, phase: TimeoutError['phase']): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new TimeoutError(phase)), Math.max(0, ms)); });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

export type Deadlines = { firstTokenMs: number; idleMs: number; totalMs: number };

/**
 * Iterates a stream, aborting it (via the signal passed to `start`) if the first item, any later
 * item, or the whole stream takes longer than allowed.
 */
export async function* withDeadlines<T>(start: (signal: AbortSignal) => AsyncIterable<T>, d: Deadlines): AsyncGenerator<T> {
  const ac = new AbortController();
  const t0 = Date.now();
  const it = start(ac.signal)[Symbol.asyncIterator]();
  let first = true;
  try {
    for (;;) {
      const left = d.totalMs - (Date.now() - t0);
      const step = first ? d.firstTokenMs : d.idleMs;
      const r = await race(it.next(), Math.min(step, left), step <= left ? (first ? 'first' : 'idle') : 'total');
      if (r.done) return;
      first = false;
      yield r.value;
    }
  } finally {
    ac.abort();
    // Don't await: a stalled generator would never settle.
    void Promise.resolve().then(() => it.return?.()).catch(() => {});
  }
}

/** Runs a one-shot request with an abort signal and a timeout. */
export async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ac = new AbortController();
  try {
    return await race(fn(ac.signal), ms, 'request');
  } finally {
    ac.abort();
  }
}

/** After `threshold` consecutive failures, skip the API for `cooldownMs` so nobody waits for a timeout. */
export class Breaker {
  private fails = 0;
  private openUntil = 0;
  constructor(private threshold: number, private cooldownMs: number, private now: () => number = Date.now) {}
  get open(): boolean { return this.now() < this.openUntil; }
  success(): void { this.fails = 0; this.openUntil = 0; }
  failure(): void {
    this.fails++;
    if (this.threshold > 0 && this.fails >= this.threshold) { this.openUntil = this.now() + this.cooldownMs; this.fails = 0; }
  }
  status() { return { open: this.open, retryInMs: Math.max(0, this.openUntil - this.now()) }; }
}

/** Tokens spent per browser session. Entries expire after `ttlMs` of inactivity. */
export class TokenBudget {
  private used = new Map<string, { tokens: number; at: number }>();
  constructor(private cap: number, private ttlMs = 2 * 3600_000, private now: () => number = Date.now) {}
  allows(session: string): boolean { return this.cap <= 0 || (this.used.get(session)?.tokens ?? 0) < this.cap; }
  add(session: string, tokens: number): void {
    if (!(tokens > 0)) return;
    const now = this.now();
    if (this.used.size > 5000) for (const [k, v] of this.used) if (now - v.at > this.ttlMs) this.used.delete(k);
    const e = this.used.get(session);
    this.used.set(session, { tokens: (e?.tokens ?? 0) + tokens, at: now });
  }
  spent(session: string): number { return this.used.get(session)?.tokens ?? 0; }
}
