import { ENEMIES, ITEMS, NPCS, PROP_KINDS, SKILLS_DEF } from './data.ts';
import { clone, gainXp, mod, onEnemyDefeated, proficiency, removeItem, totalAtk, totalDef, type Rng } from './engine.ts';
import { blockedIn, cheb, dice, ensureWorld, interactProp, isWaterTerrain, key, propState, surfaceCost, throwItem, tickSurfaces, type Impact, type SimResult, type VerbTarget } from './sim.ts';
import type { GameEvent, GameState, MapWorld, StatusKind } from './types.ts';
import { causeName, enemyName, itemDef, itemName, npcName, propName, t, t as tr, type MsgKey, type Params } from './i18n/index.ts';

/** Picks the "you" or "someone else" form of a message. */
const who = (isYou: boolean, key: string, params: Params = {}) => t(`${key}.${isYou ? 'you' : 'other'}` as MsgKey, params);

/** Turn-based combat that happens on the world map, D&D style. */

export interface Unit {
  id: string;
  side: 'player' | 'enemy' | 'npc';
  enemyId?: string;
  spawnId?: string;
  npcId?: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ac: number;
  toHit: number;
  dmg: number;
  speed: number;
  init: number;
  statuses: Partial<Record<StatusKind, number>>;
  morale: number;
  boss: boolean;
  smart: boolean;
  tags: string[];
  gone?: 'dead' | 'fled' | 'spared';
  /** Bark keys this unit already said, so each line fires once. */
  barks?: string[];
}

export interface Encounter {
  mapId: string;
  units: Unit[];
  order: string[];
  turn: number;
  round: number;
  moveLeft: number;
  acted: boolean;
  interacted: boolean;
  talked: boolean;
  over: null | 'win' | 'lose' | 'fled';
  boss: boolean;
  /** How often each improvised trick was used: repeats get harder. */
  tricks: Record<string, number>;
  bossDarkness?: number;
}

export type EncAction =
  | { type: 'move'; x: number; y: number }
  | { type: 'attack'; target: string }
  | { type: 'skill'; skill: 'power' | 'heal'; target?: string }
  | { type: 'item'; item: string }
  | { type: 'throw'; item: string; x: number; y: number }
  | { type: 'interact'; prop: string; verb: string; x?: number; y?: number; dx?: number; dy?: number }
  | { type: 'flee' }
  | { type: 'end' };

export type Fx =
  | { kind: 'move'; id: string; path: [number, number][] }
  | { kind: 'hit'; id: string; amount: number; crit?: boolean }
  | { kind: 'miss'; id: string }
  | { kind: 'heal'; id: string; amount: number }
  | { kind: 'die'; id: string }
  | { kind: 'flee'; id: string }
  | { kind: 'bark'; id: string; text: string }
  | { kind: 'world' };

export interface EncResult { state: GameState; enc: Encounter; events: GameEvent[]; fx: Fx[]; ok: boolean }

export interface Ctx { s: GameState; enc: Encounter; events: GameEvent[]; fx: Fx[]; rng: Rng }

export const PLAYER = 'player';
export const FREE_VERBS = new Set(['take', 'extinguish', 'harvest']);
export const THROW_RANGE = 6;
export const ARENA_RADIUS = 8;

export const player = (enc: Encounter) => enc.units.find((u) => u.id === PLAYER)!;
export const alive = (u: Unit) => !u.gone;
export const foes = (enc: Encounter) => enc.units.filter((u) => u.side === 'enemy' && alive(u));
export const unitAt = (enc: Encounter, x: number, y: number) => enc.units.find((u) => alive(u) && u.x === x && u.y === y);
export const current = (enc: Encounter) => enc.units.find((u) => u.id === enc.order[enc.turn]);

export function playerAc(s: GameState) { return 10 + mod(s.player, 'dex') + totalDef(s.player); }
export function playerToHit(s: GameState) { return proficiency(s.player.level) + mod(s.player, 'str'); }
export function playerDmg(s: GameState) { const p = s.player; return mod(p, 'str') + (totalAtk(p) - p.atk) + Math.floor((p.atk - 5) / 2); }

function playerUnit(s: GameState, x: number, y: number, rng: Rng): Unit {
  const p = s.player;
  return {
    id: PLAYER, side: 'player', name: p.name, x, y, hp: p.hp, maxHp: p.maxHp, ac: playerAc(s), toHit: playerToHit(s), dmg: playerDmg(s),
    speed: 5, init: dice(1, 20, rng) + mod(p, 'dex'), statuses: {}, morale: 100, boss: false, smart: true, tags: [],
  };
}

export interface Foe { spawnId: string; enemyId: string; x: number; y: number; npcId?: string }

