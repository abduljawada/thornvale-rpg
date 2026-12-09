import { ITEMS, MAPS, PROP_KINDS, VERB_TARGET, type PropStateDef } from './data.ts';
import { isBlocked, type Rng } from './engine.ts';
import type { Element, GameEvent, GameState, MapWorld, PropInstance, StatusKind, SurfaceKind } from './types.ts';
import { getLang, itemDef, propName, t, verbName } from './i18n/index.ts';

/** Deterministic world physics: props, surfaces and how elements interact. No AI in here. */

export const key = (x: number, y: number) => `${x},${y}`;
export const unkey = (k: string) => k.split(',').map(Number) as [number, number];
export const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const PERMANENT = 99;

export const dice = (n: number, sides: number, rng: Rng) => { let t = 0; for (let i = 0; i < n; i++) t += 1 + Math.floor(rng() * sides); return t; };

export interface Impact { x: number; y: number; dmg: number; status?: StatusKind; turns?: number; push?: [number, number]; cause: string }
export interface SimResult { ok: boolean; events: GameEvent[]; impacts: Impact[]; give?: string; error?: string }
export const simResult = (): SimResult => ({ ok: true, events: [], impacts: [] });

export function ensureWorld(s: GameState, mapId: string): MapWorld {
  s.world ??= {};
  if (!s.world[mapId]) {
    const m = MAPS[mapId];
    s.world[mapId] = {
      props: Object.fromEntries((m?.props ?? []).map((p) => [p.id, { kind: p.kind, x: p.x, y: p.y, state: p.state ?? PROP_KINDS[p.kind].initial }])),
      surfaces: Object.fromEntries((m?.surfaces ?? []).map((sf) => [key(sf.x, sf.y), { kind: sf.kind, turns: PERMANENT }])),
    };
  }
  return s.world[mapId];
}

/** Read-only view for rendering/AI; falls back to the pristine map if the world was never touched. */
export function viewWorld(s: GameState, mapId: string): MapWorld {
  return s.world?.[mapId] ?? ensureWorld({ world: {} } as unknown as GameState, mapId);
}

export const propState = (p: PropInstance): PropStateDef => PROP_KINDS[p.kind].states[p.state] ?? { verbs: [], tags: [] };

export function propAt(w: MapWorld, x: number, y: number): [string, PropInstance] | undefined {
  for (const [id, p] of Object.entries(w.props)) if (p.x === x && p.y === y) return [id, p];
  return undefined;
}

const terrainWater = (mapId: string, x: number, y: number) => MAPS[mapId]?.tiles[y]?.[x] === '~';

/** Deep river/lake tile: blocked for walking, but bodies and objects can still be shoved into it. */
export const isWaterTerrain = terrainWater;

/** True when a kicked or shoved thing would splash into water (a water surface or the open river, but not ice). */
export const isOpenWater = (w: MapWorld, mapId: string, x: number, y: number): boolean =>
  w.surfaces[key(x, y)]?.kind === 'water' || (terrainWater(mapId, x, y) && w.surfaces[key(x, y)]?.kind !== 'ice');

/** Terrain + blocking props, with frozen water walkable. */
export function blockedIn(w: MapWorld, mapId: string, x: number, y: number): boolean {
  if (terrainWater(mapId, x, y)) { if (w.surfaces[key(x, y)]?.kind !== 'ice') return true; }
  else if (isBlocked(mapId, x, y)) return true;
  const p = propAt(w, x, y);
  return !!(p && propState(p[1]).blocks);
}
export const blockedAt = (s: GameState, mapId: string, x: number, y: number) => blockedIn(viewWorld(s, mapId), mapId, x, y);

