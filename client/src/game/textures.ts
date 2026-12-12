import type Phaser from 'phaser';
import { ENEMIES, ITEMS, NPCS, type ItemDef } from '@rpg/shared';
import playerSheetUrl from '../assets/player-sheet.png';

export const TILE = 32;
type Pal = Record<string, string>;
type Look = { skin: string; hair: string; shirt: string; pants: string; eyes?: string; crown?: boolean };

export const PLAYER_LOOK: Look = { skin: '#f0c8a0', hair: '#5a3a1a', shirt: '#3a6ea5', pants: '#2c3e50' };
/**
 * The hero sheet is a plain, hand-editable PNG: 3 rows (down, up, side) x 7 frames (walk 0-3, idle 4,
 * breathe 5, blink 6), 32x32 each. Edit client/src/assets/player-sheet.png (or the 8x zoom copy) and the
 * game picks it up. Regenerate it from the drawing code with `npx tsx tools/export-player-sprite.ts`.
 */
export const PLAYER_SHEET_KEY = 'player-sheet';
export const PLAYER_SHEET_URL = playerSheetUrl;
const ENEMY_LOOKS: Record<string, Look> = {
  goblin: { skin: '#7fb04a', hair: '#4b3a1e', shirt: '#7a5a30', pants: '#4b3a1e', eyes: '#e33' },
  skeleton: { skin: '#e8e2cf', hair: '#e8e2cf', shirt: '#cfc8b0', pants: '#bdb69c', eyes: '#111' },
  hollow_king: { skin: '#c9c2d9', hair: '#3b2a7f', shirt: '#5b3fbf', pants: '#3b2a7f', eyes: '#ff4df0', crown: true },
  bandit: NPCS.finn.look,
};

function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function pattern(ctx: CanvasRenderingContext2D, rows: string[], pal: Pal, cell = 2, ox = 0, oy = 0): void {
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    const col = pal[ch];
    if (!col) return;
    ctx.fillStyle = col;
    ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
  }));
}

const pad = (rows: string[]) => rows.map((r) => `....${r}....`);
const HUMAN_TOP = ['........', '.hhhhhh.', 'hhhhhhhh', 'hssssssh', 'sesssses', 'ssssssss', '.ssmmss.', '..ssss..', '.cccccc.', 'cccccccc', 'sccccccs', 'sccbbccs', '.pppppp.'];
const HUMAN = [pad([...HUMAN_TOP, '.pp..pp.', '.pp..pp.', '.oo..oo.']), pad([...HUMAN_TOP, '.pp..pp.', 'pp....pp', 'oo....oo'])];
const CROWN = pad(['k.kk.k.k', 'kkkkkkkk']);

// ---------- player animation ----------
// The hero is animated in four directions. Frames 0-3 are the walk cycle,
// 4 is idle, 5 is a breathing frame and 6 is a blink.
export type Facing = 'down' | 'up' | 'side';
export const PLAYER_FRAMES = 7;
const PLAYER_TOP: Record<Facing, string[]> = {
  down: HUMAN_TOP,
  up: [
    '........', '.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh', '.hhhhhh.', '..ssss..',
    '.cccccc.', 'cccccccc', 'cccccccc', 'cccccccc', '.pppppp.',
  ],
  side: [
    '........', '..hhhh..', '.hhhhhh.', '.hhhssss', '.hhsesss', '.hhsssss', '..ssmss.', '..ssss..',
    '..ccccc.', '.ccccccc', '.ccccccs', '..ccccc.', '..ppppp.',
  ],
};
const PLAYER_LEGS: Record<Facing, string[][]> = {
  down: [
    ['.pp..pp.', 'pp....pp', 'oo....oo'],
    ['..pppp..', '..pppp..', '..oooo..'],
    ['.pp..pp.', '.pp..pp.', '.oo..oo.'],
    ['..pppp..', '..pppp..', '..oooo..'],
  ],
  up: [
    ['.pp..pp.', 'pp....pp', 'oo....oo'],
    ['..pppp..', '..pppp..', '..oooo..'],
    ['.pp..pp.', '.pp..pp.', '.oo..oo.'],
    ['..pppp..', '..pppp..', '..oooo..'],
  ],
  side: [
    ['..pppp..', '.ppppp..', '.ooo.o..'],
    ['..pppp..', '..pppp..', '..oooo..'],
    ['..pppp..', '..ppppp.', '..o.ooo.'],
    ['..pppp..', '..pppp..', '..oooo..'],
  ],
};
const PLAYER_IDLE_LEGS: Record<Facing, string[]> = {
  down: ['.pp..pp.', '.pp..pp.', '.oo..oo.'],
  up: ['.pp..pp.', '.pp..pp.', '.oo..oo.'],
  side: ['..pppp..', '..pppp..', '..oooo..'],
};

