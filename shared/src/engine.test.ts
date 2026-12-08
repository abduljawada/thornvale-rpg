import { describe, expect, it } from 'vitest';
import {
  applyNpcActions, buyItem, BLOCKED_TILES, ENEMIES, ITEMS, MAIN_QUEST, MAPS, migrate, newGame, NPCS,
  onEnemyDefeated, parseActions, questReady, rest, travel, type Roll,
} from './index.ts';

const roll = (total: number): Roll => ({ d20: total, mod: 0, total });
const fixed = (v: number) => () => v;

describe('data integrity', () => {
  it('maps are rectangular and spawns/npcs/pickups stand on walkable tiles', () => {
    for (const m of Object.values(MAPS)) {
      expect(m.tiles).toHaveLength(m.height);
      for (const r of m.tiles) expect(r).toHaveLength(m.width);
      const walk = (x: number, y: number) => !BLOCKED_TILES.has(m.tiles[y][x]);
      for (const s of m.spawns) { expect(walk(s.x, s.y), `${m.id} spawn ${s.id}`).toBe(true); expect(ENEMIES[s.enemy]).toBeDefined(); }
      for (const p of m.pickups) { expect(walk(p.x, p.y), `${m.id} pickup ${p.id}`).toBe(true); expect(ITEMS[p.item]).toBeDefined(); }
      for (const d of m.doors) { expect(MAPS[d.to]).toBeDefined(); expect(BLOCKED_TILES.has(MAPS[d.to].tiles[d.ty][d.tx]), `${m.id} door target`).toBe(false); }
      expect(walk(m.start.x, m.start.y)).toBe(true);
    }
    for (const n of Object.values(NPCS)) expect(BLOCKED_TILES.has(MAPS[n.map].tiles[n.y][n.x]), n.id).toBe(false);
  });

  it('the greeter stands within a couple of tiles of the village start', () => {
    const { start } = MAPS.village;
    expect(NPCS.layla.map).toBe('village');
    expect(Math.max(Math.abs(NPCS.layla.x - start.x), Math.abs(NPCS.layla.y - start.y))).toBeLessThanOrEqual(2);
  });

  it('old saves get a state for NPCs added since', () => {
    const old = newGame('Old');
    delete (old.npcs as Record<string, unknown>).layla;
    expect(migrate(old).npcs.layla).toMatchObject({ relationship: 0, history: [] });
  });
});

describe('npc actions (LLM proposes, engine decides)', () => {
  it('rejects gifts the npc is not allowed to give and caps gift count', () => {
    const s = newGame();
    const r = applyNpcActions(s, 'bram', [{ type: 'give_item', item: 'steel_sword', count: 1 }], roll(10));
    expect(r.state.player.inventory.steel_sword).toBeUndefined();
    let st = s;
    for (let i = 0; i < 5; i++) st = applyNpcActions(st, 'bram', [{ type: 'give_item', item: 'bread', count: 2 }], roll(10)).state;
    expect(st.player.inventory.bread).toBe(2 + 6);
  });

  it('clamps haggled prices to the shop minimum', () => {
    const s = applyNpcActions(newGame(), 'bram', [{ type: 'set_price', item: 'potion', price: 1 }], roll(20)).state;
    expect(s.npcs.bram.prices.potion).toBe(Math.ceil(12 * 0.7));
    const b = buyItem(s, 'bram', 'potion');
    expect(b.state.player.gold).toBe(30 - 9);
  });

  it('clamps relationship deltas and resolves skill checks with the server roll', () => {
    const r = applyNpcActions(newGame(), 'hale', [{ type: 'relationship', delta: 10 }, { type: 'skill_check', skill: 'persuade', dc: 12 }], roll(11));
    expect(r.state.npcs.hale.relationship).toBe(2);
    expect(r.checks[0]).toMatchObject({ success: false, dc: 12, total: 11 });
  });

  it('validates and clamps generated quests', () => {
    const r = applyNpcActions(newGame(), 'wren', [{ type: 'start_quest', newQuest: { title: 'Shrooms', desc: 'Get shrooms', objective: { type: 'collect', item: 'glowshroom', count: 99 }, reward: { gold: 99999, xp: 99999 } } }], roll(10));
    const q = Object.values(r.state.questDefs).find((d) => d.generated)!;
    expect(q.objective.count).toBe(5);
    expect(q.reward.gold).toBeLessThanOrEqual(15 * 5 + 10);
    const bad = applyNpcActions(newGame(), 'wren', [{ type: 'start_quest', newQuest: { title: 'x', desc: 'y', objective: { type: 'collect', item: 'steel_sword', count: 1 }, reward: { gold: 1, xp: 1 } } }], roll(10));
    expect(Object.values(bad.state.questDefs).some((d) => d.generated)).toBe(false);
  });

  it('main quest unlocks the crypt and only completes after the boss dies', () => {
    let s = newGame();
    s.player.map = 'forest';
    expect(travel(s, 26, 3).ok).toBe(false);
    s = applyNpcActions(s, 'maren', [{ type: 'start_quest', questId: MAIN_QUEST.id }], roll(10)).state;
    expect(travel(s, 26, 3).ok).toBe(true);
    const early = applyNpcActions(s, 'maren', [{ type: 'complete_quest', questId: MAIN_QUEST.id }], roll(10));
    expect(early.state.quests[MAIN_QUEST.id].status).toBe('active');
    s = onEnemyDefeated(s, 'hollow_king', fixed(0)).state;
    expect(questReady(s, MAIN_QUEST.id)).toBe(true);
    s = applyNpcActions(s, 'maren', [{ type: 'complete_quest', questId: MAIN_QUEST.id }], roll(10)).state;
    expect(s.quests[MAIN_QUEST.id].status).toBe('done');
    expect(s.flags['game:won']).toBe(true);
    expect(s.player.inventory.elder_amulet).toBe(1);
  });

  it('only the greeter can rename the hero, and the name is sanitised', () => {
    const other = applyNpcActions(newGame(), 'bram', [{ type: 'rename', name: 'Sam' }], roll(10));
    expect(other.state.player.name).toBe('Hero');
    const r = applyNpcActions(newGame(), 'layla', [{ type: 'rename', name: '  Sam   the <bold>  ' }], roll(10));
    expect(r.state.player.name).toBe('Sam the bold');
    expect(r.events.some((e) => e.text.includes('Sam the bold'))).toBe(true);
  });

  it('only allows hostility from npcs that can fight', () => {
    expect(applyNpcActions(newGame(), 'maren', [{ type: 'become_hostile' }], roll(1)).hostile).toBeUndefined();
    expect(applyNpcActions(newGame(), 'finn', [{ type: 'become_hostile' }], roll(1)).hostile).toBe('bandit');
  });

  it('parseActions drops malformed actions', () => {
    expect(parseActions([{ type: 'give_item', item: 'potion' }, { type: 'spawn_dragon' }, 'nope'])).toEqual([{ type: 'give_item', item: 'potion', count: 1 }]);
  });
});

describe('progression', () => {
  it('defeating enemies grants loot and levels', () => {
    let s = newGame();
    s = onEnemyDefeated(s, 'slime', fixed(0)).state;
    expect(s.player.inventory.slime_gel).toBe(1);
    s = onEnemyDefeated(s, 'hollow_king', fixed(0.99)).state;
    expect(s.player.level).toBeGreaterThan(1);
  });

  it('resting costs gold and heals', () => {
    const s = newGame();
    s.player.hp = 1;
    const r = rest(s, 'odo');
    expect(r.state.player.hp).toBe(r.state.player.maxHp);
    expect(r.state.player.gold).toBe(22);
  });
});