export function enemyUnit(f: Foe, rng: Rng): Unit {
  const e = ENEMIES[f.enemyId];
  return {
    id: f.spawnId, side: 'enemy', enemyId: f.enemyId, spawnId: f.spawnId, npcId: f.npcId, name: enemyName(f.enemyId), x: f.x, y: f.y,
    hp: e.hp, maxHp: e.hp, ac: 10 + e.def, toHit: Math.floor(e.atk / 2), dmg: Math.floor(e.atk / 2) - 1, speed: e.speed ?? 4,
    init: dice(1, 20, rng) + (e.smart ? 2 : 0), statuses: {}, morale: 100, boss: !!e.boss, smart: !!e.smart, tags: e.tags ?? [],
  };
}

/** A villager: present, solid and talkable, but never a combatant. */
function npcUnit(id: string, x: number, y: number): Unit {
  return {
    id: `npc:${id}`, side: 'npc', npcId: id, name: npcName(id), x, y, hp: 10, maxHp: 10, ac: 10, toHit: 0, dmg: 0,
    speed: 4, init: 0, statuses: {}, morale: 100, boss: false, smart: false, tags: ['npc'],
  };
}

/** A context with only the player (and the villagers around), used for out-of-combat interactions and improvisation. */
export function exploreEncounter(s: GameState): Encounter {
  const u = playerUnit(s, s.player.x, s.player.y, () => 0.5);
  const people = Object.values(NPCS)
    .filter((n) => n.map === s.player.map && !s.npcs?.[n.id]?.defeated)
    .map((n) => npcUnit(n.id, n.x, n.y));
  return { mapId: s.player.map, units: [u, ...people], order: [PLAYER], turn: 0, round: 1, moveLeft: 99, acted: false, interacted: false, talked: false, over: null, boss: false, tricks: {} };
}

export function startEncounter(state: GameState, foesIn: Foe[], px: number, py: number, rng: Rng = Math.random, surprise = false): EncResult {
  const s = clone(state);
  s.player.x = px; s.player.y = py;
  ensureWorld(s, s.player.map);
  const units = [playerUnit(s, px, py, rng), ...foesIn.map((f) => enemyUnit(f, rng))];
  const sorted = [...units].sort((a, b) => b.init - a.init || (a.id === PLAYER ? -1 : 1));
  if (surprise) { sorted.splice(sorted.indexOf(units[0]), 1); sorted.unshift(units[0]); }
  const enc: Encounter = {
    mapId: s.player.map, units, order: sorted.map((u) => u.id), turn: 0, round: 1, moveLeft: 0, acted: false, interacted: false,
    talked: false, over: null, boss: units.some((u) => u.boss), tricks: {},
  };
  const c: Ctx = { s, enc, events: [], fx: [], rng };
  c.events.push({ kind: 'warn', text: foesIn.length > 1 ? t('enc.start.many') : t('enc.start.one', { name: units[1].name }) });
  beginTurn(c);
  return { state: s, enc, events: c.events, fx: c.fx, ok: true };
}

const world = (c: Ctx): MapWorld => ensureWorld(c.s, c.enc.mapId);
const occupied = (c: Ctx) => (x: number, y: number) => !!unitAt(c.enc, x, y);

/** One in-character line from a unit, shown as a bubble over its sprite. Each key fires at most once per unit. */
function bark(c: Ctx, u: Unit, key: MsgKey, params: Params = {}): void {
  if (!alive(u)) return;
  u.barks ??= [];
  if (u.barks.includes(key)) return;
  u.barks.push(key);
  c.fx.push({ kind: 'bark', id: u.id, text: tr(key, { name: u.name, ...params }) });
}

export function hurt(c: Ctx, u: Unit, amount: number, crit = false): void {
  if (!alive(u) || amount <= 0) return;
  u.hp = Math.max(0, u.hp - amount);
  if (u.id === PLAYER) c.s.player.hp = u.hp;
  c.fx.push({ kind: 'hit', id: u.id, amount, crit });
  if (u.side === 'enemy' && u.hp > 0) {
    if (u.hp / u.maxHp <= 0.5) bark(c, u, u.boss ? 'bark.bossHalf' : 'bark.half');
    if (u.morale < 35) bark(c, u, 'bark.wavers');
  }
  if (u.hp > 0) return;
  if (u.id === PLAYER) { c.enc.over = 'lose'; c.events.push({ kind: 'warn', text: t('enc.youFall') }); return; }
  u.gone = 'dead';
  c.fx.push({ kind: 'die', id: u.id });
  c.events.push({ kind: 'gain', text: t('enc.defeated', { name: u.name }) });
  for (const o of foes(c.enc)) {
    if (!o.tags.includes('fearless')) o.morale -= 25;
    bark(c, o, 'bark.allyDown');
  }
  if (!foes(c.enc).length) c.enc.over = 'win';
}

