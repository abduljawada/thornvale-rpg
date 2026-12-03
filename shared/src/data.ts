import type { Abilities, Ability, EnemyDef, ItemDef, NpcDef, QuestDef } from './types.ts';
export { MAPS } from './maps.generated.ts';

const items: ItemDef[] = [
  { id: 'bread', name: 'Bread', kind: 'consumable', price: 3, heal: 8, desc: 'Restores 8 HP.', color: '#d9a35b' },
  { id: 'potion', name: 'Healing Potion', kind: 'consumable', price: 12, heal: 25, desc: 'Restores 25 HP.', color: '#e0445a' },
  { id: 'ether', name: 'Ether', kind: 'consumable', price: 15, mana: 10, desc: 'Restores 10 MP.', color: '#4a8de0' },
  { id: 'wooden_sword', name: 'Wooden Sword', kind: 'weapon', price: 6, atk: 2, desc: '+2 ATK. Better than fists.', color: '#a87b4f' },
  { id: 'iron_sword', name: 'Iron Sword', kind: 'weapon', price: 60, atk: 5, desc: '+5 ATK.', color: '#b8c0c8' },
  { id: 'steel_sword', name: 'Steel Sword', kind: 'weapon', price: 140, atk: 9, desc: '+9 ATK.', color: '#e4ecf4' },
  { id: 'leather_armor', name: 'Leather Armor', kind: 'armor', price: 40, def: 2, desc: '+2 DEF.', color: '#8a5a32' },
  { id: 'chain_mail', name: 'Chain Mail', kind: 'armor', price: 120, def: 5, desc: '+5 DEF.', color: '#9aa4ae' },
  { id: 'torch', name: 'Torch', kind: 'tool', price: 2, desc: 'A burning brand. Throw it to set things alight.', color: '#ff9a2e', tags: ['fire_source', 'light', 'wooden'], thrown: { element: 'fire' } },
  { id: 'lamp_oil', name: 'Lamp Oil', kind: 'tool', price: 5, desc: 'A flask of oil. Throw it to make a slick, flammable puddle.', color: '#c9a227', tags: ['flammable', 'liquid', 'slippery'], thrown: { element: 'oil', radius: 1 } },
  { id: 'water_flask', name: 'Water Flask', kind: 'tool', price: 1, desc: 'Douses fire. Makes things wet.', color: '#5aa0e6', tags: ['liquid'], thrown: { element: 'water', radius: 1 } },
  { id: 'slime_gel', name: 'Slime Gel', kind: 'material', price: 4, desc: 'Sticky. Herbalists like it.', color: '#6fdc8c', tags: ['sticky', 'gooey'] },
  { id: 'wolf_pelt', name: 'Wolf Pelt', kind: 'material', price: 10, desc: 'Warm grey fur.', color: '#8b8f99', tags: ['soft', 'flammable'] },
  { id: 'goblin_totem', name: 'Goblin Totem', kind: 'material', price: 16, desc: 'A crude carved idol.', color: '#c2a14a', tags: ['shiny', 'goblin_relic'] },
  { id: 'glowshroom', name: 'Glowshroom', kind: 'material', price: 8, desc: 'Glows faintly blue.', color: '#5fd3f3', tags: ['glowing', 'plant'] },
  { id: 'elder_amulet', name: "Elder's Amulet", kind: 'armor', price: 0, def: 3, desc: '+3 DEF. Wards off the Hollow.', color: '#f2d46b' },
  { id: 'hollow_crown', name: 'Hollow Crown', kind: 'quest', price: 0, desc: 'The cursed crown of the Hollow King.', color: '#7b5cff' },
];
export const ITEMS: Record<string, ItemDef> = Object.fromEntries(items.map((i) => [i.id, i]));