/** Monsters may not enter a map's safe zones (the village); the player may. */
export const inSafeZone = (mapId: string, x: number, y: number): boolean =>
  (MAPS[mapId]?.safeZones ?? []).some((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1);

export const surfaceCost = (k?: SurfaceKind) => (k === 'oil' || k === 'rubble' || k === 'web' ? 2 : 1);

/** Can fire/liquid exist on this tile? (walls can't burn) */
const open = (w: MapWorld, mapId: string, x: number, y: number) => !isBlocked(mapId, x, y) || (terrainWater(mapId, x, y) && w.surfaces[key(x, y)]?.kind === 'ice');

function setSurface(w: MapWorld, x: number, y: number, kind: SurfaceKind, turns: number) {
  w.surfaces[key(x, y)] = { kind, turns };
}

function ignite(w: MapWorld, mapId: string, x: number, y: number, rng: Rng, out: SimResult, seen: Set<string>): void {
  const k = key(x, y);
  if (seen.has(k)) return;
  seen.add(k);
  const pr = propAt(w, x, y);
  if (pr) burnProp(w, mapId, pr[0], rng, out, seen);
  if (terrainWater(mapId, x, y) && w.surfaces[k]?.kind !== 'ice') return;
  if (!open(w, mapId, x, y)) return;
  const sf = w.surfaces[k];
  if (sf?.kind === 'water') { setSurface(w, x, y, 'smoke', 2); out.events.push({ kind: 'info', text: t('sim.steam') }); return; }
  if (sf?.kind === 'ice') { setSurface(w, x, y, 'water', 20); return; }
  const fuel = sf?.kind === 'oil' || sf?.kind === 'web' ? sf.kind : null;
  setSurface(w, x, y, 'fire', fuel === 'oil' ? 3 : fuel === 'web' ? 2 : 1);
  out.impacts.push({ x, y, dmg: dice(1, 6, rng), status: 'burning', turns: 2, cause: 'fire' });
  for (const [dx, dy] of N8) {
    const nx = x + dx, ny = y + dy;
    const n = w.surfaces[key(nx, ny)];
    if (n?.kind === 'oil' || n?.kind === 'web') ignite(w, mapId, nx, ny, rng, out, seen);
    const np = propAt(w, nx, ny);
    if (np && propState(np[1]).tags.includes('explosive')) burnProp(w, mapId, np[0], rng, out, seen);
  }
}

function burnProp(w: MapWorld, mapId: string, id: string, rng: Rng, out: SimResult, seen: Set<string>): void {
  const p = w.props[id];
  const tags = propState(p).tags;
  if (!tags.includes('flammable')) return;
  const name = propName(p.kind);
  if (p.kind === 'oil_barrel') {
    p.state = 'broken';
    out.events.push({ kind: 'warn', text: t('sim.fireball', { prop: name.toLowerCase() }) });
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (open(w, mapId, p.x + dx, p.y + dy) && !terrainWater(mapId, p.x + dx, p.y + dy)) setSurface(w, p.x + dx, p.y + dy, 'oil', PERMANENT);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ignite(w, mapId, p.x + dx, p.y + dy, rng, out, seen);
  } else if (p.kind === 'powder_keg') {
    p.state = 'gone';
    out.events.push({ kind: 'warn', text: t('sim.boom') });
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = p.x + dx, y = p.y + dy;
      if (!open(w, mapId, x, y)) continue;
      out.impacts.push({ x, y, dmg: dice(3, 6, rng), push: [Math.sign(dx), Math.sign(dy)], cause: 'explosion' });
      const other = propAt(w, x, y);
      if (other && other[0] !== id && propState(other[1]).tags.includes('explosive')) burnProp(w, mapId, other[0], rng, out, seen);
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) ignite(w, mapId, x, y, rng, out, seen);
      else if (w.surfaces[key(x, y)]?.kind !== 'fire') setSurface(w, x, y, 'smoke', 2);
    }
  } else {
    p.state = p.kind === 'bramble' ? 'cleared' : 'broken';
    out.events.push({ kind: 'info', text: t('sim.catchFire', { prop: name.toLowerCase() }) });
    setSurface(w, p.x, p.y, 'fire', 2);
    out.impacts.push({ x: p.x, y: p.y, dmg: dice(1, 6, rng), status: 'burning', turns: 2, cause: 'fire' });
  }
}