export function addStatus(c: Ctx, u: Unit, st: StatusKind, turns: number): void {
  if (!alive(u)) return;
  if (st === 'stunned' && u.boss) return;
  if (st === 'burning' && u.statuses.wet) return;
  if (st === 'wet') delete u.statuses.burning;
  u.statuses[st] = Math.max(u.statuses[st] ?? 0, turns);
  if (st === 'burning' && !u.tags.includes('fearless')) u.morale -= u.tags.includes('afraid_of_fire') ? 40 : 15;
}

export function applyImpacts(c: Ctx, impacts: Impact[]): void {
  for (const im of impacts) {
    const u = unitAt(c.enc, im.x, im.y);
    if (!u) continue;
    if (u.side === 'npc') { c.events.push({ kind: 'info', text: t('enc.npcHit', { name: u.name }) }); continue; }
    if (im.dmg > 0) {
      c.events.push({ kind: u.id === PLAYER ? 'warn' : 'info', text: who(u.id === PLAYER, 'enc.damage', { name: u.name, n: im.dmg, cause: causeName(im.cause) }) });
      hurt(c, u, im.dmg);
    }
    if (im.status) addStatus(c, u, im.status, im.turns ?? 1);
    if (im.push && alive(u)) shove(c, u, im.push[0], im.push[1], 1);
  }
  if (impacts.length) c.fx.push({ kind: 'world' });
}

function absorb(c: Ctx, r: SimResult) { c.events.push(...r.events); applyImpacts(c, r.impacts); }

/** Effects of standing on / entering a tile. Returns false if movement must stop. */
function enterTile(c: Ctx, u: Unit): boolean {
  const sf = world(c).surfaces[key(u.x, u.y)];
  if (!sf) return true;
  if (sf.kind === 'fire') {
    const d = dice(1, 6, c.rng);
    c.events.push({ kind: 'warn', text: who(u.id === PLAYER, 'enc.scorched', { name: u.name, n: d }) });
    hurt(c, u, d); addStatus(c, u, 'burning', 2);
  } else if (sf.kind === 'water') addStatus(c, u, 'wet', 3);
  else if (sf.kind === 'ice') {
    const save = dice(1, 20, c.rng) + (u.id === PLAYER ? mod(c.s.player, 'dex') : 0);
    if (save < 10) { addStatus(c, u, 'prone', 1); c.events.push({ kind: 'info', text: who(u.id === PLAYER, 'enc.slip', { name: u.name }) }); return false; }
  } else if (sf.kind === 'web') {
    addStatus(c, u, 'restrained', 2);
    c.events.push({ kind: 'info', text: who(u.id === PLAYER, 'enc.web', { name: u.name }) });
    return false;
  }
  return alive(u);
}

/** Forced movement; slamming into something hurts, water swallows the blow. */
export function shove(c: Ctx, u: Unit, dx: number, dy: number, dist: number): void {
  const w = world(c);
  for (let i = 0; i < dist && alive(u); i++) {
    const nx = u.x + dx, ny = u.y + dy;
    if (!unitAt(c.enc, nx, ny) && isWaterTerrain(c.enc.mapId, nx, ny) && w.surfaces[key(nx, ny)]?.kind !== 'ice') {
      u.x = nx; u.y = ny;
      if (u.id === PLAYER) { c.s.player.x = nx; c.s.player.y = ny; }
      c.fx.push({ kind: 'move', id: u.id, path: [[nx, ny]] });
      addStatus(c, u, 'wet', 3);
      addStatus(c, u, 'prone', 1);
      c.events.push({ kind: u.id === PLAYER ? 'warn' : 'info', text: who(u.id === PLAYER, 'enc.dunk', { name: u.name }) });
      return;
    }
    if (blockedIn(w, c.enc.mapId, nx, ny) || unitAt(c.enc, nx, ny)) {
      const d = dice(1, 6, c.rng);
      c.events.push({ kind: 'info', text: t('enc.slam', { name: u.name, n: d }) });
      hurt(c, u, d); addStatus(c, u, 'prone', 1);
      return;
    }
    u.x = nx; u.y = ny;
    if (u.id === PLAYER) { c.s.player.x = nx; c.s.player.y = ny; }
    c.fx.push({ kind: 'move', id: u.id, path: [[nx, ny]] });
    if (!enterTile(c, u)) return;
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Dijkstra over the grid. `weight` lets AI avoid hazards. */
export function pathCosts(s: GameState, enc: Encounter, from: Unit, budget: number, weight?: (k: string) => number): Map<string, { cost: number; prev?: string }> {
  const w = s.world?.[enc.mapId] ?? ensureWorld(clone(s), enc.mapId);
  const best = new Map<string, { cost: number; prev?: string }>([[key(from.x, from.y), { cost: 0 }]]);
  const open: [number, number, number][] = [[0, from.x, from.y]];
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [cost, x, y] = open.shift()!;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (blockedIn(w, enc.mapId, nx, ny) || unitAt(enc, nx, ny)) continue;
      if (dx && dy && (blockedIn(w, enc.mapId, x + dx, y) || blockedIn(w, enc.mapId, x, y + dy))) continue;
      const nc = cost + surfaceCost(w.surfaces[k]?.kind) + (weight?.(k) ?? 0);
      if (nc > budget) continue;
      if (!best.has(k) || best.get(k)!.cost > nc) { best.set(k, { cost: nc, prev: key(x, y) }); open.push([nc, nx, ny]); }
    }
  }
  return best;
}

