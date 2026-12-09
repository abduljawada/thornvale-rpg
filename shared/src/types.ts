export type ItemKind = 'weapon' | 'armor' | 'consumable' | 'material' | 'quest' | 'tool';

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type Abilities = Record<Ability, number>;
export type Element = 'fire' | 'water' | 'cold' | 'oil';
export type SurfaceKind = 'oil' | 'water' | 'ice' | 'fire' | 'smoke' | 'web' | 'rubble';
export type StatusKind = 'burning' | 'prone' | 'restrained' | 'stunned' | 'wet' | 'frightened';

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  price: number;
  desc: string;
  atk?: number;
  def?: number;
  heal?: number;
  mana?: number;
  color: string;
  /** Physical properties the GM and the simulation reason about. */
  tags?: string[];
  /** What happens when the item is thrown at a tile. */
  thrown?: { element?: Element; radius?: number; damage?: number };
}

export type NpcRole = 'elder' | 'shop' | 'smith' | 'inn' | 'guard' | 'herbalist' | 'bandit' | 'bard';

export interface NpcDef {
  id: string;
  name: string;
  title: string;
  role: NpcRole;
  map: string;
  x: number;
  y: number;
  look: { skin: string; hair: string; shirt: string; pants: string };
  persona: string;
  goals: string;
  secret: string;
  greeting: string;
  canGive: string[];
  givesQuests: boolean;
  /** This NPC can learn the hero's name from conversation and rename them. */
  learnsName?: boolean;
  shop?: { stock: string[]; maxDiscount: number };
  restCost?: number;
  fightAs?: string;
}

export interface EnemyDef {
  id: string;
  name: string;
  hp: number;
  atk: number;
  def: number;
  xp: number;
  gold: number;
  loot: { item: string; chance: number }[];
  color: string;
  boss?: boolean;
  persona: string;
  tags?: string[];
  speed?: number;
  /** Smart enemies use props (kick braziers, ignite oil). */
  smart?: boolean;
}

export interface DoorDef {
  x: number;
  y: number;
  to: string;
  tx: number;
  ty: number;
  requiresFlag?: string;
  lockedMsg?: string;
}

export interface SpawnDef {
  id: string;
  enemy: string;
  x: number;
  y: number;
}

export interface MapDef {
  id: string;
  name: string;
  width: number;
  height: number;
  tiles: string[];
  doors: DoorDef[];
  spawns: SpawnDef[];
  pickups: { id: string; item: string; x: number; y: number }[];
  start: { x: number; y: number };
  props: PropPlacement[];
  surfaces: { x: number; y: number; kind: SurfaceKind }[];
  /** Tiles monsters may never enter (an invisible barrier), e.g. the village. The player is unaffected. */
  safeZones?: { x0: number; y0: number; x1: number; y1: number }[];
}

export interface PropPlacement {
  id: string;
  kind: string;
  x: number;
  y: number;
  state?: string;
}

export interface PropInstance {
  kind: string;
  x: number;
  y: number;
  state: string;
}

export interface Surface {
  kind: SurfaceKind;
  turns: number;
}

/** Mutable per-map world state: props move/break, surfaces spread and fade. */
export interface MapWorld {
  props: Record<string, PropInstance>;
  surfaces: Record<string, Surface>;
}

export type QuestObjective =
  | { type: 'collect'; item: string; count: number }
  | { type: 'kill'; enemy: string; count: number };

export interface QuestDef {
  id: string;
  title: string;
  desc: string;
  giver: string;
  objective: QuestObjective;
  reward: { gold: number; xp: number; item?: string };
  generated?: boolean;
  setsFlag?: string;
}

export interface QuestState {
  id: string;
  status: 'active' | 'done';
  progress: number;
}

export interface ChatLine {
  from: 'player' | 'npc' | 'system';
  text: string;
}

export interface NpcState {
  relationship: number;
  memory: string[];
  history: ChatLine[];
  gifts: number;
  prices: Record<string, number>;
  defeated?: boolean;
}

export interface Player {
  name: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  abilities: Abilities;
  level: number;
  xp: number;
  gold: number;
  inventory: Record<string, number>;
  equipped: { weapon?: string; armor?: string };
  map: string;
  x: number;
  y: number;
}

export interface GameState {
  version: 2;
  player: Player;
  quests: Record<string, QuestState>;
  questDefs: Record<string, QuestDef>;
  npcs: Record<string, NpcState>;
  flags: Record<string, boolean>;
  bossesDefeated: string[];
  pickedUp: string[];
  log: string[];
  createdAt: number;
  world: Record<string, MapWorld>;
  /** D&D-style inspiration: spend to reroll an improvised check. Capped at 1. */
  inspiration: number;
}

export type EventKind = 'info' | 'gain' | 'loss' | 'check' | 'quest' | 'warn' | 'level';

export interface GameEvent {
  kind: EventKind;
  text: string;
}

export interface Result {
  state: GameState;
  events: GameEvent[];
  ok: boolean;
}
