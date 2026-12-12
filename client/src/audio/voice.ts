/**
 * Character voices: short synthesized vowel blips in a per-character register,
 * fed by the streaming dialogue text (and by speech bubbles in the world).
 * Language-neutral, so English and Arabic both "speak".
 */
import { audioCtx, busGain, isEnabled, log } from './engine.ts';
import { speakTimes, vowelShape } from './curves.ts';
import { tone } from './synth.ts';

export type Timbre = 'warm' | 'gruff' | 'crisp' | 'soft' | 'sly' | 'beast' | 'ooze' | 'undead' | 'royal';

export interface VoiceProfile { base: number; formant: number; timbre: Timbre; rate: number }

const NPC_VOICES: Record<string, VoiceProfile> = {
  maren: { base: 180, formant: 900, timbre: 'warm', rate: 0.95 },
  bram: { base: 140, formant: 780, timbre: 'gruff', rate: 1 },
  hale: { base: 200, formant: 1100, timbre: 'crisp', rate: 1.1 },
  wren: { base: 270, formant: 1400, timbre: 'soft', rate: 0.9 },
  finn: { base: 215, formant: 1200, timbre: 'sly', rate: 1.15 },
};

const ENEMY_VOICES: Record<string, VoiceProfile> = {
  slime: { base: 120, formant: 500, timbre: 'ooze', rate: 0.7 },
  wolf: { base: 160, formant: 700, timbre: 'beast', rate: 0.8 },
  goblin: { base: 300, formant: 1400, timbre: 'sly', rate: 1.3 },
  skeleton: { base: 190, formant: 900, timbre: 'undead', rate: 0.7 },
  bandit: { base: 215, formant: 1200, timbre: 'sly', rate: 1.15 },
  hollow_king: { base: 90, formant: 600, timbre: 'royal', rate: 0.6 },
};

const DEFAULT_VOICE: VoiceProfile = { base: 200, formant: 1000, timbre: 'warm', rate: 1 };

export const voiceForNpc = (id: string): VoiceProfile => NPC_VOICES[id] ?? DEFAULT_VOICE;
export const voiceForEnemy = (id: string): VoiceProfile => ENEMY_VOICES[id] ?? DEFAULT_VOICE;

/** One syllable: a pitched blip shaped by the character's pseudo-vowel, plus a formant harmonic. */
function blip(p: VoiceProfile, char: string, at: number, out: AudioNode, volume = 1): void {
  if (!isEnabled()) return;
  const [f1, f2] = vowelShape(char);
  const pitch = p.base * (0.94 + Math.random() * 0.12);
  const formant = p.formant * f1;
  const peak = 0.09 * volume;
  switch (p.timbre) {
    case 'warm':
      tone({ freq: pitch, dur: 0.055, type: 'triangle', gain: peak, at, out, filter: { type: 'lowpass', freq: formant * 2.2 } });
      break;
    case 'gruff':
      tone({ freq: pitch, dur: 0.06, type: 'sawtooth', gain: peak, at, out, filter: { type: 'lowpass', freq: formant * 1.4 } });
      break;
    case 'crisp':
      tone({ freq: pitch, dur: 0.045, type: 'square', gain: peak * 0.7, at, out, filter: { type: 'bandpass', freq: formant, q: 2 } });
      break;
    case 'soft':
      tone({ freq: pitch, dur: 0.07, type: 'sine', gain: peak, at, out, filter: { type: 'lowpass', freq: formant * 2.6 } });
      break;
    case 'sly':
      tone({ freq: pitch, dur: 0.06, type: 'triangle', slideTo: pitch * 1.08, gain: peak, at, out, filter: { type: 'bandpass', freq: formant * 1.4, q: 1.5 } });
      break;
    case 'beast':
      tone({ freq: pitch, dur: 0.08, type: 'sawtooth', slideTo: pitch * 0.7, gain: peak, at, out, filter: { type: 'lowpass', freq: formant * 0.8 } });
      break;
    case 'ooze':
      tone({ freq: pitch, dur: 0.09, type: 'sine', slideTo: pitch * 1.3, gain: peak, at, out, filter: { type: 'lowpass', freq: formant } });
      break;
    case 'undead':
      tone({ freq: pitch, dur: 0.09, type: 'triangle', gain: peak, at, out, filter: { type: 'bandpass', freq: formant * 0.7, q: 4 } });
      break;
    case 'royal':
      tone({ freq: pitch, dur: 0.11, type: 'square', gain: peak * 0.7, at, out, filter: { type: 'lowpass', freq: formant * 1.2 }, reverb: 0.4 });
      break;
  }
  tone({ freq: pitch * 2, dur: 0.03, type: 'sine', gain: peak * 0.4, at, out, filter: { type: 'bandpass', freq: formant * f2, q: 4 } });
  log('voice.blip');
}

export interface Utterance { feed(text: string): void; cancel(): void }
let activeUtterance: Utterance | null = null;

/**
 * Starts a speaking session for one reply. Text is fed as it streams; each
 * utterance gets its own gate so closing the dialogue cuts the remaining blips.
 */
export function startUtterance(p: VoiceProfile): Utterance {
  activeUtterance?.cancel();
  const ctx = audioCtx();
  const bus = busGain('voice');
  const gateNode = ctx && bus ? ctx.createGain() : null;
  gateNode?.connect(bus!);
  let cursor = 0;
  let nextAt = ctx?.currentTime ?? 0;
  let cancelled = false;
  const u: Utterance = {
    feed(text: string) {
      if (!ctx || !gateNode || cancelled) { cursor = text.length; return; }
      if (text.length < cursor) cursor = 0;
      const chunk = text.slice(cursor);
      cursor = text.length;
      const start = Math.max(ctx.currentTime, nextAt);
      const times = speakTimes(chunk, start, p.rate);
      const horizon = ctx.currentTime + 2.5;
      for (const { at, char } of times) {
        if (at > horizon) break;
        blip(p, char, at, gateNode);
      }
      if (times.length) nextAt = times[times.length - 1].at + 0.05 / p.rate;
    },
    cancel() {
      cancelled = true;
      if (gateNode && ctx) {
        gateNode.gain.cancelScheduledValues(ctx.currentTime);
        gateNode.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        setTimeout(() => gateNode.disconnect(), 250);
      }
      if (activeUtterance === u) activeUtterance = null;
    },
  };
  activeUtterance = u;
  return u;
}

/** Cuts any speech still scheduled (closing a dialogue, leaving a map). */
export function cancelVoice(): void {
  activeUtterance?.cancel();
  activeUtterance = null;
}

/** A short spoken phrase right now: barks, greetings and combat replies. */
export function voiceSay(p: VoiceProfile, text: string, opts: { volume?: number } = {}): void {
  const ctx = audioCtx();
  const out = busGain('voice');
  if (!ctx || !out || !isEnabled()) return;
  const times = speakTimes(text, ctx.currentTime, p.rate, 3).slice(0, 8);
  for (const { at, char } of times) blip(p, char, at, out, opts.volume ?? 1);
  if (!times.length) log('voice.hush');
}
