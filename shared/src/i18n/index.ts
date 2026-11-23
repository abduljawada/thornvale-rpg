import { ar } from './ar.ts';
import { en, type MsgKey } from './en.ts';
import { getLang, type Lang } from './state.ts';

export * from './state.ts';
export * from './names.ts';
export type { MsgKey };
export { en, ar };

/** A message is a template, or plural forms chosen by the `n` param (Intl.PluralRules categories). */
export type Msg = string | (Partial<Record<Intl.LDMLPluralRule, string>> & { other: string });
export type Params = Record<string, string | number | undefined>;

const TABLES: Record<Lang, Record<MsgKey, Msg>> = { en, ar };
const plurals: Partial<Record<Lang, Intl.PluralRules>> = {};

function pick(msg: Msg, n: number | undefined, lang: Lang): string {
  if (typeof msg === 'string') return msg;
  if (n === undefined) return msg.other;
  const rules = (plurals[lang] ??= new Intl.PluralRules(lang));
  return msg[rules.select(n)] ?? msg.other;
}

/** Translates `key`, filling `{name}` placeholders. Falls back to English, then to the key itself. */
export function t(key: MsgKey, params: Params = {}, lang: Lang = getLang()): string {
  const msg = TABLES[lang]?.[key] ?? en[key];
  if (msg === undefined) return key;
  const n = typeof params.n === 'number' ? params.n : undefined;
  return pick(msg, n, lang).replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}

/** "+3" / "-1": a signed number for dice modifiers. */
export const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

/** Joins names with the language's "and". */
export function joinAnd(names: string[], lang: Lang = getLang()): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(lang === 'ar' ? '، ' : ', ')} ${t('and', {}, lang)} ${names[names.length - 1]}`;
}
