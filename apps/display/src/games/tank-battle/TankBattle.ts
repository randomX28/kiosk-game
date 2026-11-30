import Phaser from 'phaser';
import { SLOTS, type Input, type RosterEntry, type SlotId } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { makeTag, placeTag, popText, sameTeam } from '../common';
import { scoresOf } from '../util';
import { spawnPoint, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { TANKS, WALLS, aimAngle, canFire } from './rules';

const BULLET_R = 13;

interface Tank {
  entry: RosterEntry;
  body: Phaser.Physics.Arcade.Image;
  tag: Phaser.GameObjects.Text;
  axis: { x: number; y: number };
  angle: number;
  lastShot: number;
  hits: number;
  alive: boolean;
  respawnAt: number;
  shieldUntil: number;
}

interface Bullet {
  owner: string;
  ownerSlot: SlotId;
  dot: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bornAt: number;
  bounces: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Tank Battle (plan §7): drive with the joystick, FIRE shoots where you're
 * aiming. Bullets bounce once off walls. One point per hit; hit tanks
 * respawn in their corner with a short shield.
 */
export class TankBattle implements GameModule {
  id = 'tank-battle';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private walls: Rect[] = [];
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private tankGroup!: Phaser.Physics.Arcade.Group;
  private barrels!: Phaser.GameObjects.Graphics;
  private tanks = new Map<string, Tank>();
  private bullets: Bullet[] = [];
  private paused = true;
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    scene.physics.world.setBounds(arena.x, arena.y, arena.w, arena.h);

    this.wallGroup = scene.physics.add.staticGroup();
    for (const [fx, fy, fw, fh] of WALLS) {
      const r = {
        x: arena.x + fx * arena.w,
        y: arena.y + fy * arena.h,
        w: fw * arena.w,
        h: fh * arena.h,
      };
      this.walls.push(r);
      const block = scene.add
        .rectangle(r.x, r.y, r.w, r.h, 0x3949ab)
        .setOrigin(0)
        .setStrokeStyle(6, 0x7986cb)
        .setDepth(3);
      this.wallGroup.add(block);
    }
    this.tankGroup = scene.physics.add.group();
    scene.physics.add.collider(this.tankGroup, this.wallGroup);
    scene.physics.add.collider(this.tankGroup, this.tankGroup);
    this.barrels = scene.add.graphics().setDepth(6);
  }

  // ---------------------------------------------------------------- players

  private spawnAt(entry: RosterEntry) {
    return spawnPoint(SLOTS[entry.slot].corner, this.arena, 180);
  }

  addPlayer(entry: RosterEntry) {
    const p = this.spawnAt(entry);
    const body = this.scene.physics.add
      .image(p.x, p.y, shapeKey(entry.slot))
      .setScale(TANKS.size / PLAYER_SIZE)
      .setDepth(5);
    this.tankGroup.add(body);
    body
      .setCircle(PLAYER_SIZE / 2 - 8, 8, 8)
      .setCollideWorldBounds(true)
      .setPushable(true);
    const cx = this.arena.x + this.arena.w / 2;
    const cy = this.arena.y + this.arena.h / 2;
    this.tanks.set(entry.playerId, {
      entry,
      body,
      tag: makeTag(this.scene, entry.name),
      axis: { x: 0, y: 0 },
      angle: Math.atan2(cy - p.y, cx - p.x),
      lastShot: -Infinity,
      hits: entry.score,
      alive: true,
      respawnAt: 0,
      shieldUntil: 0,
    });
  }

  removePlayer(id: string) {
    const t = this.tanks.get(id);
    if (!t) return;
    t.body.destroy();
    t.tag.destroy();
    this.tanks.delete(id);
  }

  updatePlayer(entry: RosterEntry) {
    const t = this.tanks.get(entry.playerId);
    if (!t) return;
    t.entry = entry;
    t.tag.setText(entry.name);
    if (entry.status === 'disconnected') t.axis = { x: 0, y: 0 };
  }

  onInput(id: string, input: Input) {
    const t = this.tanks.get(id);
    if (!t || this.paused) return;
    if (input.type === 'axis') {
      t.axis = { x: input.x, y: input.y };
      const a = aimAngle(input.x, input.y);
      if (a !== null) t.angle = a;
    } else if (input.id === 'fire' && input.down) this.fire(t);
  }

  // ---------------------------------------------------------------- combat

  private fire(t: Tank) {
    if (!t.alive || !canFire(this.clock, t.lastShot)) return;
    t.lastShot = this.clock;
    const tip = TANKS.size / 2 + 30;
    const x = t.body.x + Math.cos(t.angle) * tip;
    const y = t.body.y + Math.sin(t.angle) * tip;
    if (this.insideWall(x, y, BULLET_R)) return; // barrel is in a wall: the shot fizzles
    const dot = this.scene.add
      .circle(x, y, BULLET_R, SLOTS[t.entry.slot].colourNum)
      .setStrokeStyle(4, 0xffffff)
      .setDepth(7);
    this.bullets.push({
      owner: t.entry.playerId,
      ownerSlot: t.entry.slot,
      dot,
      x,
      y,
      vx: Math.cos(t.angle) * TANKS.bulletSpeed,
      vy: Math.sin(t.angle) * TANKS.bulletSpeed,
      bornAt: this.clock,
      bounces: 0,
    });
    // Recoil flash
    this.scene.tweens.add({
      targets: t.body,
      scale: (TANKS.size / PLAYER_SIZE) * 0.9,
      yoyo: true,
      duration: 70,
    });
  }

  private insideWall(x: number, y: number, r: number) {
    return this.walls.find(
      (w) => x > w.x - r && x < w.x + w.w + r && y > w.y - r && y < w.y + w.h + r,
    );
  }

  /** Move a bullet; returns false when it should disappear. */
  private stepBullet(b: Bullet, dt: number): boolean {
    const px = b.x;
    const py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    let bounced = false;
    const a = this.arena;
    if (b.x < a.x + BULLET_R || b.x > a.x + a.w - BULLET_R) {
      b.vx = -b.vx;
      b.x = Phaser.Math.Clamp(b.x, a.x + BULLET_R, a.x + a.w - BULLET_R);
      bounced = true;
    }
    if (b.y < a.y + BULLET_R || b.y > a.y + a.h - BULLET_R) {
      b.vy = -b.vy;
      b.y = Phaser.Math.Clamp(b.y, a.y + BULLET_R, a.y + a.h - BULLET_R);
      bounced = true;
    }
    const w = this.insideWall(b.x, b.y, BULLET_R);
    if (w) {
      // Which side did it come in from?
      const wasOutsideX = px <= w.x - BULLET_R || px >= w.x + w.w + BULLET_R;
      if (wasOutsideX) b.vx = -b.vx;
      else b.vy = -b.vy;
      b.x = px;
      b.y = py;
      bounced = true;
    }
    if (bounced && ++b.bounces > TANKS.bulletBounces) return false;
    if (this.clock - b.bornAt > TANKS.bulletLifeMs) return false;

    for (const t of this.tanks.values()) {
      if (!t.alive || t.entry.playerId === b.owner || this.clock < t.shieldUntil) continue;
      if (sameTeam(t.entry.slot, b.ownerSlot)) continue; // 2v2: no friendly fire
      const hitR = TANKS.size / 2 - 4 + BULLET_R;
      if ((t.body.x - b.x) ** 2 + (t.body.y - b.y) ** 2 < hitR * hitR) {
        this.hit(t, this.tanks.get(b.owner));
        return false;
      }
    }
    return true;
  }

  private hit(victim: Tank, shooter: Tank | undefined) {
    victim.alive = false;
    victim.respawnAt = this.clock + TANKS.respawnMs;
    victim.body.disableBody(false, true);
    victim.tag.setVisible(false);
    const boom = this.scene.add
      .circle(victim.body.x, victim.body.y, 40, SLOTS[victim.entry.slot].colourNum, 0.8)
      .setDepth(8);
    this.scene.tweens.add({
      targets: boom,
      scale: 3,
      alpha: 0,
      duration: 450,
      onComplete: () => boom.destroy(),
    });
    popText(this.scene, victim.body.x, victim.body.y, 'BOOM!', '#ffffff', 60);
    if (shooter) {
      shooter.hits += 1;
      popText(
        this.scene,
        shooter.body.x,
        shooter.body.y - 80,
        '+1',
        SLOTS[shooter.entry.slot].colour,
      );
    }
  }

  private respawn(t: Tank) {
    const p = this.spawnAt(t.entry);
    t.body.enableBody(true, p.x, p.y, true, true);
    t.alive = true;
    t.shieldUntil = this.clock + TANKS.shieldMs;
    t.tag.setVisible(true);
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.scene.physics.pause();
      this.scene.tweens.pauseAll();
      for (const t of this.tanks.values()) t.axis = { x: 0, y: 0 };
    } else {
      this.scene.physics.resume();
      this.scene.tweens.resumeAll();
    }
  }

  update(_time: number, delta: number) {
    if (!this.paused) {
      this.clock += delta;
      const dt = Math.min(delta, 50) / 1000;
      // Two sub-steps so fast bullets can't skip through thin walls
      this.bullets = this.bullets.filter((b) => {
        const keep = this.stepBullet(b, dt / 2) && this.stepBullet(b, dt / 2);
        if (keep) b.dot.setPosition(b.x, b.y);
        else b.dot.destroy();
        return keep;
      });
    }

    const g = this.barrels.clear();
    for (const t of this.tanks.values()) {
      if (!this.paused) {
        if (t.alive) t.body.setVelocity(t.axis.x * TANKS.speed, t.axis.y * TANKS.speed);
        else if (this.clock >= t.respawnAt) this.respawn(t);
      }
      if (!t.alive) continue;
      const shielded = this.clock < t.shieldUntil;
      const base = t.entry.status === 'disconnected' ? 0.45 : 1;
      t.body.setAlpha(shielded && Math.floor(this.clock / 120) % 2 === 0 ? 0.3 : base);
      // Barrel
      const len = TANKS.size / 2 + 30;
      const ex = t.body.x + Math.cos(t.angle) * len;
      const ey = t.body.y + Math.sin(t.angle) * len;
      g.lineStyle(22, 0x0b0d17, 1).lineBetween(t.body.x, t.body.y, ex, ey);
      g.lineStyle(12, 0xffffff, 1).lineBetween(t.body.x, t.body.y, ex, ey);
      placeTag(t.tag, t.body.x, t.body.y, this.arena.y, TANKS.size);
    }
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    return scoresOf(this.tanks, (t) => t.hits);
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.tanks.keys()]) this.removePlayer(id);
    for (const b of this.bullets) b.dot.destroy();
    this.bullets = [];
    this.barrels.destroy();
  }
}
