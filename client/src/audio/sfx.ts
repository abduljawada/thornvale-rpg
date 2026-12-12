/**
 * The game's one-shot sound effects, all synthesized. Each kind is a small
 * recipe of tones and noise bursts with a little random variation, so repeated
 * sounds (steps, hits) do not feel like a looping sample.
 */
import { audioCtx, isEnabled, log } from './engine.ts';
import { gate, noise as rawNoise, tone as rawTone, type NoiseOpts, type ToneOpts } from './synth.ts';

/** Recipes are written relative to each other; this lifts the whole set to game level over the ambience. */
const MIX = 1.7;
const tone = (o: ToneOpts) => rawTone({ ...o, gain: (o.gain ?? 0.06) * MIX });
const noise = (o: NoiseOpts) => rawNoise({ ...o, gain: (o.gain ?? 0.05) * MIX });

export type SfxKind =
  | 'ui' | 'open' | 'close' | 'error'
  | 'coin' | 'item' | 'equip' | 'pickup' | 'door' | 'chest' | 'save'
  | 'quest' | 'level' | 'win' | 'lose' | 'battle'
  | 'blip'
  | 'step.grass' | 'step.dirt' | 'step.stone' | 'step.wood' | 'step.water'
  | 'swing' | 'hit' | 'hurt' | 'crit' | 'miss' | 'heal' | 'status' | 'die' | 'flee' | 'turn' | 'dice' | 'morale' | 'cast'
  | 'splash' | 'fire' | 'ice' | 'glass' | 'break';

/** Kinds that can fire many times per second get a minimum gap. */
const MIN_GAP: Partial<Record<SfxKind, number>> = {
  'step.grass': 90, 'step.dirt': 90, 'step.stone': 90, 'step.wood': 90, 'step.water': 90,
  hit: 60, hurt: 80, miss: 60, swing: 50, ui: 40, blip: 50,
};

export interface SfxOpts { pan?: number; volume?: number }

const vary = (n: number, cents = 60): number => n * 2 ** (((Math.random() * 2 - 1) * cents) / 1200);

