/**
 * Ambience: a looping bed per map (breeze, birds, a crypt drone, drips), a
 * combat pulse, and positional emitters for fires, water and smoke that fade
 * and pan with the hero's distance. Everything is synthesized from noise.
 */
import { audioCtx, busGain, log, noiseBuffer, setDuck } from './engine.ts';
import { falloff, panFor } from './curves.ts';
import { noise, tone } from './synth.ts';

type EmitterKind = 'fire' | 'water' | 'smoke';
export interface EmitterSpec { id: string; kind: EmitterKind; x: number; y: number }

interface Bed { gain: GainNode; sources: AudioScheduledSourceNode[] }
interface Emitter { src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode | null; base: number; x: number; y: number }

let bed: Bed | null = null;
let mapId: string | null = null;
const emitters = new Map<string, Emitter>();
const buffers = new Map<EmitterKind, AudioBuffer>();

let combat = false;
let dialogueDuck = false;
let listener = { x: 0, y: 0 };
let lastTick = 0;
let lastListener = 0;
let nextBird = 0;
let nextDrip = 0;
let nextBeat = 0;

function applyDuck(): void {
  setDuck(dialogueDuck ? 0.4 : combat ? 0.5 : 1);
}

export function setMap(id: string): void {
  if (mapId === id) return;
  startBed(id);
}

export function duckAmbience(on: boolean): void {
  dialogueDuck = on;
  applyDuck();
}

export function setCombat(on: boolean): void {
  combat = on;
  if (on) {
    nextBeat = 0;
    log('amb.combat');
  }
  applyDuck();
}

export function stopAmbience(): void {
  stopBed(0.3);
  for (const em of emitters.values()) stopEmitter(em);
  emitters.clear();
  mapId = null;
  combat = false;
  dialogueDuck = false;
  setDuck(1);
}

function startBed(id: string): void {
  const ctx = audioCtx();
  const bus = busGain('ambience');
  if (!ctx || !bus) return;
  stopBed(0.8);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(bus);
  const sources: AudioScheduledSourceNode[] = [];

  const noiseLayer = (filterType: BiquadFilterType, freq: number, q: number, level: number, lfoRate: number, lfoDepth: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = level;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = lfoRate;
    const lg = ctx.createGain();
    lg.gain.value = lfoDepth;
    lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(gain);
    src.start();
    lfo.start();
    sources.push(src, lfo);
  };

  if (id === 'dungeon') {
    for (const [freq, level] of [[55, 0.03], [82.5, 0.02]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 180;
      f.Q.value = 2;
      const g = ctx.createGain();
      g.gain.value = level;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lg = ctx.createGain();
      lg.gain.value = 60;
      lfo.connect(lg).connect(f.frequency);
      o.connect(f).connect(g).connect(gain);
      o.start();
      lfo.start();
      sources.push(o, lfo);
    }
    noiseLayer('bandpass', 500, 0.7, 0.05, 0.05, 0.008);
    nextDrip = ctx.currentTime + 1;
  } else {
    noiseLayer('lowpass', 600, 0.5, 0.08, 0.06, 0.012);
    noiseLayer('bandpass', 350, 0.6, 0.02, 0.11, 0.004);
    nextBird = ctx.currentTime + 0.5;
  }
  gain.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
  bed = { gain, sources };
  mapId = id;
  log(`amb.${id}`);
}

function stopBed(fade: number): void {
  const ctx = audioCtx();
  if (!bed || !ctx) return;
  const b = bed;
  bed = null;
  b.gain.gain.cancelScheduledValues(ctx.currentTime);
  b.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  setTimeout(() => {
    for (const s of b.sources) { try { s.stop(); } catch { /* already stopped */ } }
    b.gain.disconnect();
  }, fade * 1000 + 200);
}

/** Called from the world scene every frame; does its own throttling. */
export function ambienceTick(): void {
  const ctx = audioCtx();
  if (!ctx || !bed) return;
  const t = ctx.currentTime;
  if (t - lastTick < 0.25) return;
  lastTick = t;
  if (mapId === 'dungeon') {
    if (t >= nextDrip) { nextDrip = t + 3 + Math.random() * 6; drip(); }
  } else if (mapId) {
    if (t >= nextBird) { nextBird = t + 2 + Math.random() * 6; bird(); }
  }
  if (combat && t >= nextBeat) {
    nextBeat = t + 0.55;
    heartbeat();
  }
}

function bird(): void {
  const ctx = audioCtx();
  if (!ctx) return;
  const n = 2 + Math.floor(Math.random() * 3);
  const base = 1800 + Math.random() * 1600;
  for (let i = 0; i < n; i++) {
    tone({ freq: base * (1 + i * 0.03), dur: 0.06, type: 'sine', gain: 0.03, slideTo: base * (1.3 + Math.random() * 0.2), reverb: 0.3, at: ctx.currentTime + i * 0.09 });
  }
}

function drip(): void {
  tone({ freq: 1400, dur: 0.08, type: 'sine', slideTo: 700, gain: 0.025, reverb: 0.5 });
}

function heartbeat(): void {
  const ctx = audioCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  tone({ freq: 72, dur: 0.12, type: 'sine', slideTo: 48, gain: 0.09, at: t });
  noise({ dur: 0.06, filter: { type: 'lowpass', freq: 220 }, gain: 0.05, at: t });
  tone({ freq: 64, dur: 0.1, type: 'sine', slideTo: 44, gain: 0.06, at: t + 0.16 });
}

// ---------- positional emitters ----------

/** Reconciles the emitters with the world's current surfaces (fires, water, smoke). */
export function syncEmitters(list: EmitterSpec[]): void {
  const ctx = audioCtx();
  const bus = busGain('ambience');
  if (!ctx || !bus) return;
  const want = new Set(list.map((e) => e.id));
  for (const [id, em] of emitters) {
    if (want.has(id)) continue;
    stopEmitter(em);
    emitters.delete(id);
  }
  for (const e of list) {
    const cur = emitters.get(e.id);
    if (cur) { cur.x = e.x; cur.y = e.y; continue; }
    const em = makeEmitter(e, ctx, bus);
    if (em) emitters.set(e.id, em);
  }
  updateListener(listener.x, listener.y, true);
}

/** Places the listener at the hero and fades/pans every emitter. Throttled to 10 Hz. */
export function updateListener(x: number, y: number, force = false): void {
  listener = { x, y };
  const ctx = audioCtx();
  if (!ctx) return;
  const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!force && t - lastListener < 100) return;
  lastListener = t;
  for (const em of emitters.values()) {
    const g = em.base * falloff(Math.hypot(em.x - x, em.y - y));
    em.gain.gain.setTargetAtTime(g, ctx.currentTime, 0.08);
    em.pan?.pan.setTargetAtTime(panFor(em.x, x), ctx.currentTime, 0.1);
  }
}