const enemies: EnemyDef[] = [
  { id: 'slime', name: 'Green Slime', hp: 12, atk: 4, def: 0, xp: 10, gold: 3, loot: [{ item: 'slime_gel', chance: 0.7 }], color: '#5ccf6e', persona: 'A wobbling blob. It mostly gurgles.', tags: ['ooze', 'mindless'], speed: 3 },
  { id: 'wolf', name: 'Grey Wolf', hp: 18, atk: 6, def: 1, xp: 16, gold: 4, loot: [{ item: 'wolf_pelt', chance: 0.6 }], color: '#8b8f99', persona: 'A hungry wolf. Growls, snarls, can be scared off.', tags: ['beast', 'afraid_of_fire'], speed: 6 },
  { id: 'goblin', name: 'Goblin Raider', hp: 24, atk: 7, def: 2, xp: 24, gold: 10, loot: [{ item: 'goblin_totem', chance: 0.5 }, { item: 'potion', chance: 0.15 }], color: '#7fb04a', persona: 'A greedy, cowardly goblin who speaks broken Common and loves shiny things.', tags: ['humanoid', 'greedy', 'cowardly'], speed: 5, smart: true },
  { id: 'skeleton', name: 'Crypt Skeleton', hp: 30, atk: 9, def: 3, xp: 35, gold: 12, loot: [{ item: 'potion', chance: 0.25 }], color: '#e8e2cf', persona: 'A rattling undead soldier bound to the Hollow King. Speaks in hollow whispers.', tags: ['undead', 'brittle', 'fearless'], speed: 4 },
  { id: 'bandit', name: 'Sly Finn', hp: 36, atk: 8, def: 3, xp: 45, gold: 35, loot: [{ item: 'iron_sword', chance: 0.5 }], color: '#9b4dca', persona: 'A charming bandit who prefers talking to fighting.', tags: ['humanoid'], speed: 5, smart: true },
  { id: 'hollow_king', name: 'The Hollow King', hp: 95, atk: 12, def: 4, xp: 220, gold: 150, loot: [{ item: 'hollow_crown', chance: 1 }], color: '#7b5cff', boss: true, persona: 'An ancient, arrogant lich-king who wants to drain the life from Thornvale. Speaks grandly.', tags: ['undead', 'fearless', 'hates_light'], speed: 3, smart: true },
];
export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(enemies.map((e) => [e.id, e]));

