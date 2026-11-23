export type Lang = 'en' | 'ar';
export const LANGS: Lang[] = ['en', 'ar'];

let current: Lang = 'en';
export const asLang = (l: unknown): Lang => (l === 'ar' ? 'ar' : 'en');
/** The client sets this from the player's settings; the server passes `lang` explicitly instead. */
export const setLang = (l: Lang) => { current = asLang(l); };
export const getLang = (): Lang => current;
export const isRtl = (l: Lang = current) => l === 'ar';