/** One frame of the hero: a swaying, bobbing walk cycle plus breathing and blinking idle frames. */
export function playerCanvas(look: Look, dir: Facing, frame: number): HTMLCanvasElement {
  const [c, ctx] = mk(32, 32);
  const pal: Pal = { h: look.hair, s: look.skin, e: look.eyes ?? '#1b1b1b', m: shade(look.skin, 0.75), c: look.shirt, b: '#3a2a1a', p: look.pants, o: '#2a1a10', k: '#f2d46b' };
  const walking = frame <= 3;
  // Contact frames lean into the step; passing frames lift the body a pixel.
  const ox = walking && frame === 0 ? -1 : walking && frame === 2 ? 1 : 0;
  const oy = walking && frame % 2 === 1 ? -1 : frame === 5 ? 1 : 0;
  const legOy = walking ? oy : 0;
  pattern(ctx, pad(PLAYER_TOP[dir]), pal, 2, ox, oy);
  pattern(ctx, pad(walking ? PLAYER_LEGS[dir][frame] : PLAYER_IDLE_LEGS[dir]), pal, 2, ox, 26 + legOy);
  if (frame === 6) {
    // Blink: a one-pixel line over the eye cells.
    ctx.fillStyle = pal.e;
    if (dir === 'down') { ctx.fillRect(10, 9, 2, 1); ctx.fillRect(20, 9, 2, 1); }
    else if (dir === 'side') ctx.fillRect(16, 9, 2, 1);
  }
  return c;
}

const SLIME = ['', '', '', '', '', '', '......gggg', '....gggggggg', '...gllgggggggg', '..glggggggggggg', '..gggeggggegggg', '..ggggggggggggg', '..gggggmmggggg', '...gggggggggg', '....dddddddd', ''];
const WOLF = [
  ['', '', '', '', '...........gg', '..........gggg', '.........ggeggn', '.........gggggg', '.g......ggggg', '..ggggggggggg', '..gggggggggggg', '..gglgggggggg', '..gg.gg...gg.gg', '..gg.gg...gg.gg', '..dd.dd...dd.dd', ''],
  ['', '', '', '', '...........gg', '..........gggg', '.........ggeggn', '.........gggggg', 'g.......ggggg', '.gggggggggggg', '..gggggggggggg', '..gglgggggggg', '.gg..gg..gg..gg', '.gg...gg.gg...gg', '.dd...dd.dd...dd', ''],
];

function humanCanvas(look: Look, frame: number): HTMLCanvasElement {
  const [c, ctx] = mk(32, 32);
  const pal: Pal = { h: look.hair, s: look.skin, e: look.eyes ?? '#1b1b1b', m: shade(look.skin, 0.75), c: look.shirt, b: '#3a2a1a', p: look.pants, o: '#2a1a10', k: '#f2d46b' };
  pattern(ctx, HUMAN[frame], pal);
  if (look.crown) pattern(ctx, CROWN, pal);
  return c;
}

function enemyCanvas(id: string, frame: number): HTMLCanvasElement {
  const look = ENEMY_LOOKS[id];
  if (look) return humanCanvas(look, frame);
  const [c, ctx] = mk(32, 32);
  const col = ENEMIES[id]?.color ?? '#f0f';
  const pal: Pal = { g: col, l: shade(col, 1.4), d: shade(col, 0.6), e: id === 'wolf' ? '#ffd23f' : '#111', m: shade(col, 0.5), n: '#111' };
  if (id === 'slime') pattern(ctx, SLIME, pal, 2, 0, frame ? 2 : 0);
  else pattern(ctx, WOLF[frame], pal);
  return c;
}

