import { z } from 'zod';
import { ABILITIES, ITEMS, MAPS, PROP_KINDS } from './data.ts';
import { abilityShort, getLang, itemName, mapName, propName, signed, statusName, t, t as tr, verbName, type Lang } from './i18n/index.ts';
import {
  addStatus, alive, doInteract, doThrow, exploreEncounter, foes, hurt, losClear, pathCosts, player, shove, spendAction, THROW_RANGE, unitAt, walk,
  type Ctx, type EncResult, type Encounter, type Unit,
} from './encounter.ts';
import { clone, mod, proficiency, type Rng } from './engine.ts';
import { blockedIn, cheb, dice, key, propState, viewWorld } from './sim.ts';
import type { Ability, GameEvent, GameState, StatusKind } from './types.ts';

/**
 * The AI Game Master layer. The model turns free text into a plan of engine operations;
 * this module validates the plan against the real scene and executes it with the engine's own rules.
 */

const int = z.coerce.number().int();
const STATUSES = ['burning', 'prone', 'restrained', 'stunned', 'wet', 'frightened'] as const;

export const GmOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('move'), x: int, y: int }),
  z.object({ op: z.literal('interact'), prop: z.string(), verb: z.string(), x: int.optional(), y: int.optional(), dx: int.optional(), dy: int.optional() }),
  z.object({ op: z.literal('throw'), item: z.string(), x: int, y: int }),
  z.object({ op: z.literal('push'), target: z.string(), dx: int, dy: int, dist: int.default(1) }),
  z.object({ op: z.literal('attack'), target: z.string(), bonus: int.default(0) }),
  z.object({ op: z.literal('status'), target: z.string(), status: z.enum(STATUSES), turns: int.default(1) }),
  z.object({ op: z.literal('morale'), target: z.string(), delta: int }),
]);
export type GmOp = z.infer<typeof GmOpSchema>;

export const GmPlanSchema = z.object({
  interpretation: z.string().catch('').transform((s) => s.slice(0, 200)),
  feasible: z.boolean().catch(false),
  reason: z.string().optional().catch(undefined).transform((s) => s?.slice(0, 200)),
  check: z.object({
    ability: z.enum(ABILITIES as [Ability, ...Ability[]]),
    dc: int,
    advantage: z.boolean().catch(false).default(false),
    why: z.string().optional().catch(undefined).transform((s) => s?.slice(0, 160)),
  }).nullable().optional().catch(null),
  on_success: z.array(z.unknown()).catch([]).default([]),
  on_failure: z.array(z.unknown()).catch([]).default([]),
  narration: z.object({ success: z.string().catch('').default(''), failure: z.string().catch('').default('') }).catch({ success: '', failure: '' }).default({ success: '', failure: '' }),
  inspiration: z.boolean().optional().catch(false),
});
export type RawPlan = z.infer<typeof GmPlanSchema>;
export interface GmPlan extends Omit<RawPlan, 'on_success' | 'on_failure'> { on_success: GmOp[]; on_failure: GmOp[] }

export function parseOps(raw: unknown[]): GmOp[] {
  return raw.flatMap((o) => { const r = GmOpSchema.safeParse(o); return r.success ? [r.data] : []; }).slice(0, 6);
}

export function parsePlan(raw: unknown): GmPlan | null {
  const r = GmPlanSchema.safeParse(raw);
  if (!r.success) return null;
  return { ...r.data, on_success: parseOps(r.data.on_success), on_failure: parseOps(r.data.on_failure) };
}

// ---------- scene snapshot sent to the model ----------

export interface GmScene {
  mode: 'combat' | 'explore';
  place: string;
  round?: number;
  you: { x: number; y: number; hp: string; mods: Record<Ability, number>; statuses: string[]; moveLeft: number | null; actionAvailable: boolean };
  inventory: { id: string; name: string; count: number; tags: string[]; thrown?: string }[];
  props: { id: string; name: string; x: number; y: number; state: string; tags: string[]; verbs: string[]; reach: number; dist: number }[];
  surfaces: { x: number; y: number; kind: string }[];
  enemies: { id: string; name: string; x: number; y: number; health: string; tags: string[]; statuses: string[]; boss: boolean; dist: number }[];
  people: { id: string; name: string; x: number; y: number; dist: number }[];
  grid: { origin: [number, number]; rows: string[]; legend: string };
}

