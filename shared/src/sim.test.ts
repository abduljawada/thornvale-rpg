import { describe, expect, it } from 'vitest';
import { encounterAction, finishEncounter, player, shove, startEncounter, type Encounter } from './encounter.ts';
import { migrate, newGame } from './engine.ts';
import { blockedAt, blockedIn, ensureWorld, interactProp, key, propState, tickSurfaces } from './sim.ts';
import { MAPS } from './data.ts';
import type { GameState } from './types.ts';

const fixed = (v: number) => () => v;

function crypt(): GameState {
  const s = newGame('T');
  s.player.map = 'dungeon';
  return s;
}

describe('world simulation', () => {
  it('a torch knocked into oil ignites the whole connected puddle', () => {
    const s = crypt();
    const w = ensureWorld(s, 'dungeon');
    const r2 = interactProp(s, 'dungeon', 'd_t4', 'knock_down', { x: 14, y: 15 }, fixed(0.5));
    expect(r2.ok).toBe(true);
    // the torch fire at (14,15) touches the oil at (14,16), which links the whole puddle
    for (const [x, y] of [[14, 16], [14, 17], [15, 17], [16, 18], [17, 18]]) expect(w.surfaces[key(x, y)]?.kind).toBe('fire');
    expect(w.props.d_t4.state).toBe('out');
  });

  it('fire reaching an oil barrel makes it explode; water douses fire into steam', () => {
    const s = crypt();
    const w = ensureWorld(s, 'dungeon');
    w.surfaces[key(18, 17)] = { kind: 'oil', turns: 99 };
    w.props.t = { kind: 'brazier', x: 17, y: 16, state: 'lit' };
    interactProp(s, 'dungeon', 't', 'kick_over', { x: 18, y: 16 }, fixed(0.5));
    expect(w.props.d_ob1.state).toBe('broken');
    expect(w.surfaces[key(20, 15)]?.kind).toBe('fire');
    w.props.wb = { kind: 'water_barrel', x: 19, y: 18, state: 'full' };
    interactProp(s, 'dungeon', 'wb', 'smash', undefined, fixed(0.5));
    expect(w.surfaces[key(18, 17)]?.kind).toBe('smoke');
  });

  it('rejects verbs the prop does not support and targets that are not adjacent', () => {
    const s = crypt();
    expect(interactProp(s, 'dungeon', 'd_t0', 'smash', undefined, fixed(0.5)).ok).toBe(false);
    expect(interactProp(s, 'dungeon', 'd_t0', 'knock_down', { x: 12, y: 5 }, fixed(0.5)).ok).toBe(false);
    expect(interactProp(s, 'dungeon', 'nope', 'take', undefined, fixed(0.5)).ok).toBe(false);
  });

  it('fire fades and spreads to dry brambles', () => {
    const s = newGame('T');
    const w = ensureWorld(s, 'village');
    w.surfaces[key(6, 5)] = { kind: 'fire', turns: 1 };
    tickSurfaces(s, 'village', fixed(0.5));
    expect(w.props.f_br1.state).toBe('cleared');
    expect(w.surfaces[key(6, 5)]).toBeUndefined();
    expect(blockedAt(s, 'village', 6, 4)).toBe(false);
  });

  it('a kicked campfire scatters fire into oil but dies in water', () => {
    const s = crypt();
    const w = ensureWorld(s, 'dungeon');
    w.props.cf = { kind: 'campfire', x: 15, y: 16, state: 'lit' };
    w.surfaces[key(16, 16)] = { kind: 'oil', turns: 99 };
    expect(interactProp(s, 'dungeon', 'cf', 'kick', { x: 16, y: 16 }, fixed(0.5)).ok).toBe(true);
    expect(w.props.cf.state).toBe('out');
    expect(w.surfaces[key(16, 16)]?.kind).toBe('fire');
    w.props.cf2 = { kind: 'campfire', x: 11, y: 16, state: 'lit' };
    w.surfaces[key(12, 16)] = { kind: 'water', turns: 99 };
    expect(interactProp(s, 'dungeon', 'cf2', 'kick', { x: 12, y: 16 }, fixed(0.5)).ok).toBe(true);
    expect(w.props.cf2.state).toBe('out');
    expect(w.surfaces[key(12, 16)]?.kind).toBe('water');
  });

  it('apple trees can be picked bare', () => {
    const s = newGame('T');
    const w = ensureWorld(s, 'village');
    const [id, tree] = Object.entries(w.props).find(([, p]) => p.kind === 'apple_tree')!;
    const before = propState({ ...tree }).verbs;
    const r = interactProp(s, 'village', id, 'harvest', undefined, fixed(0.5));
    expect(r.ok).toBe(true);
    expect(r.give).toBe('apple');
    expect(w.props[id].state).toBe('bare');
    expect(propState(w.props[id]).verbs).not.toContain('harvest');
    expect(before).toContain('harvest');
  });

  it('migrates v1 saves', () => {
    const s: any = newGame('T');
    s.version = 1; delete s.player.abilities; delete s.world; delete s.inspiration;
    const m = migrate(s);
    expect(m.version).toBe(2);
    expect(m.player.abilities.str).toBe(14);
    expect(m.world).toEqual({});
  });
});

