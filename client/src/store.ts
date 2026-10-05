import { create } from 'zustand';
import * as E from '@rpg/shared';
import type { Battle, BattleMove, EventKind, GameEvent, GameState, TalkContext } from '@rpg/shared';
import * as api from './api.ts';
import { bus } from './game/bus.ts';
import { setSoundEnabled, sfx } from './sfx.ts';

export type Panel = null | 'inventory' | 'quests' | 'character' | 'menu' | 'shop' | 'help';
export type Mode = 'title' | 'explore' | 'dialogue' | 'battle';
export interface Line { from: 'player' | 'npc' | 'system'; text: string; kind?: EventKind }
export interface Toast { id: number; kind: EventKind; text: string }
export interface Settings { tone: 'classic' | 'grim' | 'whimsical'; rating: 'family' | 'teen'; sound: boolean }
export interface DialogueUi { npcId: string; lines: Line[]; streaming: boolean; suggestions: string[] }
export interface BattleUi { battle: Battle; log: Line[]; intro: string; busy: boolean; rewards: GameEvent[] }

const SAVE_PREFIX = 'thornvale-save-';
const loadSettings = (): Settings => ({ tone: 'classic', rating: 'family', sound: true, ...JSON.parse(localStorage.getItem('thornvale-settings') ?? '{}') });

interface Store {
  game: GameState | null;
  mode: Mode;
  panel: Panel;
  dialogue: DialogueUi | null;
  battle: BattleUi | null;
  lastBattle: { spawnId: string; outcome: string } | null;
  toasts: Toast[];
  settings: Settings;
  ai: { mode: 'openai' | 'mock' | 'offline'; model: string | null };
  victory: boolean;
  init(): Promise<void>;
  newGame(name: string): void;
  load(slot: string): boolean;
  loadSeq: number;
  save(slot: string): void;
  saves(): { slot: string; label: string }[];
  quitToTitle(): void;
  setSettings(s: Partial<Settings>): void;
  setPanel(p: Panel): void;
  toast(events: GameEvent[]): void;
  setPlayerPos(x: number, y: number): void;
  travel(x: number, y: number): boolean;
  pickup(id: string): boolean;
  openDialogue(npcId: string): void;
  closeDialogue(): void;
  say(text: string): Promise<void>;
  buy(item: string): void;
  sell(item: string): void;
  use(item: string): void;
  equip(item: string): void;
  rest(): void;
  startBattle(enemyId: string, spawnId: string, npcId?: string): void;
  battleMove(move: BattleMove): void;
  battleTalk(text: string): Promise<void>;
  endBattle(): void;
  dismissVictory(): void;
}

let toastId = 0;
const sfxFor = (events: GameEvent[]) => {
  if (events.some((e) => e.kind === 'level')) sfx('level');
  else if (events.some((e) => e.kind === 'quest')) sfx('quest');
  else if (events.some((e) => e.kind === 'gain')) sfx('coin');
};

function buildCtx(g: GameState, npcId: string, message: string, s: Settings): TalkContext {
  const ns = g.npcs[npcId];
  return {
    npcId, message, tone: s.tone, rating: s.rating,
    roll: { d20: 0, mod: E.checkModifier(g, npcId), total: 0 },
    player: { name: g.player.name, level: g.player.level, hp: g.player.hp, maxHp: g.player.maxHp, gold: g.player.gold, inventory: Object.entries(g.player.inventory).map(([id, n]) => `${n}x ${id}`) },
    npc: { relationship: ns.relationship, memory: ns.memory, history: ns.history, prices: ns.prices },
    quests: Object.values(g.quests).map((qs) => {
      const q = g.questDefs[qs.id];
      const prog = q.objective.type === 'kill' ? ` (${qs.progress}/${q.objective.count})` : '';
      return { id: q.id, title: q.title, giver: q.giver, status: qs.status, objective: E.questObjectiveText(q) + prog, ready: E.questReady(g, q.id) };
    }),
    availableQuests: E.availableQuestsFor(g, npcId).map((q) => ({ id: q.id, title: q.title, desc: q.desc })),
    flags: Object.keys(g.flags).filter((k) => g.flags[k]),
  };
}

