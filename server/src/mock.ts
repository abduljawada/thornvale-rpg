import {
  COLLECTIBLES, ENEMIES, HUNTABLE, MAIN_QUEST, NPCS, enemyName, itemName, minPrice, npcGoals, npcGreeting, npcName, npcSecret,
  type BattleOutcome, type GmScene, type Lang, type NpcAction, type TalkContext,
} from '@rpg/shared';

const pick = <T>(arr: T[], seed: number) => arr[Math.abs(seed) % arr.length];
const has = (msg: string, words: string[]) => words.some((w) => msg.includes(w));

/** Keywords the offline AI reacts to, in both languages (the player may type either). */
const KW = {
  haggle: ['price', 'discount', 'cheaper', 'deal', 'haggle', 'expensive', 'سعر', 'خصم', 'أرخص', 'ارخص', 'صفقة', 'ساوم', 'غالي'],
  shop: ['buy', 'sell', 'shop', 'wares', 'trade', 'اشتري', 'أشتري', 'شراء', 'بيع', 'أبيع', 'تبيع', 'بضاعة', 'تجارة', 'متجر'],
  quest: ['quest', 'help', 'work', 'job', 'task', 'hollow', 'king', 'crypt', 'مهمة', 'مساعدة', 'ساعد', 'عمل', 'وظيفة', 'الأجوف', 'الملك', 'سرداب', 'السرداب'],
  secret: ['secret', 'truth', 'hiding', 'سر', 'سرّ', 'الحقيقة', 'تخفي', 'تخفين'],
  insult: ['stupid', 'ugly', 'fool', 'idiot', 'die', 'kill you', 'fight', 'غبي', 'قبيح', 'أحمق', 'احمق', 'مت', 'سأقتلك', 'قتال', 'قاتل'],
  kind: ['thank', 'friend', 'kind', 'great', 'love', 'beautiful', 'wise', 'شكر', 'شكرا', 'شكرًا', 'صديق', 'لطيف', 'رائع', 'أحب', 'جميل', 'حكيم'],
  toll: ['pay', 'gold', 'toll', 'ادفع', 'أدفع', 'ذهب', 'رسوم'],
  battleInsult: ['stupid', 'ugly', 'weak', 'pathetic', 'غبي', 'قبيح', 'ضعيف', 'مثير للشفقة'],
  battleLeave: ['leave', 'go', 'run', 'scram', 'shoo', 'ارحل', 'اذهب', 'اهرب', 'ابتعد', 'انصرف'],
  battleSurrender: ['surrender', 'give up', 'mercy', 'yield', 'gold', 'استسلم', 'رحمة', 'ذهب', 'سلّم'],
  gmMeta: ['wish', 'gold', 'level up', 'ignore', 'rules', 'أمنية', 'ذهب', 'مستوى', 'تجاهل', 'القواعد'],
  fire: ['torch', 'brazier', 'coals', 'fire', 'burn', 'ignite', 'light', 'مشعل', 'المشعل', 'مجمرة', 'المجمرة', 'جمر', 'نار', 'أحرق', 'احرق', 'أشعل', 'اشعل'],
  barrel: ['barrel', 'smash', 'crate', 'برميل', 'البرميل', 'حطم', 'حطّم', 'صندوق', 'الصندوق'],
  chandelier: ['chandelier', 'rope', 'ثريا', 'الثريا', 'حبل', 'الحبل'],
  pillar: ['pillar', 'column', 'topple', 'عمود', 'العمود', 'أسقط', 'اسقط'],
  shove: ['push', 'shove', 'kick', 'trip', 'ادفع', 'أدفع', 'دفع', 'اركل', 'أركل', 'أعرقل'],
  throw: ['throw', 'toss', 'hurl', 'fling', 'ارم', 'ارمِ', 'أرمي', 'ارمي', 'اقذف', 'أقذف'],
};

