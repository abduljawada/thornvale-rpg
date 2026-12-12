import { describe, expect, it } from 'vitest';
import { clampVolumes, DEFAULT_VOLUMES, falloff, isSpeakable, panFor, speakTimes, stepMaterial, vowelShape } from './curves.ts';

describe('volumes', () => {
  it('fills missing keys with defaults', () => {
    expect(clampVolumes(undefined)).toEqual(DEFAULT_VOLUMES);
    expect(clampVolumes({ sfx: 0.25 })).toEqual({ ...DEFAULT_VOLUMES, sfx: 0.25 });
  });
  it('clamps old or hand-edited saves to 0..1', () => {
    expect(clampVolumes({ master: 4, ambience: -1, sfx: Number.NaN, voice: 0.5 })).toEqual({ master: 1, ambience: 0, sfx: 0, voice: 0.5 });
  });
});

describe('falloff', () => {
  it('is full volume at the source and silent at the edge', () => {
    expect(falloff(0)).toBe(1);
    expect(falloff(220)).toBe(0);
    expect(falloff(999)).toBe(0);
  });
  it('drops monotonically in between', () => {
    const a = falloff(30), b = falloff(90), c = falloff(160);
    expect(a).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(c);
    expect(c).toBeGreaterThan(0);
  });
});

describe('panFor', () => {
  it('puts the listener at the center', () => expect(panFor(100, 100)).toBe(0));
  it('keeps something far to the left on the left, but never fully one-sided', () => {
    expect(panFor(-999, 0)).toBe(-0.8);
    expect(panFor(999, 0)).toBe(0.8);
    expect(panFor(120, 0)).toBeGreaterThan(0);
  });
});

describe('speakTimes', () => {
  it('only speaks letters and digits', () => {
    expect(isSpeakable('a')).toBe(true);
    expect(isSpeakable('ث')).toBe(true);
    expect(isSpeakable('7')).toBe(true);
    expect(isSpeakable('.')).toBe(false);
    expect(isSpeakable(' ')).toBe(false);
  });
  it('emits every other speakable character', () => {
    const times = speakTimes('abcdef', 1, 1, 2);
    expect(times.map((x) => x.char)).toEqual(['a', 'c', 'e']);
    expect(times[0].at).toBe(1);
    expect(times[1].at).toBeGreaterThan(times[0].at);
  });
  it('pauses longer after a sentence than after a comma', () => {
    const sentence = speakTimes('aa. bb', 0, 1, 1);
    const comma = speakTimes('aa, bb', 0, 1, 1);
    const gapSentence = sentence[2].at - sentence[1].at;
    const gapComma = comma[2].at - comma[1].at;
    expect(gapSentence).toBeGreaterThan(gapComma);
  });
  it('gives a stable pseudo-vowel per character', () => {
    expect(vowelShape('a')).toEqual(vowelShape('a'));
    expect(vowelShape('a')).not.toEqual(vowelShape('e'));
  });
});

describe('stepMaterial', () => {
  it('maps the map tiles to footstep materials', () => {
    expect(stepMaterial('.')).toBe('grass');
    expect(stepMaterial(',')).toBe('dirt');
    expect(stepMaterial('~')).toBe('water');
    expect(stepMaterial('=')).toBe('stone');
    expect(stepMaterial('#')).toBe('stone');
    expect(stepMaterial('d')).toBe('wood');
  });
  it('lets a surface override the tile', () => {
    expect(stepMaterial('.', 'water')).toBe('water');
    expect(stepMaterial('~', 'ice')).toBe('stone');
  });
});
