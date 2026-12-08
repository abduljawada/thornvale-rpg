import type { NewQuest, NpcAction, Roll } from './actions.ts';
import { COLLECTIBLES, DEFAULT_ABILITIES, ENEMIES, HUNTABLE, ITEMS, MAIN_QUEST, MAPS, MAX_GENERATED_ACTIVE, NPCS, STARTING_ITEMS } from './data.ts';
import type { Abilities, Ability, GameEvent, GameState, NpcState, Player, QuestDef, Result } from './types.ts';
import { enemyName, itemName, lockedMsg, mapName, npcName, questTitle, signed, t, talkSkillName } from './i18n/index.ts';

export type Rng = () => number;

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const clone = <T>(v: T): T => structuredClone(v);

export const BLOCKED_TILES = new Set(['T', 'H', 'R', '~', 'W', '#', '^', 't', 'P', 'd']);

export function isBlocked(mapId: string, tx: number, ty: number): boolean {
  const m = MAPS[mapId];
  if (!m || ty < 0 || ty >= m.height || tx < 0 || tx >= m.width) return true;
  return BLOCKED_TILES.has(m.tiles[ty][tx]);
}

export function xpToNext(level: number): number {
  return level * 50;
}

export function newNpcState(): NpcState {
  return { relationship: 0, memory: [], history: [], gifts: 0, prices: {} };
}

export const abilityMod = (score: number) => Math.floor((score - 10) / 2);
export const mod = (p: Player, a: Ability) => abilityMod(p.abilities?.[a] ?? 10);
export const proficiency = (level: number) => 2 + Math.floor((level - 1) / 4);

/** 4d6 drop lowest, six times (classic D&D). */
export function rollAbilities(rng: Rng = Math.random): Abilities {
  const one = () => { const d = [0, 0, 0, 0].map(() => 1 + Math.floor(rng() * 6)).sort((a, b) => a - b); return d[1] + d[2] + d[3]; };
  return { str: one(), dex: one(), con: one(), int: one(), wis: one(), cha: one() };
}

export function newGame(name = t('hero.default'), abilities: Abilities = DEFAULT_ABILITIES): GameState {
  const start = MAPS.village.start;
  const ab = { ...DEFAULT_ABILITIES, ...abilities };
  for (const k of Object.keys(ab) as Ability[]) ab[k] = clamp(Math.round(ab[k]), 3, 18);
  const maxHp = 40 + 2 * abilityMod(ab.con);
  const player: Player = {
    name, hp: maxHp, maxHp, mp: 10, maxMp: 10, atk: 5, def: 2, abilities: ab, level: 1, xp: 0, gold: 30,
    inventory: { ...STARTING_ITEMS }, equipped: { weapon: 'wooden_sword' }, map: 'village', x: start.x, y: start.y,
  };
  return {
    version: 2, player, quests: {}, questDefs: { [MAIN_QUEST.id]: MAIN_QUEST },
    npcs: Object.fromEntries(Object.keys(NPCS).map((id) => [id, newNpcState()])),
    flags: {}, bossesDefeated: [], pickedUp: [], log: [], createdAt: Date.now(), world: {}, inspiration: 0,
  };
}

/** Upgrades older saves in place-safe fashion. */
export function migrate(raw: any): GameState {
  const s = clone(raw);
  if (!s.version || s.version < 2) {
    s.version = 2;
    s.player.abilities ??= { ...DEFAULT_ABILITIES };
    s.world ??= {};
    s.inspiration ??= 0;
  }
  // NPCs added after a save was made (e.g. the spawn greeter) need a state, or talking to them crashes.
  s.npcs ??= {};
  for (const id of Object.keys(NPCS)) s.npcs[id] ??= newNpcState();
  return s as GameState;
}

export function totalAtk(p: Player): number {
  return p.atk + (p.equipped.weapon ? ITEMS[p.equipped.weapon]?.atk ?? 0 : 0);
}

export function totalDef(p: Player): number {
  return p.def + (p.equipped.armor ? ITEMS[p.equipped.armor]?.def ?? 0 : 0);
}

export function addItem(p: Player, item: string, count = 1): void {
  p.inventory[item] = (p.inventory[item] ?? 0) + count;
}