export function sfx(kind: SfxKind, opts: SfxOpts = {}): void {
  if (!isEnabled() || !audioCtx()) return;
  if (!gate(kind, MIN_GAP[kind] ?? 25)) return;
  log(`sfx.${kind}`);
  const v = opts.volume ?? 1;
  const pan = opts.pan;
  const t0 = audioCtx()!.currentTime;
  const at = (s: number) => t0 + s;
  switch (kind) {
    // ---------- interface ----------
    case 'ui':
      tone({ freq: vary(760, 40), dur: 0.035, type: 'square', gain: 0.012 * v, bus: 'ui', pan });
      break;
    case 'open':
      tone({ freq: 420, dur: 0.08, type: 'triangle', slideTo: 620, gain: 0.05 * v, bus: 'ui', pan });
      break;
    case 'close':
      tone({ freq: 620, dur: 0.08, type: 'triangle', slideTo: 400, gain: 0.04 * v, bus: 'ui', pan });
      break;
    case 'error':
      tone({ freq: 160, dur: 0.09, type: 'square', gain: 0.035 * v, bus: 'ui', pan });
      tone({ freq: 130, dur: 0.12, type: 'square', gain: 0.035 * v, bus: 'ui', pan, at: at(0.09) });
      break;
    case 'blip':
      tone({ freq: vary(660, 50), dur: 0.03, type: 'square', gain: 0.02 * v, bus: 'ui', pan });
      break;

    // ---------- loot & progress ----------
    case 'coin':
      tone({ freq: 1046, dur: 0.05, type: 'square', gain: 0.025 * v, pan });
      tone({ freq: 1568, dur: 0.09, type: 'square', gain: 0.025 * v, pan, at: at(0.045) });
      break;
    case 'item':
      tone({ freq: vary(740, 40), dur: 0.08, type: 'triangle', gain: 0.045 * v, pan });
      tone({ freq: 1108, dur: 0.1, type: 'triangle', gain: 0.03 * v, pan, at: at(0.06) });
      break;
    case 'equip':
      noise({ dur: 0.05, filter: { type: 'highpass', freq: 2200 }, gain: 0.03 * v, pan });
      tone({ freq: 330, dur: 0.06, type: 'square', gain: 0.03 * v, pan, at: at(0.03) });
      break;
    case 'pickup':
      for (let i = 0; i < 3; i++) tone({ freq: 660 * 1.25 ** i, dur: 0.06, type: 'triangle', gain: 0.035 * v, pan, at: at(i * 0.05) });
      break;
    case 'chest':
      noise({ dur: 0.18, filter: { type: 'bandpass', freq: 400, q: 2 }, gain: 0.04 * v, pan });
      tone({ freq: 523, dur: 0.08, type: 'triangle', gain: 0.04 * v, pan, at: at(0.16) });
      tone({ freq: 784, dur: 0.12, type: 'triangle', gain: 0.04 * v, pan, at: at(0.24) });
      break;
    case 'door':
      noise({ dur: 0.22, filter: { type: 'bandpass', freq: 300, q: 3, slideTo: 180 }, gain: 0.05 * v, pan });
      tone({ freq: 90, dur: 0.1, type: 'sine', gain: 0.05 * v, pan, at: at(0.2) });
      break;
    case 'save':
      tone({ freq: 523, dur: 0.08, type: 'sine', gain: 0.03 * v, bus: 'ui' });
      tone({ freq: 784, dur: 0.12, type: 'sine', gain: 0.03 * v, bus: 'ui', at: at(0.08) });
      break;
    case 'quest':
      tone({ freq: 392, dur: 0.12, type: 'triangle', gain: 0.05 * v, reverb: 0.2 });
      tone({ freq: 523, dur: 0.18, type: 'triangle', gain: 0.05 * v, reverb: 0.2, at: at(0.11) });
      break;
    case 'level':
      [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: i === 3 ? 0.25 : 0.1, type: 'triangle', gain: 0.05 * v, reverb: 0.25, at: at(i * 0.1) }));
      break;
    case 'win':
      [523, 659, 784].forEach((f, i) => tone({ freq: f, dur: 0.15, type: 'square', gain: 0.04 * v, at: at(i * 0.12) }));
      tone({ freq: 1046, dur: 0.4, type: 'square', gain: 0.04 * v, reverb: 0.3, at: at(0.36) });
      break;
    case 'lose':
      [330, 262, 196].forEach((f, i) => tone({ freq: f, dur: i === 2 ? 0.45 : 0.2, type: 'triangle', gain: 0.05 * v, reverb: 0.2, at: at(i * 0.18) }));
      break;
    case 'battle':
      noise({ dur: 0.15, filter: { type: 'lowpass', freq: 500 }, gain: 0.06 * v });
      tone({ freq: 110, dur: 0.3, type: 'sawtooth', slideTo: 82, gain: 0.05 * v, filter: { type: 'lowpass', freq: 600 }, reverb: 0.2 });
      tone({ freq: 165, dur: 0.35, type: 'sawtooth', slideTo: 123, gain: 0.03 * v, filter: { type: 'lowpass', freq: 800 }, at: at(0.05) });
      break;

    // ---------- footsteps ----------
    case 'step.grass':
      noise({ dur: 0.07, filter: { type: 'lowpass', freq: vary(900, 120) }, gain: 0.03 * v, pan });
      tone({ freq: vary(90, 40), dur: 0.04, type: 'sine', gain: 0.02 * v, pan });
      break;
    case 'step.dirt':
      noise({ dur: 0.06, filter: { type: 'bandpass', freq: vary(520, 100), q: 1.2 }, gain: 0.035 * v, pan });
      break;
    case 'step.stone':
      noise({ dur: 0.045, filter: { type: 'highpass', freq: vary(1600, 200) }, gain: 0.03 * v, pan });
      tone({ freq: vary(180, 30), dur: 0.03, type: 'square', gain: 0.015 * v, pan });
      break;
    case 'step.wood':
      tone({ freq: vary(220, 30), dur: 0.05, type: 'triangle', gain: 0.03 * v, pan });
      noise({ dur: 0.04, filter: { type: 'bandpass', freq: 900 }, gain: 0.02 * v, pan });
      break;
    case 'step.water':
      noise({ dur: 0.09, filter: { type: 'bandpass', freq: vary(1300, 200), q: 0.8, slideTo: 500 }, gain: 0.04 * v, pan });
      break;

    // ---------- combat ----------
    case 'swing':
      noise({ dur: 0.1, filter: { type: 'bandpass', freq: vary(900, 150), q: 1.5, slideTo: 300 }, gain: 0.035 * v, pan });
      break;
    case 'hit':
      noise({ dur: 0.07, filter: { type: 'lowpass', freq: 900 }, gain: 0.07 * v, pan });
      tone({ freq: 120, dur: 0.1, type: 'sine', slideTo: 55, gain: 0.08 * v, pan });
      break;
    case 'hurt':
      tone({ freq: 220, dur: 0.16, type: 'sawtooth', slideTo: 110, gain: 0.05 * v, filter: { type: 'lowpass', freq: 900 }, pan });
      noise({ dur: 0.06, filter: { type: 'lowpass', freq: 600 }, gain: 0.05 * v, pan });
      break;
    case 'crit':
      tone({ freq: 1200, dur: 0.12, type: 'square', gain: 0.03 * v, reverb: 0.3, pan });
      noise({ dur: 0.12, filter: { type: 'highpass', freq: 1200 }, gain: 0.05 * v, pan });
      break;
    case 'miss':
      noise({ dur: 0.12, filter: { type: 'bandpass', freq: 1800, q: 1.2, slideTo: 600 }, gain: 0.025 * v, pan });
      break;
    case 'heal':
      [660, 880, 1320].forEach((f, i) => tone({ freq: f, dur: 0.14, type: 'sine', gain: 0.03 * v, reverb: 0.4, pan, at: at(i * 0.07) }));
      break;
    case 'status':
      tone({ freq: 440, dur: 0.18, type: 'triangle', slideTo: 330, gain: 0.035 * v, filter: { type: 'bandpass', freq: 700, q: 3 } });
      break;
    case 'die':
      tone({ freq: 300, dur: 0.4, type: 'sawtooth', slideTo: 60, gain: 0.05 * v, filter: { type: 'lowpass', freq: 800 }, reverb: 0.2 });
      break;
    case 'flee':
      noise({ dur: 0.18, filter: { type: 'bandpass', freq: 1200, slideTo: 500 }, gain: 0.03 * v });
      for (let i = 0; i < 3; i++) noise({ dur: 0.05, filter: { type: 'lowpass', freq: 700 }, gain: 0.025 * v, at: at(0.08 + i * 0.07) });
      break;
    case 'turn':
      tone({ freq: 880, dur: 0.12, type: 'triangle', gain: 0.02 * v, reverb: 0.3, bus: 'ui' });
      break;
    case 'dice':
      for (let i = 0; i < 4; i++) noise({ dur: 0.03, filter: { type: 'bandpass', freq: vary(2200, 300), q: 2 }, gain: 0.025 * v, bus: 'ui', at: at(i * 0.045) });
      break;
    case 'morale':
      tone({ freq: 330, dur: 0.14, type: 'triangle', gain: 0.03 * v });
      tone({ freq: 349, dur: 0.16, type: 'triangle', gain: 0.03 * v, at: at(0.02) });
      break;
    case 'cast':
      tone({ freq: 300, dur: 0.22, type: 'sine', slideTo: 900, gain: 0.035 * v, filter: { type: 'lowpass', freq: 1400 }, reverb: 0.3 });
      break;

    // ---------- elements ----------
    case 'splash':
      noise({ dur: 0.2, filter: { type: 'bandpass', freq: 1400, q: 0.8, slideTo: 400 }, gain: 0.06 * v, pan });
      break;
    case 'fire':
      noise({ dur: 0.14, filter: { type: 'bandpass', freq: 700, q: 1.2, slideTo: 300 }, gain: 0.05 * v });
      for (let i = 0; i < 3; i++) noise({ dur: 0.02, filter: { type: 'highpass', freq: 2500 }, gain: 0.03 * v, at: at(0.02 + i * 0.04) });
      break;
    case 'ice':
      noise({ dur: 0.07, filter: { type: 'highpass', freq: 3000 }, gain: 0.03 * v });
      tone({ freq: 1800, dur: 0.1, type: 'sine', gain: 0.02 * v, at: at(0.03) });
      break;
    case 'glass':
      for (let i = 0; i < 3; i++) noise({ dur: 0.05, filter: { type: 'highpass', freq: vary(3200, 400) }, gain: 0.03 * v, at: at(i * 0.04) });
      break;
    case 'break':
      noise({ dur: 0.16, filter: { type: 'lowpass', freq: 500 }, gain: 0.06 * v });
      for (let i = 0; i < 4; i++) noise({ dur: 0.03, filter: { type: 'bandpass', freq: vary(1200, 300) }, gain: 0.02 * v, at: at(0.05 + i * 0.03) });
      break;
  }
}