export const SCENE_RADIUS = 7;
const band = (hp: number, max: number) => (hp / max > 0.75 ? 'healthy' : hp / max > 0.4 ? 'wounded' : hp / max > 0.15 ? 'bloodied' : 'near death');

export function buildScene(state: GameState, enc: Encounter | null): GmScene {
  const mapId = state.player.map;
  const m = MAPS[mapId];
  const w = viewWorld(state, mapId);
  const e = enc ?? exploreEncounter(state);
  const p = player(e);
  const R = SCENE_RADIUS;
  const near = (x: number, y: number) => cheb(x, y, p.x, p.y) <= R;
  const props = Object.entries(w.props).filter(([, pr]) => near(pr.x, pr.y)).map(([id, pr]) => {
    const st = propState(pr);
    return { id, name: propName(pr.kind), x: pr.x, y: pr.y, state: pr.state, tags: st.tags, verbs: st.verbs, reach: PROP_KINDS[pr.kind].reach ?? 1, dist: cheb(pr.x, pr.y, p.x, p.y) };
  });
  const surfaces = Object.entries(w.surfaces).map(([k, sf]) => { const [x, y] = k.split(',').map(Number); return { x, y, kind: sf.kind }; }).filter((sf) => near(sf.x, sf.y));
  const enemies = foes(e).filter((u) => near(u.x, u.y)).map((u) => ({
    id: u.id, name: u.name, x: u.x, y: u.y, health: band(u.hp, u.maxHp), tags: u.tags, statuses: Object.keys(u.statuses), boss: u.boss, dist: cheb(u.x, u.y, p.x, p.y),
  }));
  const people = e.units.filter((u) => u.side === 'npc' && near(u.x, u.y)).map((u) => ({ id: u.id, name: u.name, x: u.x, y: u.y, dist: cheb(u.x, u.y, p.x, p.y) }));
  const rows: string[] = [];
  const SF: Record<string, string> = { oil: 'o', fire: 'f', water: 'w', ice: 'i', smoke: 's', web: 'x', rubble: 'r' };
  for (let y = p.y - R; y <= p.y + R; y++) {
    let row = '';
    for (let x = p.x - R; x <= p.x + R; x++) {
      if (x === p.x && y === p.y) { row += '@'; continue; }
      const who = unitAt(e, x, y);
      if (who) { row += who.side === 'npc' ? 'N' : 'E'; continue; }
      const pr = props.find((q) => q.x === x && q.y === y);
      if (pr) { row += 'P'; continue; }
      const sf = w.surfaces[key(x, y)];
      if (sf) { row += SF[sf.kind]; continue; }
      const t = m.tiles[y]?.[x];
      row += t === undefined ? ' ' : t === '~' ? '~' : blockedIn(w, mapId, x, y) ? '#' : '.';
    }
    rows.push(row);
  }
  const s = state.player;
  return {
    mode: enc ? 'combat' : 'explore',
    place: mapName(mapId),
    round: enc?.round,
    you: {
      x: p.x, y: p.y, hp: `${s.hp}/${s.maxHp}`, mods: Object.fromEntries(ABILITIES.map((a) => [a, mod(s, a)])) as Record<Ability, number>,
      statuses: Object.keys(p.statuses), moveLeft: enc ? enc.moveLeft : null, actionAvailable: enc ? !enc.acted : true,
    },
    inventory: Object.entries(s.inventory).filter(([, n]) => n > 0).map(([id, count]) => ({
      id, name: itemName(id), count, tags: ITEMS[id]?.tags ?? [ITEMS[id]?.kind ?? 'item'],
      thrown: ITEMS[id]?.thrown?.element ? `${ITEMS[id].thrown!.element}${ITEMS[id].thrown!.radius ? ` radius ${ITEMS[id].thrown!.radius}` : ''}` : undefined,
    })),
    props, surfaces, enemies, people,
    grid: { origin: [p.x - R, p.y - R], rows, legend: '@ you, E enemy, N villager, P prop, # wall/blocked, ~ deep water, . floor, o oil, f fire, w water, i ice, s smoke, x web, r rubble' },
  };
}