export function removeItem(p: Player, item: string, count = 1): boolean {
  const have = p.inventory[item] ?? 0;
  if (have < count) return false;
  if (have === count) delete p.inventory[item];
  else p.inventory[item] = have - count;
  if (p.equipped.weapon === item && !p.inventory[item]) delete p.equipped.weapon;
  if (p.equipped.armor === item && !p.inventory[item]) delete p.equipped.armor;
  return true;
}

export function gainXp(p: Player, xp: number, events: GameEvent[]): void {
  p.xp += xp;
  events.push({ kind: 'gain', text: t('xp.gain', { n: xp }) });
  while (p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level += 1;
    p.maxHp += Math.max(4, 8 + abilityMod(p.abilities?.con ?? 10)); p.maxMp += 3; p.atk += 2; p.def += 1;
    p.hp = p.maxHp; p.mp = p.maxMp;
    events.push({ kind: 'level', text: t('level.up', { level: p.level }) });
  }
}

export function checkModifier(state: GameState, npcId?: string): number {
  let mod = Math.floor(state.player.level / 2) + abilityMod(state.player.abilities?.cha ?? 10);
  const rel = npcId ? state.npcs[npcId]?.relationship ?? 0 : 0;
  if (rel >= 5) mod += 2;
  else if (rel <= -5) mod -= 2;
  return mod;
}

export function rollD20(state: GameState, npcId: string | undefined, rng: Rng = Math.random): Roll {
  const d20 = 1 + Math.floor(rng() * 20);
  const mod = checkModifier(state, npcId);
  return { d20, mod, total: d20 + mod };
}

export function shopPrice(state: GameState, npcId: string, item: string): number {
  const base = ITEMS[item]?.price ?? 0;
  const negotiated = state.npcs[npcId]?.prices[item];
  return negotiated ?? base;
}

export function minPrice(npcId: string, item: string): number {
  const npc = NPCS[npcId];
  const base = ITEMS[item]?.price ?? 0;
  return Math.max(1, Math.ceil(base * (1 - (npc?.shop?.maxDiscount ?? 0))));
}

export function sellPrice(item: string): number {
  return Math.floor((ITEMS[item]?.price ?? 0) / 2);
}

export function questObjectiveText(q: QuestDef): string {
  const o = q.objective;
  return o.type === 'collect'
    ? t('quest.objective.collect', { count: o.count, item: itemName(o.item), npc: npcName(q.giver) })
    : t('quest.objective.kill', { count: o.count, enemy: enemyName(o.enemy) });
}

export function questReady(state: GameState, questId: string): boolean {
  const q = state.questDefs[questId];
  const qs = state.quests[questId];
  if (!q || !qs || qs.status !== 'active') return false;
  if (q.objective.type === 'collect') return (state.player.inventory[q.objective.item] ?? 0) >= q.objective.count;
  return qs.progress >= q.objective.count;
}

export function availableQuestsFor(state: GameState, npcId: string): QuestDef[] {
  return Object.values(state.questDefs).filter((q) => q.giver === npcId && !state.quests[q.id]);
}

export function validateNewQuest(state: GameState, npcId: string, nq: NewQuest): { quest?: QuestDef; error?: string } {
  const npc = NPCS[npcId];
  if (!npc?.givesQuests) return { error: t('quest.err.noQuests', { npc: npcName(npcId) }) };
  const active = Object.values(state.quests).filter((q) => q.status === 'active' && state.questDefs[q.id]?.generated);
  if (active.length >= MAX_GENERATED_ACTIVE) return { error: t('quest.err.tooMany') };
  if (active.some((q) => state.questDefs[q.id]?.giver === npcId)) return { error: t('quest.err.alreadyGave', { npc: npcName(npcId) }) };
  const o = nq.objective;
  if (o.type === 'collect' && !COLLECTIBLES.includes(o.item)) return { error: t('quest.err.unknownItem', { item: o.item }) };
  if (o.type === 'kill' && !HUNTABLE.includes(o.enemy)) return { error: t('quest.err.unknownTarget', { enemy: o.enemy }) };
  const count = clamp(Math.round(o.count), 1, 5);
  const lvl = state.player.level;
  const quest: QuestDef = {
    id: `gen_${npcId}_${Object.keys(state.questDefs).length}_${Date.now().toString(36)}`,
    title: nq.title,
    desc: nq.desc,
    giver: npcId,
    objective: { ...o, count },
    reward: {
      gold: clamp(Math.round(nq.reward.gold), 5, 15 * count + 10 * lvl),
      xp: clamp(Math.round(nq.reward.xp), 10, 20 * count + 10 * lvl),
    },
    generated: true,
  };
  return { quest };
}

