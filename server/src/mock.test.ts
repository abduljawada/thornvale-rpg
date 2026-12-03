import { describe, expect, it } from 'vitest';
import { newGame, type TalkContext } from '@rpg/shared';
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
