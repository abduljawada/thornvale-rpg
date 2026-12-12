/**
 * The one AudioContext, its mixer and lifecycle. Everything else in `audio/`
 * goes through here, so there is a single graph and a single place that knows
 * about browser autoplay rules and visibility.
 */
import { clampVolumes, DEFAULT_VOLUMES, type Volumes } from './curves.ts';

export type Bus = 'sfx' | 'voice' | 'ambience' | 'ui';
export interface AudioSettings { sound: boolean; volumes: Volumes }

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let buses: Record<Bus, GainNode> | null = null;
let reverbIn: GainNode | null = null;
let noise: AudioBuffer | null = null;
let soundOn = true;
let volumes: Volumes = { ...DEFAULT_VOLUMES };
/** Extra multiplier for ambience while a dialogue or combat ducks it. */
let duck = 1;

/** The shared context, created lazily (browsers only allow audio after a gesture anyway). */
export function audioCtx(): AudioContext | null {
  if (ctx || typeof window === 'undefined') return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 14;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    master = ctx.createGain();
    master.connect(limiter).connect(ctx.destination);
    const gain = () => ctx!.createGain();
    buses = { sfx: gain(), voice: gain(), ambience: gain(), ui: gain() };
    for (const b of Object.values(buses)) b.connect(master);
    // A shared, procedurally generated reverb tail for diegetic one-shots.
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx, 1.1, 2.4);
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    reverbIn = ctx.createGain();
    reverbIn.connect(conv).connect(wet).connect(buses.sfx);
    applyGains(true);
    log('audio.init');
  } catch {
    ctx = null;
  }
  return ctx;
}

export const isEnabled = (): boolean => soundOn;
export const busGain = (b: Bus): GainNode | null => buses?.[b] ?? null;
export const reverbSend = (): GainNode | null => reverbIn;

/** 2 s of white noise, shared by every noise burst and loop. */
export function noiseBuffer(): AudioBuffer | null {
  if (noise || !ctx) return noise;
  noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/** A short stereo impulse response: exponentially decaying noise. */
function impulse(c: AudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  }
  return buf;
}

export function setAudioSettings(s: AudioSettings): void {
  soundOn = s.sound;
  volumes = clampVolumes(s.volumes);
  applyGains();
}

/** Multiplies the ambience bus (used to duck under dialogue and combat). */
export function setDuck(factor: number): void {
  duck = Math.max(0, Math.min(1, factor));
  applyGains();
}

function applyGains(immediate = false): void {
  if (!ctx || !buses || !master) return;
  const t = ctx.currentTime;
  const set = (g: GainNode, v: number) => {
    if (immediate) g.gain.value = v;
    else g.gain.setTargetAtTime(v, t, 0.05);
  };
  set(master, soundOn ? volumes.master : 0);
  set(buses.sfx, volumes.sfx);
  set(buses.voice, volumes.voice);
  set(buses.ui, volumes.sfx);
  set(buses.ambience, volumes.ambience * duck);
}

/** Resumes the context after a user gesture (autoplay policy). */
export function unlockAudio(): void {
  const c = audioCtx();
  if (c?.state === 'suspended') void c.resume().catch(() => undefined);
}

let installed = false;
/** Call once at app start: resumes audio on the first gesture and pauses it in a hidden tab. */
export function installAudioUnlock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const go = () => {
    unlockAudio();
    window.removeEventListener('pointerdown', go);
    window.removeEventListener('keydown', go);
  };
  window.addEventListener('pointerdown', go);
  window.addEventListener('keydown', go);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => undefined);
    else unlockAudio();
  });
}

/**
 * Dev/test builds keep a capped log of audio events on `window.__audioLog`.
 * Headless browsers cannot hear anything, but Playwright can assert on this.
 */
export function log(kind: string): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { __audioLog?: string[] };
  if (!w.__audioLog) {
    if (!import.meta.env?.DEV) return;
    w.__audioLog = [];
  }
  w.__audioLog.push(kind);
  if (w.__audioLog.length > 300) w.__audioLog.splice(0, w.__audioLog.length - 300);
}
