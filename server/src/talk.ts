import { parseActions, type NpcAction, type Roll, type TalkStreamMsg } from '@rpg/shared';
import { ACTION_MARKER } from './prompts.ts';
import { withDeadlines, type Deadlines } from './resilience.ts';

/** Splits a streamed "reply ### {json}" completion: forwards reply tokens, then parses the trailing JSON. */
export class ReplySplitter {
  private buf = '';
  private inJson = false;
  private json = '';
  constructor(private onText: (t: string) => void) {}

  push(chunk: string): void {
    if (this.inJson) { this.json += chunk; return; }
    this.buf += chunk;
    const idx = this.buf.indexOf(ACTION_MARKER);
    if (idx >= 0) {
      this.emit(this.buf.slice(0, idx));
      this.json = this.buf.slice(idx + ACTION_MARKER.length);
      this.inJson = true;
      this.buf = '';
      return;
    }
    const safe = this.buf.length - (ACTION_MARKER.length - 1);
    if (safe > 0) { this.emit(this.buf.slice(0, safe)); this.buf = this.buf.slice(safe); }
  }

  private emitted = '';
  private emit(t: string) {
    if (!t) return;
    const out = this.emitted ? t : t.trimStart();
    if (!out) return;
    this.emitted += out;
    this.onText(out);
  }

  finish(): { actions: NpcAction[]; suggestions: string[]; text: string } {
    if (!this.inJson) this.emit(this.buf);
    let actions: NpcAction[] = [];
    let suggestions: string[] = [];
    const m = this.json.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const obj = JSON.parse(m[0]);
        actions = parseActions(obj.actions);
        if (Array.isArray(obj.suggestions)) suggestions = obj.suggestions.filter((s: unknown) => typeof s === 'string').slice(0, 3).map((s: string) => s.slice(0, 60));
      } catch { /* model produced invalid JSON: keep the reply, drop actions */ }
    }
    return { actions, suggestions, text: this.emitted.trim() };
  }
}

export type MockReply = { reply: string; actions: NpcAction[]; suggestions: string[] };
export type TalkSource = 'ai' | 'partial' | 'fallback' | 'mock';
export type TalkResult = { source: TalkSource; firstTokenMs: number; actions: NpcAction[]; error?: unknown };

export type TalkDeps = {
  send: (m: TalkStreamMsg) => void;
  roll: Roll;
  /** Starts the LLM stream, or null to go straight to the offline AI (no key, breaker open, budget spent). */
  llm: ((signal: AbortSignal) => AsyncIterable<string>) | null;
  mock: () => MockReply;
  deadlines: Deadlines;
  /** Delay between words when "typing" an offline reply. */
  mockWordMs?: number;
};

async function typeOut(r: MockReply, d: TalkDeps): Promise<void> {
  for (const w of r.reply.match(/\S+\s*/g) ?? []) {
    d.send({ t: 'token', v: w });
    if (d.mockWordMs) await new Promise((ok) => setTimeout(ok, d.mockWordMs));
  }
  d.send({ t: 'done', actions: r.actions, suggestions: r.suggestions, roll: d.roll });
}

/**
 * Streams an NPC reply and always ends with a `done` message, never an `error`:
 * - fails or stalls before any text: the offline AI answers instead;
 * - fails or stalls mid-reply: the text so far is kept and only fully parsed actions apply.
 * Actions are still only proposals; the client's rules engine validates them.
 */
export async function streamNpcReply(d: TalkDeps): Promise<TalkResult> {
  const t0 = Date.now();
  if (!d.llm) {
    const r = d.mock();
    await typeOut(r, d);
    return { source: 'mock', firstTokenMs: 0, actions: r.actions };
  }
  // A flag, not `firstTokenMs > 0`: the first token can arrive within the same millisecond, which made a
  // mid-reply failure look like "no text yet" and appended the offline reply to the partial one.
  let gotText = false;
  let firstTokenMs = 0;
  const splitter = new ReplySplitter((v) => { if (!gotText) { gotText = true; firstTokenMs = Date.now() - t0; } d.send({ t: 'token', v }); });
  try {
    for await (const chunk of withDeadlines(d.llm, d.deadlines)) splitter.push(chunk);
    const r = splitter.finish();
    if (!r.text) throw new Error('empty reply');
    d.send({ t: 'done', actions: r.actions, suggestions: r.suggestions, roll: d.roll });
    return { source: 'ai', firstTokenMs, actions: r.actions };
  } catch (error) {
    if (gotText) {
      const r = splitter.finish();
      d.send({ t: 'done', actions: r.actions, suggestions: r.suggestions, roll: d.roll });
      return { source: 'partial', firstTokenMs, actions: r.actions, error };
    }
    const r = d.mock();
    await typeOut(r, d);
    return { source: 'fallback', firstTokenMs: 0, actions: r.actions, error };
  }
}
