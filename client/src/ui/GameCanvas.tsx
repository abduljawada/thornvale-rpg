import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { isRtl } from '@rpg/shared';
import { cancelVoice, stopAmbience } from '../audio/index.ts';
import { WorldScene } from '../game/WorldScene.ts';
import { useGame } from '../store.ts';

/** Hosts the Phaser game; combat happens inside the world scene, so only map changes, loads and language changes restart it. */
export function GameCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let game: Phaser.Game | null = null;
    let unsub = () => {};
    let onResize = () => {};
    // Canvas text is drawn once, so the Arabic web font must be loaded before Phaser draws any labels.
    loadCanvasFont().then(() => {
      if (cancelled) return;
      const parent = ref.current!;
      const dpr = () => Math.max(1, window.devicePixelRatio || 1);
      const g = new Phaser.Game({
        type: Phaser.AUTO,
        parent,
        pixelArt: true,
        backgroundColor: '#000000',
        // Render at device resolution: the backing store is dpr times the CSS size while the
        // ScaleManager zoom (1/dpr) keeps the CSS size, so on hi-DPI screens text and art are as
        // sharp as the DOM UI instead of being upscaled by the browser.
        scale: {
          mode: Phaser.Scale.NONE,
          width: Math.floor(parent.clientWidth * dpr()),
          height: Math.floor(parent.clientHeight * dpr()),
          zoom: 1 / dpr(),
        },
        scene: [WorldScene],
      });
      game = g;
      onResize = () => {
        // resize() first: setZoom() only re-applies the canvas CSS size on its own refresh.
        g.scale.resize(Math.floor(parent.clientWidth * dpr()), Math.floor(parent.clientHeight * dpr()));
        g.scale.setZoom(1 / dpr());
      };
      window.addEventListener('resize', onResize);
      unsub = useGame.subscribe((s, prev) => {
        if (!s.game || !prev.game) return;
        const world = g.scene.getScene('world');
        if (s.game.player.map !== prev.game.player.map) world.time.delayedCall(150, () => world.scene.restart());
        else if (s.loadSeq !== prev.loadSeq || s.game.createdAt !== prev.game.createdAt) world.scene.restart();
        else if (s.settings.lang !== prev.settings.lang) loadCanvasFont().then(() => world.scene.restart());
      });
      (window as any).__game = g;
    });
    return () => { cancelled = true; window.removeEventListener('resize', onResize); unsub(); game?.destroy(true); cancelVoice(); stopAmbience(); };
  }, []);
  return <div ref={ref} className="canvas" />;
}

/** Waits (at most 1.5 s) for the Arabic font so NPC labels are not drawn in a fallback font. */
function loadCanvasFont(): Promise<unknown> {
  if (!isRtl() || !document.fonts) return Promise.resolve();
  const sample = 'ثورنفيل';
  const load = Promise.all([document.fonts.load(`10px 'Noto Kufi Arabic'`, sample), document.fonts.load(`bold 16px 'Noto Kufi Arabic'`, sample)]);
  return Promise.race([load, new Promise((ok) => setTimeout(ok, 1500))]).catch(() => undefined);
}