function spill(w: MapWorld, mapId: string, kind: 'oil' | 'water', cx: number, cy: number, radius: number, rng: Rng, out: SimResult) {
  const tiles: [number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = cx + dx, y = cy + dy;
    if (open(w, mapId, x, y) && !terrainWater(mapId, x, y)) tiles.push([x, y]);
  }
  let reignite: [number, number] | null = null;
  for (const [x, y] of tiles) {
    const cur = w.surfaces[key(x, y)];
    if (kind === 'water') {
      if (cur?.kind === 'fire') { setSurface(w, x, y, 'smoke', 2); out.events.push({ kind: 'info', text: t('sim.douse') }); }
      else if (cur?.kind !== 'ice') setSurface(w, x, y, 'water', 20);
      out.impacts.push({ x, y, dmg: 0, status: 'wet', turns: 3, cause: 'water' });
    } else {
      if (cur?.kind === 'fire') reignite = [x, y];
      else setSurface(w, x, y, 'oil', PERMANENT);
    }
  }
  if (reignite) {
    w.surfaces[key(...reignite)] = { kind: 'oil', turns: PERMANENT };
    ignite(w, mapId, reignite[0], reignite[1], rng, out, new Set());
  }
}

function freeze(w: MapWorld, mapId: string, x: number, y: number, out: SimResult) {
  const isWater = (tx: number, ty: number) => w.surfaces[key(tx, ty)]?.kind === 'water' || (terrainWater(mapId, tx, ty) && w.surfaces[key(tx, ty)]?.kind !== 'ice');
  if (w.surfaces[key(x, y)]?.kind === 'fire') { delete w.surfaces[key(x, y)]; return; }
  if (!isWater(x, y)) return;
  const q: [number, number][] = [[x, y]];
  const seen = new Set([key(x, y)]);
  while (q.length && seen.size < 60) {
    const [cx, cy] = q.shift()!;
    setSurface(w, cx, cy, 'ice', PERMANENT);
    for (const [dx, dy] of N4) {
      const k = key(cx + dx, cy + dy);
      if (!seen.has(k) && isWater(cx + dx, cy + dy)) { seen.add(k); q.push([cx + dx, cy + dy]); }
    }
  }
  out.events.push({ kind: 'info', text: t('sim.freeze') });
}

export function applyElement(s: GameState, mapId: string, el: Element, x: number, y: number, rng: Rng, out: SimResult = simResult(), radius = 0): SimResult {
  const w = ensureWorld(s, mapId);
  if (el === 'fire') {
    const seen = new Set<string>();
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) ignite(w, mapId, x + dx, y + dy, rng, out, seen);
  } else if (el === 'oil' || el === 'water') spill(w, mapId, el, x, y, radius, rng, out);
  else if (el === 'cold') freeze(w, mapId, x, y, out);
  return out;
}

export function throwItem(s: GameState, mapId: string, item: string, x: number, y: number, rng: Rng): SimResult {
  const out = simResult();
  const def = ITEMS[item];
  if (def?.thrown?.element) applyElement(s, mapId, def.thrown.element, x, y, rng, out, def.thrown.radius ?? 0);
  else out.impacts.push({ x, y, dmg: dice(1, 4, rng), cause: 'thrown' });
  return out;
}

export type VerbTarget = { x: number; y: number } | { dx: number; dy: number } | undefined;