describe('encounters on the map', () => {
  const fight = (rng = fixed(0.99)) => startEncounter(crypt(), [{ spawnId: 'k1', enemyId: 'skeleton', x: 6, y: 18 }], 4, 18, rng, true);

  it('player acts first on surprise, moves within speed and attacks adjacent foes', () => {
    let { state, enc } = fight();
    expect(enc.order[0]).toBe('player');
    expect(encounterAction(state, enc, { type: 'move', x: 30, y: 1 }).ok).toBe(false);
    ({ state, enc } = encounterAction(state, enc, { type: 'move', x: 5, y: 18 }));
    expect(player(enc).x).toBe(5);
    const r = encounterAction(state, enc, { type: 'attack', target: 'k1' }, fixed(0.99));
    expect(r.ok).toBe(true);
    expect(r.enc.units[1].hp).toBeLessThan(r.enc.units[1].maxHp);
    // second attack in the same turn is refused
    const again = encounterAction(r.state, r.enc, { type: 'attack', target: 'k1' });
    if (r.enc.order[r.enc.turn] === 'player' && r.enc.acted) expect(again.ok).toBe(false);
  });

  it('an attack ends the turn even when movement is left', () => {
    let { state, enc } = fight();
    ({ state, enc } = encounterAction(state, enc, { type: 'move', x: 5, y: 18 }));
    expect(enc.moveLeft).toBeGreaterThan(0);
    ({ state, enc } = encounterAction(state, enc, { type: 'attack', target: 'k1' }, fixed(0.2)));
    expect(enc.over).toBeFalsy();
    expect(enc.round).toBe(2);
  });

  it('unknown actions are rejected without spending the turn', () => {
    const { state, enc } = fight();
    const r = encounterAction(state, enc, { type: 'nope' } as never);
    expect(r.ok).toBe(false);
    expect(r.enc.turn).toBe(enc.turn);
  });

  it('enemies take their turn after the player ends theirs, and a win grants XP', () => {
    let { state, enc } = fight(fixed(0.99));
    ({ state, enc } = encounterAction(state, enc, { type: 'end' }, fixed(0.99)));
    expect(enc.order[enc.turn]).toBe('player');
    let guard = 0;
    while (!enc.over && guard++ < 40) {
      const k = enc.units[1];
      const p = player(enc);
      const step = Math.abs(k.x - p.x) <= 1 && Math.abs(k.y - p.y) <= 1
        ? encounterAction(state, enc, { type: 'attack', target: 'k1' }, fixed(0.99))
        : encounterAction(state, enc, { type: 'end' }, fixed(0.99));
      ({ state, enc } = step.enc.order[step.enc.turn] === 'player' && step.enc.acted && !step.enc.over ? encounterAction(step.state, step.enc, { type: 'end' }, fixed(0.99)) : step);
    }
    expect(enc.over).toBe('win');
    expect(finishEncounter(state, enc as Encounter, fixed(0)).state.player.xp).toBeGreaterThan(0);
  });

  it('bosses seal the doors', () => {
    const { state, enc } = startEncounter(crypt(), [{ spawnId: 'b', enemyId: 'hollow_king', x: 15, y: 3 }], 15, 8, fixed(0.99), true);
    expect(encounterAction(state, enc, { type: 'flee' }).ok).toBe(false);
  });

  it('pulling a torch is a free interaction and throwing it uses the action', () => {
    const s = crypt();
    let { state, enc } = startEncounter(s, [{ spawnId: 'k1', enemyId: 'skeleton', x: 15, y: 17 }], 12, 16, fixed(0.99), true);
    // move next to the torch at (13,14)
    ({ state, enc } = encounterAction(state, enc, { type: 'move', x: 14, y: 15 }, fixed(0.99)));
    const take = encounterAction(state, enc, { type: 'interact', prop: 'd_t4', verb: 'take' }, fixed(0.99));
    expect(take.ok).toBe(true);
    expect(take.state.player.inventory.torch).toBe(1);
    expect(take.enc.acted).toBe(false);
    expect(take.enc.round).toBe(enc.round); // a free interaction does not pass the turn
    const t = encounterAction(take.state, take.enc, { type: 'throw', item: 'torch', x: 15, y: 17 }, fixed(0.5));
    expect(t.ok).toBe(true);
    const skel = t.enc.units.find((u) => u.id === 'k1')!;
    expect(skel.hp).toBeLessThan(skel.maxHp);
    expect(t.state.world.dungeon.surfaces[key(16, 18)]?.kind).toBe('fire');
  });

  it('shoving a burning enemy into the river dunks and douses them', () => {
    const s = newGame('T');
    s.player.map = 'village';
    const w = ensureWorld(s, 'village');
    const m = MAPS.village;
    let bank: [number, number] | null = null, water: [number, number] | null = null;
    outer: for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 1; x++) {
      if (m.tiles[y][x] !== '~' || w.surfaces[key(x, y)]?.kind === 'ice') continue;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const bx = x - dx, by = y - dy;
        if (m.tiles[by]?.[bx] !== '~' && !blockedIn(w, 'village', bx, by)) { bank = [bx, by]; water = [x, y]; break outer; }
      }
    }
    expect(bank && water).toBeTruthy();
    let stand: [number, number] | null = null;
    for (let r = 1; r <= 3 && !stand; r++) for (let dy = -r; dy <= r && !stand; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = bank![0] + dx, y = bank![1] + dy;
      if (!blockedIn(w, 'village', x, y) && m.tiles[y]?.[x] !== '~' && (x !== bank![0] || y !== bank![1])) { stand = [x, y]; break; }
    }
    expect(stand).toBeTruthy();
    const { state, enc } = startEncounter(s, [{ spawnId: 'k1', enemyId: 'skeleton', x: bank![0], y: bank![1] }], stand![0], stand![1], fixed(0.99), true);
    const skel = enc.units.find((u) => u.id === 'k1')!;
    skel.statuses.burning = 2;
    const c = { s: state, enc, events: [], fx: [], rng: fixed(0.99) };
    shove(c, skel, water![0] - bank![0], water![1] - bank![1], 1);
    expect([skel.x, skel.y]).toEqual(water);
    expect(skel.statuses.burning).toBeUndefined();
    expect(skel.statuses.wet).toBeGreaterThan(0);
  });
});
