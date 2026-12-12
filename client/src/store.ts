import { create } from 'zustand';
import * as E from '@rpg/shared';
import type { CheckedPlan, CheckResult, EncAction, EncResult, Encounter, EventKind, Foe, Fx, GameEvent, GameState, Lang, TalkContext, TalkOutcome } from '@rpg/shared';
import { enemyName, getLang, joinAnd, mapName, npcGreeting, npcName, setLang, t } from '@rpg/shared';
import * as api from './api.ts';
import { bus, type TalkBubble } from './game/bus.ts';
import { cancelVoice, clampVolumes, duckAmbience, setAudioSettings, setCombat, sfx, startUtterance, stopAmbience, voiceForEnemy, voiceForNpc, voiceSay, type Volumes } from './audio/index.ts';

export type Panel = null | 'inventory' | 'quests' | 'character' | 'menu' | 'shop' | 'help';
export type Mode = 'title' | 'explore' | 'dialogue' | 'encounter';
export interface Line { from: 'player' | 'npc' | 'system'; text: string; kind?: EventKind }
export interface Toast { id: number; kind: EventKind; text: string }
export interface Settings { tone: 'classic' | 'grim' | 'whimsical'; rating: 'family' | 'teen'; sound: boolean; volumes: Volumes; lang: Lang }
export interface DialogueUi { npcId: string; lines: Line[]; streaming: boolean; suggestions: string[]; opening?: boolean }
export interface EncUi { enc: Encounter; log: Line[]; busy: boolean; rewards: GameEvent[]; intro: string }
export type Tool = null | { kind: 'throw'; item: string } | { kind: 'target'; prop: string; verb: string };
export interface ImprovUi {
  phase: 'input' | 'thinking' | 'plan' | 'rolling' | 'rolled' | 'done';
  text: string; id: string | null; plan: CheckedPlan | null; error?: string;
  dice?: number[]; check?: CheckResult | null; rerolled?: boolean; narration?: string; suggestions: string[];
}
export interface EncEnd { outcome: string; units: { id: string; gone?: string; x: number; y: number; npcId?: string }[] }