function startQuest(s: GameState, q: QuestDef, events: GameEvent[]): void {
  s.questDefs[q.id] = q;
  s.quests[q.id] = { id: q.id, status: 'active', progress: 0 };
  if (q.setsFlag) s.flags[q.setsFlag] = true;
  events.push({ kind: 'quest', text: t('quest.new', { title: questTitle(q), objective: questObjectiveText(q) }) });
}

function completeQuest(s: GameState, npcId: string, questId: string, events: GameEvent[]): void {
  const q = s.questDefs[questId];
  if (!q || s.quests[questId]?.status !== 'active') return void events.push({ kind: 'warn', text: t('quest.notActive') });
  if (q.giver !== npcId) return void events.push({ kind: 'warn', text: t('quest.onlyGiver', { npc: npcName(q.giver) }) });
  if (!questReady(s, questId)) return void events.push({ kind: 'warn', text: t('quest.notFinished', { objective: questObjectiveText(q) }) });
  if (q.objective.type === 'collect') {
    removeItem(s.player, q.objective.item, q.objective.count);
    events.push({ kind: 'loss', text: t('item.lose', { n: q.objective.count, item: itemName(q.objective.item) }) });
  }
  s.quests[questId].status = 'done';
  events.push({ kind: 'quest', text: t('quest.complete', { title: questTitle(q) }) });
  s.player.gold += q.reward.gold;
  events.push({ kind: 'gain', text: t('gold.gain', { n: q.reward.gold }) });
  if (q.reward.item) {
    addItem(s.player, q.reward.item);
    events.push({ kind: 'gain', text: t('item.gain', { n: 1, item: itemName(q.reward.item) }) });
  }
  gainXp(s.player, q.reward.xp, events);
  if (questId === MAIN_QUEST.id) s.flags['game:won'] = true;
  s.npcs[npcId].relationship = clamp(s.npcs[npcId].relationship + 2, -10, 10);
}

export interface NpcActionResult extends Result {
  hostile?: string;
  openShop?: boolean;
  checks: { skill: string; dc: number; total: number; success: boolean }[];
}