// Dialogue lines are already attributed in the UI, so double quotes from the model are noise (and often unbalanced).
const cleanReply = (t: string) => t.replace(/["“”]/g, '').replace(/[ \t]{2,}/g, ' ').trim();

export const useGame = create<Store>((set, get) => {
  const commit = (r: E.Result) => {
    if (r.ok) set({ game: r.state });
    get().toast(r.events);
    sfxFor(r.events);
    return r.ok;
  };
  const autosave = () => get().game && get().save('auto');

  return {
    game: null, loadSeq: 0, mode: 'title', panel: null, dialogue: null, battle: null, lastBattle: null, toasts: [], victory: false,
    settings: loadSettings(),
    ai: { mode: 'offline', model: null },

    async init() {
      setSoundEnabled(get().settings.sound);
      try { const h = await api.health(); set({ ai: { mode: h.ai, model: h.model } }); } catch { set({ ai: { mode: 'offline', model: null } }); }
    },

    newGame(name) {
      const game = E.newGame(name.trim().slice(0, 20) || 'Hero');
      set({ game, mode: 'explore', panel: 'help', dialogue: null, battle: null, victory: false });
      autosave();
    },

    load(slot) {
      const raw = localStorage.getItem(SAVE_PREFIX + slot);
      if (!raw) return false;
      try {
        const game = JSON.parse(raw) as GameState;
        set({ game, loadSeq: get().loadSeq + 1, mode: 'explore', panel: null, dialogue: null, battle: null, victory: false });
        get().toast([{ kind: 'info', text: 'Game loaded.' }]);
        return true;
      } catch { return false; }
    },

    save(slot) {
      const g = get().game;
      if (!g) return;
      localStorage.setItem(SAVE_PREFIX + slot, JSON.stringify(g));
      localStorage.setItem(`${SAVE_PREFIX}${slot}-meta`, `${g.player.name} · Lv ${g.player.level} · ${E.MAPS[g.player.map].name} · ${new Date().toLocaleString()}`);
      if (slot !== 'auto') get().toast([{ kind: 'info', text: `Saved to slot ${slot}.` }]);
    },

    saves() {
      return ['auto', '1', '2', '3'].map((slot) => ({ slot, label: localStorage.getItem(`${SAVE_PREFIX}${slot}-meta`) ?? '' })).filter((s) => s.label || s.slot !== 'auto');
    },

    quitToTitle() { autosave(); set({ mode: 'title', panel: null, dialogue: null, battle: null }); },

    setSettings(s) {
      const settings = { ...get().settings, ...s };
      localStorage.setItem('thornvale-settings', JSON.stringify(settings));
      setSoundEnabled(settings.sound);
      set({ settings });
    },

    setPanel(panel) { set({ panel }); },

    toast(events) {
      if (!events.length) return;
      const ts = events.map((e) => ({ id: ++toastId, kind: e.kind, text: e.text }));
      set({ toasts: [...get().toasts, ...ts].slice(-6) });
      for (const t of ts) setTimeout(() => set({ toasts: get().toasts.filter((x) => x.id !== t.id) }), 4000);
    },

    setPlayerPos(x, y) {
      const g = get().game;
      if (!g || (g.player.x === x && g.player.y === y)) return;
      set({ game: { ...g, player: { ...g.player, x, y } } });
    },

    travel(x, y) {
      const r = E.travel(get().game!, x, y);
      commit(r);
      if (r.ok) { sfx('door'); autosave(); }
      return r.ok;
    },

    pickup(id) { return commit(E.pickup(get().game!, id)); },

    openDialogue(npcId) {
      const g = get().game!;
      const npc = E.NPCS[npcId];
      const ns = g.npcs[npcId];
      const lines: Line[] = ns.history.slice(-6).map((h) => ({ ...h }));
      if (lines.length) lines.push({ from: 'system', text: `${npc.name} remembers you.`, kind: 'info' });
      lines.push({ from: 'npc', text: ns.history.length ? (ns.relationship >= 3 ? 'Good to see you again, friend.' : ns.relationship <= -3 ? 'You again...' : 'Back again?') : npc.greeting });
      const suggestions = [npc.givesQuests ? 'Do you need any help?' : 'What do you want?', npc.shop ? 'What do you sell?' : 'Any rumors around here?', 'Tell me about yourself.'];
      set({ mode: 'dialogue', dialogue: { npcId, lines, streaming: false, suggestions }, panel: null });
      sfx('blip');
    },

    closeDialogue() { set({ mode: 'explore', dialogue: null, panel: null }); autosave(); },

    async say(text) {
      const d = get().dialogue;
      const g = get().game;
      if (!d || !g || d.streaming || !text.trim()) return;
      const npcId = d.npcId;
      const ctx = buildCtx(g, npcId, text.trim(), get().settings);
      const upd = (f: (d: DialogueUi) => DialogueUi) => { const cur = get().dialogue; if (cur && cur.npcId === npcId) set({ dialogue: f(cur) }); };
      upd((cur) => ({ ...cur, streaming: true, suggestions: [], lines: [...cur.lines, { from: 'player', text: text.trim() }, { from: 'npc', text: '' }] }));
      let reply = '';
      try {
        const res = await api.talkStream(ctx, (tok) => {
          reply += tok;
          upd((cur) => { const lines = cur.lines.slice(); lines[lines.length - 1] = { from: 'npc', text: cleanReply(reply) }; return { ...cur, lines }; });
          if (Math.random() < 0.3) sfx('blip');
        });
        const r = E.applyNpcActions(get().game!, npcId, res.actions, res.roll);
        const ns = r.state.npcs[npcId];
        const sysLines: Line[] = r.events.map((e) => ({ from: 'system', text: e.text, kind: e.kind }));
        ns.history = [...ns.history, { from: 'player' as const, text: text.trim() }, { from: 'npc' as const, text: cleanReply(reply) }, ...r.events.filter((e) => e.kind !== 'warn').map((e) => ({ from: 'system' as const, text: e.text }))].slice(-14);
        set({ game: r.state });
        sfxFor(r.events);
        const wasWon = g.flags['game:won'];
        upd((cur) => ({ ...cur, streaming: false, suggestions: res.suggestions, lines: [...cur.lines, ...sysLines] }));
        if (!wasWon && r.state.flags['game:won']) setTimeout(() => set({ victory: true }), 1200);
        if (r.openShop) set({ panel: 'shop' });
        if (r.hostile) setTimeout(() => { set({ dialogue: null }); get().startBattle(r.hostile!, `npc_${npcId}`, npcId); }, 1400);
      } catch (e: any) {
        upd((cur) => ({ ...cur, streaming: false, lines: [...cur.lines.slice(0, -1), ...(reply ? [{ from: 'npc' as const, text: cleanReply(reply) }] : []), { from: 'system', text: e?.message ?? 'Connection error', kind: 'warn' }] }));
      }
    },

    buy(item) { const d = get().dialogue; if (d) commit(E.buyItem(get().game!, d.npcId, item)); },
    sell(item) { const d = get().dialogue; if (d) commit(E.sellItem(get().game!, d.npcId, item)); },
    use(item) { commit(E.useItem(get().game!, item)); },
    equip(item) { commit(E.equipItem(get().game!, item)); },
    rest() {
      const d = get().dialogue;
      if (!d) return;
      const r = E.rest(get().game!, d.npcId);
      if (commit(r)) set({ dialogue: { ...d, lines: [...d.lines, ...r.events.map((e) => ({ from: 'system' as const, text: e.text, kind: e.kind }))] } });
    },

    startBattle(enemyId, spawnId, npcId) {
      const g = get().game!;
      const battle = E.startBattle(enemyId, spawnId, npcId);
      const e = E.ENEMIES[enemyId];
      set({ mode: 'battle', panel: null, dialogue: null, battle: { battle, log: [{ from: 'system', text: `${e.name} appears!`, kind: 'warn' }], intro: '', busy: false, rewards: [] } });
      sfx('hurt');
      api.narrate('battle_start', `${e.name} (${e.persona}) confronts ${g.player.name} in ${E.MAPS[g.player.map].name}.`, get().settings.tone).then((text) => {
        const b = get().battle;
        if (text && b && b.battle.spawnId === spawnId) set({ battle: { ...b, intro: text } });
      });
    },

    battleMove(move) {
      const b = get().battle;
      const g = get().game!;
      if (!b || b.busy || b.battle.over) return;
      const r = E.battleTurn(g, b.battle, move);
      if (!r.ok) return get().toast(r.events);
      finishTurn(g, b, r);
    },

    async battleTalk(text) {
      const b = get().battle;
      const g = get().game!;
      if (!b || b.busy || b.battle.over || !text.trim()) return;
      set({ battle: { ...b, busy: true, log: [...b.log, { from: 'player', text: `"${text.trim()}"` }] } });
      try {
        const res = await api.battleTalk({ enemyId: b.battle.enemyId, message: text.trim(), tone: get().settings.tone, mod: E.checkModifier(g) });
        const cur = get().battle!;
        const r = E.applyBattleTalk(get().game!, cur.battle, res.outcome, res.success);
        const extra: Line[] = [{ from: 'npc', text: cleanReply(res.reply) }];
        if (res.dc < 99) extra.push({ from: 'system', text: `Speech check: ${res.roll} vs DC ${res.dc} — ${res.success ? 'success' : 'failure'}`, kind: 'check' });
        finishTurn(get().game!, { ...cur, log: [...cur.log, ...extra] }, r);
      } catch (e: any) {
        const cur = get().battle!;
        set({ battle: { ...cur, busy: false, log: [...cur.log, { from: 'system', text: e?.message ?? 'error', kind: 'warn' }] } });
      }
    },

    endBattle() {
      const b = get().battle;
      if (!b?.battle.over) return;
      let g = get().game!;
      if (b.battle.over === 'lose') {
        const r = E.onPlayerDefeated(g);
        g = r.state;
        get().toast(r.events);
      }
      set({ game: g, mode: 'explore', battle: null, lastBattle: { spawnId: b.battle.spawnId, outcome: b.battle.over } });
      autosave();
    },

    dismissVictory() { set({ victory: false }); },
  };

  function finishTurn(before: GameState, b: BattleUi, r: E.TurnResult) {
    let game = r.state;
    const dmgEnemy = b.battle.hp - r.battle.hp;
    const hpDelta = r.state.player.hp - before.player.hp;
    if (dmgEnemy > 0) { bus.emit('fx', { type: 'enemy-hit', amount: dmgEnemy }); sfx('hit'); }
    if (hpDelta < 0) setTimeout(() => { bus.emit('fx', { type: 'player-hit', amount: -hpDelta }); sfx('hurt'); }, 350);
    if (hpDelta > 0) bus.emit('fx', { type: 'heal', amount: hpDelta });
    const log = [...b.log, ...r.events.map((e) => ({ from: 'system' as const, text: e.text, kind: e.kind }))].slice(-40);
    let rewards: GameEvent[] = [];
    if (r.battle.over === 'win') {
      const res = E.onEnemyDefeated(game, r.battle.enemyId, Math.random, r.battle.npcId);
      game = res.state;
      rewards = res.events;
      bus.emit('fx', { type: 'enemy-defeated' });
      setTimeout(() => sfx(res.events.some((e) => e.kind === 'level') ? 'level' : 'win'), 400);
      if (E.ENEMIES[r.battle.enemyId].boss) {
        api.narrate('boss_defeated', `${game.player.name} destroys the Hollow King in the crypt. Elder Maren awaits news.`, get().settings.tone).then((text) => {
          const cur = get().battle;
          if (text && cur) set({ battle: { ...cur, intro: text } });
        });
      }
    } else if (r.battle.over === 'fled' || r.battle.over === 'spared') bus.emit('fx', { type: 'enemy-fled' });
    else if (r.battle.over === 'lose') setTimeout(() => sfx('lose'), 400);
    set({ game, battle: { ...b, battle: r.battle, log, busy: true, rewards } });
    setTimeout(() => { const cur = get().battle; if (cur) set({ battle: { ...cur, busy: false } }); }, 550);
  }
});

if (import.meta.env.DEV) (window as any).__store = useGame;
