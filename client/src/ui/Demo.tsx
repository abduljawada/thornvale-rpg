import { useCallback, useEffect, useMemo } from 'react';
import { t, type Lang } from '@rpg/shared';
import { DEMO, qrDataUrl } from '../demo.ts';
import { useGame } from '../store.ts';

const ACTIVITY = ['pointerdown', 'pointermove', 'wheel', 'touchstart'] as const;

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

/** Demo mode only: the reset hotkey and the idle auto-reset. Renders nothing otherwise. */
export function DemoLayer() {
  /** Idle drops the next visitor straight into a fresh English game, with the greeter ready to talk. */
  const enterGame = useCallback(() => {
    const st = useGame.getState();
    if (st.settings.lang !== 'en') st.setSettings({ lang: 'en' });
    st.newGame('');
  }, []);
  useEffect(() => {
    if (!DEMO.enabled) return;
    let timer = 0;
    const arm = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => { useGame.getState().resetForNextVisitor('en'); enterGame(); }, DEMO.idleMs);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === DEMO.resetKey) {
        e.preventDefault();
        e.stopPropagation();
        useGame.getState().resetForNextVisitor('en');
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
  }, [enterGame]);
  return null;
}
