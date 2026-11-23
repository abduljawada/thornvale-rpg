import type { BattleOutcome } from './actions.ts';
import { ENEMIES, ITEMS } from './data.ts';
import { removeItem, totalAtk, totalDef, type Rng } from './engine.ts';
import type { GameEvent, GameState } from './types.ts';

export interface Battle {
  enemyId: string;
  spawnId: string;
  npcId?: string;
  name: string;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  turn: number;
  defending: boolean;
  talked: boolean;
  over: null | 'win' | 'lose' | 'fled' | 'spared';
}

export type BattleMove =
  | { type: 'attack' }
  | { type: 'skill'; skill: 'power' | 'heal' }
  | { type: 'item'; item: string }
  | { type: 'defend' }
  | { type: 'flee' };

export const SKILLS = {
  power: { name: 'Power Strike', mp: 3, desc: '1.8x damage' },
  heal: { name: 'Mend', mp: 4, desc: 'Heal 15 + 3/level HP' },
} as const;

export function startBattle(enemyId: string, spawnId: string, npcId?: string): Battle {
  const e = ENEMIES[enemyId];
  return { enemyId, spawnId, npcId, name: e.name, hp: e.hp, maxHp: e.hp, atk: e.atk, def: e.def, turn: 0, defending: false, talked: false, over: null };
}

function dmg(atk: number, def: number, rng: Rng, mult = 1): { amount: number; crit: boolean } {
  const crit = rng() < 0.1;
  const base = Math.max(1, Math.round((atk - def + Math.floor(rng() * 4) - 1) * mult));
  return { amount: crit ? base * 2 : base, crit };
}

export interface TurnResult {
  state: GameState;
  battle: Battle;
  events: GameEvent[];
  ok: boolean;
}

/** Player acts; if the battle continues the enemy responds in the same call. */
export function battleTurn(state: GameState, battle: Battle, move: BattleMove, rng: Rng = Math.random): TurnResult {
  if (battle.over) return { state, battle, events: [], ok: false };
  const s = structuredClone(state);
  const b = structuredClone(battle);
  const p = s.player;
  const events: GameEvent[] = [];
  b.defending = false;
  switch (move.type) {
    case 'attack': {
      const { amount, crit } = dmg(totalAtk(p), b.def, rng);
      b.hp = Math.max(0, b.hp - amount);
      events.push({ kind: 'info', text: `${crit ? 'Critical! ' : ''}You hit ${b.name} for ${amount}.` });
      break;
    }
    case 'skill': {
      const sk = SKILLS[move.skill];
      if (p.mp < sk.mp) return { state, battle, events: [{ kind: 'warn', text: 'Not enough MP.' }], ok: false };
      p.mp -= sk.mp;
      if (move.skill === 'power') {
        const { amount, crit } = dmg(totalAtk(p), b.def, rng, 1.8);
        b.hp = Math.max(0, b.hp - amount);
        events.push({ kind: 'info', text: `${crit ? 'Critical! ' : ''}Power Strike deals ${amount}!` });
      } else {
        const h = Math.min(15 + 3 * p.level, p.maxHp - p.hp);
        p.hp += h;
        events.push({ kind: 'gain', text: `You mend your wounds: +${h} HP.` });
      }
      break;
    }
    case 'item': {
      const def = ITEMS[move.item];
      if (!def || def.kind !== 'consumable' || !removeItem(p, move.item)) return { state, battle, events: [{ kind: 'warn', text: "Can't use that." }], ok: false };
      if (def.heal) { const h = Math.min(def.heal, p.maxHp - p.hp); p.hp += h; events.push({ kind: 'gain', text: `${def.name}: +${h} HP` }); }
      if (def.mana) { const m = Math.min(def.mana, p.maxMp - p.mp); p.mp += m; events.push({ kind: 'gain', text: `${def.name}: +${m} MP` }); }
      break;
    }
    case 'defend':
      b.defending = true;
      events.push({ kind: 'info', text: 'You brace yourself.' });
      break;
    case 'flee': {
      if (ENEMIES[b.enemyId].boss) { events.push({ kind: 'warn', text: "You can't escape the Hollow King!" }); break; }
      if (rng() < 0.6) { b.over = 'fled'; events.push({ kind: 'info', text: 'You got away!' }); return { state: s, battle: b, events, ok: true }; }
      events.push({ kind: 'warn', text: "Couldn't escape!" });
      break;
    }
    default:
      return { state, battle, events: [{ kind: 'warn', text: 'Unknown move.' }], ok: false };
  }
  if (b.hp <= 0) {
    b.over = 'win';
    events.push({ kind: 'gain', text: `${b.name} is defeated!` });
    return { state: s, battle: b, events, ok: true };
  }
  enemyAct(s, b, events, rng);
  return { state: s, battle: b, events, ok: true };
}

function enemyAct(s: GameState, b: Battle, events: GameEvent[], rng: Rng): void {
  const p = s.player;
  b.turn += 1;
  const e = ENEMIES[b.enemyId];
  let mult = 1;
  let verb = 'attacks';
  if (e.boss && b.turn % 3 === 0) { mult = 1.7; verb = 'casts Soul Drain on'; }
  const hit = dmg(b.atk, totalDef(p), rng, mult);
  const crit = hit.crit;
  let amount = hit.amount;
  if (b.defending) amount = Math.max(1, Math.floor(amount / 2));
  p.hp = Math.max(0, p.hp - amount);
  events.push({ kind: 'loss', text: `${crit ? 'Critical! ' : ''}${b.name} ${verb} you for ${amount}.` });
  if (e.boss && verb !== 'attacks') {
    const heal = Math.min(Math.floor(amount / 2), b.maxHp - b.hp);
    if (heal > 0) { b.hp += heal; events.push({ kind: 'warn', text: `${b.name} drains ${heal} HP.` }); }
  }
  if (p.hp <= 0) { b.over = 'lose'; events.push({ kind: 'loss', text: 'You collapse...' }); }
}

/** Applies the (LLM-judged, dice-backed) outcome of talking during battle. Talking uses the player's turn. */
export function applyBattleTalk(state: GameState, battle: Battle, outcome: BattleOutcome, success: boolean, rng: Rng = Math.random): TurnResult {
  const s = structuredClone(state);
  const b = structuredClone(battle);
  const events: GameEvent[] = [];
  const boss = !!ENEMIES[b.enemyId].boss;
  b.talked = true;
  if (success && !boss && (outcome === 'flee' || outcome === 'surrender')) {
    b.over = outcome === 'flee' ? 'fled' : 'spared';
    if (outcome === 'surrender') {
      const gold = Math.ceil(ENEMIES[b.enemyId].gold / 2);
      s.player.gold += gold;
      events.push({ kind: 'gain', text: `${b.name} surrenders and hands over ${gold} gold.` });
    } else events.push({ kind: 'info', text: `${b.name} runs away.` });
    return { state: s, battle: b, events, ok: true };
  }
  if (success && outcome === 'weaken') {
    b.def = Math.max(0, b.def - 2);
    b.atk = Math.max(1, b.atk - 1);
    events.push({ kind: 'gain', text: `${b.name} is shaken! (ATK/DEF down)` });
  } else if (outcome === 'enrage') {
    b.atk += 2;
    events.push({ kind: 'warn', text: `${b.name} is enraged! (ATK up)` });
  } else events.push({ kind: 'info', text: `Your words have no effect.` });
  enemyAct(s, b, events, rng);
  return { state: s, battle: b, events, ok: true };
}
