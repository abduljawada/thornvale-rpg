/**
 * Exports the hero sprite sheet from the game's own drawing code (client/src/game/textures.ts)
 * to PNG files that can be edited by hand in any pixel-art editor.
 *
 * Layout: 3 rows (down, up, side) x 7 frames (walk 0-3, idle 4, breathe 5, blink 6), 32x32 each.
 *   client/src/assets/player-sheet.png      the sheet the game loads (224x96)
 *   client/src/assets/player-sheet@8x.png   an 8x zoom copy, easier to edit (1792x768)
 *
 * Usage: npx tsx tools/export-player-sprite.ts
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

type Rgba = [number, number, number, number];

function parseColor(css: string): Rgba {
  const s = css.trim();
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
    const n = parseInt(hex.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  }
  const m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const [r, g, b, a = 1] = m[1].split(',').map((v) => parseFloat(v));
    return [r, g, b, Math.round(a * 255)];
  }
  throw new Error(`unsupported color: ${css}`);
}

/** The tiny subset of the 2D canvas API that the sprite drawing code uses, backed by a pixel buffer. */
class FakeContext {
  fillStyle = '#000000';
  imageSmoothingEnabled = false;
  readonly pixels: Uint8Array;
  constructor(readonly width: number, readonly height: number) { this.pixels = new Uint8Array(width * height * 4); }
  fillRect(x: number, y: number, w: number, h: number): void {
    const [r, g, b, a] = parseColor(this.fillStyle);
    for (let py = Math.max(0, y); py < Math.min(this.height, y + h); py++) {
      for (let px = Math.max(0, x); px < Math.min(this.width, x + w); px++) {
        const i = (py * this.width + px) * 4;
        this.pixels[i] = r; this.pixels[i + 1] = g; this.pixels[i + 2] = b; this.pixels[i + 3] = a;
      }
    }
  }
}

class FakeCanvas {
  width = 0;
  height = 0;
  private ctx?: FakeContext;
  getContext(): FakeContext {
    this.ctx ??= new FakeContext(this.width, this.height);
    return this.ctx;
  }
}

// The drawing code builds canvases through document.createElement.
(globalThis as { document?: unknown }).document = { createElement: () => new FakeCanvas() };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}
/** Encodes RGBA pixels as a PNG. */
function png(width: number, height: number, pixels: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    Buffer.from(pixels.buffer, pixels.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array()),
  ]);
}

const tex = await import('../client/src/game/textures.ts');
const dirs = ['down', 'up', 'side'] as const;
const size = 32;
const sheetW = tex.PLAYER_FRAMES * size;
const sheetH = dirs.length * size;
const sheet = new Uint8Array(sheetW * sheetH * 4);

dirs.forEach((dir, row) => {
  for (let f = 0; f < tex.PLAYER_FRAMES; f++) {
    const frame = tex.playerCanvas(tex.PLAYER_LOOK, dir, f) as unknown as FakeCanvas;
    const { pixels } = frame.getContext();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const src = (y * size + x) * 4;
        const dst = ((row * size + y) * sheetW + f * size + x) * 4;
        sheet.set(pixels.subarray(src, src + 4), dst);
      }
    }
  }
});

const zoom = 8;
const big = new Uint8Array(sheetW * zoom * sheetH * zoom * 4);
for (let y = 0; y < sheetH * zoom; y++) {
  for (let x = 0; x < sheetW * zoom; x++) {
    const src = ((y / zoom | 0) * sheetW + (x / zoom | 0)) * 4;
    big.set(sheet.subarray(src, src + 4), (y * sheetW * zoom + x) * 4);
  }
}

writeFileSync(new URL('../client/src/assets/player-sheet.png', import.meta.url), png(sheetW, sheetH, sheet));
writeFileSync(new URL('../client/src/assets/player-sheet@8x.png', import.meta.url), png(sheetW * zoom, sheetH * zoom, big));
console.log(`wrote player-sheet.png (${sheetW}x${sheetH}) and player-sheet@8x.png (${sheetW * zoom}x${sheetH * zoom})`);
