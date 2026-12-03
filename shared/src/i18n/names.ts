import { ABILITY_NAMES, ENEMIES, ITEMS, MAIN_QUEST, MAPS, NPCS, PROP_KINDS, SKILLS_DEF, VERB_NAMES } from '../data.ts';
import type { Ability, QuestDef } from '../types.ts';
import { getLang, type Lang } from './state.ts';

/**
 * Localized names and descriptions for game data. `data.ts` stays English (the AI prompts and tests use it);
 * these tables add Arabic, keyed by id, and fall back to the English field.
 * Arabic enemy and prop names are definite ("الذئب الرمادي") so they read naturally inside sentences.
 */

interface ArItem { name: string; def: string; desc: string }
export const AR_ITEMS: Record<string, ArItem> = {
  bread: { name: 'خبز', def: 'الخبز', desc: 'يستعيد 8 نقاط صحة.' },
  potion: { name: 'جرعة شفاء', def: 'جرعة الشفاء', desc: 'تستعيد 25 نقطة صحة.' },
  ether: { name: 'إكسير', def: 'الإكسير', desc: 'يستعيد 10 نقاط مانا.' },
  wooden_sword: { name: 'سيف خشبي', def: 'السيف الخشبي', desc: '+2 هجوم. أفضل من القبضتين.' },
  iron_sword: { name: 'سيف حديدي', def: 'السيف الحديدي', desc: '+5 هجوم.' },
  steel_sword: { name: 'سيف فولاذي', def: 'السيف الفولاذي', desc: '+9 هجوم.' },
  leather_armor: { name: 'درع جلدي', def: 'الدرع الجلدي', desc: '+2 دفاع.' },
  chain_mail: { name: 'درع زرد', def: 'درع الزرد', desc: '+5 دفاع.' },
  torch: { name: 'مشعل', def: 'المشعل', desc: 'جذوة مشتعلة. ارمه لتضرم النار في الأشياء.' },
  lamp_oil: { name: 'زيت مصباح', def: 'زيت المصباح', desc: 'قارورة زيت. ارمها لتصنع بركة زلقة قابلة للاشتعال.' },
  water_flask: { name: 'قارورة ماء', def: 'قارورة الماء', desc: 'تطفئ النار وتبلل الأشياء.' },
  slime_gel: { name: 'هلام لزج', def: 'الهلام اللزج', desc: 'لزج. يحبه العشّابون.' },
  wolf_pelt: { name: 'فرو ذئب', def: 'فرو الذئب', desc: 'فرو رمادي دافئ.' },
  goblin_totem: { name: 'تميمة غوبلن', def: 'تميمة الغوبلن', desc: 'تمثال صغير منحوت بخشونة.' },
  glowshroom: { name: 'فطر مضيء', def: 'الفطر المضيء', desc: 'يتوهج بزرقة خافتة.' },
  elder_amulet: { name: 'قلادة الحكيمة', def: 'قلادة الحكيمة', desc: '+3 دفاع. تصدّ لعنة الأجوف.' },
  hollow_crown: { name: 'تاج الأجوف', def: 'تاج الأجوف', desc: 'التاج الملعون للملك الأجوف.' },
};

export const AR_ENEMIES: Record<string, string> = {
  slime: 'الهلام الأخضر',
  wolf: 'الذئب الرمادي',
  goblin: 'الغوبلن المُغير',
  skeleton: 'هيكل السرداب',
  bandit: 'فين الماكر',
  hollow_king: 'الملك الأجوف',
};