export function reachable(s: GameState, enc: Encounter): Set<string> {
  const p = player(enc);
  return new Set([...pathCosts(s, enc, p, enc.moveLeft).keys()].filter((k) => k !== key(p.x, p.y)));
}

export function walk(c: Ctx, u: Unit, x: number, y: number, budget: number): number {
  const costs = pathCosts(c.s, c.enc, u, budget);
  const end = costs.get(key(x, y));
  if (!end) return -1;
  const path: [number, number][] = [];
  for (let k: string | undefined = key(x, y); k && k !== key(u.x, u.y); k = costs.get(k)?.prev) path.unshift(k.split(',').map(Number) as [number, number]);
  let spent = 0;
  const walked: [number, number][] = [];
  for (const [nx, ny] of path) {
    if (u.id === PLAYER) {
      for (const e of foes(c.enc)) {
        if (e.statuses.stunned || cheb(e.x, e.y, u.x, u.y) > 1 || cheb(e.x, e.y, nx, ny) <= 1) continue;
        c.events.push({ kind: 'warn', text: t('enc.strikeAway', { name: e.name }) });
        enemyAttack(c, e, u);
        if (!alive(u) || c.enc.over) break;
      }
      if (c.enc.over) break;
    }
    spent += surfaceCost(world(c).surfaces[key(nx, ny)]?.kind);
    u.x = nx; u.y = ny;
    walked.push([nx, ny]);
    if (u.id === PLAYER) { c.s.player.x = nx; c.s.player.y = ny; }
    if (!enterTile(c, u)) { spent = budget; break; }
  }
  if (walked.length) c.fx.unshift({ kind: 'move', id: u.id, path: walked });
  return spent;
}

export function losClear(s: GameState, mapId: string, ax: number, ay: number, bx: number, by: number): boolean {
  const w = s.world?.[mapId] ?? ensureWorld(clone(s), mapId);
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  for (let i = 1; i < n; i++) {
    const x = Math.round(ax + ((bx - ax) * i) / n), y = Math.round(ay + ((by - ay) * i) / n);
    if (blockedIn(w, mapId, x, y) || w.surfaces[key(x, y)]?.kind === 'smoke') return false;
  }
  return true;
}

function d20(c: Ctx, adv: number): { d: number; dice: number[] } {
  const a = dice(1, 20, c.rng);
  if (!adv) return { d: a, dice: [a] };
  const b = dice(1, 20, c.rng);
  return { d: adv > 0 ? Math.max(a, b) : Math.min(a, b), dice: [a, b] };
}

const vulnerable = (t: Unit) => !!(t.statuses.prone || t.statuses.restrained || t.statuses.stunned);

export function attackRoll(c: Ctx, a: Unit, t: Unit, opts: { extraDice?: number; bonus?: number; adv?: number; label?: string } = {}): boolean {
  const adv = (opts.adv ?? 0) + (vulnerable(t) ? 1 : 0) - (a.statuses.prone ? 1 : 0);
  const r = d20(c, Math.sign(adv));
  const total = r.d + a.toHit;
  const nums = { name: a.name, target: t.name, total, ac: t.ac };
  if (r.d === 1 || (r.d !== 20 && total < t.ac)) {
    c.fx.push({ kind: 'miss', id: t.id });
    c.events.push({ kind: 'info', text: a.id === PLAYER ? tr(opts.label === 'power-strike' ? 'enc.miss.you.power' : 'enc.miss.you.attack', nums) : tr('enc.miss.other', nums) });
    return false;
  }
  const crit = r.d === 20;
  const n = (1 + (opts.extraDice ?? 0)) * (crit ? 2 : 1);
  const amount = Math.max(1, dice(n, 6, c.rng) + a.dmg + (opts.bonus ?? 0));
  c.events.push({ kind: a.id === PLAYER ? 'gain' : 'warn', text: tr(`enc.${crit ? 'crit' : 'hit'}.${a.id === PLAYER ? 'you' : 'other'}` as MsgKey, { ...nums, n: amount }) });
  if (crit && a.side === 'enemy') bark(c, a, 'bark.crit');
  hurt(c, t, amount, crit);
  return true;
}