const npcs: NpcDef[] = [
  {
    // The greeter: stands next to the spawn point and opens the game, so visitors meet the AI in the first seconds.
    id: 'layla', name: 'Layla', title: 'Wandering Bard', role: 'bard', map: 'village', x: 17, y: 12,
    look: { skin: '#c99a6e', hair: '#2a1a3a', shirt: '#d9480f', pants: '#3b2a4a' },
    persona: 'Flamboyant, quick-witted travelling bard who greets every newcomer to Thornvale and treats the player as the hero of the ballad she is composing. '
      + 'Reacts with delight to ANYTHING the player says, however odd or off-topic: riff on their exact words, tease playfully, ask one curious follow-up question, '
      + 'and now and then improvise a two-line rhyme about them. Knows all the village gossip (Elder Maren, Bram the merchant, Tilda the smith, Odo the innkeeper, Captain Hale) '
      + 'and the legend of the Hollow King, and points the player to Elder Maren when they want adventure.',
    goals: 'Find a hero worth a ballad, and be there to witness the fall of the Hollow King.',
    secret: 'She once sang at the Hollow King\'s court, and still remembers the melody that sealed him away.',
    greeting: 'A new face! Splendid, my ballad needed a hero. Tell me anything, friend: your name, a secret, a dream, your favourite snack. I shall turn it into legend!',
    canGive: ['bread'], givesQuests: false,
  },
  {
    id: 'maren', name: 'Elder Maren', title: 'Village Elder', role: 'elder', map: 'village', x: 6, y: 7,
    look: { skin: '#e8c4a0', hair: '#e6e6e6', shirt: '#4b5f9e', pants: '#2f3550' },
    persona: 'Wise, warm, a little weary. Speaks in measured sentences and old proverbs. Protective of the village.',
    goals: 'Find someone brave enough to stop the Hollow King in the crypt beyond Whisperwood.',
    secret: 'She sealed the Hollow King away 40 years ago and the seal is now failing because she is growing old.',
    greeting: 'Ah, a new face in Thornvale. The wind has been cold lately, traveler.',
    canGive: ['potion', 'elder_amulet'], givesQuests: true,
  },
  {
    id: 'bram', name: 'Bram', title: 'General Store', role: 'shop', map: 'village', x: 24, y: 7,
    look: { skin: '#d9a77c', hair: '#6b3f1f', shirt: '#3f8a4f', pants: '#4a3a2a' },
    persona: 'Jovial, chatty merchant who loves a good haggle and gossip. Calls everyone "friend".',
    goals: 'Make a profit and get wolf pelts for the coming winter.',
    secret: 'He secretly buys goods from Sly Finn the bandit.',
    greeting: 'Welcome, welcome, friend! Finest goods this side of the mountains!',
    canGive: ['bread'], givesQuests: true, shop: { stock: ['bread', 'potion', 'ether', 'torch', 'lamp_oil', 'water_flask'], maxDiscount: 0.3 },
  },
  {
    id: 'tilda', name: 'Tilda', title: 'Blacksmith', role: 'smith', map: 'village', x: 6, y: 13,
    look: { skin: '#c48a64', hair: '#b5462f', shirt: '#5a5a5a', pants: '#3a2a20' },
    persona: 'Blunt, gruff, few words, proud of her craft. Respects strength and honesty; hates flattery.',
    goals: 'Forge a legendary blade; needs goblin totems for the alloy she is experimenting with.',
    secret: 'She is afraid of the dark and has never left the village.',
    greeting: 'Hmph. Need something forged, or just here to stare at the anvil?',
    canGive: [], givesQuests: true, shop: { stock: ['iron_sword', 'steel_sword', 'leather_armor', 'chain_mail'], maxDiscount: 0.15 },
  },
  {
    id: 'odo', name: 'Odo', title: 'Innkeeper', role: 'inn', map: 'village', x: 24, y: 13,
    look: { skin: '#f0cfa8', hair: '#3a2a1a', shirt: '#a0522d', pants: '#3c3c3c' },
    persona: 'Kind, nervous, gossipy innkeeper who knows every rumor in the valley.',
    goals: 'Keep travelers safe; worried about slimes clogging the well.',
    secret: 'He waters down the ale.',
    greeting: 'Oh! A guest! Rooms are warm, stew is hot. Mostly hot.',
    canGive: ['bread'], givesQuests: true, restCost: 8,
  },
  {
    id: 'hale', name: 'Captain Hale', title: 'Village Guard', role: 'guard', map: 'village', x: 17, y: 2,
    look: { skin: '#b07a52', hair: '#222222', shirt: '#8a1f2b', pants: '#2b2b2b' },
    persona: 'Disciplined, dutiful, dry humor. Speaks like a soldier. Suspicious of strangers until they prove themselves.',
    goals: 'Keep the north road safe from wolves and goblins.',
    secret: 'He once deserted a battle and has lived with the shame.',
    greeting: 'Halt. State your business in Thornvale, stranger.',
    canGive: ['potion'], givesQuests: true,
  },
  {
    id: 'wren', name: 'Wren', title: 'Herbalist', role: 'herbalist', map: 'forest', x: 8, y: 16,
    look: { skin: '#e0b48c', hair: '#3f7d3a', shirt: '#6b8e23', pants: '#4b3b2b' },
    persona: 'Dreamy, eccentric forest herbalist who talks to plants and speaks in riddles.',
    goals: 'Gather glowshrooms and slime gel for her potions.',
    secret: 'She can hear the Hollow King whispering in her dreams.',
    greeting: 'Shh... the mushrooms are sleeping. Oh, you can see me? How lovely.',
    canGive: ['potion', 'ether'], givesQuests: true,
  },
  {
    id: 'finn', name: 'Sly Finn', title: 'Bandit', role: 'bandit', map: 'forest', x: 22, y: 6,
    look: { skin: '#d2a07a', hair: '#1f1f1f', shirt: '#5a2d82', pants: '#2a2a2a' },
    persona: 'Charming, witty, self-serving bandit. Demands a "road toll" but can be talked down, bribed or charmed. Turns violent if insulted or threatened badly.',
    goals: 'Get rich without getting stabbed.',
    secret: 'He knows a hidden weakness of the Hollow King: it fears its own crown being taken.',
    greeting: 'Well, well. Lovely day for a walk. Shame about the road toll... 20 gold, friend.',
    canGive: ['potion'], givesQuests: false, fightAs: 'bandit',
  },
];
export const NPCS: Record<string, NpcDef> = Object.fromEntries(npcs.map((n) => [n.id, n]));

export const MAIN_QUEST: QuestDef = {
  id: 'main_hollow_king',
  title: 'The Hollow King',
  desc: 'Elder Maren asks you to enter the Hollow Crypt beyond Whisperwood and destroy the Hollow King.',
  giver: 'maren',
  objective: { type: 'kill', enemy: 'hollow_king', count: 1 },
  reward: { gold: 200, xp: 150, item: 'elder_amulet' },
  setsFlag: 'quest:main',
};

export const COLLECTIBLES = ['slime_gel', 'wolf_pelt', 'goblin_totem', 'glowshroom'];
export const HUNTABLE = ['slime', 'wolf', 'goblin', 'skeleton'];
export const MAX_GENERATED_ACTIVE = 3;
export const STARTING_ITEMS: Record<string, number> = { wooden_sword: 1, potion: 2, bread: 2 };