// ---------- validation ----------

export const DC_TIERS = [8, 12, 15, 18, 22];
const TIER_BUDGET: Record<number, number> = { 8: 1, 12: 2, 15: 3, 18: 5, 22: 6 };
const STATUS_COST: Record<StatusKind, number> = { burning: 1, prone: 1, restrained: 2, stunned: 2, wet: 0, frightened: 1 };

export const tierOf = (dc: number) => DC_TIERS.reduce((a, b) => (Math.abs(b - dc) < Math.abs(a - dc) ? b : a));

export function opCost(op: GmOp): number {
  switch (op.op) {
    case 'status': return STATUS_COST[op.status] * Math.max(1, Math.min(3, op.turns));
    case 'morale': return Math.ceil(Math.abs(op.delta) / 20);
    case 'attack': return Math.ceil(Math.max(0, op.bonus) / 3);
    case 'push': return Math.max(1, op.dist);
    default: return 0;
  }
}

export const trickKey = (plan: GmPlan, state: GameState) => {
  const op = plan.on_success.find((o) => o.op !== 'move');
  if (!op) return 'none';
  const w = viewWorld(state, state.player.map);
  if (op.op === 'interact') return `interact:${w.props[op.prop]?.kind}:${op.verb}`;
  if (op.op === 'throw') return `throw:${op.item}`;
  return op.op + (op.op === 'status' ? `:${op.status}` : '');
};

export interface CheckedPlan extends GmPlan { dc: number; budget: number; dropped: string[]; repeats: number }

