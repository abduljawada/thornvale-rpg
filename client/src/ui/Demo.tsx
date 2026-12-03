import { useEffect, useMemo, useState } from 'react';
import { t, type Lang, type MsgKey } from '@rpg/shared';
import emblemUrl from '../assets/thornvale-emblem.svg';
import logoUrl from '../assets/thornvale-logo.svg';
import { DEMO, qrDataUrl } from '../demo.ts';
import { useGame } from '../store.ts';

const ACTIVITY = ['pointerdown', 'pointermove', 'wheel', 'touchstart'] as const;
const PITCH: MsgKey[] = ['demo.pitch1', 'demo.pitch2', 'demo.pitch3'];

/** The "Scan to play at home" QR code, if demo mode has a URL for it. */
export function DemoQr({ lang, className = '' }: { lang?: Lang; className?: string }) {
  const src = useMemo(() => (DEMO.enabled ? qrDataUrl(DEMO.qrUrl) : ''), []);
  if (!src) return null;
  return (
    <figure className={`demo-qr ${className}`}>
      <img src={src} alt={DEMO.qrUrl} />
      <figcaption>{t('demo.qr', {}, lang)}</figcaption>
    </figure>
  );
}

/** Demo mode only: the reset hotkey, the idle auto-reset and the attract screen. Renders nothing otherwise. */
export function DemoLayer() {
  const [attract, setAttract] = useState(false);
  useEffect(() => {
    if (!DEMO.enabled) return;
    let timer = 0;
    const arm = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => { useGame.getState().resetForNextVisitor(); setAttract(true); }, DEMO.idleMs);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === DEMO.resetKey) {
        e.preventDefault();
        e.stopPropagation();
        useGame.getState().resetForNextVisitor();
        setAttract(false);
      }
      arm();
    };
    // Capture phase, so the hotkey works even with focus in a text box.
    window.addEventListener('keydown', onKey, true);
    for (const ev of ACTIVITY) window.addEventListener(ev, arm, { capture: true, passive: true });
    arm();
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      for (const ev of ACTIVITY) window.removeEventListener(ev, arm, { capture: true });
    };
  }, []);
  return attract ? <Attract onDismiss={() => setAttract(false)} /> : null;
}

/** Shown while nobody is playing. Alternates English and Arabic; any key or tap goes to the title screen. */
function Attract({ onDismiss }: { onDismiss: () => void }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 3500);
    // Swallow the key that wakes it, so it does not also type into the hero name box.
    const onKey = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); onDismiss(); };
    window.addEventListener('keydown', onKey, true);
    return () => { clearInterval(id); window.removeEventListener('keydown', onKey, true); };
  }, [onDismiss]);
  const lang: Lang = Math.floor(tick / PITCH.length) % 2 ? 'ar' : 'en';
  return (
    <div className="attract" onClick={(e) => { e.preventDefault(); onDismiss(); }} role="button" aria-label={t('demo.press', {}, 'en')}>
      <div className="attract-card" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        {lang === 'ar'
          ? <h1><img className="title-emblem" src={emblemUrl} alt="" />{t('ui.title', {}, 'ar')}</h1>
          : <h1><img className="title-logo" src={logoUrl} alt={t('ui.title', {}, 'en')} /></h1>}
        <p key={tick} className="attract-pitch">{t(PITCH[tick % PITCH.length], {}, lang)}</p>
        <p className="attract-press">{t('demo.press', {}, lang)}</p>
      </div>
      <DemoQr lang={lang} className="attract-qr" />
    </div>
  );
}