export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_NAMES: Record<Ability, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export const DEFAULT_ABILITIES: Abilities = { str: 14, dex: 14, con: 13, int: 10, wis: 12, cha: 12 };

export interface PropStateDef { verbs: string[]; tags: string[]; blocks?: boolean }
export interface PropKindDef { name: string; desc: string; initial: string; reach?: number; states: Record<string, PropStateDef> }

/** Every interactive object. Verbs per state are the only interactions the engine allows. */
export const PROP_KINDS: Record<string, PropKindDef> = {
  wall_torch: { name: 'Wall torch', desc: 'A torch in an iron bracket.', initial: 'lit', states: {
    lit: { verbs: ['take', 'knock_down', 'extinguish'], tags: ['fire_source', 'light', 'mounted'] },
    out: { verbs: [], tags: ['mounted'] } } },
  brazier: { name: 'Brazier', desc: 'An iron bowl of hot coals.', initial: 'lit', states: {
    lit: { verbs: ['kick_over', 'take', 'extinguish'], tags: ['fire_source', 'light', 'heavy', 'metal'], blocks: true },
    out: { verbs: ['kick_over'], tags: ['heavy', 'metal'], blocks: true },
    spilled: { verbs: [], tags: ['metal'] } } },
  campfire: { name: 'Campfire', desc: 'A crackling camp fire.', initial: 'lit', states: {
    lit: { verbs: ['take', 'extinguish'], tags: ['fire_source', 'light'], blocks: true },
    out: { verbs: [], tags: ['ash'] } } },
  oil_barrel: { name: 'Oil barrel', desc: 'A barrel sloshing with lamp oil.', initial: 'full', states: {
    full: { verbs: ['smash', 'kick_over'], tags: ['flammable', 'liquid', 'wooden', 'heavy', 'explosive'], blocks: true },
    broken: { verbs: [], tags: ['wooden'] } } },
  water_barrel: { name: 'Water barrel', desc: 'A rain barrel full of water.', initial: 'full', states: {
    full: { verbs: ['smash', 'kick_over'], tags: ['liquid', 'wooden', 'heavy'], blocks: true },
    broken: { verbs: [], tags: ['wooden'] } } },
  powder_keg: { name: 'Powder keg', desc: 'Goblin blasting powder. Keep away from flames.', initial: 'full', states: {
    full: { verbs: ['push'], tags: ['explosive', 'flammable', 'wooden'], blocks: true },
    gone: { verbs: [], tags: ['scorched'] } } },
  chandelier: { name: 'Chandelier', desc: 'A heavy iron ring of candles, hanging from a rope anchored to the wall.', initial: 'hanging', reach: 3, states: {
    hanging: { verbs: ['cut_rope'], tags: ['hanging', 'heavy', 'metal', 'fire_source', 'rope'] },
    fallen: { verbs: [], tags: ['metal', 'wreckage'] } } },
  cracked_pillar: { name: 'Cracked pillar', desc: 'A crumbling stone pillar. One good shove might topple it.', initial: 'standing', states: {
    standing: { verbs: ['push'], tags: ['stone', 'heavy', 'cracked', 'cover'], blocks: true },
    collapsed: { verbs: [], tags: ['stone'] } } },
  crate: { name: 'Crate', desc: 'A wooden supply crate.', initial: 'whole', states: {
    whole: { verbs: ['smash', 'push'], tags: ['wooden', 'flammable', 'cover'], blocks: true },
    broken: { verbs: [], tags: ['wooden', 'splinters'] } } },
  bramble: { name: 'Bramble thicket', desc: 'Dry, thorny brambles.', initial: 'thick', states: {
    thick: { verbs: ['cut'], tags: ['plant', 'flammable', 'thorny', 'dry'], blocks: true },
    cleared: { verbs: [], tags: [] } } },
};

/** Verbs that need a target tile (next to the prop) or a push direction. */
export const VERB_TARGET: Record<string, 'tile' | 'dir' | undefined> = { knock_down: 'tile', kick_over: 'tile', push: 'dir' };
export const VERB_NAMES: Record<string, string> = { take: 'Take', knock_down: 'Knock down', extinguish: 'Put out', kick_over: 'Kick over', smash: 'Smash', push: 'Push', cut_rope: 'Cut the rope', cut: 'Cut through' };

export const SKILLS_DEF = {
  power: { name: 'Power Strike', mp: 3, desc: 'Melee attack with an extra damage die' },
  heal: { name: 'Mend', mp: 4, desc: 'Heal 15 + 3/level HP' },
} as const;
export const SKILLS = SKILLS_DEF;
