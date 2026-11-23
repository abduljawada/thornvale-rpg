import type { EnemyDef, ItemDef, NpcDef, QuestDef } from './types.ts';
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
  { id: 'slime_gel', name: 'Slime Gel', kind: 'material', price: 4, desc: 'Sticky. Herbalists like it.', color: '#6fdc8c' },
  { id: 'wolf_pelt', name: 'Wolf Pelt', kind: 'material', price: 10, desc: 'Warm grey fur.', color: '#8b8f99' },
  { id: 'goblin_totem', name: 'Goblin Totem', kind: 'material', price: 16, desc: 'A crude carved idol.', color: '#c2a14a' },
  { id: 'glowshroom', name: 'Glowshroom', kind: 'material', price: 8, desc: 'Glows faintly blue.', color: '#5fd3f3' },
  { id: 'elder_amulet', name: "Elder's Amulet", kind: 'armor', price: 0, def: 3, desc: '+3 DEF. Wards off the Hollow.', color: '#f2d46b' },
  { id: 'hollow_crown', name: 'Hollow Crown', kind: 'quest', price: 0, desc: 'The cursed crown of the Hollow King.', color: '#7b5cff' },
];
export const ITEMS: Record<string, ItemDef> = Object.fromEntries(items.map((i) => [i.id, i]));

const enemies: EnemyDef[] = [
  { id: 'slime', name: 'Green Slime', hp: 12, atk: 4, def: 0, xp: 10, gold: 3, loot: [{ item: 'slime_gel', chance: 0.7 }], color: '#5ccf6e', persona: 'A wobbling blob. It mostly gurgles.' },
  { id: 'wolf', name: 'Grey Wolf', hp: 18, atk: 6, def: 1, xp: 16, gold: 4, loot: [{ item: 'wolf_pelt', chance: 0.6 }], color: '#8b8f99', persona: 'A hungry wolf. Growls, snarls, can be scared off.' },
  { id: 'goblin', name: 'Goblin Raider', hp: 24, atk: 7, def: 2, xp: 24, gold: 10, loot: [{ item: 'goblin_totem', chance: 0.5 }, { item: 'potion', chance: 0.15 }], color: '#7fb04a', persona: 'A greedy, cowardly goblin who speaks broken Common and loves shiny things.' },
  { id: 'skeleton', name: 'Crypt Skeleton', hp: 30, atk: 9, def: 3, xp: 35, gold: 12, loot: [{ item: 'potion', chance: 0.25 }], color: '#e8e2cf', persona: 'A rattling undead soldier bound to the Hollow King. Speaks in hollow whispers.' },
  { id: 'bandit', name: 'Sly Finn', hp: 36, atk: 8, def: 3, xp: 45, gold: 35, loot: [{ item: 'iron_sword', chance: 0.5 }], color: '#9b4dca', persona: 'A charming bandit who prefers talking to fighting.' },
  { id: 'hollow_king', name: 'The Hollow King', hp: 95, atk: 12, def: 4, xp: 220, gold: 150, loot: [{ item: 'hollow_crown', chance: 1 }], color: '#7b5cff', boss: true, persona: 'An ancient, arrogant lich-king who wants to drain the life from Thornvale. Speaks grandly.' },
];
export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(enemies.map((e) => [e.id, e]));

const npcs: NpcDef[] = [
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
    canGive: ['bread'], givesQuests: true, shop: { stock: ['bread', 'potion', 'ether'], maxDiscount: 0.3 },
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