const ICONS: Record<ItemDef['kind'], string[]> = {
  weapon: ['', '.............ww', '............wlw', '...........wlw', '..........wlw', '.........wlw', '........wlw', '...d...wlw', '....d.wlw', '.....dlw', '.....hd', '....h..d', '...h', '..h', ''],
  armor: ['', '...cc......cc', '..cccc....cccc', '.cccccccccccccc', '.cccccccccccccc', '..cc.clcccc.cc', '.....clcccc', '.....cccccc', '.....cccccc', '.....cccccc', '.....dddddd', ''],
  consumable: ['', '......kkkk', '......kkkk', '.......ww', '.......ww', '......wccw', '.....wclccw', '....wcclcccw', '....wccccccw', '....wccccccw', '....wccccccw', '.....wccccw', '......wwww', ''],
  material: ['', '', '', '.....cccccc', '...cccccccccc', '..cclccccccccc', '..cllccccccccc', '..cccccccccccc', '..cccccccccccc', '...cccccccccc', '....dddddddd', ''],
  tool: ['', '.......kk', '......kclk', '......kcck', '.......kk', '.......dd', '.......dd', '.......dd', '.......dd', '.......dd', '.......dd', '.......dd', ''],
  quest: ['', '......cccc', '....cclccccc', '...cclcccccccc', '...cccccccccccc', '....cccccccc', '.....cccccc', '......cccc', '.......cc', ''],
};

function itemCanvas(id: string): HTMLCanvasElement {
  const it = ITEMS[id];
  const [c, ctx] = mk(32, 32);
  const col = it?.color ?? '#fff';
  const kind = it?.kind ?? 'material';
  pattern(ctx, ICONS[kind], { c: col, l: shade(col, 1.5), d: shade(col, 0.6), w: kind === 'weapon' ? col : '#dfe8f0', k: '#8a5a32', h: '#8a5a32' }, 2, 0, 2);
  return c;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function speckle(ctx: CanvasRenderingContext2D, base: string, dots: string[], n: number, seed: number) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, 32, 32);
  const r = rng(seed);
  for (let i = 0; i < n; i++) { ctx.fillStyle = dots[i % dots.length]; ctx.fillRect(Math.floor(r() * 16) * 2, Math.floor(r() * 16) * 2, 2, 2); }
}

const GRASS = '#4f9a48';
const grass = (ctx: CanvasRenderingContext2D, v: number) => speckle(ctx, GRASS, ['#5fae55', '#448a3f', '#6bbd60'], 26, 11 + v);
const floor = (ctx: CanvasRenderingContext2D, v: number) => {
  speckle(ctx, '#4a4658', ['#55516a', '#3f3b4c'], 16, 5 + v);
  ctx.fillStyle = '#3a3647'; ctx.fillRect(0, 31, 32, 1); ctx.fillRect(31, 0, 1, 32); if (v === 1) ctx.fillRect(0, 15, 32, 1);
};
const wall = (ctx: CanvasRenderingContext2D, v: number) => {
  ctx.fillStyle = '#262233'; ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#37324a';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) ctx.fillRect(x * 12 + (y % 2 ? 6 : 0) - 4 + v, y * 8 + 1, 10, 6);
};

