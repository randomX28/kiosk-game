import Phaser from 'phaser';
import { SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { makeTag, placeTag, popText } from '../common';
import { scoresOf } from '../util';
import { spawnPoint, text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { COINS, blastImpulse, coinsDropped, coinsOnFloor } from './rules';

interface Runner {
  entry: RosterEntry;
  body: Phaser.Physics.Arcade.Image;
  tag: Phaser.GameObjects.Text;
  axis: { x: number; y: number };
  coins: number;
  stunUntil: number;
}

interface Coin {
  sprite: Phaser.GameObjects.Container;
  value: number;
  /** Dropped coins: this player can't grab it back until `lockUntil` */
  lockedFor: string | null;
  lockUntil: number;
}

interface Bomb {
  sprite: Phaser.GameObjects.Container;
  zone: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  explodeAt: number;
}

/**
 * Coin Rush (plan §7): grab coins, avoid bombs. A blast pushes you away and
 * knocks a few of your coins loose for others to grab. Score = coins held.
 */
export class CoinRush implements GameModule {
  id = 'coin-rush';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private group!: Phaser.Physics.Arcade.Group;
  private runners = new Map<string, Runner>();
  private coins: Coin[] = [];
  private bombs: Bomb[] = [];
  private nextBomb: number = COINS.bombEvery;
  private nextBig: number = COINS.bigEvery;
  private paused = true;
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    scene.physics.world.setBounds(arena.x, arena.y, arena.w, arena.h);
    this.group = scene.physics.add.group();
    scene.physics.add.collider(this.group, this.group);
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const p = spawnPoint(SLOTS[entry.slot].corner, this.arena, 160);
    const body = this.scene.physics.add
      .image(p.x, p.y, shapeKey(entry.slot))
      .setScale(0.85)
      .setDepth(5);
    this.group.add(body);
    body
      .setCircle(PLAYER_SIZE / 2 - 8, 8, 8)
      .setDamping(true)
      .setDrag(COINS.damping)
      .setMaxVelocity(COINS.maxSpeed)
      .setBounce(0.7)
      .setCollideWorldBounds(true);
    this.runners.set(entry.playerId, {
      entry,
      body,
      tag: makeTag(this.scene, entry.name),
      axis: { x: 0, y: 0 },
      coins: entry.score,
      stunUntil: 0,
    });
    this.fillCoins();
  }

  removePlayer(id: string) {
    const r = this.runners.get(id);
    if (!r) return;
    r.body.destroy();
    r.tag.destroy();
    this.runners.delete(id);
  }

  updatePlayer(entry: RosterEntry) {
    const r = this.runners.get(entry.playerId);
    if (!r) return;
    r.entry = entry;
    r.tag.setText(entry.name);
    if (entry.status === 'disconnected') r.axis = { x: 0, y: 0 };
  }

  onInput(id: string, input: Input) {
    const r = this.runners.get(id);
    if (r && !this.paused && input.type === 'axis') r.axis = { x: input.x, y: input.y };
  }

  // ---------------------------------------------------------------- coins

  private randomSpot(margin = 90) {
    const a = this.arena;
    for (let i = 0; i < 20; i++) {
      const x = Phaser.Math.Between(a.x + margin, a.x + a.w - margin);
      const y = Phaser.Math.Between(a.y + margin, a.y + a.h - margin);
      const clear = [...this.runners.values()].every(
        (r) => Phaser.Math.Distance.Between(x, y, r.body.x, r.body.y) > 160,
      );
      if (clear) return { x, y };
    }
    return { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  }

  private addCoin(x: number, y: number, value = 1, lockedFor: string | null = null) {
    const big = value > 1;
    const r = big ? COINS.coinR * 1.7 : COINS.coinR;
    const disc = this.scene.add.circle(0, 0, r, 0xffc107).setStrokeStyle(big ? 7 : 5, 0xfff59d);
    const parts: Phaser.GameObjects.GameObject[] = [disc];
    if (big)
      parts.push(this.scene.add.text(0, 0, String(value), text(36, '#6d4c00')).setOrigin(0.5));
    else parts.push(this.scene.add.circle(0, 0, r * 0.45, 0xffe082));
    const sprite = this.scene.add.container(x, y, parts).setDepth(3);
    this.coins.push({ sprite, value, lockedFor, lockUntil: this.clock + COINS.dropLockMs });
    if (big)
      this.scene.tweens.add({ targets: sprite, angle: 15, yoyo: true, repeat: -1, duration: 300 });
    return sprite;
  }

  /** Top the floor back up to the target number of (normal) coins. */
  private fillCoins() {
    const target = coinsOnFloor(this.runners.size);
    let normal = this.coins.filter((c) => c.value === 1 && !c.lockedFor).length;
    while (normal < target) {
      const p = this.randomSpot();
      const s = this.addCoin(p.x, p.y);
      s.setScale(0);
      this.scene.tweens.add({ targets: s, scale: 1, duration: 250, ease: 'Back.easeOut' });
      normal++;
    }
  }

  private collect(r: Runner) {
    const reach = COINS.pickupR;
    this.coins = this.coins.filter((c) => {
      if (c.lockedFor === r.entry.playerId && this.clock < c.lockUntil) return true;
      if (Phaser.Math.Distance.Between(r.body.x, r.body.y, c.sprite.x, c.sprite.y) > reach)
        return true;
      r.coins += c.value;
      if (c.value > 1)
        popText(this.scene, c.sprite.x, c.sprite.y, `+${c.value}`, SLOTS[r.entry.slot].colour, 64);
      this.scene.tweens.killTweensOf(c.sprite); // big coins wobble forever
      c.sprite.destroy();
      return false;
    });
  }

  // ---------------------------------------------------------------- bombs

  private addBomb() {
    const p = this.randomSpot(140);
    const zone = this.scene.add
      .circle(p.x, p.y, COINS.blastR, 0xff1744, 0.12)
      .setStrokeStyle(4, 0xff5252, 0.6)
      .setDepth(2);
    const ball = this.scene.add.circle(0, 0, 34, 0x111111).setStrokeStyle(5, 0xff5252);
    const spark = this.scene.add.circle(14, -32, 9, 0xffeb3b);
    const sprite = this.scene.add.container(p.x, p.y, [ball, spark]).setDepth(4);
    this.bombs.push({ sprite, zone, x: p.x, y: p.y, explodeAt: this.clock + COINS.fuseMs });
  }

  private explode(b: Bomb) {
    b.sprite.destroy();
    b.zone.destroy();
    const flash = this.scene.add.circle(b.x, b.y, COINS.blastR, 0xffab40, 0.7).setDepth(8);
    this.scene.tweens.add({
      targets: flash,
      alpha: 0,
      scale: 1.15,
      duration: 350,
      onComplete: () => flash.destroy(),
    });
    this.scene.cameras.main.shake(180, 0.006);
    for (const r of this.runners.values()) {
      const push = blastImpulse(r.body.x - b.x, r.body.y - b.y);
      if (!push.x && !push.y) continue;
      r.body.setVelocity(push.x, push.y);
      r.stunUntil = this.clock + COINS.stunMs;
      const drop = coinsDropped(r.coins);
      if (!drop) continue;
      r.coins -= drop;
      popText(this.scene, r.body.x, r.body.y - 80, `-${drop}`, '#ff5252', 56);
      for (let i = 0; i < drop; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 110 + Math.random() * 70;
        const tx = Phaser.Math.Clamp(
          r.body.x + Math.cos(a) * d,
          this.arena.x + 40,
          this.arena.x + this.arena.w - 40,
        );
        const ty = Phaser.Math.Clamp(
          r.body.y + Math.sin(a) * d,
          this.arena.y + 40,
          this.arena.y + this.arena.h - 40,
        );
        const s = this.addCoin(r.body.x, r.body.y, 1, r.entry.playerId);
        this.scene.tweens.add({ targets: s, x: tx, y: ty, duration: 350, ease: 'Quad.easeOut' });
      }
    }
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.scene.physics.pause();
      this.scene.tweens.pauseAll();
      for (const r of this.runners.values()) r.axis = { x: 0, y: 0 };
    } else {
      this.scene.physics.resume();
      this.scene.tweens.resumeAll();
    }
  }

  update(_time: number, delta: number) {
    if (!this.paused) {
      this.clock += delta;
      if (this.clock >= this.nextBomb) {
        this.nextBomb = this.clock + COINS.bombEvery;
        if (this.bombs.length < 3) this.addBomb();
      }
      if (this.clock >= this.nextBig) {
        this.nextBig = this.clock + COINS.bigEvery;
        const p = this.randomSpot();
        this.addCoin(p.x, p.y, COINS.bigValue);
      }
      this.bombs = this.bombs.filter((b) => {
        if (this.clock < b.explodeAt) {
          // Fuse: blink faster as it burns down
          const left = (b.explodeAt - this.clock) / COINS.fuseMs;
          const rate = 80 + 300 * left;
          b.zone.setFillStyle(0xff1744, Math.floor(this.clock / rate) % 2 ? 0.22 : 0.08);
          return true;
        }
        this.explode(b);
        return false;
      });
      this.fillCoins();
    }

    for (const r of this.runners.values()) {
      if (!this.paused) {
        const stunned = this.clock < r.stunUntil;
        r.body.setAcceleration(
          stunned ? 0 : r.axis.x * COINS.accel,
          stunned ? 0 : r.axis.y * COINS.accel,
        );
        r.body.setAngularVelocity(stunned ? 720 : 0);
        if (!stunned) r.body.setAngle(0);
        this.collect(r);
      }
      r.body.setAlpha(r.entry.status === 'disconnected' ? 0.45 : 1);
      const label = `${r.entry.name} ${r.coins}`;
      if (r.tag.text !== label) r.tag.setText(label);
      placeTag(r.tag, r.body.x, r.body.y, this.arena.y, PLAYER_SIZE * 0.85);
    }
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    return scoresOf(this.runners, (r) => r.coins);
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.runners.keys()]) this.removePlayer(id);
    for (const c of this.coins) c.sprite.destroy();
    for (const b of this.bombs) {
      b.sprite.destroy();
      b.zone.destroy();
    }
  }
}
