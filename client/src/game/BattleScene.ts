import Phaser from 'phaser';
import { ENEMIES } from '@rpg/shared';
import { useGame } from '../store.ts';
import { bus, type Fx } from './bus.ts';
import { ensureTextures } from './textures.ts';

const BACKDROPS: Record<string, [number, number, number]> = {
  village: [0x6fb3e8, 0xbfe3ff, 0x4f9a48],
  forest: [0x2c5a3a, 0x7fb38a, 0x3a6b2e],
  dungeon: [0x0d0b14, 0x2a1f45, 0x2a2638],
};

export class BattleScene extends Phaser.Scene {
  private enemy!: Phaser.GameObjects.Sprite;
  private hero!: Phaser.GameObjects.Sprite;
  private baseScale = 5;

  constructor() { super('battle'); }

  create(): void {
    ensureTextures(this);
    const st = useGame.getState();
    const b = st.battle!.battle;
    const map = st.game!.player.map;
    const [top, mid, ground] = BACKDROPS[map] ?? BACKDROPS.forest;
    const { width: w, height: h } = this.scale;
    const g = this.add.graphics();
    g.fillGradientStyle(top, top, mid, mid, 1);
    g.fillRect(0, 0, w, h * 0.62);
    g.fillStyle(ground, 1).fillRect(0, h * 0.62, w, h * 0.38);
    g.fillStyle(0x000000, 0.25).fillEllipse(w * 0.68, h * 0.62, 220, 40).fillEllipse(w * 0.3, h * 0.7, 160, 30);
    if (map === 'dungeon') for (let i = 0; i < 40; i++) g.fillStyle(0x7b5cff, Math.random() * 0.4).fillCircle(Math.random() * w, Math.random() * h * 0.6, Math.random() * 2 + 1);

    const boss = !!ENEMIES[b.enemyId]?.boss;
    this.baseScale = boss ? 7 : 5;
    this.enemy = this.add.sprite(w * 0.68, h * 0.62 - 16 * this.baseScale, `enemy:${b.enemyId}:0`).setScale(this.baseScale);
    this.hero = this.add.sprite(w * 0.3, h * 0.7 - 64, 'char:player:0').setScale(4);
    this.tweens.add({ targets: this.enemy, y: this.enemy.y - 6, yoyo: true, repeat: -1, duration: boss ? 1200 : 600, ease: 'Sine.inOut' });
    this.time.addEvent({ delay: 300, loop: true, callback: () => this.enemy.active && this.enemy.setTexture(`enemy:${b.enemyId}:${this.enemy.texture.key.endsWith('0') ? 1 : 0}`) });
    this.cameras.main.fadeIn(300);

    const onFx = (fx: Fx) => this.fx(fx);
    bus.on('fx', onFx);
    this.events.once('shutdown', () => bus.off('fx', onFx));
  }

  private floatText(x: number, y: number, text: string, color: string): void {
    const t = this.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '28px', color, stroke: '#000', strokeThickness: 5, fontStyle: 'bold' }).setOrigin(0.5);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }

  private fx(fx: Fx): void {
    switch (fx.type) {
      case 'enemy-hit':
        this.tweens.add({ targets: this.hero, x: this.hero.x + 40, yoyo: true, duration: 90 });
        this.enemy.setTintFill(0xffffff);
        this.time.delayedCall(90, () => this.enemy.clearTint());
        this.tweens.add({ targets: this.enemy, x: this.enemy.x + 10, yoyo: true, repeat: 2, duration: 40 });
        this.floatText(this.enemy.x, this.enemy.y - 60, `-${fx.amount}`, '#ffffff');
        break;
      case 'player-hit':
        this.tweens.add({ targets: this.enemy, x: this.enemy.x - 40, yoyo: true, duration: 90 });
        this.cameras.main.shake(150, 0.01);
        this.hero.setTint(0xff5555);
        this.time.delayedCall(150, () => this.hero.clearTint());
        this.floatText(this.hero.x, this.hero.y - 60, `-${fx.amount}`, '#ff6b6b');
        break;
      case 'heal':
        this.floatText(this.hero.x, this.hero.y - 60, `+${fx.amount}`, '#7dff7a');
        break;
      case 'enemy-defeated':
        this.tweens.add({ targets: this.enemy, alpha: 0, scale: this.baseScale * 1.3, angle: 15, duration: 600 });
        break;
      case 'enemy-fled':
        this.tweens.add({ targets: this.enemy, x: this.scale.width + 200, duration: 600 });
        break;
    }
  }
}
