import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { BattleScene } from '../game/BattleScene.ts';
import { WorldScene } from '../game/WorldScene.ts';
import { useGame } from '../store.ts';

/** Hosts the Phaser game and switches scenes based on store state. */
export function GameCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current!,
      pixelArt: true,
      backgroundColor: '#000000',
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      scene: [WorldScene, BattleScene],
    });
    const unsub = useGame.subscribe((s, prev) => {
      if (s.mode === 'battle' && prev.mode !== 'battle') {
        game.scene.pause('world');
        game.scene.start('battle');
      } else if (prev.mode === 'battle' && s.mode !== 'battle') {
        game.scene.stop('battle');
        const world = game.scene.getScene('world') as WorldScene;
        const lb = s.lastBattle;
        if (lb?.outcome === 'lose' || s.game?.player.map !== prev.game?.player.map) world.scene.restart();
        else { game.scene.resume('world'); if (lb) world.afterBattle(lb.spawnId, lb.outcome); }
      } else if (s.game && prev.game && s.game.player.map !== prev.game.player.map && s.mode !== 'battle') {
        const world = game.scene.getScene('world');
        world.time.delayedCall(150, () => world.scene.restart());
      } else if (s.game && prev.game && (s.loadSeq !== prev.loadSeq || s.game.createdAt !== prev.game.createdAt)) {
        game.scene.getScene('world').scene.restart();
      }
    });
    (window as any).__game = game;
    return () => { unsub(); game.destroy(true); };
  }, []);
  return <div ref={ref} className="canvas" />;
}
