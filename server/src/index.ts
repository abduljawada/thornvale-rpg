import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { BattleOutcomeSchema, ENEMIES, NPCS, asLang, metaRefusal, parsePlan, t, type GmPlan, type GmScene, type TalkContext, type TalkStreamMsg } from '@rpg/shared';
import { chatJson, chatText, client, MODEL, MODEL_FAST, streamChat, type CallOpts } from './llm.ts';
import { mockBattleTalk, mockGmPlan, mockNarrate, mockNpcReply, stripMockTag } from './mock.ts';
import { battleTalkPrompt, gmPrompt, narratePrompt, npcSystemPrompt, npcUserPrompt } from './prompts.ts';
import { AI_CFG, Breaker, TimeoutError, TokenBudget, withTimeout } from './resilience.ts';
import { streamNpcReply } from './talk.ts';

const app = express();
app.use(express.json({ limit: '64kb' }));

const d20 = () => 1 + Math.floor(Math.random() * 20);
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const breaker = new Breaker(AI_CFG.breakerFailures, AI_CFG.breakerCooldownMs);
const budget = new TokenBudget(AI_CFG.sessionTokenCap);
const sessionOf = (req: express.Request) => String(req.get('x-session-id') ?? '').slice(0, 64) || req.ip || 'anon';
const why = (e: any) => (e instanceof TimeoutError ? e.message : `${e?.status ?? ''} ${e?.message ?? e}`.trim());

/** Whether this request may use the API. If not, the offline AI answers without a "[mock AI]" label. */
function useApi(session: string): boolean {
  if (!client) return false;
  if (breaker.open) return false;
  if (!budget.allows(session)) { log(`session ${session.slice(0, 8)} over token cap (${budget.spent(session)})`); return false; }
  return true;
}
const usageFor = (session: string): CallOpts['onUsage'] => (n) => budget.add(session, n);

/** One-shot API call with timeout; any failure or timeout returns `fallback()` instead. */
async function apiOr<T>(session: string, what: string, call: (opts: CallOpts) => Promise<T>, fallback: () => T): Promise<T> {
  if (!useApi(session)) return fallback();
  const t0 = Date.now();
  try {
    const r = await withTimeout((signal) => call({ signal, onUsage: usageFor(session) }), AI_CFG.requestMs);
    breaker.success();
    return r;
  } catch (e: any) {
    breaker.failure();
    log(`${what} fell back to offline AI after ${Date.now() - t0}ms: ${why(e)}`);
    return fallback();
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ai: client ? 'openai' : 'mock', model: client ? MODEL_FAST : null, breaker: breaker.status() });
});

app.post('/api/npc/talk', async (req, res) => {
  const ctx = req.body as TalkContext;
  if (!ctx?.npcId || !NPCS[ctx.npcId] || typeof ctx.message !== 'string') return res.status(400).json({ error: 'bad request' });
  // Dice are rolled server-side so the client can't pick its own result.
  const mod = Math.max(-3, Math.min(6, Math.round(ctx.roll?.mod ?? 0)));
  const roll = { d20: d20(), mod, total: 0 };
  roll.total = roll.d20 + roll.mod;
  ctx.roll = roll;
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  const send = (m: TalkStreamMsg) => res.write(JSON.stringify(m) + '\n');
  const session = sessionOf(req);
  const lang = asLang(ctx.lang);
  const api = useApi(session);
  const mock = () => {
    const r = mockNpcReply(ctx, lang);
    return api ? { ...r, reply: stripMockTag(r.reply) } : r;
  };
  const t0 = Date.now();
  const r = await streamNpcReply({
    send, roll, mock, mockWordMs: 25,
    deadlines: AI_CFG,
    llm: api
      ? (signal) => streamChat([{ role: 'system', content: npcSystemPrompt(ctx) }, { role: 'user', content: npcUserPrompt(ctx) }], MODEL_FAST, AI_CFG.npcMaxTokens, { signal, onUsage: usageFor(session) })
      : null,
  });
  if (r.source === 'ai') breaker.success();
  else if (r.source !== 'mock') breaker.failure();
  log(`talk ${ctx.npcId} source=${r.source} ttft=${r.firstTokenMs}ms total=${Date.now() - t0}ms actions=${r.actions.map((a) => a.type).join(',')}${r.error ? ` err=${why(r.error)}` : ''}`);
  res.end();
});

