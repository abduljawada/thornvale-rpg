import type { BattleOutcome, GmPlan, GmScene, NpcAction, Roll, TalkContext, TalkStreamMsg } from '@rpg/shared';

export async function health(): Promise<{ ai: 'openai' | 'mock'; model: string | null }> {
  const r = await fetch('/api/health');
  return r.json();
}

export async function talkStream(ctx: TalkContext, onToken: (t: string) => void): Promise<{ actions: NpcAction[]; suggestions: string[]; roll: Roll }> {
  const res = await fetch('/api/npc/talk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ctx) });
  if (!res.ok || !res.body) throw new Error(`Server error ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let done: Extract<TalkStreamMsg, { t: 'done' }> | null = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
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
  if (!done) throw new Error('No response from server');
  return done;
}

export async function battleTalk(body: { enemyId: string; message: string; tone: string; mod: number }): Promise<{ reply: string; outcome: BattleOutcome; dc: number; roll: number; success: boolean }> {
  const r = await fetch('/api/battle/talk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Server error ${r.status}`);
  return r.json();
}

export async function narrate(kind: string, detail: string, tone: string): Promise<string> {
  try {
    const r = await fetch('/api/narrate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, detail, tone }) });
    return (await r.json()).text ?? '';
  } catch {
    return '';
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Server error ${r.status}`);
  return j as T;
}

export const gmAct = (scene: GmScene, text: string, tone: string) => post<{ id: string | null; plan: GmPlan }>('/api/gm/act', { scene, text, tone });
export const gmRoll = (id: string) => post<{ dice: number[]; reroll: boolean }>('/api/gm/roll', { id });