interface ArNpc { name: string; title: string; greeting: string; goals: string; secret: string }
export const AR_NPCS: Record<string, ArNpc> = {
  layla: {
    name: 'ليلى', title: 'الشاعرة الجوّالة',
    greeting: 'وجه جديد! رائع، أنشودتي كانت تنتظر بطلًا. أخبرني أي شيء يا صديقي: اسمك، سرًّا، حلمًا، أو طعامك المفضّل، وسأحوّله إلى أسطورة!',
    goals: 'أبحث عن بطل يستحق أنشودة، وأريد أن أشهد سقوط الملك الأجوف.',
    secret: 'غنّيتُ يومًا في بلاط الملك الأجوف، وما زلت أذكر اللحن الذي ختم عليه.',
  },
  maren: {
    name: 'الحكيمة مارين', title: 'حكيمة القرية',
    greeting: 'آه، وجه جديد في ثورنفيل. الريح باردة هذه الأيام يا مسافر.',
    goals: 'أبحث عن شخص شجاع بما يكفي لإيقاف الملك الأجوف في السرداب وراء غابة الهمس.',
    secret: 'ختمتُ على الملك الأجوف قبل أربعين عامًا، والختم يضعف الآن لأنني أشيخ.',
  },
  bram: {
    name: 'برام', title: 'المتجر العام',
    greeting: 'أهلًا أهلًا يا صديقي! أجود البضائع في هذا الجانب من الجبال!',
    goals: 'أريد الربح، وأحتاج فراء الذئاب قبل حلول الشتاء.',
    secret: 'أشتري البضائع سرًّا من فين الماكر، قاطع الطريق.',
  },
  tilda: {
    name: 'تيلدا', title: 'الحدّادة',
    greeting: 'همف. تحتاج شيئًا يُطرَق، أم جئت لتحدّق في السندان فحسب؟',
    goals: 'أريد صنع نصل أسطوري؛ أحتاج تمائم الغوبلن للسبيكة التي أجرّبها.',
    secret: 'أخاف من الظلام، ولم أغادر القرية قط.',
  },
  odo: {
    name: 'أودو', title: 'صاحب النُّزُل',
    greeting: 'أوه! ضيف! الغرف دافئة والحساء ساخن. ساخن في الغالب.',
    goals: 'أريد أن يبقى المسافرون بأمان؛ الهلام يسدّ البئر وهذا يقلقني.',
    secret: 'أخفّف الشراب بالماء.',
  },
  hale: {
    name: 'النقيب هيل', title: 'حارس القرية',
    greeting: 'قف. اذكر سبب قدومك إلى ثورنفيل أيها الغريب.',
    goals: 'إبقاء الطريق الشمالي آمنًا من الذئاب والغوبلن.',
    secret: 'فررتُ ذات مرة من معركة، وما زلت أعيش مع ذلك العار.',
  },
  wren: {
    name: 'رين', title: 'العشّابة',
    greeting: 'صه... الفطر نائم. أوه، أنت تراني؟ يا للروعة.',
    goals: 'أجمع الفطر المضيء والهلام اللزج لجرعاتي.',
    secret: 'أسمع الملك الأجوف يهمس في أحلامي.',
  },
  finn: {
    name: 'فين الماكر', title: 'قاطع طريق',
    greeting: 'حسنًا، حسنًا. يوم جميل للتنزّه. مؤسف أمر رسوم الطريق... 20 قطعة ذهبية يا صديقي.',
    goals: 'أن أغتني دون أن يطعنني أحد.',
    secret: 'أعرف نقطة ضعف خفية للملك الأجوف: يخشى أن يُنتزع منه تاجه.',
  },
};

export const AR_MAPS: Record<string, string> = { village: 'قرية ثورنفيل', forest: 'غابة الهمس', dungeon: 'السرداب الأجوف' };

/** Door messages from the generated maps, keyed by their English text. */
export const AR_LOCKED: Record<string, string> = {
  'A cold wind pushes you back. Elder Maren might know what lies inside.': 'ريح باردة تدفعك إلى الخلف. ربما تعرف الحكيمة مارين ما يكمن في الداخل.',
};