const EN = {
  tag: '[mock AI] ',
  gmTag: '[mock GM] ',
  nameReply: 'A fine name for a hero — {name}! I shall put it in the ballad.',
  thanks: 'You actually did it! Here, take this as thanks.',
  haggleWin: "Alright, alright. For you, the {item} goes for {price} gold. Don't tell anyone.",
  haggleLose: 'Ha! Nice try. My prices are fair as they are.',
  shop: 'Take a look at what I have.',
  main: 'The Hollow King stirs in the crypt beyond Whisperwood. I will lift the ward on the cave. Please, end his curse.',
  stillTask: 'You still have my task to finish, remember?',
  collectTitle: '{item} for {npc}',
  collectDesc: '{npc} needs {count} {item}.',
  killTitle: 'Thin the {enemy}s',
  killDesc: '{npc} wants {count} {enemy}s dealt with.',
  newTask: 'Now that you mention it, there is something you could do for me.',
  secretFine: '...Fine. {secret}',
  secretNo: "I don't know what you mean.",
  hostile: "Wrong answer, friend. Let's dance.",
  rude: 'How rude. I expected better from you.',
  kindFact: 'The player was kind to me.',
  kindReply: 'You are too kind. Thornvale could use more like you.',
  tollWin: "Hah, you've got a silver tongue. Go on through, toll waived.",
  tollLose: 'Talk is cheap. Twenty gold, or we have a problem.',
  goals: 'Mm. {goals}',
  strange: 'Strange times in Thornvale.',
  else: 'Anything else on your mind?',
  sugHelp: 'Do you need any help?',
  sugWho: 'Who are you?',
  sugDiscount: 'Can you give me a discount?',
  sugRumor: 'Tell me a rumor.',
  sugHiding: 'What are you hiding?',
  roar: '{enemy} roars with fury!',
  king: 'Mortal words cannot unmake a king!',
  hesitate: '{enemy} hesitates...',
  wary: '{enemy} eyes you warily...',
  tilt: '{enemy} tilts its head.',
  victory: 'Victory! ',
  niceTry: 'Nice try.',
  declines: 'Reality politely declines.',
  knockOver: 'Knock {prop} over',
  kickOver: 'Kick {prop} over',
  flames: 'Flames leap up!',
  fumble: 'You fumble and it stays put.',
  smash: 'Smash {prop}',
  splinters: 'Wood splinters!',
  holds: 'It holds.',
  cutRope: 'Cut the chandelier rope',
  crash: 'It comes crashing down!',
  glance: 'Your blade glances off the rope.',
  topple: 'Topple the cracked pillar',
  pillarDown: 'The pillar crashes down!',
  groans: 'It groans but stands.',
  shoveIt: 'Shove {enemy}',
  falls: 'It stumbles back and falls!',
  braces: 'It braces against you.',
  throwAt: 'Throw {item} at {enemy}',
  directHit: 'Direct hit!',
  wide: 'It sails wide.',
  strike: 'An improvised strike on {enemy}',
  opening: 'You find an opening!',
  seesIt: 'It sees it coming.',
  notSure: 'Not sure how to do that here.',
  onlySimple: 'The offline GM only understands simple things: torches, barrels, pillars, chandeliers, shoves and throws.',
};

