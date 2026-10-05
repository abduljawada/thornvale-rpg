import type Phaser from 'phaser';
import { ENEMIES, ITEMS, NPCS, type ItemDef } from '@rpg/shared';

export const TILE = 32;
type Pal = Record<string, string>;
type Look = { skin: string; hair: string; shirt: string; pants: string; eyes?: string; crown?: boolean };

export const PLAYER_LOOK: Look = { skin: '#f0c8a0', hair: '#5a3a1a', shirt: '#3a6ea5', pants: '#2c3e50' };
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

export const tileKey = (ch: string, x: number, y: number) => `tile:${ch}:${(x * 7 + y * 13) % 3}`;

export function ensureTextures(scene: Phaser.Scene): void {
  const tm = scene.textures;
  if (tm.exists('char:player:0')) return;
  for (const [ch, draw] of Object.entries(TILE_DRAW)) {
    for (let v = 0; v < 3; v++) { const [c, ctx] = mk(32, 32); draw(ctx, v); tm.addCanvas(`tile:${ch}:${v}`, c); }
  }
  for (const f of [0, 1]) {
    tm.addCanvas(`char:player:${f}`, humanCanvas(PLAYER_LOOK, f));
    for (const n of Object.values(NPCS)) tm.addCanvas(`char:${n.id}:${f}`, humanCanvas(n.look, f));
    for (const e of Object.keys(ENEMIES)) tm.addCanvas(`enemy:${e}:${f}`, enemyCanvas(e, f));
  }
  for (const i of Object.keys(ITEMS)) tm.addCanvas(`item:${i}`, itemCanvas(i));
}

const urlCache = new Map<string, string>();
const cached = (k: string, f: () => HTMLCanvasElement) => { if (!urlCache.has(k)) urlCache.set(k, f().toDataURL()); return urlCache.get(k)!; };
export const portraitUrl = (npcId: string) => cached(`p:${npcId}`, () => humanCanvas(npcId === 'player' ? PLAYER_LOOK : NPCS[npcId].look, 0));
export const enemyUrl = (enemyId: string) => cached(`e:${enemyId}`, () => enemyCanvas(enemyId, 0));
export const itemIconUrl = (itemId: string) => cached(`i:${itemId}`, () => itemCanvas(itemId));