const SAVE_PREFIX = 'thornvale-save-';
const defaultLang = (): Lang => (navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en');
function loadSettings(): Settings {
  let saved: Partial<Settings> = {};
  try { saved = JSON.parse(localStorage.getItem('thornvale-settings') ?? '{}'); } catch { /* corrupt or blocked storage: use defaults */ }
  return { tone: 'classic', rating: 'family', sound: true, lang: defaultLang(), ...saved, volumes: clampVolumes(saved.volumes) };
}

/** Sets the shared translator's language and the page direction (Arabic is right-to-left). */
export function applyLang(lang: Lang) {
  setLang(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'ثورنفيل — لعبة أدوار بالذكاء الاصطناعي' : 'Thornvale — an AI-powered RPG';
}

interface Store {
  game: GameState | null;
  mode: Mode;
  panel: Panel;
  dialogue: DialogueUi | null;
  enc: EncUi | null;
  tool: Tool;
  propMenu: string | null;
  improv: ImprovUi | null;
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
  /** Demo mode: wipes saves and the AI session, resets the language to `lang`, and returns to the title screen. */
  resetForNextVisitor(lang?: Lang): void;
  setSettings(s: Partial<Settings>): void;
  setPanel(p: Panel): void;
  toast(events: GameEvent[]): void;
  setPlayerPos(x: number, y: number): void;
  travel(x: number, y: number): boolean;
  pickup(id: string): boolean;
  openDialogue(npcId: string, opening?: boolean): void;
  closeDialogue(): void;
  say(text: string): Promise<void>;
  buy(item: string): void;
  sell(item: string): void;
  use(item: string): void;
  equip(item: string): void;
  rest(): void;
  setTool(t: Tool): void;
  openPropMenu(id: string | null): void;
  interact(prop: string, verb: string, target?: { x: number; y: number } | { dx: number; dy: number }): boolean;
  startEncounter(foes: Foe[], px: number, py: number, surprise?: boolean): void;
  encAct(a: EncAction): boolean;
  encTalk(targetId: string, text: string): Promise<void>;
  endEncounter(): void;
  openImprov(text?: string): void;
  closeImprov(): void;
  improvAsk(text: string): Promise<void>;
  improvConfirm(): Promise<void>;
  improvReroll(): Promise<void>;
  improvApply(): void;
  dismissVictory(): void;
}

let toastId = 0;
const sfxFor = (events: GameEvent[]) => {
  if (events.some((e) => e.kind === 'level')) sfx('level');
  else if (events.some((e) => e.kind === 'quest')) sfx('quest');
  else if (events.some((e) => e.kind === 'gain')) sfx('coin');
};
const toLine = (e: GameEvent): Line => ({ from: 'system', text: e.text, kind: e.kind });

/** Roughly how long the scene needs to animate a list of effects. */
export const fxDuration = (fx: Fx[]) => Math.min(4000, fx.reduce((t, f) => t + (f.kind === 'move' ? 110 * f.path.length : f.kind === 'world' ? 0 : 220), 0));

/** Chance that d20 + mod meets the DC, with nat 1 / nat 20 rules. */
export function odds(mod: number, dc: number, adv: boolean) {
  const p = Math.max(0.05, Math.min(0.95, (21 - (dc - mod)) / 20));
  return adv ? 1 - (1 - p) ** 2 : p;
}

function buildCtx(g: GameState, npcId: string, message: string, s: Settings): TalkContext {
  const ns = g.npcs[npcId];
  return {
    npcId, message, tone: s.tone, rating: s.rating, lang: s.lang,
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
  const autosave = () => get().game && get().mode !== 'encounter' && get().save('auto');
  const playFx = (fx: Fx[]) => {
    bus.emit('enc-fx', fx);
  };
  const defeated = (g: GameState) => {
    const r = E.onPlayerDefeated(g);
    get().toast(r.events);
    setTimeout(() => sfx('lose'), 300);
    return r.state;
  };

  /** Applies an encounter step: state, log, animations, and rewards if it just ended in a win. */
  function afterEnc(r: EncResult, extra: Line[] = []) {
    const cur = get().enc;
    if (!cur) return;
    let game = r.state;
    const log = [...cur.log, ...extra, ...r.events.map(toLine)].slice(-60);
    let rewards = cur.rewards;
    if (r.enc.over === 'win' && !cur.enc.over) {
      const f = E.finishEncounter(game, r.enc);
      game = f.state;
      rewards = f.events;
      setTimeout(() => sfx(f.events.some((e) => e.kind === 'level') ? 'level' : 'win'), 400);
      if (r.enc.units.some((u) => u.boss && u.gone === 'dead')) {
        api.narrate('boss_defeated', t('narr.boss', { hero: game.player.name }), get().settings.tone).then((text) => {
          const c = get().enc;
          if (text && c) set({ enc: { ...c, intro: text } });
        });
      }
    } else if (r.enc.over === 'lose' && !cur.enc.over) setTimeout(() => sfx('lose'), 400);
    const dur = fxDuration(r.fx);
    set({ game, enc: { ...cur, enc: r.enc, log, busy: dur > 0, rewards }, tool: null, propMenu: null });
    playFx(r.fx);
    if (dur) setTimeout(() => { const c = get().enc; if (c) set({ enc: { ...c, busy: false } }); }, dur);
  }

  const encReady = () => {
    const e = get().enc;
    return !!e && !e.busy && !e.enc.over && E.current(e.enc)?.id === E.PLAYER;
  };

  return {
    game: null, loadSeq: 0, mode: 'title', panel: null, dialogue: null, enc: null, tool: null, propMenu: null, improv: null, toasts: [], victory: false,
    settings: (() => { const s = loadSettings(); applyLang(s.lang); return s; })(),
    ai: { mode: 'offline', model: null },

    async init() {
      setAudioSettings(get().settings);
      try { const h = await api.health(); set({ ai: { mode: h.ai, model: h.model } }); } catch { set({ ai: { mode: 'offline', model: null } }); }
    },

    newGame(name) {
      const game = E.newGame(name.trim().slice(0, 20) || t('hero.default'));
      set({ game, mode: 'explore', panel: null, dialogue: null, enc: null, improv: null, propMenu: null, tool: null, victory: false });
      autosave();
    },

    load(slot) {
      const raw = localStorage.getItem(SAVE_PREFIX + slot);
      if (!raw) return false;
      try {
        const game = E.migrate(JSON.parse(raw));
        set({ game, loadSeq: get().loadSeq + 1, mode: 'explore', panel: null, dialogue: null, enc: null, improv: null, propMenu: null, tool: null, victory: false });
        duckAmbience(false);
        cancelVoice();
        get().toast([{ kind: 'info', text: t('game.loaded') }]);
        return true;
      } catch { return false; }
    },

    save(slot) {
      const g = get().game;
      if (!g) return;
      localStorage.setItem(SAVE_PREFIX + slot, JSON.stringify(g));
      const date = new Date().toLocaleString(getLang() === 'ar' ? 'ar-u-nu-latn' : undefined);
      localStorage.setItem(`${SAVE_PREFIX}${slot}-meta`, t('save.meta', { name: g.player.name, level: g.player.level, map: mapName(g.player.map), date }));
      if (slot !== 'auto') { get().toast([{ kind: 'info', text: t('game.saved', { slot }) }]); sfx('save'); }
    },

    saves() {
      return ['auto', '1', '2', '3'].map((slot) => ({ slot, label: localStorage.getItem(`${SAVE_PREFIX}${slot}-meta`) ?? '' })).filter((s) => s.label || s.slot !== 'auto');
    },

    quitToTitle() { autosave(); cancelVoice(); duckAmbience(false); setCombat(false); set({ mode: 'title', panel: null, dialogue: null, enc: null, improv: null }); },

    resetForNextVisitor(lang: Lang = defaultLang()) {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(SAVE_PREFIX)) localStorage.removeItem(k);
      } catch { /* storage blocked: nothing was saved */ }
      api.newSession();
      cancelVoice();
      duckAmbience(false);
      setCombat(false);
      stopAmbience();
      set({ game: null, mode: 'title', panel: null, dialogue: null, enc: null, tool: null, propMenu: null, improv: null, toasts: [], victory: false });
      // After clearing the game, so a language change has no open dialogue to re-greet.
      // Sound, tone and rating stay the operator's choice; the demo's language always starts at `lang`.
      get().setSettings({ lang });
      get().init();
    },

    setSettings(s) {
      const settings = { ...get().settings, ...s };
      try { localStorage.setItem('thornvale-settings', JSON.stringify(settings)); } catch { /* storage blocked: keep settings for this session */ }
      setAudioSettings({ sound: settings.sound, volumes: settings.volumes });
      const langChanged = settings.lang !== get().settings.lang;
      if (langChanged) applyLang(settings.lang);
      set({ settings });
      // A conversation the player has not joined yet is re-greeted in the new language.
      const d = get().dialogue;
      if (langChanged && d && !d.streaming && !d.lines.some((l) => l.from === 'player')) get().openDialogue(d.npcId, d.opening);
    },

    setPanel(panel) {
      const prev = get().panel;
      set({ panel });
      if (panel && panel !== prev) sfx('open');
      else if (!panel && prev) sfx('close');
    },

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
      if (r.ok) { sfx('door'); set({ propMenu: null, improv: null }); autosave(); }
      return r.ok;
    },

    pickup(id) { const ok = commit(E.pickup(get().game!, id)); if (ok) sfx('pickup'); return ok; },

    openDialogue(npcId, opening = false) {
      const g = get().game!;
      const npc = E.NPCS[npcId];
      const ns = g.npcs[npcId];
      const lines: Line[] = ns.history.slice(-6).map((h) => ({ ...h }));
      if (lines.length) lines.push({ from: 'system', text: t('dlg.remembers', { npc: npcName(npcId) }), kind: 'info' });
      // The world changes what people say first: a finished quest or a fallen King beats small talk.
      const ready = Object.values(g.quests).some((q) => q.status === 'active' && g.questDefs[q.id]?.giver === npcId && E.questReady(g, q.id));
      const won = !!g.flags['game:won'];
      const greeting = ready ? t('dlg.greetReady')
        : won ? t('dlg.greetWon')
        : ns.history.length ? t(ns.relationship >= 3 ? 'dlg.againFriend' : ns.relationship <= -3 ? 'dlg.againHostile' : 'dlg.again')
        : npcGreeting(npcId);
      lines.push({ from: 'npc', text: greeting });
      const suggestions = opening
        ? [t(E.NPCS[npcId]?.learnsName ? 'dlg.sug.name' : 'dlg.sug.song'), t('dlg.sug.gossip'), t('dlg.sug.king')]
        : [t(npc.givesQuests ? 'dlg.sug.help' : 'dlg.sug.want'), t(npc.shop ? 'dlg.sug.sell' : 'dlg.sug.rumors'), t('dlg.sug.about')];
      if (opening) lines.push({ from: 'system', text: t('dlg.openingHint'), kind: 'info' });
      set({ mode: 'dialogue', dialogue: { npcId, lines, streaming: false, suggestions, opening }, panel: null, improv: null, propMenu: null });
      duckAmbience(true);
      sfx('open');
      voiceSay(voiceForNpc(npcId), greeting);
    },

    closeDialogue() {
      const d = get().dialogue;
      const opening = d?.opening;
      set({ mode: 'explore', dialogue: null, panel: null });
      duckAmbience(false);
      cancelVoice();
      sfx('close');
      autosave();
      // The mood is decoration for the scene: it must never keep the dialogue open if the scene hiccups.
      if (d) {
        const rel = get().game?.npcs[d.npcId]?.relationship ?? 0;
        try { bus.emit('npc-mood', { id: d.npcId, mood: rel >= 3 ? 'warm' : rel <= -3 ? 'cold' : 'neutral' }); } catch { /* presentation only */ }
      }
      if (opening) get().toast([{ kind: 'info', text: t('ui.controlsHint') }]);
    },

    async say(text) {
      const d = get().dialogue;
      const g = get().game;
      if (!d || !g || d.streaming || !text.trim()) return;
      const npcId = d.npcId;
      const ctx = buildCtx(g, npcId, text.trim(), get().settings);
      const upd = (f: (d: DialogueUi) => DialogueUi) => { const cur = get().dialogue; if (cur && cur.npcId === npcId) set({ dialogue: f(cur) }); };
      upd((cur) => ({ ...cur, streaming: true, suggestions: [], lines: [...cur.lines, { from: 'player', text: text.trim() }, { from: 'npc', text: '' }] }));
      let reply = '';
      const utter = startUtterance(voiceForNpc(npcId));
      try {
        const res = await api.talkStream(ctx, (tok) => {
          reply += tok;
          utter.feed(reply);
          upd((cur) => { const lines = cur.lines.slice(); lines[lines.length - 1] = { from: 'npc', text: cleanReply(reply) }; return { ...cur, lines }; });
        });
        const r = E.applyNpcActions(get().game!, npcId, res.actions, res.roll);
        const ns = r.state.npcs[npcId];
        const sysLines: Line[] = r.events.map(toLine);
        ns.history = [...ns.history, { from: 'player' as const, text: text.trim() }, { from: 'npc' as const, text: cleanReply(reply) }, ...r.events.filter((e) => e.kind !== 'warn').map((e) => ({ from: 'system' as const, text: e.text }))].slice(-14);
        set({ game: r.state });
        sfxFor(r.events);
        const wasWon = g.flags['game:won'];
        upd((cur) => ({ ...cur, streaming: false, suggestions: res.suggestions, lines: [...cur.lines, ...sysLines] }));
        if (!wasWon && r.state.flags['game:won']) setTimeout(() => set({ victory: true }), 1200);
        if (r.openShop) set({ panel: 'shop' });
        if (r.hostile) {
          const n = E.NPCS[npcId];
          setTimeout(() => {
            const p = get().game!.player;
            set({ dialogue: null });
            get().startEncounter([{ spawnId: `npc_${npcId}`, enemyId: r.hostile!, x: n.x, y: n.y, npcId }], p.x, p.y);
          }, 1400);
        }
      } catch (e: any) {
        upd((cur) => ({ ...cur, streaming: false, lines: [...cur.lines.slice(0, -1), ...(reply ? [{ from: 'npc' as const, text: cleanReply(reply) }] : []), { from: 'system', text: e?.message ?? t('net.connection'), kind: 'warn' }] }));
      }
    },

    buy(item) { const d = get().dialogue; if (d && commit(E.buyItem(get().game!, d.npcId, item))) sfx('coin'); },
    sell(item) { const d = get().dialogue; if (d && commit(E.sellItem(get().game!, d.npcId, item))) sfx('coin'); },
    use(item) {
      if (get().mode === 'encounter') { get().encAct({ type: 'item', item }); set({ panel: null }); return; }
      if (commit(E.useItem(get().game!, item))) sfx('item');
    },
    equip(item) { if (get().mode !== 'encounter' && commit(E.equipItem(get().game!, item))) sfx('equip'); },
    rest() {
      const d = get().dialogue;
      if (!d) return;
      const r = E.rest(get().game!, d.npcId);
      if (commit(r)) { sfx('heal'); set({ dialogue: { ...d, lines: [...d.lines, ...r.events.map(toLine)] } }); }
    },

    setTool(tool) { set({ tool, propMenu: null }); },
    openPropMenu(propMenu) { set({ propMenu, tool: null }); },

    interact(prop, verb, target) {
      if (get().mode === 'encounter') return get().encAct({ type: 'interact', prop, verb, ...(target ?? {}) });
      const g = get().game!;
      let ok = false;
      const r = E.spendAction(g, E.exploreEncounter(g), (c) => { ok = E.doInteract(c, prop, verb, target); });
      if (!ok) { get().toast(r.events); return false; }
      let game = r.state;
      if (r.enc.over === 'lose') game = defeated(game);
      set({ game, propMenu: null, tool: null });
      get().toast(r.events);
      playFx(r.fx);
      sfxFor(r.events);
      autosave();
      return true;
    },

    startEncounter(foes, px, py, surprise = false) {
      const g = get().game!;
      const r = E.startEncounter(g, foes, px, py, Math.random, surprise);
      const dur = fxDuration(r.fx);
      set({ game: r.state, mode: 'encounter', panel: null, dialogue: null, propMenu: null, tool: null, improv: null, enc: { enc: r.enc, log: r.events.map(toLine), busy: dur > 0, rewards: [], intro: '' } });
      bus.emit('enc-start', r.enc);
      playFx(r.fx);
      if (dur) setTimeout(() => { const c = get().enc; if (c) set({ enc: { ...c, busy: false } }); }, dur);
      duckAmbience(false);
      setCombat(true);
      sfx('battle');
      const names = joinAnd([...new Set(foes.map((f) => enemyName(f.enemyId)))]);
      api.narrate('battle_start', t('narr.battle', { names, hero: g.player.name, map: mapName(g.player.map) }), get().settings.tone).then((text) => {
        const c = get().enc;
        if (text && c && c.enc === r.enc) set({ enc: { ...c, intro: text } });
        else if (text && c) set({ enc: { ...c, intro: c.intro || text } });
      });
    },

    encAct(a) {
      const cur = get().enc;
      if (!cur || !encReady()) return false;
      const r = E.encounterAction(get().game!, cur.enc, a);
      if (!r.ok) { get().toast(r.events); return false; }
      afterEnc(r);
      return true;
    },

    async encTalk(targetId, text) {
      const cur = get().enc;
      const g = get().game!;
      if (!cur || !encReady() || !text.trim()) return;
      if (cur.enc.acted) return get().toast([{ kind: 'warn', text: t('enc.actionUsed') }]);
      const foe = cur.enc.units.find((u) => u.id === targetId);
      if (!foe?.enemyId) return;
      set({ enc: { ...cur, busy: true, log: [...cur.log, { from: 'player', text: getLang() === 'ar' ? `«${text.trim()}»` : `"${text.trim()}"` }] } });
      try {
        const res = await api.battleTalk({ enemyId: foe.enemyId, message: text.trim(), tone: get().settings.tone, mod: E.checkModifier(g) });
        const c = get().enc!;
        set({ enc: { ...c, busy: false } });
        const r = E.spendAction(get().game!, c.enc, (ctx) => E.applyTalk(ctx, targetId, res.outcome as TalkOutcome, res.success), Math.random, true);
        const spoken = cleanReply(res.reply);
        bus.emit('enc-talk', { id: targetId, text: spoken } satisfies TalkBubble);
        voiceSay(voiceForEnemy(foe.enemyId), spoken);
        const extra: Line[] = [{ from: 'npc', text: `${foe.name}: ${spoken}` }];
        if (res.dc < 99) extra.push({ from: 'system', text: t('enc.speechCheck', { roll: res.roll, dc: res.dc, result: t(res.success ? 'check.success' : 'check.failure') }), kind: 'check' });
        afterEnc(r, extra);
      } catch (e: any) {
        const c = get().enc!;
        set({ enc: { ...c, busy: false, log: [...c.log, { from: 'system', text: e?.message ?? t('net.connection'), kind: 'warn' }] } });
      }
    },

    endEncounter() {
      const cur = get().enc;
      if (!cur?.enc.over) return;
      let g = get().game!;
      if (cur.enc.over === 'lose') g = defeated(g);
      const end: EncEnd = { outcome: cur.enc.over, units: cur.enc.units.map((u) => ({ id: u.id, gone: u.gone, x: u.x, y: u.y, npcId: u.npcId })) };
      set({ game: g, mode: 'explore', enc: null, tool: null, propMenu: null, improv: null });
      setCombat(false);
      bus.emit('enc-end', end);
      autosave();
    },

    openImprov(text = '') {
      const g = get().game;
      if (!g) return;
      const e = get().enc?.enc ?? null;
      set({ improv: { phase: 'input', text, id: null, plan: null, suggestions: E.suggestImprov(E.buildScene(g, e)) }, propMenu: null, tool: null });
    },
    closeImprov() { const im = get().improv; if (im && (im.phase === 'thinking' || im.phase === 'rolling')) return; set({ improv: null }); },

    async improvAsk(text) {
      const g = get().game;
      if (!g || !text.trim()) return;
      const e = get().enc?.enc ?? null;
      if (e && !encReady()) return get().toast([{ kind: 'warn', text: t('enc.waitTurn') }]);
      if (e?.acted) return get().toast([{ kind: 'warn', text: t('enc.actionUsed') }]);
      const upd = (p: Partial<ImprovUi>) => { const im = get().improv; if (im) set({ improv: { ...im, ...p } }); };
      upd({ phase: 'thinking', text: text.trim(), error: undefined });
      try {
        const res = await api.gmAct(E.buildScene(g, e), text.trim(), get().settings.tone);
        const plan = E.validatePlan(get().game!, get().enc?.enc ?? null, res.plan);
        upd({ phase: 'plan', id: res.id, plan });
        // If the GM understood the idea, roll and apply it without asking for a second confirmation.
        if (plan.feasible) await get().improvConfirm();
      } catch (err: any) {
        upd({ phase: 'input', error: err?.message ?? t('gm.unavailable') });
      }
    },

    async improvConfirm() {
      const im = get().improv;
      if (!im?.plan?.feasible || !im.id || im.phase !== 'plan') return;
      set({ improv: { ...im, phase: 'rolling' } });
      sfx('dice');
      try {
        const dice = im.plan.check ? (await api.gmRoll(im.id)).dice : [10, 10];
        const check = E.rollCheck(get().game!, im.plan, dice);
        set({ improv: { ...get().improv!, dice, check } });
        if (check && !check.success && (get().game!.inspiration ?? 0) > 0) { set({ improv: { ...get().improv!, phase: 'rolled' } }); return; }
        get().improvApply();
      } catch (err: any) {
        set({ improv: { ...get().improv!, phase: 'plan', error: err?.message ?? t('gm.rollFailed') } });
      }
    },

    async improvReroll() {
      const im = get().improv;
      const g = get().game;
      if (!im?.plan || !im.id || im.phase !== 'rolled' || !g?.inspiration) return;
      set({ game: { ...g, inspiration: 0 }, improv: { ...im, phase: 'rolling', rerolled: true } });
      sfx('dice');
      get().toast([{ kind: 'info', text: t('gm.reroll') }]);
      try {
        const dice = (await api.gmRoll(im.id)).dice;
        set({ improv: { ...get().improv!, dice, check: E.rollCheck(get().game!, im.plan, dice) } });
      } catch { /* keep the original dice */ }
      get().improvApply();
    },

    improvApply() {
      const im = get().improv;
      const g = get().game;
      if (!im?.plan || !g) return;
      const e = get().enc;
      const r = E.resolvePlan(g, e?.enc ?? null, im.plan, im.dice ?? [10, 10]);
      const narration = r.narration || (r.check && !r.check.success ? t('gm.noLuck') : '');
      set({ improv: { ...im, phase: 'done', check: r.check, narration } });
      if (r.check?.success !== false) sfx('quest');
      if (e && r.enc) {
        afterEnc({ ...r, enc: r.enc }, [{ from: 'player', text: t('gm.improviseLine', { text: im.text }) }, ...(narration ? [{ from: 'npc' as const, text: narration }] : [])]);
        return;
      }
      let game = r.state;
      if (!r.ok) game = defeated(game);
      set({ game });
      get().toast(r.events);
      playFx(r.fx);
      autosave();
    },

    dismissVictory() { set({ victory: false }); },
  };
});

if (import.meta.env.DEV) (window as any).__store = useGame;
