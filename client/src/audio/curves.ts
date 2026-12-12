/**
 * Pure audio helpers: no WebAudio, no DOM. Everything here is unit-tested and
 * shared by the engine, the voice and the ambience.
 */

export interface Volumes { master: number; ambience: number; sfx: number; voice: number }

export const DEFAULT_VOLUMES: Volumes = { master: 0.9, ambience: 0.75, sfx: 0.9, voice: 0.9 };

export const clamp01 = (n: number): number => (!Number.isFinite(n) ? 0 : Math.max(0, Math.min(1, n)));

/** Fills missing volume keys with defaults and clamps everything to 0..1 (saved settings may be old or hand-edited). */
export function clampVolumes(v: Partial<Volumes> | undefined | null): Volumes {
  return {
    master: clamp01(v?.master ?? DEFAULT_VOLUMES.master),
    ambience: clamp01(v?.ambience ?? DEFAULT_VOLUMES.ambience),
    sfx: clamp01(v?.sfx ?? DEFAULT_VOLUMES.sfx),
    voice: clamp01(v?.voice ?? DEFAULT_VOLUMES.voice),
  };
}

/** 1 next to the source, 0 at `max`; squared so the drop-off sounds natural. */
export function falloff(dist: number, max = 220): number {
  const k = 1 - Math.max(0, dist) / max;
  return k <= 0 ? 0 : k * k;
}

/** Stereo position of a world sound relative to the hero, clamped so nothing is fully one-sided. */
export function panFor(x: number, listenerX: number, span = 240): number {
  return Math.max(-0.8, Math.min(0.8, (x - listenerX) / span));
}

/** Letters and digits get a voice blip; punctuation only shapes the rhythm. */
export const isSpeakable = (c: string): boolean => /[\p{L}\p{N}]/u.test(c);

const VOWEL_SHAPES: [number, number][] = [[1, 1], [1.15, 1.5], [0.9, 1.9], [0.8, 0.9], [0.7, 0.7]];

/** A stable pseudo-vowel for a character: [first formant, second formant] multipliers. */
export function vowelShape(c: string): [number, number] {
  return VOWEL_SHAPES[c.toLowerCase().charCodeAt(0) % VOWEL_SHAPES.length];
}

/**
 * When the blips of a spoken line land: every `every`-th speakable character,
 * with a longer pause after sentences and a shorter one after commas.
 */
export function speakTimes(text: string, start: number, rate = 1, every = 2): { at: number; char: string }[] {
  const out: { at: number; char: string }[] = [];
  let n = 0;
  let t = start;
  for (const ch of text) {
    if (!isSpeakable(ch)) {
      if (/[.!?…]/.test(ch)) t += 0.16 / rate;
      else if (/[,;:]/.test(ch)) t += 0.07 / rate;
      continue;
    }
    if (n++ % every === 0) {
      out.push({ at: t, char: ch });
      t += (0.055 + (ch.charCodeAt(0) % 3) * 0.006) / rate;
    }
  }
  return out;
}

export type StepMaterial = 'grass' | 'dirt' | 'stone' | 'wood' | 'water';

/** What the ground sounds like: the map tile, refined by a surface on top of it. */
export function stepMaterial(tile: string | undefined, surface?: string): StepMaterial {
  if (surface === 'water') return 'water';
  if (surface === 'ice') return 'stone';
  if (tile === '~') return 'water';
  if (tile === ',') return 'dirt';
  if (tile === 'B' || tile === 'd' || tile === 'H' || tile === 'R') return 'wood';
  if (tile === '^' || tile === 'C' || tile === '#' || tile === '=' || tile === 'E' || tile === 'P') return 'stone';
  return 'grass';
}