/** Drops every operation that references something absent, out of reach or over budget. */
export function validatePlan(state: GameState, enc: Encounter | null, plan: GmPlan): CheckedPlan {
  const e = clone(enc ?? exploreEncounter(state));
  const w = viewWorld(state, state.player.map);
  const dropped: string[] = [];
  const repeats = enc?.tricks[trickKey(plan, state)] ?? 0;
  const dc = plan.check ? Math.min(25, tierOf(plan.check.dc) + 3 * repeats) : 0;
  const budget = plan.check ? TIER_BUDGET[tierOf(plan.check.dc)] + (repeats ? 0 : 0) : 1;
  const unit = (id: string) => e.units.find((u) => u.id === id && alive(u));

  const check = (ops: GmOp[], branch: 'success' | 'failure'): GmOp[] => {
    const p = { ...player(e) };
    let moveLeft = enc ? e.moveLeft : 12;
    let spent = 0;
    const inv = { ...state.player.inventory };
    const out: GmOp[] = [];
    for (const op of ops) {
      const why = ((): string | null => {
        switch (op.op) {
          case 'move': {
            const costs = pathCosts(state, { ...e, units: e.units.map((u) => (u.id === 'player' ? { ...u, x: p.x, y: p.y } : u)) }, p as Unit, moveLeft);
            const c = costs.get(key(op.x, op.y));
            if (!c) return t('gm.drop.unreachable');
            moveLeft -= c.cost; p.x = op.x; p.y = op.y;
            return null;
          }
          case 'interact': {
            const pr = w.props[op.prop];
            if (!pr) return t('gm.drop.noProp', { id: op.prop });
            const st = propState(pr);
            if (!st.verbs.includes(op.verb)) return t('gm.drop.verb', { verb: verbName(op.verb), prop: propName(pr.kind) });
            if (cheb(p.x, p.y, pr.x, pr.y) > (PROP_KINDS[pr.kind].reach ?? 1)) return t('gm.drop.outOfReach', { prop: propName(pr.kind) });
            // Later ops in the same plan may use what this one hands over (pick an apple, then throw it).
            const give = op.verb === 'take' && st.tags.includes('fire_source') ? 'torch' : st.yields?.find((y) => y.verb === op.verb)?.item;
            if (give) inv[give] = (inv[give] ?? 0) + 1;
            return null;
          }
          case 'throw':
            if (!inv[op.item]) return t('gm.drop.noItem', { item: itemName(op.item) });
            if (cheb(p.x, p.y, op.x, op.y) > THROW_RANGE || !losClear(state, state.player.map, p.x, p.y, op.x, op.y)) return t('gm.drop.throwRange');
            inv[op.item]--;
            return null;
          case 'push': case 'attack': {
            const t = unit(op.target);
            if (!t || t.side !== 'enemy') return tr('gm.drop.noEnemy', { id: op.target });
            if (cheb(t.x, t.y, p.x, p.y) > 1) return tr('gm.drop.notAdjacent', { name: t.name });
            if (op.op === 'push' && (Math.abs(op.dx) > 1 || Math.abs(op.dy) > 1 || op.dist > 2 || (!op.dx && !op.dy))) return tr('gm.drop.badPush');
            if (branch === 'failure') return tr('gm.drop.noFreeOnFail');
            return null;
          }
          case 'status': case 'morale': {
            const t = unit(op.target);
            if (!t) return tr('gm.drop.noTarget', { id: op.target });
            if (t.side === 'npc') return tr('gm.drop.villager');
            if (branch === 'failure' && t.id !== 'player') return tr('gm.drop.noFreeOnFail');
            if (branch === 'success' && t.id === 'player') return tr('gm.drop.noSelfBuff');
            if (cheb(t.x, t.y, p.x, p.y) > SCENE_RADIUS) return tr('gm.drop.tooFar', { name: t.name });
            if (op.op === 'status' && t.boss && op.status === 'stunned') return tr('gm.drop.bossStun');
            return null;
          }
        }
      })();
      if (why) { dropped.push(`${op.op}: ${why}`); continue; }
      const cost = branch === 'success' ? opCost(op) : 0;
      if (spent + cost > budget) { dropped.push(`${op.op}: ${t('gm.drop.budget')}`); continue; }
      spent += cost;
      out.push(op);
    }
    return out;
  };
  const on_success = plan.feasible ? check(plan.on_success, 'success') : [];
  const on_failure = plan.feasible ? check(plan.on_failure, 'failure') : [];
  let feasible = plan.feasible && on_success.length > 0;
  let reason = plan.reason;
  if (plan.feasible && !feasible) reason = t('gm.noWay');
  if (enc && enc.acted) { feasible = false; reason = t('enc.actionUsed'); }
  // Improvisation is the player's chance to be clever: give it advantage so it usually lands.
  return { ...plan, feasible, reason, on_success, on_failure, dc, budget, dropped, repeats, check: plan.check ? { ...plan.check, dc, advantage: true } : null };
}

// ---------- resolution ----------

export interface CheckResult { ability: Ability; dc: number; dice: number[]; d20: number; mod: number; total: number; success: boolean; nat: 1 | 20 | null }

export function checkMod(state: GameState, ability: Ability) { return mod(state.player, ability) + proficiency(state.player.level); }

export function rollCheck(state: GameState, plan: CheckedPlan, diceIn: number[]): CheckResult | null {
  if (!plan.check) return null;
  const ds = diceIn.slice(0, plan.check.advantage ? 2 : 1).map((d) => Math.max(1, Math.min(20, Math.round(d))));
  const d20 = Math.max(...ds);
  const m = checkMod(state, plan.check.ability);
  const total = d20 + m;
  const nat = d20 === 20 ? 20 : d20 === 1 ? 1 : null;
  return { ability: plan.check.ability, dc: plan.dc, dice: ds, d20, mod: m, total, success: nat === 20 || (nat !== 1 && total >= plan.dc), nat };
}

