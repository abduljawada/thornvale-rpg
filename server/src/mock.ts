import { COLLECTIBLES, ENEMIES, HUNTABLE, ITEMS, MAIN_QUEST, NPCS, minPrice, type BattleOutcome, type NpcAction, type TalkContext } from '@rpg/shared';

const pick = <T>(arr: T[], seed: number) => arr[Math.abs(seed) % arr.length];
const has = (msg: string, words: string[]) => words.some((w) => msg.includes(w));

/** Offline rule-based stand-in for the LLM so the game is playable without an API key. */
export function mockNpcReply(ctx: TalkContext): { reply: string; actions: NpcAction[]; suggestions: string[] } {
  const npc = NPCS[ctx.npcId];
  const msg = ctx.message.toLowerCase();
  const actions: NpcAction[] = [];
  const seed = ctx.roll.d20 + msg.length;
  let reply = '';
  const ready = ctx.quests.filter((q) => q.ready && q.giver === npc.id);
  if (ready.length) {
    for (const q of ready) actions.push({ type: 'complete_quest', questId: q.id });
    reply = 'You actually did it! Here, take this as thanks.';
    actions.push({ type: 'relationship', delta: 1 });
  } else if (has(msg, ['price', 'discount', 'cheaper', 'deal', 'haggle', 'expensive']) && npc.shop) {
    actions.push({ type: 'skill_check', skill: 'persuade', dc: 12 });
    if (ctx.roll.total >= 12) {
      const item = pick(npc.shop.stock, seed);
      actions.push({ type: 'set_price', item, price: minPrice(npc.id, item) });
      reply = `Alright, alright. For you, the ${ITEMS[item].name} goes for ${minPrice(npc.id, item)} gold. Don't tell anyone.`;
    } else reply = 'Ha! Nice try. My prices are fair as they are.';
  } else if (has(msg, ['buy', 'sell', 'shop', 'wares', 'trade']) && npc.shop) {
    actions.push({ type: 'open_shop' });
    reply = 'Take a look at what I have.';
  } else if (has(msg, ['quest', 'help', 'work', 'job', 'task', 'hollow', 'king', 'crypt']) && npc.givesQuests) {
    const main = ctx.availableQuests.find((q) => q.id === MAIN_QUEST.id);
    if (main) {
      actions.push({ type: 'start_quest', questId: main.id });
      reply = 'The Hollow King stirs in the crypt beyond Whisperwood. I will lift the ward on the cave. Please, end his curse.';
    } else if (ctx.quests.some((q) => q.giver === npc.id && q.status === 'active')) {
      reply = 'You still have my task to finish, remember?';
    } else {
      const collect = seed % 2 === 0;
      const count = 2 + (seed % 3);
      const item = pick(COLLECTIBLES, seed);
      const enemy = pick(HUNTABLE.slice(0, 3), seed);
      actions.push({
        type: 'start_quest',
        newQuest: collect
          ? { title: `${ITEMS[item].name} for ${npc.name}`, desc: `${npc.name} needs ${count} ${ITEMS[item].name}.`, objective: { type: 'collect', item, count }, reward: { gold: 10 * count, xp: 15 * count } }
          : { title: `Thin the ${ENEMIES[enemy].name}s`, desc: `${npc.name} wants ${count} ${ENEMIES[enemy].name}s dealt with.`, objective: { type: 'kill', enemy, count }, reward: { gold: 12 * count, xp: 18 * count } },
      });
      reply = 'Now that you mention it, there is something you could do for me.';
    }
  } else if (has(msg, ['secret', 'truth', 'hiding'])) {
    actions.push({ type: 'skill_check', skill: 'insight', dc: 16 });
    reply = ctx.roll.total >= 16 || ctx.npc.relationship >= 5 ? `...Fine. ${npc.secret}` : "I don't know what you mean.";
  } else if (has(msg, ['stupid', 'ugly', 'fool', 'idiot', 'die', 'kill you', 'fight'])) {
    actions.push({ type: 'relationship', delta: -2 });
    if (npc.fightAs) { actions.push({ type: 'become_hostile' }); reply = "Wrong answer, friend. Let's dance."; }
    else reply = 'How rude. I expected better from you.';
  } else if (has(msg, ['thank', 'friend', 'kind', 'great', 'love', 'beautiful', 'wise'])) {
    actions.push({ type: 'relationship', delta: 1 }, { type: 'remember', fact: 'The player was kind to me.' });
    reply = 'You are too kind. Thornvale could use more like you.';
  } else if (has(msg, ['pay', 'gold', 'toll']) && npc.id === 'finn') {
    actions.push({ type: 'skill_check', skill: 'persuade', dc: 14 });
    reply = ctx.roll.total >= 14 ? "Hah, you've got a silver tongue. Go on through, toll waived." : "Talk is cheap. Twenty gold, or we have a problem.";
  } else {
    reply = ctx.npc.history.length === 0 ? npc.greeting : pick([`Mm. ${npc.goals}`, 'Strange times in Thornvale.', 'Anything else on your mind?'], seed);
  }
  const suggestions = [npc.givesQuests ? 'Do you need any help?' : 'Who are you?', npc.shop ? 'Can you give me a discount?' : 'Tell me a rumor.', 'What are you hiding?'];
  return { reply: `[mock AI] ${reply}`, actions, suggestions };
}

export function mockBattleTalk(enemyId: string, message: string): { reply: string; outcome: BattleOutcome; dc: number } {
  const e = ENEMIES[enemyId];
  const m = message.toLowerCase();
  if (has(m, ['stupid', 'ugly', 'weak', 'pathetic'])) return { reply: `${e.name} roars with fury!`, outcome: 'enrage', dc: 5 };
  if (e.boss) return { reply: 'Mortal words cannot unmake a king!', outcome: 'weaken', dc: 15 };
  if (has(m, ['leave', 'go', 'run', 'scram', 'shoo'])) return { reply: `${e.name} hesitates...`, outcome: 'flee', dc: 12 };
  if (has(m, ['surrender', 'give up', 'mercy', 'yield', 'gold'])) return { reply: `${e.name} eyes you warily...`, outcome: 'surrender', dc: 14 };
  return { reply: `${e.name} tilts its head.`, outcome: 'weaken', dc: 13 };
}

export function mockNarrate(kind: string, detail: string): string {
  return `[mock AI] ${kind === 'battle_win' ? 'Victory! ' : ''}${detail}`;
}