/** Applies a prop verb. The caller is responsible for reach and action economy. */
export function interactProp(s: GameState, mapId: string, propId: string, verb: string, target: VerbTarget, rng: Rng, occupied: (x: number, y: number) => boolean = () => false): SimResult {
  const out = simResult();
  const fail = (error: string): SimResult => ({ ...out, ok: false, error, events: [{ kind: 'warn', text: error }] });
  const w = ensureWorld(s, mapId);
  const p = w.props[propId];
  if (!p) return fail(t('enc.nothingHere'));
  const st = propState(p);
  const name = propName(p.kind).toLowerCase();
  if (!st.verbs.includes(verb)) return fail(t('sim.cant', { verb: getLang() === 'en' ? verb.replace('_', ' ') : verbName(verb), prop: name }));
  let tx = p.x, ty = p.y, dx = 0, dy = 0;
  if (VERB_TARGET[verb] === 'tile') {
    if (!target || !('x' in target)) return fail(t('sim.pickTile'));
    const splashes = verb === 'kick' && isOpenWater(w, mapId, target.x, target.y);
    if (cheb(p.x, p.y, target.x, target.y) !== 1 || (blockedIn(w, mapId, target.x, target.y) && !splashes)) return fail(t('sim.landOpen'));
    tx = target.x; ty = target.y;
  } else if (VERB_TARGET[verb] === 'dir') {
    if (!target || !('dx' in target)) return fail(t('sim.pickDir'));
    dx = Math.sign(target.dx); dy = Math.sign(target.dy);
    if (!dx && !dy) return fail(t('sim.pickDir'));
  }
  const wasLit = st.tags.includes('fire_source');
  // Props with a dedicated kick-over (braziers, barrels) use it; everything else gets the rough version.
  if (verb === 'kick' && st.verbs.includes('kick_over')) verb = 'kick_over';
  const pick = st.yields?.find((y) => y.verb === verb);
  if (pick) {
    out.give = pick.item;
    if (pick.to) p.state = pick.to;
    out.events.push({ kind: 'gain', text: t('sim.harvest', { item: itemDef(pick.item), prop: name }) });
    return out;
  }
  if (verb === 'kick') {
    if (wasLit) {
      if (isOpenWater(w, mapId, tx, ty)) {
        if (PROP_KINDS[p.kind].states.out) p.state = 'out';
        out.events.push({ kind: 'info', text: t('sim.kickDouse', { prop: name }) });
      } else {
        out.events.push({ kind: 'info', text: t('sim.kickFire', { prop: name }) });
        applyElement(s, mapId, 'fire', tx, ty, rng, out);
        if (PROP_KINDS[p.kind].states.out) p.state = 'out';
      }
      return out;
    }
    if (isOpenWater(w, mapId, tx, ty)) return fail(t('sim.sinks', { prop: name }));
    if (blockedIn(w, mapId, tx, ty) || occupied(tx, ty)) return fail(t('sim.wontBudge', { prop: name }));
    p.x = tx; p.y = ty;
    out.events.push({ kind: 'info', text: t('sim.shove', { prop: name }) });
    if (w.surfaces[key(tx, ty)]?.kind === 'fire') burnProp(w, mapId, propId, rng, out, new Set());
    return out;
  }
  switch (`${p.kind}:${verb}`) {
    case 'wall_torch:take': case 'brazier:take': case 'campfire:take':
      if (p.kind === 'wall_torch') p.state = 'out';
      out.give = 'torch';
      out.events.push({ kind: 'gain', text: p.kind === 'wall_torch' ? t('sim.takeTorch') : t('sim.takeBrand', { prop: name }) });
      break;
    case 'wall_torch:extinguish': case 'brazier:extinguish': case 'campfire:extinguish':
      p.state = 'out';
      out.events.push({ kind: 'info', text: t('sim.putOut', { prop: name }) });
      break;
    case 'wall_torch:knock_down':
      p.state = 'out';
      out.events.push({ kind: 'info', text: t('sim.torchFalls') });
      applyElement(s, mapId, 'fire', tx, ty, rng, out);
      break;
    case 'brazier:kick_over':
      p.state = 'spilled';
      out.events.push({ kind: 'info', text: t(wasLit ? 'sim.coals' : 'sim.coldBrazier') });
      if (wasLit) applyElement(s, mapId, 'fire', tx, ty, rng, out);
      break;
    case 'oil_barrel:kick_over': case 'water_barrel:kick_over':
    case 'oil_barrel:smash': case 'water_barrel:smash': {
      p.state = 'broken';
      const liquid = p.kind === 'oil_barrel' ? 'oil' : 'water';
      out.events.push({ kind: 'info', text: t(liquid === 'oil' ? 'sim.barrelOil' : 'sim.barrelWater') });
      applyElement(s, mapId, liquid, tx, ty, rng, out, 1);
      break;
    }
    case 'crate:smash':
      p.state = 'broken';
      out.events.push({ kind: 'info', text: t('sim.crate') });
      break;
    case 'crate:push': case 'powder_keg:push': {
      const nx = p.x + dx, ny = p.y + dy;
      if (blockedIn(w, mapId, nx, ny) || occupied(nx, ny)) return fail(t('sim.wontBudge', { prop: name }));
      p.x = nx; p.y = ny;
      out.events.push({ kind: 'info', text: t('sim.shove', { prop: name }) });
      if (w.surfaces[key(nx, ny)]?.kind === 'fire') burnProp(w, mapId, propId, rng, out, new Set());
      break;
    }
    case 'cracked_pillar:push': {
      p.state = 'collapsed';
      out.events.push({ kind: 'warn', text: t('sim.pillar') });
      for (let i = 1; i <= 2; i++) {
        const x = p.x + dx * i, y = p.y + dy * i;
        if (!open(w, mapId, x, y)) break;
        out.impacts.push({ x, y, dmg: dice(2, 6, rng), status: 'prone', turns: 1, cause: 'collapse' });
        if (!w.surfaces[key(x, y)]) setSurface(w, x, y, 'rubble', PERMANENT);
      }
      setSurface(w, p.x, p.y, 'rubble', PERMANENT);
      break;
    }
    case 'chandelier:cut_rope':
      p.state = 'fallen';
      out.events.push({ kind: 'warn', text: t('sim.chandelier') });
      out.impacts.push({ x: p.x, y: p.y, dmg: dice(3, 6, rng), status: 'prone', turns: 1, cause: 'chandelier' });
      for (const [ox, oy] of N4) out.impacts.push({ x: p.x + ox, y: p.y + oy, dmg: dice(1, 6, rng), cause: 'debris' });
      applyElement(s, mapId, 'fire', p.x, p.y, rng, out);
      break;
    case 'bramble:cut':
      p.state = 'cleared';
      out.events.push({ kind: 'info', text: t('sim.bramble') });
      break;
    default:
      return fail(t('sim.nothing'));
  }
  return out;
}

