import Phaser from 'phaser';
import { SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { makeTag, placeTag, popText, sameTeam } from '../common';
import { text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import {
  SUMO,
  isOffPlatform,
  koCredit,
  radiusAt,
  spawnAngle,
  startRadius,
  type LastHit,
} from './rules';

type Phase = 'alive' | 'falling' | 'out';

interface Bumper {
  entry: RosterEntry;
  body: Phaser.Physics.Arcade.Image;
  tag: Phaser.GameObjects.Text;
  axis: { x: number; y: number };
  kos: number;
  lastHit: LastHit | null;
  phase: Phase;
  respawnAt: number;
  shieldUntil: number;
}

/**
 * Sumo Bumpers (plan §7): push the others off a shrinking platform.
 * Joystick only. Falling off counts as a KO for whoever bumped you last
 * (within 3 s, and only while they're still on the platform). Score = KOs.
 */
export class SumoBumpers implements GameModule {
  id = 'sumo-bumpers';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private cx = 0;
  private cy = 0;
  private r0: number = SUMO.startRadius[4]!;
  private radius: number = this.r0;
  private gfx!: Phaser.GameObjects.Graphics;
  private group!: Phaser.Physics.Arcade.Group;
  private bumpers = new Map<string, Bumper>();
  private paused = true;
  /** Ms of unpaused play; all game timing uses this so pausing is safe */
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    this.cx = arena.x + arena.w / 2;
    this.cy = arena.y + arena.h / 2;
    createPlayerTextures(scene);

    this.gfx = scene.add.graphics().setDepth(1);
    this.group = scene.physics.add.group();
    scene.physics.add.collider(
      this.group,
      this.group,
      (a, b) => this.onBump(a as Phaser.Physics.Arcade.Image, b as Phaser.Physics.Arcade.Image),
      (a, b) =>
        this.canCollide(a as Phaser.Physics.Arcade.Image) &&
        this.canCollide(b as Phaser.Physics.Arcade.Image),
    );

    scene.add
      .text(this.cx, arena.y + arena.h - 40, 'Push them off the platform!', text(34, '#4a5280'))
      .setOrigin(0.5, 1);
    this.drawPlatform();
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const body = this.scene.physics.add.image(this.cx, this.cy, shapeKey(entry.slot)).setDepth(5);
    this.group.add(body);
    body
      .setCircle(PLAYER_SIZE / 2 - 8, 8, 8)
      .setDamping(true)
      .setDrag(SUMO.damping)
      .setMaxVelocity(SUMO.maxSpeed)
      .setBounce(1)
      .setCollideWorldBounds(false);
    body.setData('id', entry.playerId);

    const b: Bumper = {
      entry,
      body,
      tag: makeTag(this.scene, entry.name),
      axis: { x: 0, y: 0 },
      kos: entry.score, // restores the score if the display restarted mid-round
      lastHit: null,
      phase: 'alive',
      respawnAt: 0,
      shieldUntil: 0,
    };
    this.bumpers.set(entry.playerId, b);
    this.placeAtSpawn(b);
    this.resizeBeforeStart();
    this.updatePlayer(entry);
  }

  removePlayer(id: string) {
    const b = this.bumpers.get(id);
    if (!b) return;
    b.body.destroy();
    b.tag.destroy();
    this.bumpers.delete(id);
    // Anyone bumped by the leaver keeps falling without credit
    for (const o of this.bumpers.values()) if (o.lastHit?.by === id) o.lastHit = null;
    this.resizeBeforeStart();
  }

  updatePlayer(entry: RosterEntry) {
    const b = this.bumpers.get(entry.playerId);
    if (!b) return;
    b.entry = entry;
    b.tag.setText(entry.name);
    if (entry.status === 'disconnected') b.axis = { x: 0, y: 0 }; // drifts, can still be pushed off
  }

  /** Before the round starts, size the platform for the player count (smaller with 2). */
  private resizeBeforeStart() {
    if (this.clock > 0) return;
    this.r0 = startRadius(this.bumpers.size);
    this.radius = this.r0;
    for (const b of this.bumpers.values()) this.placeAtSpawn(b);
    this.drawPlatform();
  }

  private spawnPos(b: Bumper) {
    const a = spawnAngle(SLOTS[b.entry.slot].corner);
    const d = this.radius * SUMO.spawnFrac;
    return { x: this.cx + Math.cos(a) * d, y: this.cy + Math.sin(a) * d };
  }

  private placeAtSpawn(b: Bumper) {
    const p = this.spawnPos(b);
    b.body.setPosition(p.x, p.y).setVelocity(0, 0).setAcceleration(0, 0);
  }

  // ---------------------------------------------------------------- input

  onInput(id: string, input: Input) {
    const b = this.bumpers.get(id);
    if (!b || this.paused) return;
    if (input.type === 'axis') b.axis = { x: input.x, y: input.y };
  }

  // ---------------------------------------------------------------- physics

  private canCollide(img: Phaser.Physics.Arcade.Image) {
    const b = this.bumpers.get(img.getData('id') as string);
    return Boolean(b && b.phase === 'alive' && this.clock >= b.shieldUntil);
  }

  private onBump(ia: Phaser.Physics.Arcade.Image, ib: Phaser.Physics.Arcade.Image) {
    const a = this.bumpers.get(ia.getData('id') as string);
    const b = this.bumpers.get(ib.getData('id') as string);
    if (!a || !b) return;
    a.lastHit = { by: b.entry.playerId, at: this.clock };
    b.lastHit = { by: a.entry.playerId, at: this.clock };
  }

  private fall(b: Bumper) {
    b.phase = 'falling';
    b.body.setAcceleration(0, 0);
    b.body.disableBody(false, false);
    b.tag.setVisible(false);

    const creditId = koCredit(
      b.entry.playerId,
      b.lastHit,
      this.clock,
      (id) => this.bumpers.get(id)?.phase === 'alive',
    );
    const bumper = creditId ? this.bumpers.get(creditId) : undefined;
    // 2v2: pushing your own teammate off scores nothing
    const attacker = bumper && !sameTeam(bumper.entry.slot, b.entry.slot) ? bumper : undefined;
    // Whoever this player bumped can no longer be KO'd "by" them: they're gone
    for (const o of this.bumpers.values()) if (o.lastHit?.by === b.entry.playerId) o.lastHit = null;
    b.lastHit = null;
    if (attacker) {
      attacker.kos += 1;
      popText(
        this.scene,
        attacker.body.x,
        attacker.body.y - 90,
        '+1 KO',
        SLOTS[attacker.entry.slot].colour,
      );
      popText(this.scene, b.body.x, b.body.y, 'KO!', '#ffffff', 72);
    } else {
      popText(this.scene, b.body.x, b.body.y, 'Oops!', '#9aa0b4', 56);
    }

    this.scene.tweens.add({
      targets: b.body,
      scale: 0.25,
      alpha: 0,
      angle: 200,
      duration: SUMO.fallMs,
      ease: 'Quad.easeIn',
      onComplete: () => {
        b.phase = 'out';
        b.respawnAt = this.clock + SUMO.respawnMs;
      },
    });
  }

  private respawn(b: Bumper) {
    const p = this.spawnPos(b);
    b.body.enableBody(true, p.x, p.y, true, true);
    b.body.setScale(1).setAlpha(1).setAngle(0);
    b.phase = 'alive';
    b.lastHit = null;
    b.shieldUntil = this.clock + SUMO.shieldMs;
    b.tag.setVisible(true);
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.scene.physics.pause();
      this.scene.tweens.pauseAll();
      for (const b of this.bumpers.values()) b.axis = { x: 0, y: 0 };
    } else {
      this.scene.physics.resume();
      this.scene.tweens.resumeAll();
    }
  }

  update(_time: number, delta: number) {
    if (!this.paused) {
      this.clock += delta;
      this.radius = radiusAt(this.r0, this.clock);
    }
    this.drawPlatform();

    for (const b of this.bumpers.values()) {
      if (!this.paused) {
        if (b.phase === 'alive') {
          b.body.setAcceleration(b.axis.x * SUMO.accel, b.axis.y * SUMO.accel);
          if (isOffPlatform(b.body.x, b.body.y, this.cx, this.cy, this.radius)) this.fall(b);
        } else if (b.phase === 'out' && this.clock >= b.respawnAt) {
          this.respawn(b);
        }
      }

      if (b.phase === 'alive') {
        // Blink while shielded; half-transparent while the phone is disconnected
        const shielded = this.clock < b.shieldUntil;
        const base = b.entry.status === 'disconnected' ? 0.45 : 1;
        b.body.setAlpha(shielded && Math.floor(this.clock / 120) % 2 === 0 ? 0.3 : base);
        placeTag(b.tag, b.body.x, b.body.y, this.arena.y);
      }
    }
  }

  private drawPlatform() {
    const g = this.gfx;
    const r = this.radius;
    const shrinking = this.clock > 0 && r > SUMO.minRadius && !this.paused;
    g.clear();
    // Soft shadow + platform
    g.fillStyle(0x000000, 0.35).fillCircle(this.cx, this.cy + 18, r + 6);
    g.fillStyle(0x232a4d, 1).fillCircle(this.cx, this.cy, r);
    // Rings so movement is easy to read
    g.lineStyle(4, 0x2f3866, 1).strokeCircle(this.cx, this.cy, r * 0.66);
    g.lineStyle(4, 0x2f3866, 1).strokeCircle(this.cx, this.cy, r * 0.33);
    // Edge: pulses red while the platform is shrinking
    const pulse = shrinking ? 0.55 + 0.45 * Math.sin(this.clock / 180) : 1;
    g.lineStyle(12, shrinking ? 0xff5252 : 0xe0e4ff, pulse).strokeCircle(this.cx, this.cy, r);
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    const out: Record<string, number> = {};
    for (const [id, b] of this.bumpers) out[id] = b.kos;
    return out;
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.bumpers.keys()]) this.removePlayer(id);
    this.gfx.destroy();
  }
}
