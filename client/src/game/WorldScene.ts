import Phaser from 'phaser';
import { availableQuestsFor, ENEMIES, isBlocked, MAIN_QUEST, MAPS, NPCS, questReady } from '@rpg/shared';
import { useGame } from '../store.ts';
import { ensureTextures, TILE, tileKey } from './textures.ts';

interface Mob {
  spr: Phaser.GameObjects.Sprite;
  spawnId: string;
  enemyId: string;
  home: Phaser.Math.Vector2;
  target: Phaser.Math.Vector2 | null;
  nextThink: number;
  stunnedUntil: number;
  boss: boolean;
}

interface NpcView { id: string; spr: Phaser.GameObjects.Sprite; marker: Phaser.GameObjects.Text; label: Phaser.GameObjects.Text }

const SPEED = 130;
const center = (t: number) => t * TILE + TILE / 2;

export class WorldScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private mobs: Mob[] = [];
  private npcs: NpcView[] = [];
  private pickups = new Map<string, Phaser.GameObjects.Image>();
  private prompt!: Phaser.GameObjects.Text;
  private mapId = '';
  private invulnUntil = 0;
  private doorCooldown = 0;
  private lastTile = { x: -1, y: -1 };
  private walkT = 0;
  private markerT = 0;
  private touchTarget: Phaser.Math.Vector2 | null = null;

  constructor() { super('world'); }

  create(): void {
    ensureTextures(this);
    const g = useGame.getState().game!;
    this.mapId = g.player.map;
    const m = MAPS[this.mapId];
    this.mobs = []; this.npcs = []; this.pickups.clear();
    this.cameras.main.setBackgroundColor(this.mapId === 'dungeon' ? '#0d0b14' : '#1f3b1c');

    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) this.add.image(center(x), center(y), tileKey(m.tiles[y][x], x, y)).setDepth(0);
    if (this.mapId === 'dungeon') this.add.rectangle(0, 0, m.width * TILE, m.height * TILE, 0x1a0d33, 0.25).setOrigin(0).setDepth(1);

    for (const p of m.pickups) {
      if (g.pickedUp.includes(p.id)) continue;
      const img = this.add.image(center(p.x), center(p.y), `item:${p.item}`).setScale(0.7).setDepth(2);
      this.tweens.add({ targets: img, y: img.y - 4, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.inOut' });
      this.pickups.set(p.id, img);
    }

    for (const n of Object.values(NPCS)) {
      if (n.map !== this.mapId || g.npcs[n.id]?.defeated) continue;
      const spr = this.add.sprite(center(n.x), center(n.y), `char:${n.id}:0`).setDepth(10 + n.y);
      const label = this.add.text(spr.x, spr.y - 24, n.name, { fontFamily: 'monospace', fontSize: '10px', color: '#fff', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(200).setResolution(2);
      const marker = this.add.text(spr.x, spr.y - 38, '', { fontFamily: 'monospace', fontSize: '16px', color: '#ffd23f', stroke: '#000', strokeThickness: 4, fontStyle: 'bold' }).setOrigin(0.5).setDepth(201).setResolution(2);
      this.tweens.add({ targets: marker, y: marker.y - 4, yoyo: true, repeat: -1, duration: 500 });
      this.npcs.push({ id: n.id, spr, marker, label });
    }

    for (const s of m.spawns) {
      const e = ENEMIES[s.enemy];
      if (e.boss && g.bossesDefeated.includes(s.enemy)) continue;
      const spr = this.add.sprite(center(s.x), center(s.y), `enemy:${s.enemy}:0`).setDepth(10 + s.y).setScale(e.boss ? 1.6 : 1);
      if (e.boss) this.tweens.add({ targets: spr, alpha: 0.75, yoyo: true, repeat: -1, duration: 900 });
      this.mobs.push({ spr, spawnId: s.id, enemyId: s.enemy, home: new Phaser.Math.Vector2(spr.x, spr.y), target: null, nextThink: 0, stunnedUntil: 0, boss: !!e.boss });
    }

    this.player = this.add.sprite(center(g.player.x), center(g.player.y), 'char:player:0').setDepth(10 + g.player.y);
    this.prompt = this.add.text(0, 0, '[E] Talk', { fontFamily: 'monospace', fontSize: '10px', color: '#ffd23f', backgroundColor: '#000a', padding: { x: 3, y: 1 } }).setOrigin(0.5).setDepth(300).setVisible(false).setResolution(2);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, m.width * TILE, m.height * TILE);
    cam.startFollow(this.player, true, 0.15, 0.15);
    cam.setRoundPixels(true);
    const fit = () => cam.setZoom(Phaser.Math.Clamp(Math.round((this.scale.height / 420) * 4) / 4, 1, 2.5));
    fit();
    this.scale.on('resize', fit);
    this.events.once('shutdown', () => this.scale.off('resize', fit));
    cam.fadeIn(250);

    const kb = this.input.keyboard!;
    this.keys = Object.fromEntries(['W', 'A', 'S', 'D', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'E', 'SPACE'].map((k) => [k, kb.addKey(k, false)]));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (useGame.getState().mode !== 'explore' || useGame.getState().panel) return;
      const near = this.npcs.find((n) => Phaser.Math.Distance.Between(n.spr.x, n.spr.y, p.worldX, p.worldY) < 20);
      if (near && Phaser.Math.Distance.Between(near.spr.x, near.spr.y, this.player.x, this.player.y) < 56) return useGame.getState().openDialogue(near.id);
      this.touchTarget = new Phaser.Math.Vector2(p.worldX, p.worldY);
    });
    this.updateMarkers();
  }

  /** Called by the bridge after a battle closes. */
  afterBattle(spawnId: string, outcome: string): void {
    const mob = this.mobs.find((m) => m.spawnId === spawnId);
    const now = this.time.now;
    this.invulnUntil = now + 2000;
    if (spawnId.startsWith('npc_')) {
      const id = spawnId.slice(4);
      const v = this.npcs.find((n) => n.id === id);
      if (v && useGame.getState().game?.npcs[id]?.defeated) { v.spr.destroy(); v.label.destroy(); v.marker.destroy(); this.npcs = this.npcs.filter((n) => n !== v); }
      return;
    }
    if (!mob) return;
    if (outcome === 'win' || outcome === 'spared') {
      this.tweens.add({ targets: mob.spr, alpha: 0, duration: 300, onComplete: () => mob.spr.destroy() });
      this.mobs = this.mobs.filter((m) => m !== mob);
    } else {
      mob.stunnedUntil = now + 3500;
      mob.spr.setPosition(mob.home.x, mob.home.y);
    }
    this.updateMarkers();
  }

  private canStand(x: number, y: number, ignoreNpcs = false): boolean {
    for (const [ox, oy] of [[-7, 4], [7, 4], [-7, 14], [7, 14]]) {
      if (isBlocked(this.mapId, Math.floor((x + ox) / TILE), Math.floor((y + oy) / TILE))) return false;
    }
    if (!ignoreNpcs) for (const n of this.npcs) if (Phaser.Math.Distance.Between(n.spr.x, n.spr.y + 8, x, y + 8) < 16) return false;
    return true;
  }

  private updateMarkers(): void {
    const g = useGame.getState().game;
    if (!g) return;
    for (const n of this.npcs) {
      const ready = Object.values(g.quests).some((q) => q.status === 'active' && g.questDefs[q.id]?.giver === n.id && questReady(g, q.id));
      const main = availableQuestsFor(g, n.id).some((q) => q.id === MAIN_QUEST.id);
      n.marker.setText(ready ? '?' : main ? '!' : '').setColor(ready ? '#7dff7a' : '#ffd23f');
    }
  }

  update(time: number, delta: number): void {
    const st = useGame.getState();
    const dt = delta / 1000;
    const active = st.mode === 'explore' && !st.panel;
    if ((this.markerT += delta) > 500) { this.markerT = 0; this.updateMarkers(); }
    if (!active) { this.prompt.setVisible(false); return; }

    const k = this.keys;
    let vx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let vy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    if (vx || vy) this.touchTarget = null;
    else if (this.touchTarget) {
      const dx = this.touchTarget.x - this.player.x, dy = this.touchTarget.y - this.player.y;
      if (Math.hypot(dx, dy) < 4) this.touchTarget = null;
      else { vx = Math.abs(dx) > 3 ? Math.sign(dx) : 0; vy = Math.abs(dy) > 3 ? Math.sign(dy) : 0; }
    }
    const moving = vx !== 0 || vy !== 0;
    if (moving) {
      const len = Math.hypot(vx, vy);
      const nx = this.player.x + (vx / len) * SPEED * dt;
      const ny = this.player.y + (vy / len) * SPEED * dt;
      let moved = false;
      if (this.canStand(nx, this.player.y)) { this.player.x = nx; moved = true; }
      if (this.canStand(this.player.x, ny)) { this.player.y = ny; moved = true; }
      if (!moved) this.touchTarget = null;
      if (vx) this.player.setFlipX(vx < 0);
      this.walkT += delta;
    }
    this.player.setTexture(`char:player:${moving && Math.floor(this.walkT / 140) % 2 ? 1 : 0}`);
    this.player.setDepth(10 + this.player.y / TILE);

    const tx = Math.floor(this.player.x / TILE), ty = Math.floor((this.player.y + 10) / TILE);
    if (tx !== this.lastTile.x || ty !== this.lastTile.y) {
      this.lastTile = { x: tx, y: ty };
      const m = MAPS[this.mapId];
      if (m.doors.some((d) => d.x === tx && d.y === ty) && time > this.doorCooldown) {
        const ok = st.travel(tx, ty);
        if (!ok) { this.doorCooldown = time + 1500; this.player.y += ty === 0 ? 12 : -12; }
        else { this.cameras.main.fadeOut(150); return; }
      } else if (!isBlocked(this.mapId, tx, ty)) st.setPlayerPos(tx, Math.floor(this.player.y / TILE));
    }

    for (const [id, img] of this.pickups) {
      if (Phaser.Math.Distance.Between(img.x, img.y, this.player.x, this.player.y) < 20 && st.pickup(id)) {
        this.tweens.add({ targets: img, y: img.y - 20, alpha: 0, duration: 300, onComplete: () => img.destroy() });
        this.pickups.delete(id);
      }
    }

    let nearest: NpcView | null = null;
    let best = 44;
    for (const n of this.npcs) {
      const d = Phaser.Math.Distance.Between(n.spr.x, n.spr.y, this.player.x, this.player.y);
      if (d < best) { best = d; nearest = n; }
      n.spr.setFlipX(this.player.x < n.spr.x);
    }
    this.prompt.setVisible(!!nearest);
    if (nearest) {
      this.prompt.setPosition(nearest.spr.x, nearest.spr.y + 24);
      if (Phaser.Input.Keyboard.JustDown(k.E) || Phaser.Input.Keyboard.JustDown(k.SPACE)) { st.openDialogue(nearest.id); return; }
    }

    for (const mob of this.mobs) {
      if (time < mob.stunnedUntil) { mob.spr.setAlpha(0.5); continue; }
      mob.spr.setAlpha(1);
      const dist = Phaser.Math.Distance.Between(mob.spr.x, mob.spr.y, this.player.x, this.player.y);
      if (dist < 22 && time > this.invulnUntil) { st.startBattle(mob.enemyId, mob.spawnId); return; }
      if (mob.boss) continue;
      let speed = 40;
      if (dist < TILE * 4) { mob.target = new Phaser.Math.Vector2(this.player.x, this.player.y); speed = 75; }
      else if (time > mob.nextThink) {
        mob.nextThink = time + 1500 + Math.random() * 1500;
        mob.target = Math.random() < 0.3 ? null : new Phaser.Math.Vector2(mob.home.x + (Math.random() - 0.5) * TILE * 4, mob.home.y + (Math.random() - 0.5) * TILE * 4);
      }
      if (mob.target) {
        const dx = mob.target.x - mob.spr.x, dy = mob.target.y - mob.spr.y;
        const len = Math.hypot(dx, dy);
        if (len > 2) {
          const nx = mob.spr.x + (dx / len) * speed * dt, ny = mob.spr.y + (dy / len) * speed * dt;
          if (this.canStand(nx, mob.spr.y, true)) mob.spr.x = nx;
          if (this.canStand(mob.spr.x, ny, true)) mob.spr.y = ny;
          mob.spr.setFlipX(dx < 0 !== (mob.enemyId === 'wolf'));
        }
      }
      mob.spr.setTexture(`enemy:${mob.enemyId}:${Math.floor(time / 250 + mob.home.x) % 2}`);
      mob.spr.setDepth(10 + mob.spr.y / TILE);
    }
  }
}