/** One round passes: surfaces fade, fire spreads to flammable neighbours. */
export function tickSurfaces(s: GameState, mapId: string, rng: Rng): SimResult {
  const out = simResult();
  const w = s.world?.[mapId];
  if (!w) return out;
  const fires = Object.entries(w.surfaces).filter(([, sf]) => sf.kind === 'fire').map(([k]) => unkey(k));
  for (const [k, sf] of Object.entries(w.surfaces)) {
    if (sf.turns >= PERMANENT) continue;
    sf.turns -= 1;
    if (sf.turns <= 0) delete w.surfaces[k];
  }
  const seen = new Set<string>();
  for (const [x, y] of fires) for (const [dx, dy] of N4) {
    const nx = x + dx, ny = y + dy;
    const np = propAt(w, nx, ny);
    if (np && propState(np[1]).tags.includes('flammable')) burnProp(w, mapId, np[0], rng, out, seen);
    const ns = w.surfaces[key(nx, ny)];
    if (ns?.kind === 'web' || ns?.kind === 'oil') ignite(w, mapId, nx, ny, rng, out, seen);
  }
  return out;
}

export const hasActiveSurfaces = (s: GameState, mapId: string) => Object.values(s.world?.[mapId]?.surfaces ?? {}).some((sf) => sf.turns < PERMANENT);