export const AR_PROPS: Record<string, { name: string; desc: string }> = {
  wall_torch: { name: 'المشعل الجداري', desc: 'مشعل في حامل حديدي.' },
  brazier: { name: 'المجمرة', desc: 'وعاء حديدي مليء بالجمر الحار.' },
  campfire: { name: 'نار المخيم', desc: 'نار مخيم تطقطق.' },
  oil_barrel: { name: 'برميل الزيت', desc: 'برميل يتخضخض فيه زيت المصابيح.' },
  water_barrel: { name: 'برميل الماء', desc: 'برميل مطر مملوء بالماء.' },
  powder_keg: { name: 'برميل البارود', desc: 'بارود تفجير للغوبلن. أبعده عن اللهب.' },
  chandelier: { name: 'الثريا', desc: 'حلقة حديدية ثقيلة من الشموع، معلّقة بحبل مثبّت في الجدار.' },
  cracked_pillar: { name: 'العمود المتصدّع', desc: 'عمود حجري متداعٍ. دفعة قوية واحدة قد تُسقطه.' },
  crate: { name: 'الصندوق', desc: 'صندوق مؤن خشبي.' },
  bramble: { name: 'أجمة الشوك', desc: 'شجيرات شائكة جافة.' },
};

export const AR_PROP_STATES: Record<string, string> = {
  lit: 'مشتعل', out: 'مطفأ', spilled: 'مقلوب', full: 'ممتلئ', broken: 'مكسور', gone: 'متلاشٍ', hanging: 'معلّق',
  fallen: 'ساقط', standing: 'قائم', collapsed: 'منهار', whole: 'سليم', thick: 'كثيف', cleared: 'مُزال',
};

export const AR_VERBS: Record<string, string> = {
  take: 'أخذ', knock_down: 'إسقاط', extinguish: 'إطفاء', kick_over: 'ركل وقلب', smash: 'تحطيم', push: 'دفع', cut_rope: 'قطع الحبل', cut: 'شقّ الطريق',
};

export const AR_ABILITIES: Record<Ability, { name: string; short: string }> = {
  str: { name: 'القوة', short: 'قوة' },
  dex: { name: 'البراعة', short: 'براعة' },
  con: { name: 'التحمّل', short: 'تحمّل' },
  int: { name: 'الذكاء', short: 'ذكاء' },
  wis: { name: 'الحكمة', short: 'حكمة' },
  cha: { name: 'الجاذبية', short: 'جاذبية' },
};

const EN_TALK_SKILLS: Record<string, string> = { persuade: 'Persuade', intimidate: 'Intimidate', deceive: 'Deceive', insight: 'Insight' };
export const AR_TALK_SKILLS: Record<string, string> = { persuade: 'الإقناع', intimidate: 'الترهيب', deceive: 'الخداع', insight: 'الفطنة' };

export const AR_SKILLS: Record<keyof typeof SKILLS_DEF, { name: string; desc: string }> = {
  power: { name: 'ضربة قوية', desc: 'هجوم قريب مع نرد ضرر إضافي' },
  heal: { name: 'ترميم', desc: 'يشفي 15 + 3 لكل مستوى من الصحة' },
};

export const AR_STATUSES: Record<string, string> = {
  burning: 'مشتعل', prone: 'منبطح', restrained: 'مقيَّد', stunned: 'مذهول', wet: 'مبتلّ', frightened: 'مذعور',
};

export const AR_CAUSES: Record<string, string> = {
  fire: 'نار', explosion: 'انفجار', water: 'ماء', thrown: 'رمية', collapse: 'انهيار', chandelier: 'الثريا', debris: 'حطام',
};

export const AR_TAGS: Record<string, string> = {
  fire_source: 'مصدر نار', light: 'ضوء', wooden: 'خشبي', flammable: 'قابل للاشتعال', liquid: 'سائل', slippery: 'زلق', sticky: 'لزج',
  gooey: 'هلامي', soft: 'ناعم', shiny: 'لامع', goblin_relic: 'أثر غوبلني', glowing: 'متوهّج', plant: 'نبات', mounted: 'مثبّت',
  heavy: 'ثقيل', metal: 'معدني', ash: 'رماد', explosive: 'متفجّر', scorched: 'محترق', hanging: 'معلّق', rope: 'حبل',
  wreckage: 'حطام', stone: 'حجري', cracked: 'متصدّع', cover: 'ساتر', splinters: 'شظايا', thorny: 'شائك', dry: 'جاف',
};

export const AR_MAIN_QUEST = {
  title: 'الملك الأجوف',
  desc: 'تطلب منك الحكيمة مارين دخول السرداب الأجوف وراء غابة الهمس والقضاء على الملك الأجوف.',
};

const ar = (lang?: Lang) => (lang ?? getLang()) === 'ar';

