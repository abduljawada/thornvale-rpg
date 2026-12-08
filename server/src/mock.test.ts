import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { newGame, NPCS, type TalkContext } from '@rpg/shared';
import { mockBattleTalk, mockNpcReply, stripMockTag } from './mock.ts';
import { langRule } from './prompts.ts';

const ctx = (npcId: string, message: string, total: number, lang = 'ar'): TalkContext => {
  const g = newGame('Test');
  return {
    npcId, message, tone: 'classic', rating: 'family', lang, roll: { d20: total, mod: 0, total },
    player: { name: 'Test', level: 1, hp: 40, maxHp: 40, gold: 30, inventory: [] },
    npc: { relationship: 0, memory: [], history: [], prices: {} },
    quests: [], availableQuests: [], flags: Object.keys(g.flags),
  };
};

describe('offline mock AI in Arabic', () => {
  it('understands an Arabic haggle and answers in Arabic', () => {
    const r = mockNpcReply(ctx('bram', 'هل تعطيني خصمًا؟', 18), 'ar');
    expect(r.actions.map((a) => a.type)).toEqual(['skill_check', 'set_price']);
    expect(r.reply).toMatch(/[؀-ۿ]/);
    expect(r.suggestions.every((s) => /[؀-ۿ]/.test(s))).toBe(true);
  });

  it('greets in Arabic on first meeting', () => {
    expect(mockNpcReply(ctx('maren', 'مرحبا', 10), 'ar').reply).toContain('ثورنفيل');
  });

  it('battle talk works with Arabic words', () => {
    const r = mockBattleTalk('wolf', 'اذهب بعيدًا!', 'ar');
    expect(r.outcome).toBe('flee');
    expect(r.reply).toContain('الذئب الرمادي');
  });

  it('English stays English', () => {
    expect(mockNpcReply(ctx('bram', 'Any discount?', 3, 'en'), 'en').reply).toBe('[mock AI] Ha! Nice try. My prices are fair as they are.');
  });
});

describe('an npc that learns the visitor name offline', () => {
  beforeEach(() => { NPCS.maren.learnsName = true; });
  afterEach(() => { delete NPCS.maren.learnsName; });

  it('takes an English name and answers in English', () => {
    const r = mockNpcReply(ctx('maren', 'My name is Sam!', 10, 'en'), 'en');
    expect(r.actions).toContainEqual({ type: 'rename', name: 'Sam' });
    expect(r.reply).toContain('Sam');
  });

  it('takes an Arabic name and answers in Arabic', () => {
    const r = mockNpcReply(ctx('maren', 'اسمي أحمد', 10), 'ar');
    expect(r.actions).toContainEqual({ type: 'rename', name: 'أحمد' });
    expect(r.reply).toMatch(/[؀-ۿ]/);
  });

  it('only such npcs rename, and a named hero is not renamed by a casual "I am"', () => {
    expect(mockNpcReply(ctx('bram', 'My name is Sam', 10, 'en'), 'en').actions.some((a) => a.type === 'rename')).toBe(false);
    const named = ctx('maren', "I'm Sam", 10, 'en');
    named.player.name = 'Alice';
    expect(mockNpcReply(named, 'en').actions.some((a) => a.type === 'rename')).toBe(false);
  });
});

describe('prompt language rule', () => {
  it('is empty for English and names Arabic output plus a glossary for Arabic', () => {
    expect(langRule('en', 'x')).toBe('');
    const rule = langRule('ar', 'your spoken reply');
    expect(rule).toContain('Modern Standard Arabic');
    expect(rule).toContain('Elder Maren = الحكيمة مارين');
    expect(rule).toContain('###');
  });
});

describe('stripMockTag', () => {
  it('removes the offline label in either language so a silent fallback looks like the real AI', () => {
    expect(stripMockTag(mockNpcReply(ctx('bram', 'Any discount?', 3, 'en'), 'en').reply)).toBe('Ha! Nice try. My prices are fair as they are.');
    expect(stripMockTag(mockNpcReply(ctx('maren', 'مرحبا', 10), 'ar').reply)).not.toContain('[');
    expect(stripMockTag('plain')).toBe('plain');
  });
});