/** The LLM proposes actions; this is the only place they are allowed to change state. */
export function applyNpcActions(state: GameState, npcId: string, actions: NpcAction[], roll: Roll): NpcActionResult {
  const s = clone(state);
  const npc = NPCS[npcId];
  const events: GameEvent[] = [];
  const res: NpcActionResult = { state: s, events, ok: true, checks: [] };
  if (!npc) return { ...res, ok: false };
  const ns = (s.npcs[npcId] ??= newNpcState());
  let relDelta = 0;
  let checksDone = 0;
  for (const a of actions) {
    switch (a.type) {
      case 'skill_check': {
        if (checksDone++ > 0) break;
        const dc = clamp(a.dc, 5, 25);
        const success = roll.total >= dc;
        res.checks.push({ skill: a.skill, dc, total: roll.total, success });
        events.push({ kind: 'check', text: t('check.npc', { skill: talkSkillName(a.skill), d20: roll.d20, mod: signed(roll.mod), total: roll.total, dc, result: t(success ? 'check.success' : 'check.failure') }) });
        break;
      }
      case 'relationship':
        relDelta += a.delta;
        break;
      case 'rename': {
        // Only the greeter learns who the visitor is; no other NPC can name the hero.
        if (npcId !== 'layla') break;
        const name = a.name.replace(/[^\p{L}\p{N} '-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
        if (!name) break;
        s.player.name = name;
        events.push({ kind: 'info', text: t('hero.renamed', { name }) });
        break;
      }
      case 'remember':
        ns.memory = [...ns.memory.filter((m) => m !== a.fact), a.fact].slice(-15);
        break;
      case 'give_item': {
        const count = clamp(a.count, 1, 2);
        if (!npc.canGive.includes(a.item) || !ITEMS[a.item]) { events.push({ kind: 'warn', text: t('npc.cantGive', { npc: npcName(npcId) }) }); break; }
        if (a.item === 'elder_amulet') { events.push({ kind: 'warn', text: t('npc.amuletReserved') }); break; }
        if (ns.gifts >= 3) { events.push({ kind: 'warn', text: t('npc.noMoreGifts', { npc: npcName(npcId) }) }); break; }
        ns.gifts += 1;
        addItem(s.player, a.item, count);
        events.push({ kind: 'gain', text: t('item.gain', { n: count, item: itemName(a.item) }) });
        break;
      }
      case 'set_price': {
        if (!npc.shop?.stock.includes(a.item)) break;
        const base = ITEMS[a.item].price;
        const price = clamp(a.price, minPrice(npcId, a.item), Math.ceil(base * 1.5));
        ns.prices[a.item] = price;
        events.push({ kind: 'info', text: t('npc.newPrice', { npc: npcName(npcId), item: itemName(a.item), price, base }) });
        break;
      }
      case 'start_quest': {
        if (a.questId && s.questDefs[a.questId]) {
          const q = s.questDefs[a.questId];
          if (q.giver !== npcId || s.quests[q.id]) break;
          startQuest(s, q, events);
        } else if (a.newQuest) {
          const { quest, error } = validateNewQuest(s, npcId, a.newQuest);
          if (error) events.push({ kind: 'warn', text: error });
          else if (quest) startQuest(s, quest, events);
        }
        break;
      }
      case 'complete_quest':
        completeQuest(s, npcId, a.questId, events);
        break;
      case 'become_hostile':
        if (npc.fightAs && !ns.defeated) res.hostile = npc.fightAs;
        break;
      case 'open_shop':
        if (npc.shop) res.openShop = true;
        break;
    }
  }
  if (relDelta !== 0) {
    const d = clamp(relDelta, -2, 2);
    ns.relationship = clamp(ns.relationship + d, -10, 10);
    events.push({ kind: d > 0 ? 'gain' : 'loss', text: t(d > 0 ? 'rel.up' : 'rel.down', { npc: npcName(npcId), rel: ns.relationship > 0 ? `+${ns.relationship}` : ns.relationship }) });
  }
  return res;
}

export function buyItem(state: GameState, npcId: string, item: string): Result {
  const s = clone(state);
  const npc = NPCS[npcId];
  if (!npc?.shop?.stock.includes(item)) return { state, events: [{ kind: 'warn', text: t('shop.notForSale') }], ok: false };
  if ((s.npcs[npcId]?.relationship ?? 0) <= -6) return { state, events: [{ kind: 'warn', text: t('shop.refuses', { npc: npcName(npcId) }) }], ok: false };
  const price = shopPrice(s, npcId, item);
  if (s.player.gold < price) return { state, events: [{ kind: 'warn', text: t('shop.noGold') }], ok: false };
  s.player.gold -= price;
  addItem(s.player, item);
  return { state: s, events: [{ kind: 'gain', text: t('shop.bought', { item: itemName(item), price }) }], ok: true };
}

export function sellItem(state: GameState, npcId: string, item: string): Result {
  const s = clone(state);
  const def = ITEMS[item];
  if (!NPCS[npcId]?.shop || !def || def.kind === 'quest' || def.price === 0) return { state, events: [{ kind: 'warn', text: t('shop.cantSell') }], ok: false };
  if (!removeItem(s.player, item)) return { state, events: [{ kind: 'warn', text: t('inv.dontHave') }], ok: false };
  const price = sellPrice(item);
  s.player.gold += price;
  return { state: s, events: [{ kind: 'gain', text: t('shop.sold', { item: itemName(item), price }) }], ok: true };
}

export function useItem(state: GameState, item: string): Result {
  const s = clone(state);
  const def = ITEMS[item];
  if (!def || def.kind !== 'consumable') return { state, events: [{ kind: 'warn', text: t('inv.cantUse') }], ok: false };
  if (!removeItem(s.player, item)) return { state, events: [{ kind: 'warn', text: t('inv.dontHave') }], ok: false };
  const p = s.player;
  const events: GameEvent[] = [];
  if (def.heal) { const h = Math.min(def.heal, p.maxHp - p.hp); p.hp += h; events.push({ kind: 'gain', text: t('inv.healHp', { item: itemName(item), n: h }) }); }
  if (def.mana) { const m = Math.min(def.mana, p.maxMp - p.mp); p.mp += m; events.push({ kind: 'gain', text: t('inv.healMp', { item: itemName(item), n: m }) }); }
  return { state: s, events, ok: true };
}

export function equipItem(state: GameState, item: string): Result {
  const s = clone(state);
  const def = ITEMS[item];
  if (!def || !(s.player.inventory[item] > 0) || (def.kind !== 'weapon' && def.kind !== 'armor')) return { state, events: [{ kind: 'warn', text: t('inv.cantEquip') }], ok: false };
  if (def.kind === 'weapon') s.player.equipped.weapon = item;
  else s.player.equipped.armor = item;
  return { state: s, events: [{ kind: 'info', text: t('inv.equipped', { item: itemName(item) }) }], ok: true };
}

export function rest(state: GameState, npcId: string): Result {
  const s = clone(state);
  const cost = NPCS[npcId]?.restCost;
  if (cost === undefined) return { state, events: [{ kind: 'warn', text: t('inn.noBeds') }], ok: false };
  if (s.player.gold < cost) return { state, events: [{ kind: 'warn', text: t('inn.cost', { cost }) }], ok: false };
  s.player.gold -= cost;
  s.player.hp = s.player.maxHp;
  s.player.mp = s.player.maxMp;
  return { state: s, events: [{ kind: 'gain', text: t('inn.rested', { cost }) }], ok: true };
}

export function pickup(state: GameState, pickupId: string): Result {
  const s = clone(state);
  const pk = MAPS[s.player.map]?.pickups.find((p) => p.id === pickupId);
  if (!pk || s.pickedUp.includes(pickupId)) return { state, events: [], ok: false };
  s.pickedUp.push(pickupId);
  addItem(s.player, pk.item);
  return { state: s, events: [{ kind: 'gain', text: t('pickup.found', { item: itemName(pk.item) }) }], ok: true };
}

export function travel(state: GameState, x: number, y: number): Result & { to?: string } {
  const door = MAPS[state.player.map]?.doors.find((d) => d.x === x && d.y === y);
  if (!door) return { state, events: [], ok: false };
  if (door.requiresFlag && !state.flags[door.requiresFlag]) return { state, events: [{ kind: 'warn', text: door.lockedMsg ? lockedMsg(door.lockedMsg) : t('travel.blocked') }], ok: false };
  const s = clone(state);
  s.player.map = door.to;
  s.player.x = door.tx;
  s.player.y = door.ty;
  if (door.to === 'village') s.pickedUp = s.pickedUp.filter((id) => !id.startsWith('f_'));
  return { state: s, events: [{ kind: 'info', text: t('travel.enter', { map: mapName(door.to) }) }], ok: true, to: door.to };
}

export function onEnemyDefeated(state: GameState, enemyId: string, rng: Rng = Math.random, npcId?: string): Result {
  const s = clone(state);
  const e = ENEMIES[enemyId];
  const events: GameEvent[] = [];
  if (!e) return { state, events, ok: false };
  s.player.gold += e.gold;
  events.push({ kind: 'gain', text: t('gold.gain', { n: e.gold }) });
  for (const l of e.loot) {
    if (rng() < l.chance) { addItem(s.player, l.item); events.push({ kind: 'gain', text: t('item.gain', { n: 1, item: itemName(l.item) }) }); }
  }
  gainXp(s.player, e.xp, events);
  if (e.boss) s.bossesDefeated.push(enemyId);
  if (npcId && s.npcs[npcId]) s.npcs[npcId].defeated = true;
  for (const qs of Object.values(s.quests)) {
    const q = s.questDefs[qs.id];
    if (qs.status === 'active' && q?.objective.type === 'kill' && q.objective.enemy === enemyId && qs.progress < q.objective.count) {
      qs.progress += 1;
      events.push({ kind: 'quest', text: t('quest.progress', { title: questTitle(q), p: qs.progress, n: q.objective.count }) });
    }
  }
  return { state: s, events, ok: true };
}

export function onPlayerDefeated(state: GameState): Result {
  const s = clone(state);
  const lost = Math.floor(s.player.gold / 2);
  s.player.gold -= lost;
  s.player.hp = s.player.maxHp;
  s.player.mp = s.player.maxMp;
  s.player.map = 'village';
  s.player.x = 24; s.player.y = 12;
  return { state: s, events: [{ kind: 'loss', text: t('defeat.wake', { lost }) }], ok: true };
}