app.post('/api/battle/talk', async (req, res) => {
  const { enemyId, message, tone, mod } = req.body ?? {};
  const lang = asLang(req.body?.lang);
  if (!ENEMIES[enemyId] || typeof message !== 'string') return res.status(400).json({ error: 'bad request' });
  const roll = d20() + Math.max(-3, Math.min(6, Math.round(mod ?? 0)));
  try {
    const session = sessionOf(req);
    const p = battleTalkPrompt(enemyId, message, roll, tone, lang);
    const r: { reply: string; outcome: string; dc: number } = client
      ? await apiOr(session, 'battle talk', (o) => chatJson([{ role: 'system', content: p.system }, { role: 'user', content: p.user }], MODEL, 800, o), () => mockBattleTalk(enemyId, message, lang))
      : mockBattleTalk(enemyId, message, lang);
    const outcome = BattleOutcomeSchema.catch('none').parse(r.outcome);
    const dc = Math.max(5, Math.min(25, Math.round(Number(r.dc) || 12)));
    res.json({ reply: String(r.reply ?? '...').slice(0, 300), outcome, dc, roll, success: roll >= dc });
  } catch (e: any) {
    log('battle talk error', e?.message);
    res.json({ reply: '...', outcome: 'none', dc: 99, roll, success: false });
  }
});

// Plans are held server-side so the dice (and the one allowed reroll) can't be chosen by the client.
const plans = new Map<string, { plan: GmPlan; rolls: number; at: number }>();
const PLAN_TTL = 10 * 60_000;

app.post('/api/gm/act', async (req, res) => {
  const { scene, text, tone } = (req.body ?? {}) as { scene: GmScene; text: string; tone: string };
  const lang = asLang(req.body?.lang);
  if (!scene?.you || typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'bad request' });
  const t0 = Date.now();
  try {
    const refused = metaRefusal(text, lang);
    if (refused) {
      log('gm act refused (meta)');
      return res.json({ id: null, plan: refused });
    }
    const p = gmPrompt(scene, text, tone, lang);
    const offline = () => {
      const m = mockGmPlan(scene, text, lang) as { interpretation?: string };
      return { ...m, interpretation: stripMockTag(m.interpretation ?? '') };
    };
    const raw: unknown = client
      ? await apiOr(sessionOf(req), 'gm act', (o) => chatJson([{ role: 'system', content: p.system }, { role: 'user', content: p.user }], MODEL, 800, o), offline)
      : mockGmPlan(scene, text, lang);
    const plan = parsePlan(raw);
    if (!plan) return res.json({ id: null, plan: { interpretation: '', feasible: false, reason: t('gm.puzzled', {}, lang), on_success: [], on_failure: [], narration: { success: '', failure: '' } } });
    const now = Date.now();
    for (const [k, v] of plans) if (now - v.at > PLAN_TTL) plans.delete(k);
    const id = randomUUID();
    plans.set(id, { plan, rolls: 0, at: now });
    log(`gm act ${Date.now() - t0}ms feasible=${plan.feasible} ops=${plan.on_success.map((o) => o.op).join(',')}`);
    res.json({ id, plan });
  } catch (e: any) {
    log('gm act error', e?.message);
    res.status(502).json({ error: t(e?.status === 401 ? 'ai.badKey' : 'ai.gmError', {}, lang) });
  }
});

app.post('/api/gm/roll', (req, res) => {
  const entry = plans.get(String(req.body?.id ?? ''));
  if (!entry) return res.status(404).json({ error: 'unknown plan' });
  if (entry.rolls >= 2) return res.status(409).json({ error: 'no more rerolls' });
  entry.rolls++;
  res.json({ dice: [d20(), d20()], reroll: entry.rolls > 1 });
});

app.post('/api/narrate', async (req, res) => {
  const { kind, detail, tone } = req.body ?? {};
  const lang = asLang(req.body?.lang);
  if (typeof kind !== 'string' || typeof detail !== 'string') return res.status(400).json({ error: 'bad request' });
  try {
    if (!client) return res.json({ text: mockNarrate(kind, detail, lang) });
    const p = narratePrompt(kind, detail, tone, lang);
    const text = await apiOr(sessionOf(req), 'narrate', (o) => chatText([{ role: 'system', content: p.system }, { role: 'user', content: p.user }], MODEL, 400, o), () => stripMockTag(mockNarrate(kind, detail, lang)));
    res.json({ text: text.slice(0, 300) });
  } catch (e: any) {
    log('narrate error', e?.message);
    res.json({ text: '' });
  }
});

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => log(`server on :${port} (AI: ${client ? `openai ${MODEL_FAST} (npc) / ${MODEL}` : 'mock'})`, JSON.stringify(AI_CFG)));