function makeEmitter(spec: EmitterSpec, ctx: AudioContext, bus: GainNode): Emitter | null {
  const buf = bufferFor(spec.kind, ctx);
  if (!buf) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  if (spec.kind === 'fire') { f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7; }
  else if (spec.kind === 'water') { f.type = 'lowpass'; f.frequency.value = 900; }
  else { f.type = 'highpass'; f.frequency.value = 1400; }
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  if (pan) { gain.connect(pan).connect(bus); } else { gain.connect(bus); }
  src.connect(f).connect(gain);
  src.start(0, Math.random() * buf.duration);
  return { src, gain, pan, base: spec.kind === 'smoke' ? 0.08 : 0.22, x: spec.x, y: spec.y };
}

function stopEmitter(em: Emitter): void {
  try { em.src.stop(); } catch { /* already stopped */ }
  em.src.disconnect();
  em.gain.disconnect();
  em.pan?.disconnect();
}

/** A few seconds of looping noise per emitter kind, generated once and shared. */
function bufferFor(kind: EmitterKind, ctx: AudioContext): AudioBuffer | null {
  const cached = buffers.get(kind);
  if (cached) return cached;
  const seconds = kind === 'water' ? 3 : 2;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  if (kind === 'fire') {
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.05;
    for (let p = 0; p < 90; p++) {
      const at = Math.floor(Math.random() * (len - 400));
      const amp = 0.2 + Math.random() * 0.6;
      const dur = 80 + Math.floor(Math.random() * 300);
      for (let i = 0; i < dur; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (dur * 0.25));
    }
  } else if (kind === 'water') {
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const mod = 0.5 + 0.5 * Math.sin(t * 0.7 + Math.sin(t * 0.23) * 2);
      d[i] = (Math.random() * 2 - 1) * 0.18 * mod;
    }
    for (let b = 0; b < 12; b++) {
      const at = Math.floor(Math.random() * (len - 800));
      const f = 300 + Math.random() * 500;
      for (let i = 0; i < 600; i++) d[at + i] += Math.sin((i / ctx.sampleRate) * f * (1 + i / 2000)) * 0.15 * Math.exp(-i / 150);
    }
  } else {
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.08 * (0.6 + 0.4 * Math.sin((i / ctx.sampleRate) * 1.3));
  }
  // Crossfade the end into the start so the loop point does not click.
  const fade = Math.floor(ctx.sampleRate * 0.05);
  for (let i = 0; i < fade; i++) d[i] = d[i] * (i / fade) + d[len - fade + i] * (1 - i / fade);
  buffers.set(kind, buf);
  return buf;
}
