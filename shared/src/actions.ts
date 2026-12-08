import { z } from 'zod';

const str = (max: number) => z.string().trim().min(1).max(max);

export const NewQuestSchema = z.object({
  title: str(60),
  desc: str(300),
  objective: z.discriminatedUnion('type', [
    z.object({ type: z.literal('collect'), item: z.string(), count: z.number().int() }),
    z.object({ type: z.literal('kill'), enemy: z.string(), count: z.number().int() }),
  ]),
  reward: z.object({ gold: z.number(), xp: z.number() }),
});
export type NewQuest = z.infer<typeof NewQuestSchema>;

export const NpcActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('skill_check'), skill: z.enum(['persuade', 'intimidate', 'deceive', 'insight']), dc: z.number().int() }),
  z.object({ type: z.literal('relationship'), delta: z.number().int() }),
  z.object({ type: z.literal('rename'), name: str(20) }),
  z.object({ type: z.literal('remember'), fact: str(160) }),
  z.object({ type: z.literal('give_item'), item: z.string(), count: z.number().int().default(1) }),
  z.object({ type: z.literal('set_price'), item: z.string(), price: z.number().int() }),
  z.object({ type: z.literal('start_quest'), questId: z.string().optional(), newQuest: NewQuestSchema.optional() }),
  z.object({ type: z.literal('complete_quest'), questId: z.string() }),
  z.object({ type: z.literal('become_hostile') }),
  z.object({ type: z.literal('open_shop') }),
]);
export type NpcAction = z.infer<typeof NpcActionSchema>;

export function parseActions(raw: unknown): NpcAction[] {
  if (!Array.isArray(raw)) return [];
  const out: NpcAction[] = [];
  for (const a of raw) {
    const r = NpcActionSchema.safeParse(a);
    if (r.success) out.push(r.data);
  }
  return out;
}

export const BattleOutcomeSchema = z.enum(['none', 'flee', 'surrender', 'enrage', 'weaken']);
export type BattleOutcome = z.infer<typeof BattleOutcomeSchema>;

export interface Roll {
  d20: number;
  mod: number;
  total: number;
}

export interface TalkContext {
  npcId: string;
  message: string;
  tone: string;
  /** "en" or "ar": the language the NPC must answer in. */
  lang?: string;
  rating: string;
  roll: Roll;
  player: { name: string; level: number; hp: number; maxHp: number; gold: number; inventory: string[] };
  npc: { relationship: number; memory: string[]; history: { from: string; text: string }[]; prices: Record<string, number> };
  quests: { id: string; title: string; giver: string; status: string; objective: string; ready: boolean }[];
  availableQuests: { id: string; title: string; desc: string }[];
  flags: string[];
}

export type TalkStreamMsg =
  | { t: 'token'; v: string }
  | { t: 'done'; actions: NpcAction[]; suggestions: string[]; roll: Roll }
  | { t: 'error'; message: string };
