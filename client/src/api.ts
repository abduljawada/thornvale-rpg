import { getLang, t, type BattleOutcome, type GmPlan, type GmScene, type NpcAction, type Roll, type TalkContext, type TalkStreamMsg } from '@rpg/shared';

// Lets the server apply its per-session token cap. A new page load, or a demo-mode reset, starts a new session.
// randomUUID needs a secure context, so fall back.
const makeSession = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
let HEADERS = { 'Content-Type': 'application/json', 'X-Session-Id': makeSession() };
/** Starts a fresh AI session, so the next visitor gets a full token budget. */
export function newSession() { HEADERS = { ...HEADERS, 'X-Session-Id': makeSession() }; }
/** The server always finishes a reply (falling back to its offline AI), so this only trips if the server itself is unreachable. */
const STALL_MS = 25_000;

/** Runs a request under the stall deadline, so a hung connection can never leave the UI waiting forever. */
async function stalled<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), STALL_MS);
  try {
    return await run(ac.signal);
  } catch (e: any) {
    throw ac.signal.aborted ? new Error(t('net.noResponse')) : e;
  } finally {
    clearTimeout(timer);
  }
}

export async function health(): Promise<{ ai: 'openai' | 'mock'; model: string | null }> {
  const r = await fetch('/api/health', { headers: HEADERS });
  return r.json();
}

export async function talkStream(ctx: TalkContext, onToken: (t: string) => void): Promise<{ actions: NpcAction[]; suggestions: string[]; roll: Roll }> {
  const ac = new AbortController();
  let timer = setTimeout(() => ac.abort(), STALL_MS);
  const kick = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(), STALL_MS); };
  try {
    return await readTalk(await fetch('/api/npc/talk', { method: 'POST', headers: HEADERS, body: JSON.stringify(ctx), signal: ac.signal }), onToken, kick);
  } catch (e: any) {
    throw ac.signal.aborted ? new Error(t('net.noResponse')) : e;
  } finally {
    clearTimeout(timer);
  }
}

async function readTalk(res: Response, onToken: (t: string) => void, kick: () => void): Promise<{ actions: NpcAction[]; suggestions: string[]; roll: Roll }> {
  if (!res.ok || !res.body) throw new Error(t('net.server', { status: res.status }));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let done: Extract<TalkStreamMsg, { t: 'done' }> | null = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    kick();
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const m = JSON.parse(line) as TalkStreamMsg;
      if (m.t === 'token') onToken(m.v);
      else if (m.t === 'done') done = m;
      else if (m.t === 'error') throw new Error(m.message);
    }
  }
  if (!done) throw new Error(t('net.noResponse'));
  return done;
}

export async function battleTalk(body: { enemyId: string; message: string; tone: string; mod: number }): Promise<{ reply: string; outcome: BattleOutcome; dc: number; roll: number; success: boolean }> {
  return stalled(async (signal) => {
    const r = await fetch('/api/battle/talk', { method: 'POST', headers: HEADERS, body: JSON.stringify({ ...body, lang: getLang() }), signal });
    if (!r.ok) throw new Error(t('net.server', { status: r.status }));
    return r.json();
  });
}

export async function narrate(kind: string, detail: string, tone: string): Promise<string> {
  try {
    const r = await fetch('/api/narrate', { method: 'POST', headers: HEADERS, body: JSON.stringify({ kind, detail, tone, lang: getLang() }) });
    return (await r.json()).text ?? '';
  } catch {
    return '';
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  return stalled(async (signal) => {
    const r = await fetch(url, { method: 'POST', headers: HEADERS, body: JSON.stringify(body), signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? t('net.server', { status: r.status }));
    return j as T;
  });
}

export const gmAct = (scene: GmScene, text: string, tone: string) => post<{ id: string | null; plan: GmPlan }>('/api/gm/act', { scene, text, tone, lang: getLang() });
export const gmRoll = (id: string) => post<{ dice: number[]; reroll: boolean }>('/api/gm/roll', { id });
