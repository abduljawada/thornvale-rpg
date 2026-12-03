import { useEffect, useState } from 'react';
import { t } from '@rpg/shared';
import emblemUrl from '../assets/thornvale-emblem.svg';
import logoUrl from '../assets/thornvale-logo.svg';
import { useGame } from '../store.ts';
import { DemoLayer, DemoQr } from './Demo.tsx';
import { Dialogue } from './Dialogue.tsx';
import { EncounterUi, ImprovCard, PropMenu } from './Encounter.tsx';
import { GameCanvas } from './GameCanvas.tsx';
import { Hud, Toasts } from './Hud.tsx';
import { Panels } from './Panels.tsx';

/** EN / ع switch, shown on the title screen (the Settings menu has the same choice). */
function LangToggle() {
  const { settings, setSettings } = useGame();
  return (
    <div className="lang-toggle" role="group" aria-label={t('ui.language')}>
      <button className={settings.lang === 'en' ? 'on' : ''} lang="en" onClick={() => setSettings({ lang: 'en' })}>English</button>
      <button className={settings.lang === 'ar' ? 'on' : ''} lang="ar" onClick={() => setSettings({ lang: 'ar' })}>العربية</button>
    </div>
  );
}

function Title() {
  const { newGame, load, saves, ai, settings } = useGame();
  const [name, setName] = useState('');
  const list = saves().filter((s) => s.label);
  return (
    <div className="title">
      <div className="title-card">
        <LangToggle />
        {/* The wordmark is Latin, so Arabic shows the crest above the Arabic name instead. */}
        {settings.lang === 'ar'
          ? <h1><img className="title-emblem" src={emblemUrl} alt="" />{t('ui.title')}</h1>
          : <h1><img className="title-logo" src={logoUrl} alt={t('ui.title')} /></h1>}
        <p className="tag">{t('ui.tagline')}</p>
        <form onSubmit={(e) => { e.preventDefault(); newGame(name); }}>
          <input autoFocus placeholder={t('ui.heroName')} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <button className="primary" type="submit">{t('ui.newGame')}</button>
        </form>
        {list.length > 0 && (
          <div className="saves">
            {list.map((s) => <button key={s.slot} onClick={() => load(s.slot)}>{s.slot === 'auto' ? t('ui.continue') : t('ui.slot', { slot: s.slot })} <small>{s.label}</small></button>)}
          </div>
        )}
        <DemoQr />
        <p className={`ai-badge ${ai.mode}`}>{ai.mode === 'openai' ? t('ui.aiOpenai', { model: ai.model ?? '' }) : ai.mode === 'mock' ? t('ui.aiMock') : t('ui.serverOffline')}</p>
      </div>
    </div>
  );
}

function Victory() {
  const { game, dismissVictory } = useGame();
  return (
    <div className="modal-bg">
      <div className="panel victory">
        <h2>{t('ui.victory.title')}</h2>
        <p>{t('ui.victory.text', { name: game?.player.name })}</p>
        <p>{t('ui.victory.stats', { level: game?.player.level, gold: game?.player.gold, quests: Object.values(game?.quests ?? {}).filter((q) => q.status === 'done').length })}</p>
        <button className="primary" onClick={dismissVictory}>{t('ui.victory.keep')}</button>
      </div>
    </div>
  );
}

export function App() {
  const s = useGame();
  useEffect(() => { s.init(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useGame.getState();
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (st.mode === 'title') return;
      const k = e.key.toLowerCase();
      if (st.mode === 'encounter') {
        if (k === 'escape') { if (st.improv) st.closeImprov(); else if (st.propMenu) st.openPropMenu(null); else if (st.tool) st.setTool(null); else if (st.panel) st.setPanel(null); }
        else if (k === 'f' && !st.improv) { e.preventDefault(); st.openImprov(); }
        else if (k === 'i') st.setPanel(st.panel === 'inventory' ? null : 'inventory');
        return;
      }
      if (k === 'escape' && (st.improv || st.propMenu)) { if (st.improv) st.closeImprov(); else st.openPropMenu(null); return; }
      if (k === 'f' && st.mode === 'explore' && !st.improv && !st.panel) { e.preventDefault(); st.openImprov(); return; }
      if (k === 'escape') {
        if (st.panel === 'shop') st.setPanel(null);
        else if (st.mode === 'dialogue') st.closeDialogue();
        else st.setPanel(st.panel ? null : 'menu');
      } else if (st.mode === 'explore') {
        const map: Record<string, any> = { i: 'inventory', q: 'quests', c: 'character', h: 'help' };
        if (map[k]) st.setPanel(st.panel === map[k] ? null : map[k]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (s.mode === 'title' || !s.game) return <><Title /><DemoLayer /></>;
  return (
    <div className="app">
      <DemoLayer />
      <GameCanvas key={s.game.createdAt} />
      {s.mode !== 'encounter' && <Hud />}
      {s.mode === 'dialogue' && <Dialogue />}
      {s.mode === 'encounter' && <EncounterUi />}
      {s.mode !== 'dialogue' && !s.improv && <PropMenu />}
      {s.mode !== 'dialogue' && s.improv && <ImprovCard />}
      <Panels />
      <Toasts />
      {s.victory && <Victory />}
    </div>
  );
}
