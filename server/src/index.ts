import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { BattleOutcomeSchema, ENEMIES, NPCS, asLang, metaRefusal, parsePlan, t, type GmPlan, type GmScene, type TalkContext, type TalkStreamMsg } from '@rpg/shared';
import { chatJson, chatText, client, MODEL, streamChat } from './llm.ts';
import { mockBattleTalk, mockGmPlan, mockNarrate, mockNpcReply } from './mock.ts';
import { battleTalkPrompt, gmPrompt, narratePrompt, npcSystemPrompt, npcUserPrompt } from './prompts.ts';
import { ReplySplitter } from './talk.ts';

const app = express();
app.use(express.json({ limit: '64kb' }));

const d20 = () => 1 + Math.floor(Math.random() * 20);
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

app.get('/api/health', (_req, res) => {
  res.json({ ai: client ? 'openai' : 'mock', model: client ? MODEL : null });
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
  const t0 = Date.now();
  if (!client) {
    const r = mockNpcReply(ctx, asLang(ctx.lang));
    for (const w of r.reply.match(/\S+\s*/g) ?? []) { send({ t: 'token', v: w }); await new Promise((ok) => setTimeout(ok, 25)); }
    send({ t: 'done', actions: r.actions, suggestions: r.suggestions, roll });
    return res.end();
  }
  let firstToken = 0;
  try {
    const splitter = new ReplySplitter((v) => { if (!firstToken) firstToken = Date.now() - t0; send({ t: 'token', v }); });
    for await (const chunk of streamChat([{ role: 'system', content: npcSystemPrompt(ctx) }, { role: 'user', content: npcUserPrompt(ctx) }])) splitter.push(chunk);
    const r = splitter.finish();
    send({ t: 'done', actions: r.actions, suggestions: r.suggestions, roll });
    log(`talk ${ctx.npcId} ttft=${firstToken}ms total=${Date.now() - t0}ms actions=${r.actions.map((a) => a.type).join(',')}`);
  } catch (e: any) {
    log('talk error', e?.status, e?.message);
    send({ t: 'error', message: t(e?.status === 401 ? 'ai.badKey' : 'ai.npcError', {}, asLang(ctx.lang)) });
  }
  res.end();
});

app.post('/api/battle/talk', async (req, res) => {
  const { enemyId, message, tone, mod } = req.body ?? {};
  const lang = asLang(req.body?.lang);
  if (!ENEMIES[enemyId] || typeof message !== 'string') return res.status(400).json({ error: 'bad request' });
  const roll = d20() + Math.max(-3, Math.min(6, Math.round(mod ?? 0)));
  try {
    let r: { reply: string; outcome: string; dc: number };
    if (!client) r = mockBattleTalk(enemyId, message, lang);
    else {
      const p = battleTalkPrompt(enemyId, message, roll, tone, lang);
      r = await chatJson([{ role: 'system', content: p.system }, { role: 'user', content: p.user }]);
    }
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
    let raw: unknown;
    if (!client) raw = mockGmPlan(scene, text, lang);
    else {
      const p = gmPrompt(scene, text, tone, lang);
      raw = await chatJson([{ role: 'system', content: p.system }, { role: 'user', content: p.user }]);
    }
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
    res.json({ text: (await chatText([{ role: 'system', content: p.system }, { role: 'user', content: p.user }])).slice(0, 300) });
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
app.listen(port, () => log(`server on :${port} (AI: ${client ? `openai ${MODEL}` : 'mock'})`));
