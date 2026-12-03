import { t } from '@rpg/shared';
import { useGame } from '../store.ts';

/** EN / العربية pair, shown on the title screen (the Settings menu has the same choice). */
export function LangToggle() {
  const { settings, setSettings } = useGame();
  return (
    <div className="lang-toggle" role="group" aria-label={t('ui.language')}>
      <button className={settings.lang === 'en' ? 'on' : ''} lang="en" onClick={() => setSettings({ lang: 'en' })}>English</button>
      <button className={settings.lang === 'ar' ? 'on' : ''} lang="ar" onClick={() => setSettings({ lang: 'ar' })}>العربية</button>
    </div>
  );
}

/** One-tap in-game switch to the other language. It stays visible during dialogue, so visitors can flip mid-conversation. */
export function LangSwitch() {
  const { settings, setSettings } = useGame();
  const other = settings.lang === 'ar' ? 'en' : 'ar';
  return (
    <button className="lang-switch" lang={other} aria-label={t('ui.language')} onClick={() => setSettings({ lang: other })}>
      {t('ui.switchLang')}
    </button>
  );
}