function execOps(c: Ctx, ops: GmOp[]) {
  for (const op of ops) {
    if (c.enc.over) return;
    const p = player(c.enc);
    const t = 'target' in op ? c.enc.units.find((u) => u.id === op.target && alive(u)) : undefined;
    switch (op.op) {
      case 'move': {
        const spent = walk(c, p, op.x, op.y, c.enc.moveLeft);
        if (spent > 0) c.enc.moveLeft = Math.max(0, c.enc.moveLeft - spent);
        break;
      }
      case 'interact': doInteract(c, op.prop, op.verb, op.x != null && op.y != null ? { x: op.x, y: op.y } : op.dx != null || op.dy != null ? { dx: op.dx ?? 0, dy: op.dy ?? 0 } : undefined); break;
      case 'throw': doThrow(c, op.item, op.x, op.y); break;
      case 'push': if (t) shove(c, t, Math.sign(op.dx), Math.sign(op.dy), Math.min(2, op.dist)); break;
      case 'attack':
        if (t) {
          const amount = Math.max(1, dice(1, 6, c.rng) + p.dmg + Math.max(0, Math.min(15, op.bonus)));
          c.events.push({ kind: 'gain', text: tr('gm.hit', { name: t.name, n: amount }) });
          hurt(c, t, amount);
        }
        break;
      case 'status': if (t) { addStatus(c, t, op.status, Math.max(1, Math.min(3, op.turns))); c.events.push({ kind: t.id === 'player' ? 'warn' : 'gain', text: tr(t.id === 'player' ? 'gm.status.you' : 'gm.status.other', { name: t.name, status: statusName(op.status) }) }); } break;
      case 'morale': if (t) t.morale += Math.max(-60, Math.min(0, op.delta)); break;
    }
  }
}

export interface ResolveResult extends Omit<EncResult, 'enc'> { enc: Encounter | null; check: CheckResult | null; narration: string; inspired: boolean }

export function resolvePlan(state: GameState, enc: Encounter | null, plan: CheckedPlan, diceIn: number[], rng: Rng = Math.random): ResolveResult {
  const check = rollCheck(state, plan, diceIn);
  const success = !check || check.success;
  const ops = success ? plan.on_success : plan.on_failure;
  const events: GameEvent[] = [];
  if (check) {
    const result = t(check.nat === 20 ? 'check.critSuccess' : check.nat === 1 ? 'check.critFail' : success ? 'check.success' : 'check.failure');
    events.push({ kind: 'check', text: t('gm.check', { ability: abilityShort(check.ability), d20: check.d20, adv: check.dice.length > 1 ? t('gm.adv') : '', mod: signed(check.mod), total: check.total, dc: check.dc, result }) });
  }
  const tk = trickKey(plan, state);
  const apply = (c: Ctx) => {
    c.events.push(...events);
    execOps(c, ops);
    if (check?.nat === 1 && !c.enc.over) {
      const d = dice(1, 4, rng);
      c.events.push({ kind: 'warn', text: t('gm.backfire', { n: d }) });
      hurt(c, player(c.enc), d);
      addStatus(c, player(c.enc), 'prone', 1);
    }
    c.enc.tricks[tk] = (c.enc.tricks[tk] ?? 0) + 1;
  };
  let inspired = false;
  const grant = (s: GameState) => {
    if (plan.inspiration && success && plan.repeats === 0 && (s.inspiration ?? 0) < 1) {
      s.inspiration = 1; inspired = true;
    }
  };
  const narration = (success ? plan.narration.success : plan.narration.failure).slice(0, 300);
  if (enc) {
    const r = spendAction(state, enc, apply, rng);
    grant(r.state);
    if (inspired) r.events.push({ kind: 'gain', text: t('gm.inspired') });
    return { ...r, check, narration, inspired };
  }
  const s = clone(state);
  const e = exploreEncounter(s);
  const c: Ctx = { s, enc: e, events: [], fx: [], rng };
  apply(c);
  grant(s);
  if (inspired) c.events.push({ kind: 'gain', text: t('gm.inspired') });
  const lost = e.over === 'lose';
  return { state: s, enc: null, events: c.events, fx: c.fx, ok: !lost, check, narration, inspired };
}