const TILE_DRAW: Record<string, (ctx: CanvasRenderingContext2D, v: number) => void> = {
  '.': grass,
  ',': (ctx, v) => speckle(ctx, '#c9a66b', ['#b8955c', '#d8b77c', '#a88650'], 22, 31 + v),
  F: (ctx, v) => {
    grass(ctx, v);
    const cols = ['#ff6b8b', '#ffd23f', '#ffffff', '#b38cff'];
    const r = rng(77 + v);
    for (let i = 0; i < 4; i++) { const x = 4 + Math.floor(r() * 12) * 2, y = 4 + Math.floor(r() * 12) * 2; ctx.fillStyle = cols[(i + v) % 4]; ctx.fillRect(x, y, 4, 4); ctx.fillStyle = '#ffe9a8'; ctx.fillRect(x + 1, y + 1, 2, 2); }
  },
  T: (ctx, v) => {
    grass(ctx, v);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(16, 28, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4226'; ctx.fillRect(13, 18, 6, 10);
    pattern(ctx, ['....gggg', '..gggggggg', '.gggllgggggg', 'gggllggggggg', 'gggggggggggd', 'gggggggggddd', '.gggggggddd', '..ggggdddd', '....dddd'], { g: '#2f7a34', l: '#4fa04a', d: '#1f5a26' }, 2, 4, 0);
  },
  H: (ctx) => { ctx.fillStyle = '#b07d4f'; ctx.fillRect(0, 0, 32, 32); ctx.fillStyle = '#8f6038'; for (let y = 0; y < 32; y += 8) ctx.fillRect(0, y, 32, 2); ctx.fillStyle = '#7a5030'; ctx.fillRect(0, 0, 2, 32); },
  R: (ctx) => { ctx.fillStyle = '#a63d3d'; ctx.fillRect(0, 0, 32, 32); ctx.fillStyle = '#c45050'; for (let y = 0; y < 32; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < 32; x += 8) ctx.fillRect(x, y, 6, 6); ctx.fillStyle = '#7a2a2a'; ctx.fillRect(0, 28, 32, 4); },
  d: (ctx) => { TILE_DRAW.H(ctx, 0); ctx.fillStyle = '#5a3820'; ctx.fillRect(8, 4, 16, 28); ctx.fillStyle = '#7a5030'; ctx.fillRect(10, 6, 12, 26); ctx.fillStyle = '#f2d46b'; ctx.fillRect(18, 18, 2, 2); },
  '~': (ctx, v) => { speckle(ctx, '#3a7bd5', ['#4a8de0'], 10, 3 + v); ctx.fillStyle = '#9cc8ff'; ctx.fillRect(4 + v * 4, 10, 8, 2); ctx.fillRect(16 - v * 2, 22, 8, 2); },
  W: (ctx, v) => { grass(ctx, v); ctx.fillStyle = '#7d7d8a'; ctx.beginPath(); ctx.arc(16, 18, 12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#1d3f73'; ctx.beginPath(); ctx.arc(16, 18, 7, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#6b4226'; ctx.fillRect(4, 2, 2, 14); ctx.fillRect(26, 2, 2, 14); ctx.fillRect(4, 2, 24, 2); },
  '#': wall,
  '=': floor,
  t: (ctx, v) => { wall(ctx, v); ctx.fillStyle = '#6b4226'; ctx.fillRect(14, 14, 4, 12); ctx.fillStyle = '#ff9a2e'; ctx.fillRect(12, 6, 8, 8); ctx.fillStyle = '#ffe14d'; ctx.fillRect(14, 8, 4, 4); },
  P: (ctx, v) => { floor(ctx, v); ctx.fillStyle = '#6d6880'; ctx.fillRect(8, 2, 16, 28); ctx.fillStyle = '#878199'; ctx.fillRect(10, 2, 4, 28); ctx.fillStyle = '#4a4658'; ctx.fillRect(6, 26, 20, 4); },
  '^': (ctx, v) => { grass(ctx, v); pattern(ctx, ['.....rrrr', '...rrllrrrr', '..rrlrrrrrrr', '.rrrrrrrrrrrd', 'rrrrrrrrrrrdd', 'rrrrrrrrrrddd', 'rrrrrrrrrdddd', '.rrrrrrrddd'], { r: '#8a8a96', l: '#b0b0bc', d: '#5f5f6b' }, 2, 2, 12); },
  C: (ctx, v) => { TILE_DRAW['^'](ctx, v); ctx.fillStyle = '#0d0b14'; ctx.beginPath(); ctx.arc(16, 22, 10, Math.PI, 0); ctx.fillRect(6, 22, 20, 10); ctx.fill(); },
  B: (ctx) => { ctx.fillStyle = '#3a7bd5'; ctx.fillRect(0, 0, 32, 32); ctx.fillStyle = '#9b6b3f'; ctx.fillRect(2, 0, 28, 32); ctx.fillStyle = '#7a5030'; for (let y = 0; y < 32; y += 6) ctx.fillRect(2, y, 28, 2); },
  E: (ctx, v) => { floor(ctx, v); ctx.fillStyle = '#1a1824'; for (let i = 0; i < 4; i++) ctx.fillRect(4 + i * 2, 4 + i * 7, 24 - i * 4, 5); },
};

type Draw = (ctx: CanvasRenderingContext2D) => void;
const barrel = (band: string, top: string): Draw => (ctx) => {
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(16, 28, 10, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a5a32'; ctx.fillRect(8, 8, 16, 20); ctx.fillStyle = '#a06c3e'; ctx.fillRect(10, 8, 4, 20);
  ctx.fillStyle = band; ctx.fillRect(8, 12, 16, 2); ctx.fillRect(8, 22, 16, 2);
  ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(16, 8, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
};
const flame: Draw = (ctx) => { ctx.fillStyle = '#ff7a1a'; ctx.fillRect(12, 4, 8, 10); ctx.fillStyle = '#ffd23f'; ctx.fillRect(14, 7, 4, 6); ctx.fillStyle = '#fff3b0'; ctx.fillRect(15, 10, 2, 2); };
const broken: Draw = (ctx) => { ctx.fillStyle = '#6b4226'; ctx.fillRect(6, 22, 8, 4); ctx.fillRect(18, 20, 8, 3); ctx.fillRect(12, 26, 10, 3); };

/** Props are drawn per kind:state; unknown states fall back to the kind's first texture. */
export const PROP_DRAW: Record<string, Draw> = {
  'wall_torch:lit': (ctx) => { ctx.fillStyle = '#3a3a44'; ctx.fillRect(12, 16, 8, 3); ctx.fillStyle = '#6b4226'; ctx.fillRect(14, 12, 4, 12); flame(ctx); },
  'wall_torch:out': (ctx) => { ctx.fillStyle = '#3a3a44'; ctx.fillRect(12, 16, 8, 3); ctx.fillStyle = '#4a3020'; ctx.fillRect(14, 12, 4, 12); },
  'brazier:lit': (ctx) => { ctx.fillStyle = '#4a4a55'; ctx.fillRect(10, 18, 12, 6); ctx.fillRect(12, 24, 2, 6); ctx.fillRect(18, 24, 2, 6); ctx.fillStyle = '#ff7a1a'; ctx.fillRect(10, 10, 12, 8); ctx.fillStyle = '#ffd23f'; ctx.fillRect(13, 12, 6, 5); },
  'brazier:out': (ctx) => { ctx.fillStyle = '#4a4a55'; ctx.fillRect(10, 18, 12, 6); ctx.fillRect(12, 24, 2, 6); ctx.fillRect(18, 24, 2, 6); ctx.fillStyle = '#2a2a2a'; ctx.fillRect(11, 16, 10, 2); },
  'brazier:spilled': (ctx) => { ctx.fillStyle = '#4a4a55'; ctx.fillRect(6, 20, 18, 6); ctx.fillStyle = '#2a2a2a'; ctx.fillRect(22, 22, 6, 3); },
  'campfire:lit': (ctx) => { ctx.fillStyle = '#6b4226'; ctx.fillRect(6, 22, 20, 4); ctx.fillRect(10, 18, 12, 4); ctx.fillStyle = '#ff7a1a'; ctx.fillRect(10, 8, 12, 12); ctx.fillStyle = '#ffd23f'; ctx.fillRect(13, 11, 6, 8); },
  'campfire:out': (ctx) => { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(6, 22, 20, 4); ctx.fillRect(10, 18, 12, 4); },
  'oil_barrel:full': barrel('#3a3a44', '#2b2416'),
  'oil_barrel:broken': broken,
  'water_barrel:full': barrel('#3a3a44', '#3a7bd5'),
  'water_barrel:broken': broken,
  'powder_keg:full': (ctx) => { barrel('#c43030', '#5a3820')(ctx); ctx.fillStyle = '#fff'; ctx.fillRect(14, 16, 4, 4); },
  'powder_keg:gone': broken,
  'chandelier:hanging': (ctx) => { ctx.fillStyle = '#777'; ctx.fillRect(15, 0, 2, 10); ctx.fillStyle = '#b08d3c'; ctx.fillRect(6, 10, 20, 3); ctx.fillStyle = '#ffd23f'; for (const x of [6, 15, 24]) ctx.fillRect(x, 6, 2, 4); },
  'chandelier:fallen': (ctx) => { ctx.fillStyle = '#8a6d2c'; ctx.fillRect(4, 22, 24, 4); ctx.fillRect(8, 18, 3, 6); ctx.fillRect(20, 19, 3, 5); },
  'cracked_pillar:standing': (ctx) => { ctx.fillStyle = '#6d6880'; ctx.fillRect(8, 2, 16, 28); ctx.fillStyle = '#878199'; ctx.fillRect(10, 2, 4, 28); ctx.fillStyle = '#2a2633'; ctx.fillRect(16, 8, 2, 6); ctx.fillRect(14, 14, 2, 6); ctx.fillRect(17, 20, 2, 5); },
  'cracked_pillar:collapsed': (ctx) => { ctx.fillStyle = '#6d6880'; ctx.fillRect(6, 24, 8, 5); ctx.fillRect(16, 22, 10, 6); },
  'crate:whole': (ctx) => { ctx.fillStyle = '#9b6b3f'; ctx.fillRect(6, 8, 20, 20); ctx.strokeStyle = '#6b4226'; ctx.lineWidth = 2; ctx.strokeRect(7, 9, 18, 18); ctx.beginPath(); ctx.moveTo(7, 9); ctx.lineTo(25, 27); ctx.stroke(); },
  'crate:broken': broken,
  'bramble:thick': (ctx) => { ctx.strokeStyle = '#8a7a3a'; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(4 + i * 4, 30); ctx.lineTo(8 + ((i * 7) % 18), 6 + (i % 3) * 4); ctx.stroke(); } },
  'bramble:cleared': (ctx) => { ctx.fillStyle = '#3a3020'; ctx.fillRect(6, 26, 20, 3); },
  'apple_tree:fruitful': (ctx) => {
    ctx.fillStyle = '#6b4226'; ctx.fillRect(14, 18, 4, 10);
    ctx.fillStyle = '#2f6b34'; ctx.beginPath(); ctx.arc(16, 12, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f8a44'; ctx.beginPath(); ctx.arc(11, 10, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c43030'; for (const [x, y] of [[10, 12], [20, 13], [15, 17], [19, 7]]) { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill(); }
  },
  'apple_tree:bare': (ctx) => {
    ctx.fillStyle = '#6b4226'; ctx.fillRect(14, 18, 4, 10);
    ctx.strokeStyle = '#4a3020'; ctx.lineWidth = 2;
    for (const [x0, y0, x1, y1] of [[16, 18, 9, 7], [16, 16, 23, 8], [16, 13, 14, 5]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  },
};

const SURFACE_COLOR: Record<string, [string, number]> = {
  oil: ['#1b160c', 0.75], water: ['#3a7bd5', 0.5], ice: ['#bfe6ff', 0.7], fire: ['#ff7a1a', 0.8], smoke: ['#9a9aa8', 0.55], web: ['#e8e8f0', 0.6], rubble: ['#6d6880', 0.9],
};
function surfaceCanvas(kind: string, v: number): HTMLCanvasElement {
  const [c, ctx] = mk(32, 32);
  const [col, a] = SURFACE_COLOR[kind];
  const r = rng(kind.length * 31 + v);
  ctx.globalAlpha = a; ctx.fillStyle = col;
  if (kind === 'web') { ctx.strokeStyle = col; ctx.lineWidth = 1; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * 10); ctx.lineTo(32, 32 - i * 10); ctx.stroke(); ctx.beginPath(); ctx.arc(16, 16, 4 + i * 4, 0, Math.PI * 2); ctx.stroke(); } return c; }
  if (kind === 'rubble') { for (let i = 0; i < 7; i++) ctx.fillRect(Math.floor(r() * 24), Math.floor(r() * 24), 4 + Math.floor(r() * 6), 4 + Math.floor(r() * 4)); return c; }
  ctx.beginPath(); ctx.ellipse(16, 16, 14, 12, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(4 + r() * 24, 4 + r() * 24, 5, 0, Math.PI * 2); ctx.fill(); }
  if (kind === 'fire') { ctx.globalAlpha = 1; ctx.fillStyle = '#ffd23f'; for (let i = 0; i < 5; i++) ctx.fillRect(4 + Math.floor(r() * 12) * 2, 8 + Math.floor(r() * 10) * 2, 3, 5); }
  if (kind === 'oil') { ctx.globalAlpha = 0.5; ctx.fillStyle = '#6a5a2a'; ctx.fillRect(10, 10, 6, 2); }
  return c;
}

export const tileKey = (ch: string, x: number, y: number) => `tile:${ch}:${(x * 7 + y * 13) % 3}`;

export function ensureTextures(scene: Phaser.Scene): void {
  const tm = scene.textures;
  if (tm.exists('prop:crate:whole')) return;
  for (const [ch, draw] of Object.entries(TILE_DRAW)) {
    for (let v = 0; v < 3; v++) { const [c, ctx] = mk(32, 32); draw(ctx, v); tm.addCanvas(`tile:${ch}:${v}`, c); }
  }
  for (const f of [0, 1]) {
    for (const n of Object.values(NPCS)) tm.addCanvas(`char:${n.id}:${f}`, humanCanvas(n.look, f));
    for (const e of Object.keys(ENEMIES)) tm.addCanvas(`enemy:${e}:${f}`, enemyCanvas(e, f));
  }
  const dirs = ['down', 'up', 'side'] as const;
  if (tm.exists(PLAYER_SHEET_KEY)) {
    // Slice the editable PNG into the per-frame textures the game asks for, so hand edits show up as-is.
    const src = tm.get(PLAYER_SHEET_KEY).getSourceImage() as CanvasImageSource;
    dirs.forEach((dir, row) => {
      for (let f = 0; f < PLAYER_FRAMES; f++) {
        const [c, ctx] = mk(TILE, TILE);
        ctx.drawImage(src, f * TILE, row * TILE, TILE, TILE, 0, 0, TILE, TILE);
        tm.addCanvas(`char:player:${dir}:${f}`, c);
      }
    });
  } else {
    for (const dir of dirs) {
      for (let f = 0; f < PLAYER_FRAMES; f++) tm.addCanvas(`char:player:${dir}:${f}`, playerCanvas(PLAYER_LOOK, dir, f));
    }
  }
  for (const i of Object.keys(ITEMS)) tm.addCanvas(`item:${i}`, itemCanvas(i));
  for (const [k, draw] of Object.entries(PROP_DRAW)) { const [c, ctx] = mk(32, 32); draw(ctx); tm.addCanvas(`prop:${k}`, c); }
  for (const k of Object.keys(SURFACE_COLOR)) for (const v of [0, 1]) tm.addCanvas(`surface:${k}:${v}`, surfaceCanvas(k, v));
}

const urlCache = new Map<string, string>();
const cached = (k: string, f: () => HTMLCanvasElement) => { if (!urlCache.has(k)) urlCache.set(k, f().toDataURL()); return urlCache.get(k)!; };
export const portraitUrl = (npcId: string) => cached(`p:${npcId}`, () => npcId === 'player' ? playerCanvas(PLAYER_LOOK, 'down', 4) : humanCanvas(NPCS[npcId].look, 0));
export const enemyUrl = (enemyId: string) => cached(`e:${enemyId}`, () => enemyCanvas(enemyId, 0));
export const itemIconUrl = (itemId: string) => cached(`i:${itemId}`, () => itemCanvas(itemId));