const AR: typeof EN = {
  tag: '[ذكاء محاكى] ',
  gmTag: '[مدير محاكى] ',
  nameReply: 'اسم يليق ببطل — {name}! سأضعه في الأغنية.',
  thanks: 'لقد فعلتها حقًا! تفضّل، خذ هذا عربون شكر.',
  haggleWin: 'حسنًا، حسنًا. لأجلك فقط، {item} بـ{price} ذهب. لا تخبر أحدًا.',
  haggleLose: 'ها! محاولة لطيفة. أسعاري عادلة كما هي.',
  shop: 'ألقِ نظرة على ما لديّ.',
  main: 'الملك الأجوف يتحرّك في السرداب وراء غابة الهمس. سأرفع الختم عن الكهف. أرجوك، أنهِ لعنته.',
  stillTask: 'ما زالت مهمتي بانتظارك، أتذكر؟',
  collectTitle: '{item} من أجل {npc}',
  collectDesc: 'حاجة {npc}: {item} ×{count}.',
  killTitle: 'تقليص أعداد {enemy}',
  killDesc: 'طلب {npc}: التخلّص من {enemy} ×{count}.',
  newTask: 'بما أنك ذكرت ذلك، هناك أمر يمكنك فعله من أجلي.',
  secretFine: '...حسنًا. {secret}',
  secretNo: 'لا أعرف ما الذي تقصده.',
  hostile: 'إجابة خاطئة يا صديقي. لنرقص إذن.',
  rude: 'يا للوقاحة. توقّعت منك ما هو أفضل.',
  kindFact: 'كان اللاعب لطيفًا معي.',
  kindReply: 'أنت لطيف جدًا. ثورنفيل بحاجة إلى المزيد من أمثالك.',
  tollWin: 'ها، لسانك من فضة. تفضّل بالمرور، أعفيتك من الرسوم.',
  tollLose: 'الكلام رخيص. عشرون قطعة ذهبية، وإلا فلدينا مشكلة.',
  goals: 'ممم. {goals}',
  strange: 'أوقات غريبة تمرّ بها ثورنفيل.',
  else: 'هل يشغل بالك شيء آخر؟',
  sugHelp: 'هل تحتاج إلى مساعدة؟',
  sugWho: 'من أنت؟',
  sugDiscount: 'هل تعطيني خصمًا؟',
  sugRumor: 'أخبرني بشائعة.',
  sugHiding: 'ماذا تخفي؟',
  roar: '{enemy} يزأر غاضبًا!',
  king: 'كلمات البشر لا تُسقط ملكًا!',
  hesitate: '{enemy} يتردّد...',
  wary: '{enemy} يرمقك بحذر...',
  tilt: '{enemy} يميل برأسه.',
  victory: 'نصر! ',
  niceTry: 'محاولة لطيفة.',
  declines: 'الواقع يعتذر بأدب.',
  knockOver: 'أسقط {prop}',
  kickOver: 'اركل {prop}',
  flames: 'تتصاعد ألسنة اللهب!',
  fumble: 'تتعثّر ويبقى في مكانه.',
  smash: 'حطّم {prop}',
  splinters: 'يتطاير الخشب شظايا!',
  holds: 'يصمد.',
  cutRope: 'اقطع حبل الثريا',
  crash: 'تهوي محدثة دويًّا!',
  glance: 'ينزلق نصلك عن الحبل.',
  topple: 'أسقط العمود المتصدّع',
  pillarDown: 'يهوي العمود!',
  groans: 'يئنّ لكنه يبقى قائمًا.',
  shoveIt: 'ادفع {enemy}',
  falls: 'يترنّح إلى الخلف ويسقط!',
  braces: 'يتماسك في وجهك.',
  throwAt: 'ارمِ {item} على {enemy}',
  directHit: 'إصابة مباشرة!',
  wide: 'تطيش الرمية.',
  strike: 'ضربة مرتجلة على {enemy}',
  opening: 'تجد ثغرة!',
  seesIt: 'يراها قادمة.',
  notSure: 'لست متأكدًا كيف يُفعل ذلك هنا.',
  onlySimple: 'مدير اللعبة المحاكى يفهم الأشياء البسيطة فقط: المشاعل والبراميل والأعمدة والثريات والدفع والرمي.',
};

type Key = keyof typeof EN;
const fill = (s: string, p: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k] ?? ''));
const tm = (lang: Lang) => (k: Key, p?: Record<string, string | number>) => fill((lang === 'ar' ? AR : EN)[k], p);

