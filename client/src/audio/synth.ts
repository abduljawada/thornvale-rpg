/**
 * Tiny synthesis primitives: a pitched tone and a noise burst, both with
 * envelopes, optional filters, panning and a reverb send. Every one-shot in
 * the game is built from these two.
 */
import { audioCtx, busGain, noiseBuffer, reverbSend, type Bus } from './engine.ts';

/** Concurrent source cap, so a burst of events can never pile up into a wall of sound. */
const MAX_VOICES = 24;
let active = 0;

const lastAt = new Map<string, number>();
/** Round-robin throttle per sound kind: returns false if `kind` played less than `minGapMs` ago. */
export function gate(kind: string, minGapMs: number): boolean {
  const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastAt.get(kind) ?? -Infinity;
  if (t - prev < minGapMs) return false;
  lastAt.set(kind, t);
  return true;
}

export interface PlayOpts {
  /** Which mixer bus receives the sound (default: effects). */
  bus?: Bus;
  /** -1..1 stereo position. */
  pan?: number;
  /** Peak gain multiplier. */
  gain?: number;
  /** Context time to start at (default: now). */
  at?: number;
  /** Connect here instead of a bus (used by the dialogue voice gate). */
  out?: AudioNode;
}

interface Base extends PlayOpts { dur: number; attack?: number; reverb?: number }

function destination(o: PlayOpts): AudioNode | null {
  if (o.out) return o.out;
  const ctx = audioCtx();
  const b = busGain(o.bus ?? 'sfx');
  if (!ctx || !b) return null;
  if (o.pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan));
    p.connect(b);
    return p;
  }
  return b;
}

function tail(g: GainNode, o: Base, out: AudioNode): void {
  const ctx = audioCtx()!;
  g.connect(out);
  if (o.reverb) {
    const send = ctx.createGain();
    send.gain.value = o.reverb;
    g.connect(send).connect(reverbSend()!);
  }
}

export interface ToneOpts extends PlayOpts {
  freq: number;
  dur: number;
  type?: OscillatorType;
  /** Pitch glides here over the note. */
  slideTo?: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number; slideTo?: number };
  attack?: number;
  reverb?: number;
}

export function tone(o: ToneOpts): void {
  const ctx = audioCtx();
  if (!ctx || active >= MAX_VOICES) return;
  const out = destination(o);
  if (!out) return;
  const t = o.at ?? ctx.currentTime;
  const attack = o.attack ?? 0.004;
  const peak = Math.max(0.0002, o.gain ?? 0.06);
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'triangle';
  osc.frequency.setValueAtTime(Math.max(20, o.freq), t);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), t + attack + o.dur);
  let node: AudioNode = osc;
  if (o.filter) {
    const f = ctx.createBiquadFilter();
    f.type = o.filter.type;
    f.frequency.setValueAtTime(Math.max(20, o.filter.freq), t);
    f.Q.value = o.filter.q ?? 1;
    if (o.filter.slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filter.slideTo), t + attack + o.dur);
    node.connect(f);
    node = f;
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.dur);
  node.connect(g);
  tail(g, o, out);
  active++;
  osc.onended = () => { active--; g.disconnect(); };
  osc.start(t);
  osc.stop(t + attack + o.dur + 0.03);
}

export interface NoiseOpts extends PlayOpts {
  dur: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number; slideTo?: number };
  attack?: number;
  reverb?: number;
}

export function noise(o: NoiseOpts): void {
  const ctx = audioCtx();
  if (!ctx || active >= MAX_VOICES) return;
  const buf = noiseBuffer();
  const out = destination(o);
  if (!buf || !out) return;
  const t = o.at ?? ctx.currentTime;
  const attack = o.attack ?? 0.003;
  const peak = Math.max(0.0002, o.gain ?? 0.05);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  let node: AudioNode = src;
  if (o.filter) {
    const f = ctx.createBiquadFilter();
    f.type = o.filter.type;
    f.frequency.setValueAtTime(Math.max(20, o.filter.freq), t);
    f.Q.value = o.filter.q ?? 1;
    if (o.filter.slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filter.slideTo), t + attack + o.dur);
    node.connect(f);
    node = f;
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.dur);
  node.connect(g);
  tail(g, o, out);
  active++;
  src.onended = () => { active--; g.disconnect(); };
  src.start(t, Math.random() * Math.max(0, buf.duration - 0.2));
  src.stop(t + attack + o.dur + 0.03);
}