export const itemName = (id: string, lang?: Lang) => (ar(lang) && AR_ITEMS[id]?.name) || ITEMS[id]?.name || id;
/** The item with an article, for use inside sentences ("the torch" / "المشعل"). */
export const itemDef = (id: string, lang?: Lang) => (ar(lang) ? AR_ITEMS[id]?.def : undefined) ?? (ITEMS[id] ? `the ${ITEMS[id].name.toLowerCase()}` : id);
export const itemDesc = (id: string, lang?: Lang) => (ar(lang) && AR_ITEMS[id]?.desc) || ITEMS[id]?.desc || '';
export const enemyName = (id: string, lang?: Lang) => (ar(lang) && AR_ENEMIES[id]) || ENEMIES[id]?.name || id;
export const npcName = (id: string, lang?: Lang) => (ar(lang) && AR_NPCS[id]?.name) || NPCS[id]?.name || id;
export const npcTitle = (id: string, lang?: Lang) => (ar(lang) && AR_NPCS[id]?.title) || NPCS[id]?.title || '';
export const npcGreeting = (id: string, lang?: Lang) => (ar(lang) && AR_NPCS[id]?.greeting) || NPCS[id]?.greeting || '';
export const npcGoals = (id: string, lang?: Lang) => (ar(lang) && AR_NPCS[id]?.goals) || NPCS[id]?.goals || '';
export const npcSecret = (id: string, lang?: Lang) => (ar(lang) && AR_NPCS[id]?.secret) || NPCS[id]?.secret || '';
export const mapName = (id: string, lang?: Lang) => (ar(lang) && AR_MAPS[id]) || MAPS[id]?.name || id;
export const lockedMsg = (msg: string, lang?: Lang) => (ar(lang) && AR_LOCKED[msg]) || msg;
export const propName = (kind: string, lang?: Lang) => (ar(lang) && AR_PROPS[kind]?.name) || PROP_KINDS[kind]?.name || kind;
export const propDesc = (kind: string, lang?: Lang) => (ar(lang) && AR_PROPS[kind]?.desc) || PROP_KINDS[kind]?.desc || '';
export const propStateName = (state: string, lang?: Lang) => (ar(lang) && AR_PROP_STATES[state]) || state;
export const verbName = (verb: string, lang?: Lang) => (ar(lang) && AR_VERBS[verb]) || VERB_NAMES[verb] || verb;
export const abilityName = (a: Ability, lang?: Lang) => (ar(lang) ? AR_ABILITIES[a]?.name : undefined) ?? ABILITY_NAMES[a] ?? a;
export const abilityShort = (a: Ability, lang?: Lang) => (ar(lang) ? AR_ABILITIES[a]?.short : undefined) ?? a.toUpperCase();
export const talkSkillName = (s: string, lang?: Lang) => (ar(lang) && AR_TALK_SKILLS[s]) || EN_TALK_SKILLS[s] || s;
export const skillName = (k: keyof typeof SKILLS_DEF, lang?: Lang) => (ar(lang) ? AR_SKILLS[k]?.name : undefined) ?? SKILLS_DEF[k].name;
export const skillDesc = (k: keyof typeof SKILLS_DEF, lang?: Lang) => (ar(lang) ? AR_SKILLS[k]?.desc : undefined) ?? SKILLS_DEF[k].desc;
export const statusName = (s: string, lang?: Lang) => (ar(lang) && AR_STATUSES[s]) || s;
export const causeName = (c: string, lang?: Lang) => (ar(lang) && AR_CAUSES[c]) || c;
export const tagName = (tag: string, lang?: Lang) => (ar(lang) && AR_TAGS[tag]) || tag;

/** Only the built-in main quest has a translation; AI-generated quests keep the language they were written in. */
export const questTitle = (q: QuestDef, lang?: Lang) => (q.id === MAIN_QUEST.id && ar(lang) ? AR_MAIN_QUEST.title : q.title);
export const questDesc = (q: QuestDef, lang?: Lang) => (q.id === MAIN_QUEST.id && ar(lang) ? AR_MAIN_QUEST.desc : q.desc);
