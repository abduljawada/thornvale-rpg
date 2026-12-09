import Phaser from 'phaser';
import * as E from '@rpg/shared';
import { availableQuestsFor, ENEMIES, MAIN_QUEST, MAPS, NPCS, questReady, type Encounter, type Foe, type Fx, type MapWorld } from '@rpg/shared';
import { useGame, type EncEnd, type Tool } from '../store.ts';
import { bus, type TalkBubble } from './bus.ts';
import { ensureTextures, TILE, tileKey, type Facing } from './textures.ts';

/** Canvas text font: Arabic needs a font with Arabic glyphs; English keeps the pixel-ish monospace look. */
const FONT = () => (E.isRtl() ? "'Noto Kufi Arabic', sans-serif" : 'monospace');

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
const feetTile = (x: number, y: number) => ({ x: Math.floor(x / TILE), y: Math.floor((y + 10) / TILE) });

/**
 * The one scene for exploration and combat. Outside combat movement is free; when a fight starts the same map
 * becomes the battle grid and every prop/surface stays usable.
 */
export class WorldScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private mobs: Mob[] = [];
  private npcs: NpcView[] = [];
  private labelLang = '';
  private pickups = new Map<string, Phaser.GameObjects.Image>();
  private propSprites = new Map<string, Phaser.GameObjects.Image>();
  private surfSprites = new Map<string, Phaser.GameObjects.Image>();
  private world!: MapWorld;
  private worldRef: unknown = undefined;
  private overlay!: Phaser.GameObjects.Graphics;
  private hpG!: Phaser.GameObjects.Graphics;
  private hover!: Phaser.GameObjects.Rectangle;
  private lastEnc: Encounter | null = null;
  private lastBusy = false;
  private lastTool: Tool = null;
  private fxQueue: Promise<void> = Promise.resolve();
  private prompt!: Phaser.GameObjects.Text;
  private bubble?: Phaser.GameObjects.Container;
  private bubbleFor?: Phaser.GameObjects.Sprite;
  private promptProp: string | null = null;
  private mapId = '';
  private invulnUntil = 0;
  private doorCooldown = 0;
  private lastTile = { x: -1, y: -1 };
  private walkT = 0;
  private idleT = 0;
  private lastStep = -1;
  private facing: Facing = 'down';
  private flipX = false;
  private shadow!: Phaser.GameObjects.Ellipse;
  private markerT = 0;
  private touchTarget: Phaser.Math.Vector2 | null = null;

  constructor() { super('world'); }

  create(): void {
    ensureTextures(this);
    const g = useGame.getState().game!;
    this.mapId = g.player.map;
    const m = MAPS[this.mapId];
    this.mobs = []; this.npcs = []; this.pickups.clear(); this.propSprites.clear(); this.surfSprites.clear();
    this.worldRef = undefined; this.lastEnc = null; this.fxQueue = Promise.resolve();
    this.cameras.main.setBackgroundColor(this.mapId === 'dungeon' ? '#0d0b14' : '#1f3b1c');

    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) this.add.image(center(x), center(y), tileKey(m.tiles[y][x], x, y)).setDepth(0);
    if (this.mapId === 'dungeon') this.add.rectangle(0, 0, m.width * TILE, m.height * TILE, 0x1a0d33, 0.25).setOrigin(0).setDepth(1);
    this.overlay = this.add.graphics().setDepth(3);
    this.hpG = this.add.graphics().setDepth(250);
    this.hover = this.add.rectangle(0, 0, TILE, TILE).setStrokeStyle(1, 0xffffff, 0.7).setDepth(4).setVisible(false);
    this.syncWorld();

    for (const p of m.pickups) {
      if (g.pickedUp.includes(p.id)) continue;
      const img = this.add.image(center(p.x), center(p.y), `item:${p.item}`).setScale(0.7).setDepth(2.5);
      this.tweens.add({ targets: img, y: img.y - 4, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.inOut' });
      this.pickups.set(p.id, img);
    }

    for (const n of Object.values(NPCS)) {
      if (n.map !== this.mapId || g.npcs[n.id]?.defeated) continue;
      const spr = this.add.sprite(center(n.x), center(n.y), `char:${n.id}:0`).setDepth(10 + n.y);
      const label = this.add.text(spr.x, spr.y - 24, E.npcName(n.id), { fontFamily: FONT(), fontSize: '10px', color: '#fff', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(200).setResolution(2);
      const marker = this.add.text(spr.x, spr.y - 38, '', { fontFamily: 'monospace', fontSize: '16px', color: '#ffd23f', stroke: '#000', strokeThickness: 4, fontStyle: 'bold' }).setOrigin(0.5).setDepth(201).setResolution(2);
      this.tweens.add({ targets: marker, y: marker.y - 4, yoyo: true, repeat: -1, duration: 500 });
      this.npcs.push({ id: n.id, spr, marker, label });
    }

    for (const s of m.spawns) {
      const e = ENEMIES[s.enemy];
      if (e.boss && g.bossesDefeated.includes(s.enemy)) continue;
      const spr = this.add.sprite(center(s.x), center(s.y), `enemy:${s.enemy}:0`).setDepth(10 + s.y).setScale(e.boss ? 1.6 : 1);
      this.mobs.push({ spr, spawnId: s.id, enemyId: s.enemy, home: new Phaser.Math.Vector2(spr.x, spr.y), target: null, nextThink: 0, stunnedUntil: 0, boss: !!e.boss });
    }

    this.shadow = this.add.ellipse(center(g.player.x), center(g.player.y) + 13, 20, 7, 0x000000, 0.28).setDepth(9.9);
    this.player = this.add.sprite(center(g.player.x), center(g.player.y), 'char:player:down:4').setDepth(10 + g.player.y);
    this.prompt = this.add.text(0, 0, E.t('world.talk'), { fontFamily: FONT(), fontSize: '10px', color: '#ffd23f', backgroundColor: '#000a', padding: { x: 3, y: 1 } }).setOrigin(0.5).setDepth(300).setVisible(false).setResolution(2);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, m.width * TILE, m.height * TILE);
    cam.startFollow(this.player, true, 0.15, 0.15);
    cam.setRoundPixels(true);
    const fit = () => cam.setZoom(Phaser.Math.Clamp(Math.round((this.scale.height / 420) * 4) / 4, 1, 2.5));
    fit();
    this.scale.on('resize', fit);
    cam.fadeIn(250);

    const kb = this.input.keyboard!;
    this.keys = Object.fromEntries(['W', 'A', 'S', 'D', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'E', 'SPACE'].map((k) => [k, kb.addKey(k, false)]));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));

    const onStart = (enc: Encounter) => this.onEncStart(enc);
    const onFx = (fx: Fx[]) => { this.fxQueue = this.fxQueue.then(() => this.playFx(fx)); };
    const onEnd = (end: EncEnd) => this.onEncEnd(end);
    const onTalk = (msg: TalkBubble) => this.showBubble(msg);
    bus.on('enc-start', onStart); bus.on('enc-fx', onFx); bus.on('enc-end', onEnd); bus.on('enc-talk', onTalk);
    this.events.once('shutdown', () => {
      this.scale.off('resize', fit);
      bus.off('enc-start', onStart); bus.off('enc-fx', onFx); bus.off('enc-end', onEnd); bus.off('enc-talk', onTalk);
      this.hideBubble();
    });
    this.updateMarkers();
  }

  // ---------- world props & surfaces ----------

  private syncWorld(): void {
    const g = useGame.getState().game;
    if (!g) return;
    const ref = g.world?.[this.mapId];
    if (ref && ref === this.worldRef) return;
    this.worldRef = ref;
    const w = (this.world = E.viewWorld(g, this.mapId));
    for (const [id, pr] of Object.entries(w.props)) {
      const want = `prop:${pr.kind}:${pr.state}`;
      const tex = this.textures.exists(want) ? want : `prop:${pr.kind}:${E.PROP_KINDS[pr.kind].initial}`;
      let img = this.propSprites.get(id);
      if (!img) { img = this.add.image(center(pr.x), center(pr.y), tex).setDepth(9.5 + pr.y); this.propSprites.set(id, img); }
      else if (img.texture.key !== tex) {
        img.setTexture(tex);
        this.tweens.add({ targets: img, scale: { from: 1.3, to: 1 }, duration: 250 });
      }
      img.setPosition(center(pr.x), center(pr.y)).setDepth(9.5 + pr.y);
    }
    for (const [id, img] of this.propSprites) if (!w.props[id]) { img.destroy(); this.propSprites.delete(id); }
    for (const [k, sf] of Object.entries(w.surfaces)) {
      const [x, y] = E.unkey(k);
      const tex = `surface:${sf.kind}:${(x + y) % 2}`;
      const img = this.surfSprites.get(k);
      if (!img) this.surfSprites.set(k, this.add.image(center(x), center(y), tex).setDepth(2).setData('kind', sf.kind));
      else if (img.texture.key !== tex) img.setTexture(tex).setData('kind', sf.kind).setAlpha(1);
    }
    for (const [k, img] of this.surfSprites) if (!w.surfaces[k]) { img.destroy(); this.surfSprites.delete(k); }
  }

  private animateSurfaces(time: number): void {
    for (const [k, img] of this.surfSprites) {
      const kind = img.getData('kind');
      if (kind === 'fire') img.setAlpha(0.75 + 0.25 * Math.sin(time / 70 + k.length * 3 + img.x));
      else if (kind === 'smoke') img.setAlpha(0.6 + 0.2 * Math.sin(time / 400 + img.y));
    }
  }

  private blocked(tx: number, ty: number) { return E.blockedIn(this.world, this.mapId, tx, ty); }

  private canStand(x: number, y: number, ignoreNpcs = false): boolean {
    for (const [ox, oy] of [[-7, 4], [7, 4], [-7, 14], [7, 14]]) {
      if (this.blocked(Math.floor((x + ox) / TILE), Math.floor((y + oy) / TILE))) return false;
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

  // ---------- input ----------

  private onPointer(p: Phaser.Input.Pointer): void {
    const st = useGame.getState();
    if (st.panel || st.mode === 'dialogue' || st.mode === 'title') return;
    const tx = Math.floor(p.worldX / TILE), ty = Math.floor(p.worldY / TILE);
    if (st.mode === 'encounter') return this.encClick(tx, ty);
    if (st.improv) return;
    const near = this.npcs.find((n) => Phaser.Math.Distance.Between(n.spr.x, n.spr.y, p.worldX, p.worldY) < 20);
    if (near && Phaser.Math.Distance.Between(near.spr.x, near.spr.y, this.player.x, this.player.y) < 56) return st.openDialogue(near.id);
    const prop = E.propAt(this.world, tx, ty);
    const me = feetTile(this.player.x, this.player.y);
    if (prop && E.propState(prop[1]).verbs.length && E.cheb(tx, ty, me.x, me.y) <= 2) return st.openPropMenu(prop[0]);
    if (st.propMenu) st.openPropMenu(null);
    this.touchTarget = new Phaser.Math.Vector2(p.worldX, p.worldY);
  }

  private encClick(tx: number, ty: number): void {
    const st = useGame.getState();
    const e = st.enc;
    if (!e || e.busy || e.enc.over || E.current(e.enc)?.id !== E.PLAYER || st.improv) return;
    const me = E.player(e.enc);
    const tool = st.tool;
    if (tool?.kind === 'throw') { st.encAct({ type: 'throw', item: tool.item, x: tx, y: ty }); return; }
    if (tool?.kind === 'target') {
      const pr = this.world.props[tool.prop];
      if (!pr) return st.setTool(null);
      if (E.VERB_TARGET[tool.verb] === 'dir') st.interact(tool.prop, tool.verb, { dx: Math.sign(tx - pr.x), dy: Math.sign(ty - pr.y) });
      else st.interact(tool.prop, tool.verb, { x: tx, y: ty });
      return;
    }
    const u = E.unitAt(e.enc, tx, ty);
    if (u && u.side === 'enemy') {
      if (E.cheb(u.x, u.y, me.x, me.y) <= 1) st.encAct({ type: 'attack', target: u.id });
      else st.toast([{ kind: 'info', text: E.t('world.outOfReach', { name: u.name }) }]);
      return;
    }
    const prop = E.propAt(this.world, tx, ty);
    if (prop && E.propState(prop[1]).verbs.length) return st.openPropMenu(prop[0]);
    if (st.propMenu) st.openPropMenu(null);
    if (!u) st.encAct({ type: 'move', x: tx, y: ty });
  }

  // ---------- encounters ----------

  private spriteFor(id: string): Phaser.GameObjects.Sprite | undefined {
    if (id === E.PLAYER) return this.player;
    if (id.startsWith('npc_')) return this.npcs.find((n) => n.id === id.slice(4))?.spr;
    return this.mobs.find((m) => m.spawnId === id)?.spr;
  }

  private freeTile(x: number, y: number, used: Set<string>, avoidSafe = false): { x: number; y: number } {
    const ok = (tx: number, ty: number) => !this.blocked(tx, ty) && !used.has(E.key(tx, ty))
      && !this.npcs.some((n) => NPCS[n.id].x === tx && NPCS[n.id].y === ty)
      && (!avoidSafe || !E.inSafeZone(this.mapId, tx, ty));
    for (let r = 0; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && ok(x + dx, y + dy)) return { x: x + dx, y: y + dy };
    }
    return { x, y };
  }

  /** Monsters keep out of the village (the map's safe zones); the player does not. */
  private mobCanStand(x: number, y: number): boolean {
    if (!this.canStand(x, y, true)) return false;
    const ft = feetTile(x, y);
    return !E.inSafeZone(this.mapId, ft.x, ft.y);
  }

  /** Everyone hostile within the arena radius joins the fight where they stand. */
  private beginFight(trigger: Mob): void {
    const used = new Set<string>();
    const pt = this.freeTile(this.lastTile.x, this.lastTile.y, used);
    used.add(E.key(pt.x, pt.y));
    const foes: Foe[] = [];
    for (const mob of this.mobs) {
      const d = Phaser.Math.Distance.Between(mob.spr.x, mob.spr.y, this.player.x, this.player.y);
      if (mob !== trigger && (this.time.now < mob.stunnedUntil || d > TILE * E.ARENA_RADIUS)) continue;
      const ft = feetTile(mob.spr.x, mob.spr.y);
      const t = this.freeTile(ft.x, ft.y, used, true);
      used.add(E.key(t.x, t.y));
      foes.push({ spawnId: mob.spawnId, enemyId: mob.enemyId, x: t.x, y: t.y });
    }
    this.touchTarget = null;
    useGame.getState().startEncounter(foes, pt.x, pt.y);
  }

  private onEncStart(enc: Encounter): void {
    this.hideBubble();
    for (const u of enc.units) this.spriteFor(u.id)?.setPosition(center(u.x), center(u.y)).setAlpha(1);
    this.setPlayerFrame(4);
    this.lastEnc = null;
  }

  private onEncEnd(end: EncEnd): void {
    this.hideBubble();
    const st = useGame.getState();
    const now = this.time.now;
    this.walkT = 0; this.idleT = 0; this.lastStep = -1;
    this.invulnUntil = now + 2500;
    for (const u of end.units) {
      if (u.id === E.PLAYER) continue;
      if (u.npcId) {
        const v = this.npcs.find((n) => n.id === u.npcId);
        if (!v) continue;
        if (st.game?.npcs[u.npcId]?.defeated || u.gone) { v.spr.destroy(); v.label.destroy(); v.marker.destroy(); this.npcs = this.npcs.filter((n) => n !== v); }
        else v.spr.setPosition(center(NPCS[u.npcId].x), center(NPCS[u.npcId].y)).setAlpha(1);
        continue;
      }
      const mob = this.mobs.find((m) => m.spawnId === u.id);
      if (!mob) continue;
      if (u.gone) { mob.spr.destroy(); this.mobs = this.mobs.filter((m) => m !== mob); }
      else {
        // A fight can spill over the barrier; send any monster left in the village back to its den.
        const ft = feetTile(mob.spr.x, mob.spr.y);
        const den = MAPS[this.mapId]?.spawns.find((sp) => sp.id === mob.spawnId);
        if (den && E.inSafeZone(this.mapId, ft.x, ft.y)) mob.spr.setPosition(center(den.x), center(den.y));
        mob.stunnedUntil = now + 3500; mob.home.set(mob.spr.x, mob.spr.y); mob.target = null;
      }
    }
    const p = st.game?.player;
    if (p && p.map === this.mapId) { this.player.setPosition(center(p.x), center(p.y)); this.lastTile = { x: p.x, y: p.y }; }
    this.overlay.clear(); this.hpG.clear(); this.hover.setVisible(false); this.lastEnc = null;
    this.updateMarkers();
  }

  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((ok) => this.tweens.add({ ...cfg, onComplete: () => ok() }));
  }
  private wait(ms: number): Promise<void> { return new Promise((ok) => this.time.delayedCall(ms, () => ok())); }

  private float(x: number, y: number, text: string, color: string, big = false): void {
    const t = this.add.text(x, y - 18, text, { fontFamily: FONT(), fontSize: big ? '16px' : '12px', color, stroke: '#000', strokeThickness: 3, fontStyle: 'bold' }).setOrigin(0.5).setDepth(400).setResolution(2);
    this.tweens.add({ targets: t, y: t.y - 22, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }

  /** Combat Talk replies appear above the enemy who said them, not just in the side log. */
  private showBubble({ id, text }: TalkBubble): void {
    const spr = this.spriteFor(id);
    if (!spr || !spr.active || !text) return;
    this.hideBubble();
    const msg = text.length > 160 ? `${text.slice(0, 157)}…` : text;
    const label = this.add.text(0, 0, msg, {
      fontFamily: FONT(), fontSize: '11px', color: '#1a1526', backgroundColor: '#fff4d6',
      padding: { x: 7, y: 5 }, wordWrap: { width: 170, useAdvancedWrap: true },
      stroke: '#000', strokeThickness: 1,
    }).setOrigin(0.5, 1).setResolution(2);
    const tail = this.add.triangle(0, 0, -7, 0, 7, 0, 0, 9, 0xfff4d6).setStrokeStyle(1, 0x000000);
    const box = this.add.container(spr.x, spr.y - 34, [label, tail]).setDepth(500);
    this.bubble = box;
    this.bubbleFor = spr;
    this.time.delayedCall(6000, () => { if (this.bubble === box) this.hideBubble(); });
  }

  private hideBubble(): void {
    this.bubble?.destroy();
    this.bubble = undefined;
    this.bubbleFor = undefined;
  }

  /** Sets the hero's current animation frame for the direction they face. */
  private setPlayerFrame(frame: number): void {
    this.player.setTexture(`char:player:${this.facing}:${frame}`);
    this.player.setFlipX(this.facing === 'side' && this.flipX);
  }

  /** A small dust puff behind a footstep. */
  private puff(x: number, y: number): void {
    const p = this.add.rectangle(x + Phaser.Math.Between(-3, 3), y, 3, 2, 0xd9cbb3, 0.5).setDepth(9.4);
    this.tweens.add({ targets: p, y: y - 5, alpha: 0, duration: 320, ease: 'Sine.out', onComplete: () => p.destroy() });
  }

  /** The direction a move (dx, dy) implies for the hero. */
  private faceMove(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) { this.facing = 'side'; this.flipX = dx < 0; }
    else if (dy !== 0) { this.facing = dy < 0 ? 'up' : 'down'; this.flipX = false; }
  }

  private async playFx(fx: Fx[]): Promise<void> {
    for (const f of fx) {
      if (f.kind === 'world') continue;
      const spr = this.spriteFor(f.id);
      if (!spr || !spr.active) continue;
      switch (f.kind) {
        case 'move':
          for (const [x, y] of f.path) {
            if (spr === this.player) {
              this.faceMove(center(x) - spr.x, center(y) - spr.y);
              this.setPlayerFrame(Math.floor(this.walkT / 100) % 4);
              this.walkT += 100;
            } else if (center(x) !== spr.x) spr.setFlipX(center(x) < spr.x);
            await this.tween({ targets: spr, x: center(x), y: center(y), duration: 100 });
          }
          if (spr === this.player) this.setPlayerFrame(4);
          break;
        case 'hit':
          this.float(spr.x, spr.y, `-${f.amount}`, f.id === E.PLAYER ? '#ff6b6b' : '#ffd23f', !!f.crit);
          spr.setTint(0xff6060);
          if (f.crit || f.id === E.PLAYER) this.cameras.main.shake(120, 0.004);
          await this.wait(180);
          spr.clearTint();
          break;
        case 'miss': this.float(spr.x, spr.y, E.t('world.miss'), '#cccccc'); await this.wait(180); break;
        case 'heal': this.float(spr.x, spr.y, `+${f.amount}`, '#7dff7a'); await this.wait(150); break;
        case 'die': case 'flee':
          if (spr !== this.player) await this.tween({ targets: spr, alpha: 0, duration: 300 });
          break;
      }
    }
  }

  private redrawEnc(): void {
    const st = useGame.getState();
    const e = st.enc!;
    const g = st.game!;
    const o = this.overlay.clear();
    const mine = E.current(e.enc)?.id === E.PLAYER && !e.enc.over && !e.busy;
    if (mine && !st.tool) {
      for (const k of E.reachable(g, e.enc)) { const [x, y] = E.unkey(k); o.fillStyle(0x7dc8ff, 0.2).fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2); }
    } else if (mine && st.tool?.kind === 'throw') {
      const me = E.player(e.enc);
      for (let y = me.y - E.THROW_RANGE; y <= me.y + E.THROW_RANGE; y++) for (let x = me.x - E.THROW_RANGE; x <= me.x + E.THROW_RANGE; x++) {
        if (!this.blocked(x, y) && E.losClear(g, this.mapId, me.x, me.y, x, y)) o.fillStyle(0xff9a2e, 0.15).fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
      }
    } else if (mine && st.tool?.kind === 'target') {
      const pr = this.world.props[st.tool.prop];
      if (pr) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && !this.blocked(pr.x + dx, pr.y + dy)) o.fillStyle(0xffd23f, 0.25).fillRect((pr.x + dx) * TILE + 1, (pr.y + dy) * TILE + 1, TILE - 2, TILE - 2);
      }
    }
    const cur = E.current(e.enc);
    if (cur && !e.enc.over) o.lineStyle(2, cur.side === 'player' ? 0xffd23f : 0xe0445a, 0.9).strokeEllipse(center(cur.x), center(cur.y) + 12, 26, 10);
  }

  private encUpdate(time: number): void {
    const st = useGame.getState();
    const e = st.enc;
    if (!e) return;
    if (e.enc !== this.lastEnc || e.busy !== this.lastBusy || st.tool !== this.lastTool) {
      this.lastEnc = e.enc; this.lastBusy = e.busy; this.lastTool = st.tool;
      this.redrawEnc();
    }
    const ptr = this.input.activePointer;
    const tx = Math.floor(ptr.worldX / TILE), ty = Math.floor(ptr.worldY / TILE);
    this.hover.setPosition(center(tx), center(ty)).setVisible(!this.blocked(tx, ty));
    const hp = this.hpG.clear();
    for (const u of e.enc.units) {
      const spr = this.spriteFor(u.id);
      if (!spr || !spr.active) continue;
      spr.setDepth(10 + spr.y / TILE);
      if (u.side !== 'enemy' || u.gone) continue;
      const w = 24, y = spr.y - (u.boss ? 34 : 22);
      hp.fillStyle(0x000000, 0.7).fillRect(spr.x - w / 2 - 1, y - 1, w + 2, 5);
      hp.fillStyle(0xe0445a, 1).fillRect(spr.x - w / 2, y, (w * Math.max(0, u.hp)) / u.maxHp, 3);
      if (Object.keys(u.statuses).length) hp.fillStyle(0xffd23f, 1).fillRect(spr.x + w / 2 + 2, y, 3, 3);
    }
    this.shadow.setPosition(this.player.x, this.player.y + 13).setDepth(this.player.depth - 0.5);
    for (const mob of this.mobs) mob.spr.setTexture(`enemy:${mob.enemyId}:${Math.floor(time / 300 + mob.home.x) % 2}`);
  }

  // ---------- frame ----------

  update(time: number, delta: number): void {
    const st = useGame.getState();
    const dt = delta / 1000;
    if (this.bubble) {
      if (this.bubbleFor?.active) this.bubble.setPosition(this.bubbleFor.x, this.bubbleFor.y - 34);
      else this.hideBubble();
    }
    this.syncWorld();
    this.animateSurfaces(time);
    if ((this.markerT += delta) > 500) { this.markerT = 0; this.updateMarkers(); }
    if (this.labelLang !== st.settings.lang) { // the language can be switched in-game
      this.labelLang = st.settings.lang;
      for (const n of this.npcs) n.label.setText(E.npcName(n.id)).setFontFamily(FONT());
    }
    if (st.mode === 'encounter') { this.prompt.setVisible(false); this.encUpdate(time); return; }
    // The player was moved to another map (defeat respawn, door) and this scene is about to restart:
    // running explore logic now would write this map's sprite tile into the new map's position.
    if (st.game && st.game.player.map !== this.mapId) { this.prompt.setVisible(false); return; }
    const active = st.mode === 'explore' && !st.panel && !st.improv && !st.propMenu;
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
    let stepped = false;
    if (moving) {
      const len = Math.hypot(vx, vy);
      const nx = this.player.x + (vx / len) * SPEED * dt;
      const ny = this.player.y + (vy / len) * SPEED * dt;
      if (this.canStand(nx, this.player.y)) { this.player.x = nx; stepped = true; }
      if (this.canStand(this.player.x, ny)) { this.player.y = ny; stepped = true; }
      if (!stepped) this.touchTarget = null;
      this.faceMove(vx, vy);
    }
    if (stepped) {
      this.walkT += delta;
      this.idleT = 0;
      const step = Math.floor(this.walkT / 110) % 4;
      if (step !== this.lastStep) {
        this.lastStep = step;
        if (step % 2 === 0) this.puff(this.player.x - Math.sign(vx) * 5, this.player.y + 12);
      }
      this.setPlayerFrame(step);
    } else {
      this.walkT = 0;
      this.lastStep = -1;
      this.idleT += delta;
      // Breathe, and blink for the last 180 ms of every 4 s.
      this.setPlayerFrame(this.idleT % 4000 > 3820 ? 6 : 4 + (Math.floor(this.idleT / 750) % 2));
    }
    this.player.setDepth(10 + this.player.y / TILE);
    this.shadow.setPosition(this.player.x, this.player.y + 13).setDepth(this.player.depth - 0.5);

    const { x: tx, y: ty } = feetTile(this.player.x, this.player.y);
    if (tx !== this.lastTile.x || ty !== this.lastTile.y) {
      this.lastTile = { x: tx, y: ty };
      const m = MAPS[this.mapId];
      if (m.doors.some((d) => d.x === tx && d.y === ty) && time > this.doorCooldown) {
        const ok = st.travel(tx, ty);
        if (!ok) { this.doorCooldown = time + 1500; this.player.y += ty === 0 ? 12 : -12; }
        else { this.cameras.main.fadeOut(150); return; }
      } else if (!this.blocked(tx, ty)) st.setPlayerPos(tx, ty);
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
    const use = Phaser.Input.Keyboard.JustDown(k.E) || Phaser.Input.Keyboard.JustDown(k.SPACE);
    if (nearest) {
      this.prompt.setText(E.t('world.talk')).setPosition(nearest.spr.x, nearest.spr.y + 24).setVisible(true);
      if (use) { st.openDialogue(nearest.id); return; }
    } else {
      const prop = Object.entries(this.world.props).filter(([, pr]) => E.propState(pr).verbs.length && E.cheb(pr.x, pr.y, tx, ty) <= (E.PROP_KINDS[pr.kind].reach ?? 1))
        .sort(([, a], [, b]) => E.cheb(a.x, a.y, tx, ty) - E.cheb(b.x, b.y, tx, ty))[0];
      this.promptProp = prop?.[0] ?? null;
      this.prompt.setVisible(!!prop);
      if (prop) {
        this.prompt.setText(`[E] ${E.propName(prop[1].kind)}`).setPosition(center(prop[1].x), center(prop[1].y) + 20);
        if (use) { st.openPropMenu(prop[0]); return; }
      }
    }

    for (const mob of this.mobs) {
      if (time < mob.stunnedUntil) { mob.spr.setAlpha(0.5); continue; }
      mob.spr.setAlpha(1);
      const dist = Phaser.Math.Distance.Between(mob.spr.x, mob.spr.y, this.player.x, this.player.y);
      if (dist < 22 && time > this.invulnUntil && !E.inSafeZone(this.mapId, tx, ty)) { this.beginFight(mob); return; }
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
          if (this.mobCanStand(nx, mob.spr.y)) mob.spr.x = nx;
          if (this.mobCanStand(mob.spr.x, ny)) mob.spr.y = ny;
          mob.spr.setFlipX(dx < 0 !== (mob.enemyId === 'wolf'));
        }
      }
      mob.spr.setTexture(`enemy:${mob.enemyId}:${Math.floor(time / 250 + mob.home.x) % 2}`);
      mob.spr.setDepth(10 + mob.spr.y / TILE);
    }
  }
}