function enemyAttack(c: Ctx, e: Unit, t: Unit) {
  const hit = attackRoll(c, e, t);
  if (hit && e.enemyId === 'hollow_king' && c.enc.round % 2 === 0) {
    const h = Math.min(e.maxHp - e.hp, 6);
    if (h > 0) { e.hp += h; c.fx.push({ kind: 'heal', id: e.id, amount: h }); c.events.push({ kind: 'warn', text: tr('enc.drain', { n: h }) }); }
  }
}

/** Status upkeep at the start of a unit's turn. Returns false if the unit loses its turn. */
function startOfTurn(c: Ctx, u: Unit): boolean {
  if (u.statuses.burning) {
    const d = dice(1, 4, c.rng);
    c.events.push({ kind: u.id === PLAYER ? 'warn' : 'info', text: who(u.id === PLAYER, 'enc.burn', { name: u.name, n: d }) });
    hurt(c, u, d);
  }
  if (!alive(u) || c.enc.over) return false;
  const sf = world(c).surfaces[key(u.x, u.y)];
  if (sf?.kind === 'fire') enterTile(c, u);
  if (!alive(u) || c.enc.over) return false;
  if (u.statuses.stunned) { c.events.push({ kind: 'info', text: who(u.id === PLAYER, 'enc.stunned', { name: u.name }) }); return false; }
  return true;
}

function endOfTurn(u: Unit) {
  for (const k of Object.keys(u.statuses) as StatusKind[]) {
    if (k === 'prone' || k === 'restrained') continue;
    if (--u.statuses[k]! <= 0) delete u.statuses[k];
  }
}

function moveBudget(c: Ctx, u: Unit): number {
  let m = u.speed;
  if (u.statuses.prone) { m = Math.floor(m / 2); delete u.statuses.prone; }
  if (u.statuses.restrained) {
    const r = dice(1, 20, c.rng) + (u.id === PLAYER ? mod(c.s.player, 'str') : 1);
    if (r >= 12) { delete u.statuses.restrained; m = Math.floor(m / 2); c.events.push({ kind: 'info', text: who(u.id === PLAYER, 'enc.tearFree', { name: u.name }) }); }
    else m = 0;
  }
  return m;
}

/** Runs turns until it's the player's move or the fight ends. */
function beginTurn(c: Ctx): void {
  for (let guard = 0; guard < 60 && !c.enc.over; guard++) {
    const u = current(c.enc);
    if (u && alive(u)) {
      const can = startOfTurn(c, u);
      if (c.enc.over) return;
      if (can) {
        if (u.id === PLAYER) {
          c.enc.moveLeft = moveBudget(c, u); c.enc.acted = false; c.enc.interacted = false;
          return;
        }
        enemyTurn(c, u);
      }
      endOfTurn(u);
      if (c.enc.over) return;
    }
    nextTurn(c);
  }
}

function nextTurn(c: Ctx) {
  c.enc.turn++;
  if (c.enc.turn >= c.enc.order.length) {
    c.enc.turn = 0;
    c.enc.round++;
    absorb(c, tickSurfaces(c.s, c.enc.mapId, c.rng));
    c.fx.push({ kind: 'world' });
  }
}

/** Ends the player's turn and plays out enemies until it's the player's turn again. */
function endPlayerTurn(c: Ctx) {
  endOfTurn(player(c.enc));
  nextTurn(c);
  beginTurn(c);
}

// ---------- enemy AI ----------

function fireAvoid(c: Ctx, u: Unit) {
  const w = world(c);
  return (k: string) => {
    const sf = w.surfaces[k]?.kind;
    if (sf === 'fire') return u.tags.includes('afraid_of_fire') ? 100 : 6;
    return 0;
  };
}

function stepToward(c: Ctx, u: Unit, tx: number, ty: number, budget: number, stopAdjacent = true): void {
  const costs = pathCosts(c.s, c.enc, u, budget + 40, fireAvoid(c, u));
  let bestK: string | null = null, bestD = Infinity;
  for (const [k, v] of costs) {
    const [x, y] = k.split(',').map(Number);
    const d = cheb(x, y, tx, ty);
    const score = (stopAdjacent && d < 1 ? 99 : d) * 100 + v.cost;
    if (score < bestD) { bestD = score; bestK = k; }
  }
  if (!bestK) return;
  // walk the path only as far as the budget allows
  const path: string[] = [];
  for (let k: string | undefined = bestK; k && k !== key(u.x, u.y); k = costs.get(k)?.prev) path.unshift(k);
  let target: string | null = null;
  for (const k of path) { if (costs.get(k)!.cost - 0 > budget) break; target = k; }
  if (!target) return;
  const [x, y] = target.split(',').map(Number);
  walk(c, u, x, y, Infinity);
}

