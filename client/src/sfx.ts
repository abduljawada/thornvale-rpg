let ctx: AudioContext | null = null;
let enabled = true;
export const setSoundEnabled = (on: boolean) => { enabled = on; };

type Kind = 'hit' | 'hurt' | 'coin' | 'level' | 'blip' | 'quest' | 'door' | 'win' | 'lose';
const SEQ: Record<Kind, [number, number, OscillatorType][]> = {
  hit: [[220, 0.06, 'square'], [140, 0.08, 'square']],
  hurt: [[110, 0.12, 'sawtooth']],
  coin: [[880, 0.06, 'square'], [1320, 0.1, 'square']],
  level: [[523, 0.1, 'triangle'], [659, 0.1, 'triangle'], [784, 0.1, 'triangle'], [1046, 0.2, 'triangle']],
  blip: [[660, 0.03, 'square']],
  quest: [[392, 0.1, 'triangle'], [523, 0.15, 'triangle']],
  door: [[180, 0.08, 'triangle'], [240, 0.08, 'triangle']],
  win: [[523, 0.12, 'square'], [659, 0.12, 'square'], [784, 0.25, 'square']],
  lose: [[330, 0.2, 'triangle'], [262, 0.2, 'triangle'], [196, 0.4, 'triangle']],
};

export function sfx(kind: Kind): void {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    let t = ctx.currentTime;
    for (const [freq, dur, type] of SEQ[kind]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur);
      t += dur;
    }
  } catch { /* audio unavailable */ }
}