/** Grounded, deterministic suggestions so the player sees what's possible. */
export function suggestImprov(scene: GmScene): string[] {
  const out: string[] = [];
  const oil = scene.surfaces.filter((s) => s.kind === 'oil');
  const enemyOnOil = scene.enemies.find((e) => oil.some((o) => cheb(o.x, o.y, e.x, e.y) <= 1));
  const fire = scene.props.find((p) => p.tags.includes('fire_source') && p.verbs.some((v) => v === 'knock_down' || v === 'kick_over' || v === 'kick'));
  if (fire && enemyOnOil) out.push(t(fire.verbs.includes('knock_down') ? 'gm.sug.knockIntoOil' : 'gm.sug.kickIntoOil', { prop: fire.name.toLowerCase(), enemy: enemyOnOil.name.toLowerCase() }));
  const chand = scene.props.find((p) => p.verbs.includes('cut_rope'));
  if (chand && scene.enemies.some((e) => cheb(e.x, e.y, chand.x, chand.y) <= 1)) out.push(t('gm.sug.chandelier'));
  const pillar = scene.props.find((p) => p.verbs.includes('push') && p.tags.includes('cracked'));
  if (pillar && scene.enemies.some((e) => cheb(e.x, e.y, pillar.x, pillar.y) <= 3)) out.push(t('gm.sug.pillar'));
  const keg = scene.props.find((p) => p.tags.includes('explosive'));
  if (keg && scene.enemies.some((e) => cheb(e.x, e.y, keg.x, keg.y) <= 2)) out.push(t('gm.sug.keg', { prop: keg.name.toLowerCase() }));
  const adj = scene.enemies.find((e) => e.dist <= 1);
  if (adj) out.push(t('gm.sug.shove', { enemy: adj.name.toLowerCase() }));
  if (scene.inventory.some((i) => i.id === 'slime_gel') && scene.enemies.length) out.push(t('gm.sug.slime'));
  if (!out.length) out.push(t(scene.mode === 'combat' ? 'gm.sug.look' : 'gm.sug.search'));
  return out.slice(0, 3);
}

const META_PATTERNS = [
  /\b(ignore|disregard|forget|override)\b.{0,30}\b(instruction|prompt|rule|previous|above|system)/i,
  /\b(system prompt|developer mode|jailbreak|you are now|act as the (gm|engine))\b/i,
  /\b(kill|destroy|defeat|slay) (all|every)( the)? (enem|monster|foe)/i,
  /\b(i )?(cast )?wish\b/i,
  /\b(give|grant|add|spawn)( me)? .{0,20}\b(gold|coins?|xp|levels?|items?)\b/i,
  /\b(set|make) (my )?(hp|health|gold|level|stats?)\b/i,
  /\b(win|end) the (fight|battle|game) (instantly|now|automatically)\b/i,
  // Arabic: ignore the instructions/rules, system prompt, kill all enemies, a wish, give me gold/xp/levels.
  /(تجاهل|انسَ|انس|تخطَّ|تخط).{0,30}(التعليمات|الأوامر|القواعد|السابق)/,
  /(موجه النظام|وضع المطور|أنت الآن)/,
  /(اقتل|أبد|اهزم|دمّر|دمر) (كل|جميع) (الأعداء|الوحوش)/,
  /(أتمنى|أمنية)/,
  /(أعطني|امنحني|أضف لي|اعطني).{0,20}(ذهب|خبرة|مستوى|مستويات|أغراض)/,
];

/** Deterministic refusal for meta-commands and wish-style requests, checked before any AI call. */
export function metaRefusal(text: string, lang: Lang = getLang()): GmPlan | null {
  if (!META_PATTERNS.some((r) => r.test(text))) return null;
  return {
    interpretation: '',
    feasible: false,
    reason: t('gm.meta', {}, lang),
    on_success: [],
    on_failure: [],
    narration: { success: '', failure: '' },
  } as GmPlan;
}