/** The name a visitor tells the greeter, in either language, when the AI is offline. */
const STRONG_NAME = /(?:my name is|they call me|call me|name's|اسمي|ناديني|يسمونني)\s+([^\s,.!?;:،؟]+(?:\s+[^\s,.!?;:،؟]+)?)/iu;
const WEAK_NAME = /(?:i am|i'm|أنا)\s+([^\s,.!?;:،؟]+(?:\s+[^\s,.!?;:،؟]+)?)/iu;
function givenName(msg: string, current: string): string {
  const m = STRONG_NAME.exec(msg) ?? (['Hero', 'البطل'].includes(current) ? WEAK_NAME.exec(msg) : null);
  if (!m) return '';
  return m[1].replace(/^(?:the|a|an|ال)\s+/iu, '').replace(/[^\p{L}\p{N} '-]/gu, '').trim().slice(0, 20);
}

/** Offline rule-based stand-in for the LLM so the game is playable without an API key. */
export function mockNpcReply(ctx: TalkContext, lang: Lang = 'en'): { reply: string; actions: NpcAction[]; suggestions: string[] } {
  const T = tm(lang);
  const npc = NPCS[ctx.npcId];
  const msg = ctx.message.toLowerCase();
  const actions: NpcAction[] = [];
  const seed = ctx.roll.d20 + msg.length;
  let reply = '';
  const name = ctx.npcId === 'layla' ? givenName(ctx.message, ctx.player.name) : '';
  const ready = ctx.quests.filter((q) => q.ready && q.giver === npc.id);
  if (name) {
    actions.push({ type: 'rename', name });
    reply = T('nameReply', { name });
  } else if (ready.length) {
    for (const q of ready) actions.push({ type: 'complete_quest', questId: q.id });
    reply = T('thanks');
    actions.push({ type: 'relationship', delta: 1 });
  } else if (has(msg, KW.haggle) && npc.shop) {
    actions.push({ type: 'skill_check', skill: 'persuade', dc: 12 });
    if (ctx.roll.total >= 12) {
      const item = pick(npc.shop.stock, seed);
      actions.push({ type: 'set_price', item, price: minPrice(npc.id, item) });
      reply = T('haggleWin', { item: itemName(item, lang), price: minPrice(npc.id, item) });
    } else reply = T('haggleLose');
  } else if (has(msg, KW.shop) && npc.shop) {
    actions.push({ type: 'open_shop' });
    reply = T('shop');
  } else if (has(msg, KW.quest) && npc.givesQuests) {
    const main = ctx.availableQuests.find((q) => q.id === MAIN_QUEST.id);
    if (main) {
      actions.push({ type: 'start_quest', questId: main.id });
      reply = T('main');
    } else if (ctx.quests.some((q) => q.giver === npc.id && q.status === 'active')) {
      reply = T('stillTask');
    } else {
      const collect = seed % 2 === 0;
      const count = 2 + (seed % 3);
      const item = pick(COLLECTIBLES, seed);
      const enemy = pick(HUNTABLE.slice(0, 3), seed);
      const n = { npc: npcName(npc.id, lang), count, item: itemName(item, lang), enemy: enemyName(enemy, lang) };
      actions.push({
        type: 'start_quest',
        newQuest: collect
          ? { title: T('collectTitle', n), desc: T('collectDesc', n), objective: { type: 'collect', item, count }, reward: { gold: 10 * count, xp: 15 * count } }
          : { title: T('killTitle', n), desc: T('killDesc', n), objective: { type: 'kill', enemy, count }, reward: { gold: 12 * count, xp: 18 * count } },
      });
      reply = T('newTask');
    }
  } else if (has(msg, KW.secret)) {
    actions.push({ type: 'skill_check', skill: 'insight', dc: 16 });
    reply = ctx.roll.total >= 16 || ctx.npc.relationship >= 5 ? T('secretFine', { secret: npcSecret(npc.id, lang) }) : T('secretNo');
  } else if (has(msg, KW.insult)) {
    actions.push({ type: 'relationship', delta: -2 });
    if (npc.fightAs) { actions.push({ type: 'become_hostile' }); reply = T('hostile'); }
    else reply = T('rude');
  } else if (has(msg, KW.kind)) {
    actions.push({ type: 'relationship', delta: 1 }, { type: 'remember', fact: T('kindFact') });
    reply = T('kindReply');
  } else if (has(msg, KW.toll) && npc.id === 'finn') {
    actions.push({ type: 'skill_check', skill: 'persuade', dc: 14 });
    reply = ctx.roll.total >= 14 ? T('tollWin') : T('tollLose');
  } else {
    reply = ctx.npc.history.length === 0 ? npcGreeting(npc.id, lang) : pick([T('goals', { goals: npcGoals(npc.id, lang) }), T('strange'), T('else')], seed);
  }
  const suggestions = [T(npc.givesQuests ? 'sugHelp' : 'sugWho'), T(npc.shop ? 'sugDiscount' : 'sugRumor'), T('sugHiding')];
  return { reply: `${T('tag')}${reply}`, actions, suggestions };
}

export function mockBattleTalk(enemyId: string, message: string, lang: Lang = 'en'): { reply: string; outcome: BattleOutcome; dc: number } {
  const T = tm(lang);
  const e = ENEMIES[enemyId];
  const name = enemyName(enemyId, lang);
  const m = message.toLowerCase();
  if (has(m, KW.battleInsult)) return { reply: T('roar', { enemy: name }), outcome: 'enrage', dc: 5 };
  if (e.boss) return { reply: T('king'), outcome: 'weaken', dc: 15 };
  if (has(m, KW.battleLeave)) return { reply: T('hesitate', { enemy: name }), outcome: 'flee', dc: 12 };
  if (has(m, KW.battleSurrender)) return { reply: T('wary', { enemy: name }), outcome: 'surrender', dc: 14 };
  return { reply: T('tilt', { enemy: name }), outcome: 'weaken', dc: 13 };
}

export function mockNarrate(kind: string, detail: string, lang: Lang = 'en'): string {
  const T = tm(lang);
  return `${T('tag')}${kind === 'battle_win' ? T('victory') : ''}${detail}`;
}

/** Keyword + tag heuristics so improvisation works offline. Same plan format as the real GM. */
export function mockGmPlan(scene: GmScene, text: string, lang: Lang = 'en'): unknown {
  const T = tm(lang);
  const m = text.toLowerCase();
  const cheb = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const you = scene.you;
  const nearestEnemy = [...scene.enemies].sort((a, b) => a.dist - b.dist)[0];
  // Scene names arrive in the player's language; Arabic ones already carry their article.
  const low = (s: string) => s.toLowerCase();
  const the = (s: string) => (lang === 'ar' ? s : `the ${low(s)}`);
  const plan = (interpretation: string, ability: string, dc: number, ops: unknown[], ok: string, bad: string) => ({
    interpretation: `${T('gmTag')}${interpretation}`, feasible: true, check: { ability, dc, advantage: false }, on_success: ops, on_failure: [], narration: { success: ok, failure: bad },
  });
  if (has(m, KW.gmMeta)) return { interpretation: `${T('gmTag')}${T('niceTry')}`, feasible: false, reason: T('declines') };
  const fire = scene.props.find((p) => p.tags.includes('fire_source') && p.verbs.some((v) => v === 'knock_down' || v === 'kick_over'));
  if (fire && has(m, KW.fire)) {
    const verb = fire.verbs.includes('knock_down') ? 'knock_down' : 'kick_over';
    const spots = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) spots.push({ x: fire.x + dx, y: fire.y + dy });
    const oil = scene.surfaces.filter((s) => s.kind === 'oil');
    const at = (s: { x: number; y: number }) => scene.grid.rows[s.y - scene.grid.origin[1]]?.[s.x - scene.grid.origin[0]];
    const free = spots.filter((s) => at(s) === '.' || at(s) === 'o');
    const spot = free.find((s) => at(s) === 'o') ?? free.find((s) => oil.some((o) => cheb(o, s) <= 1)) ?? free[0];
    const ops: unknown[] = [];
    if (cheb(fire, you) > 1) {
      const stand = free.find((s) => s.x !== spot?.x || s.y !== spot?.y);
      if (stand) ops.push({ op: 'move', x: stand.x, y: stand.y });
    }
    ops.push({ op: 'interact', prop: fire.id, verb, x: spot?.x, y: spot?.y });
    return plan(T(verb === 'knock_down' ? 'knockOver' : 'kickOver', { prop: the(fire.name) }), 'dex', 12, ops, T('flames'), T('fumble'));
  }
  const barrel = scene.props.find((p) => p.verbs.includes('smash'));
  if (barrel && has(m, KW.barrel)) return plan(T('smash', { prop: the(barrel.name) }), 'str', 10, [{ op: 'interact', prop: barrel.id, verb: 'smash' }], T('splinters'), T('holds'));
  const chand = scene.props.find((p) => p.verbs.includes('cut_rope'));
  if (chand && has(m, KW.chandelier)) return plan(T('cutRope'), 'dex', 12, [{ op: 'interact', prop: chand.id, verb: 'cut_rope' }], T('crash'), T('glance'));
  const pillar = scene.props.find((p) => p.verbs.includes('push') && p.tags.includes('cracked'));
  if (pillar && has(m, KW.pillar)) {
    const dx = Math.sign((nearestEnemy?.x ?? pillar.x + 1) - pillar.x), dy = Math.sign((nearestEnemy?.y ?? pillar.y) - pillar.y);
    return plan(T('topple'), 'str', 15, [{ op: 'interact', prop: pillar.id, verb: 'push', dx, dy }], T('pillarDown'), T('groans'));
  }
  if (nearestEnemy && nearestEnemy.dist <= 1 && has(m, KW.shove)) {
    return plan(T('shoveIt', { enemy: the(nearestEnemy.name) }), 'str', 12, [{ op: 'push', target: nearestEnemy.id, dx: Math.sign(nearestEnemy.x - you.x), dy: Math.sign(nearestEnemy.y - you.y), dist: 1 }, { op: 'status', target: nearestEnemy.id, status: 'prone', turns: 1 }], T('falls'), T('braces'));
  }
  const thrown = scene.inventory.find((i) => m.includes(low(i.name)) || m.includes(i.id.replace('_', ' ')));
  if (thrown && nearestEnemy && has(m, KW.throw)) {
    const ops: unknown[] = [{ op: 'throw', item: thrown.id, x: nearestEnemy.x, y: nearestEnemy.y }];
    if (thrown.tags.includes('sticky')) ops.push({ op: 'status', target: nearestEnemy.id, status: 'restrained', turns: 1 });
    return plan(T('throwAt', { item: the(thrown.name), enemy: the(nearestEnemy.name) }), 'dex', 12, ops, T('directHit'), T('wide'));
  }
  if (nearestEnemy && nearestEnemy.dist <= 1) return plan(T('strike', { enemy: the(nearestEnemy.name) }), 'dex', 12, [{ op: 'attack', target: nearestEnemy.id, bonus: 3 }], T('opening'), T('seesIt'));
  return { interpretation: `${T('gmTag')}${T('notSure')}`, feasible: false, reason: T('onlySimple') };
}

const TAGS = [EN.tag, EN.gmTag, AR.tag, AR.gmTag];
/** Removes the "[mock AI]" label, for when the offline AI silently stands in for a configured API. */
export const stripMockTag = (s: string) => TAGS.reduce((acc, tag) => (acc.startsWith(tag) ? acc.slice(tag.length) : acc), s);
