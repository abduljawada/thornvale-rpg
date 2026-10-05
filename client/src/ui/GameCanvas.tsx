import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { WorldScene } from '../game/WorldScene.ts';
import { useGame } from '../store.ts';

/** Hosts the Phaser game; combat happens inside the world scene, so only map changes and loads restart it. */
export function GameCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current!,
      pixelArt: true,
      backgroundColor: '#000000',
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      scene: [WorldScene],
    });
    const unsub = useGame.subscribe((s, prev) => {
      if (!s.game || !prev.game) return;
      const world = game.scene.getScene('world');
      if (s.game.player.map !== prev.game.player.map) world.time.delayedCall(150, () => world.scene.restart());
      else if (s.loadSeq !== prev.loadSeq || s.game.createdAt !== prev.game.createdAt) world.scene.restart();
    });
    (window as any).__game = game;
    return () => { unsub(); game.destroy(true); };
  }, []);
  return <div ref={ref} className="canvas" />;
}