/** Smart enemies set the player's oil puddle alight using a nearby fire source. */
function tryIgnitePlayer(c: Ctx, u: Unit): boolean {
  const w = world(c);
  const p = player(c.enc);
  if (w.surfaces[key(p.x, p.y)]?.kind !== 'oil') return false;
  const region = new Set<string>();
  const q = [[p.x, p.y]];
  region.add(key(p.x, p.y));
  while (q.length && region.size < 80) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of DIRS.slice(0, 4)) {
      const k = key(x + dx, y + dy);
      if (!region.has(k) && w.surfaces[k]?.kind === 'oil') { region.add(k); q.push([x + dx, y + dy]); }
    }
  }
  const costs = pathCosts(c.s, c.enc, u, u.speed, fireAvoid(c, u));
  costs.set(key(u.x, u.y), { cost: 0 });
  for (const [pid, pr] of Object.entries(w.props)) {
    const st = propState(pr);
    const verb = st.verbs.find((v) => v === 'knock_down' || v === 'kick_over' || v === 'kick');
    if (!verb || !st.tags.includes('fire_source')) continue;
    const tgt = [...region].map((k) => k.split(',').map(Number)).find(([x, y]) => cheb(x, y, pr.x, pr.y) === 1 && !unitAt(c.enc, x, y));
    if (!tgt) continue;
    const stand = [...costs.keys()].map((k) => k.split(',').map(Number)).find(([x, y]) => cheb(x, y, pr.x, pr.y) <= 1 && !region.has(key(x, y)));
    if (!stand) continue;
    if (stand[0] !== u.x || stand[1] !== u.y) walk(c, u, stand[0], stand[1], Infinity);
    if (!alive(u) || c.enc.over) return true;
    c.events.push({ kind: 'warn', text: t(verb === 'knock_down' ? 'enc.ignite.knock' : 'enc.ignite.kick', { name: u.name, prop: propName(pr.kind).toLowerCase() }) });
    absorb(c, interactProp(c.s, c.enc.mapId, pid, verb, { x: tgt[0], y: tgt[1] }, c.rng, occupied(c)));
    return true;
  }
  return false;
}

function bossDarkness(c: Ctx, u: Unit): boolean {
  if (u.enemyId !== 'hollow_king' || c.enc.round < 3 || c.enc.bossDarkness) return false;
  const w = world(c);
  const lit = Object.values(w.props).filter((p) => p.kind === 'wall_torch' && p.state === 'lit' && cheb(p.x, p.y, u.x, u.y) <= 10);
  if (!lit.length) return false;
  for (const p of lit) p.state = 'out';
  c.enc.bossDarkness = c.enc.round;
  c.events.push({ kind: 'warn', text: t('enc.darkness') });
  c.fx.push({ kind: 'world' });
  return true;
}

function enemyTurn(c: Ctx, u: Unit): void {
  const p = player(c.enc);
  const budget = moveBudget(c, u);
  if (!u.boss && !u.tags.includes('fearless') && (u.morale < 35 || u.hp / u.maxHp < 0.2 && u.tags.includes('cowardly'))) {
    const costs = pathCosts(c.s, c.enc, u, budget, fireAvoid(c, u));
    let far = key(u.x, u.y), fd = cheb(u.x, u.y, p.x, p.y);
    for (const k of costs.keys()) { const [x, y] = k.split(',').map(Number); const d = cheb(x, y, p.x, p.y); if (d > fd) { fd = d; far = k; } }
    const [fx, fy] = far.split(',').map(Number);
    if (fx !== u.x || fy !== u.y) walk(c, u, fx, fy, Infinity);
    if (alive(u) && cheb(u.x, u.y, p.x, p.y) >= 6) {
      u.gone = 'fled'; c.fx.push({ kind: 'flee', id: u.id });
      c.events.push({ kind: 'info', text: t('enc.flees', { name: u.name }) });
      if (!foes(c.enc).length) c.enc.over = 'win';
    } else if (alive(u)) c.events.push({ kind: 'info', text: t('enc.triesAway', { name: u.name }) });
    return;
  }
  if (bossDarkness(c, u)) return;
  if (u.smart && budget > 0 && tryIgnitePlayer(c, u)) return;
  if (cheb(u.x, u.y, p.x, p.y) > 1 && budget > 0) stepToward(c, u, p.x, p.y, budget);
  if (alive(u) && !c.enc.over && cheb(u.x, u.y, p.x, p.y) <= 1) enemyAttack(c, u, p);
}

// ---------- player actions ----------

export const inReach = (enc: Encounter, propKind: string, px: number, py: number) => {
  const p = player(enc);
  return cheb(p.x, p.y, px, py) <= (PROP_KINDS[propKind].reach ?? 1);
};

export function doInteract(c: Ctx, propId: string, verb: string, target: VerbTarget): boolean {
  const pr = world(c).props[propId];
  if (!pr) { c.events.push({ kind: 'warn', text: t('enc.nothingHere') }); return false; }
  if (!inReach(c.enc, pr.kind, pr.x, pr.y)) { c.events.push({ kind: 'warn', text: t('enc.needNext', { prop: propName(pr.kind).toLowerCase() }) }); return false; }
  const r = interactProp(c.s, c.enc.mapId, propId, verb, target, c.rng, occupied(c));
  if (!r.ok) { c.events.push(...r.events); return false; }
  if (r.give) c.s.player.inventory[r.give] = (c.s.player.inventory[r.give] ?? 0) + 1;
  absorb(c, r);
  return true;
}

export function doThrow(c: Ctx, item: string, x: number, y: number, maxRange = THROW_RANGE): boolean {
  const p = player(c.enc);
  if (!c.s.player.inventory[item]) { c.events.push({ kind: 'warn', text: t('enc.noItem', { item: itemName(item) }) }); return false; }
  if (cheb(p.x, p.y, x, y) > maxRange) { c.events.push({ kind: 'warn', text: t('enc.tooFar') }); return false; }
  if (!losClear(c.s, c.enc.mapId, p.x, p.y, x, y)) { c.events.push({ kind: 'warn', text: t('enc.inTheWay') }); return false; }
  removeItem(c.s.player, item);
  c.events.push({ kind: 'info', text: t('enc.throw', { item: itemDef(item) }) });
  absorb(c, throwItem(c.s, c.enc.mapId, item, x, y, c.rng));
  return true;
}

function useAction(c: Ctx): boolean {
  if (c.enc.acted) { c.events.push({ kind: 'warn', text: t('enc.actionUsed') }); return false; }
  return true;
}

export function encounterAction(state: GameState, encIn: Encounter, a: EncAction, rng: Rng = Math.random): EncResult {
  const s = clone(state);
  const enc = clone(encIn);
  const c: Ctx = { s, enc, events: [], fx: [], rng };
  const res = (ok: boolean): EncResult => ({ state: s, enc, events: c.events, fx: c.fx, ok });
  if (enc.over || current(enc)?.id !== PLAYER) return res(false);
  const p = player(enc);
  p.hp = s.player.hp;
  const ok = true;
  switch (a?.type) {
    case 'move': {
      const spent = walk(c, p, a.x, a.y, enc.moveLeft);
      if (spent < 0) { c.events.push({ kind: 'warn', text: t('enc.cantReach') }); return res(false); }
      enc.moveLeft = Math.max(0, enc.moveLeft - spent);
      break;
    }
    case 'attack': {
      const t = enc.units.find((u) => u.id === a.target && alive(u) && u.side === 'enemy');
      if (!t || cheb(t.x, t.y, p.x, p.y) > 1) { c.events.push({ kind: 'warn', text: tr('enc.getNext') }); return res(false); }
      if (!useAction(c)) return res(false);
      attackRoll(c, p, t);
      enc.acted = true;
      break;
    }
    case 'skill': {
      const sk = SKILLS_DEF[a.skill];
      if (!sk || !useAction(c)) return res(false);
      if (s.player.mp < sk.mp) { c.events.push({ kind: 'warn', text: t('enc.noMp') }); return res(false); }
      if (a.skill === 'power') {
        const t = enc.units.find((u) => u.id === a.target && alive(u) && u.side === 'enemy');
        if (!t || cheb(t.x, t.y, p.x, p.y) > 1) { c.events.push({ kind: 'warn', text: tr('enc.getNextFirst') }); return res(false); }
        s.player.mp -= sk.mp;
        attackRoll(c, p, t, { extraDice: 1, label: 'power-strike' });
      } else {
        s.player.mp -= sk.mp;
        const h = Math.min(15 + 3 * s.player.level, s.player.maxHp - s.player.hp);
        s.player.hp += h; p.hp = s.player.hp;
        c.fx.push({ kind: 'heal', id: PLAYER, amount: h });
        c.events.push({ kind: 'gain', text: t('enc.mend', { n: h }) });
      }
      enc.acted = true;
      break;
    }
    case 'item': {
      const def = ITEMS[a.item];
      if (!def || def.kind !== 'consumable' || !s.player.inventory[a.item]) { c.events.push({ kind: 'warn', text: t('enc.cantUseNow') }); return res(false); }
      if (!useAction(c)) return res(false);
      removeItem(s.player, a.item);
      if (def.heal) { const h = Math.min(def.heal, s.player.maxHp - s.player.hp); s.player.hp += h; p.hp = s.player.hp; c.fx.push({ kind: 'heal', id: PLAYER, amount: h }); }
      if (def.mana) s.player.mp = Math.min(s.player.maxMp, s.player.mp + def.mana);
      c.events.push({ kind: 'gain', text: t('enc.useItem', { item: itemDef(a.item) }) });
      enc.acted = true;
      break;
    }
    case 'throw':
      if (!useAction(c)) return res(false);
      if (!doThrow(c, a.item, a.x, a.y)) return res(false);
      enc.acted = true;
      break;
    case 'interact': {
      const free = FREE_VERBS.has(a.verb);
      if (free ? enc.interacted : enc.acted) { c.events.push({ kind: 'warn', text: t(free ? 'enc.freeUsed' : 'enc.actionUsed') }); return res(false); }
      const target: VerbTarget = a.x != null && a.y != null ? { x: a.x, y: a.y } : a.dx != null || a.dy != null ? { dx: a.dx ?? 0, dy: a.dy ?? 0 } : undefined;
      if (!doInteract(c, a.prop, a.verb, target)) return res(false);
      if (free) enc.interacted = true; else enc.acted = true;
      break;
    }
    case 'flee': {
      if (enc.boss) { c.events.push({ kind: 'warn', text: t('enc.sealed') }); return res(false); }
      if (!useAction(c)) return res(false);
      const adj = foes(enc).filter((e) => cheb(e.x, e.y, p.x, p.y) <= 1).length;
      const r = dice(1, 20, rng) + mod(s.player, 'dex');
      if (r >= 10 + 2 * adj) { enc.over = 'fled'; c.events.push({ kind: 'info', text: t('enc.escaped') }); return res(true); }
      c.events.push({ kind: 'warn', text: t('enc.failFlee', { r, dc: 10 + 2 * adj }) });
      enc.acted = true;
      break;
    }
    case 'end':
      break;
    default:
      c.events.push({ kind: 'warn', text: t('enc.unknownMove') });
      return res(false);
  }
  // An action spends the whole turn; only movement and free interactions may follow it.
  if (!enc.over && (a.type === 'end' || enc.acted)) endPlayerTurn(c);
  return res(ok);
}

/** Uses the player's action for something resolved elsewhere (talk, improvise) and passes the turn if nothing is left. */
export function spendAction(state: GameState, encIn: Encounter, apply: (c: Ctx) => void, rng: Rng = Math.random, endTurn = false): EncResult {
  const s = clone(state);
  const enc = clone(encIn);
  const c: Ctx = { s, enc, events: [], fx: [], rng };
  apply(c);
  enc.acted = true;
  if (!enc.over && (endTurn || enc.moveLeft === 0)) endPlayerTurn(c);
  return { state: s, enc, events: c.events, fx: c.fx, ok: true };
}

export type TalkOutcome = 'flee' | 'surrender' | 'weaken' | 'enrage' | 'none';

export function applyTalk(c: Ctx, targetId: string, outcome: TalkOutcome, success: boolean): void {
  const t = c.enc.units.find((u) => u.id === targetId && alive(u));
  if (!t) return;
  c.enc.talked = true;
  if (!success) { c.events.push({ kind: 'info', text: tr('talk.unmoved', { name: t.name }) }); return; }
  if (t.boss && (outcome === 'flee' || outcome === 'surrender')) outcome = 'weaken';
  if (outcome === 'flee') { t.morale = 0; c.events.push({ kind: 'gain', text: tr('talk.nerve', { name: t.name }) }); }
  else if (outcome === 'surrender') {
    t.gone = 'spared'; c.fx.push({ kind: 'flee', id: t.id });
    const gold = ENEMIES[t.enemyId!]?.gold ?? 0;
    c.s.player.gold += gold;
    gainXp(c.s.player, Math.floor((ENEMIES[t.enemyId!]?.xp ?? 0) / 2), c.events);
    c.events.push({ kind: 'gain', text: tr('talk.surrender', { name: t.name, gold }) });
    if (!foes(c.enc).length) c.enc.over = 'win';
  } else if (outcome === 'weaken') { addStatus(c, t, 'frightened', 2); t.ac = Math.max(5, t.ac - 2); c.events.push({ kind: 'gain', text: tr('talk.falter', { name: t.name }) }); }
  else if (outcome === 'enrage') { t.toHit += 1; t.ac -= 1; c.events.push({ kind: 'warn', text: tr('talk.enraged', { name: t.name }) }); }
}

/** Grants XP/loot for defeated foes and syncs HP. Call once when the encounter ends in a win. */
export function finishEncounter(state: GameState, enc: Encounter, rng: Rng = Math.random): { state: GameState; events: GameEvent[] } {
  let s = clone(state);
  const events: GameEvent[] = [];
  for (const u of enc.units) {
    if (u.gone !== 'dead' || !u.enemyId) continue;
    const r = onEnemyDefeated(s, u.enemyId, rng, u.npcId);
    s = r.state;
    events.push(...r.events);
    if (u.spawnId) s.flags[`dead:${u.spawnId}`] = true;
  }
  for (const u of enc.units) if (u.gone === 'spared' && u.npcId) s.flags[`spared:${u.npcId}`] = true;
  return { state: s, events };
}
