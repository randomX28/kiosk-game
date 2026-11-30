import Phaser from 'phaser';
import { SLOT_IDS, SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { popText } from '../common';
import { scoresOf } from '../util';
import { text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { TOWER, canJump, gapCentre, gapWidth, walk, walkSpeed } from './rules';

const SLAB = 22;

interface Climber {
  entry: RosterEntry;
  sprite: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  floorLabel: Phaser.GameObjects.Text;
  floor: number;
  x: number;
  dir: 1 | -1;
  /** Smoothed camera floor for this lane */
  cam: number;
  jumpUntil: number;
  stunUntil: number;
  lane: { x: number; w: number };
}

/**
 * Tower Race (plan §7): one lane per player, side by side. You walk back and
 * forth on your floor; tap to jump through the gap in the ceiling. Miss it
 * and you bonk your head. Every lane has the same tower. Score = floors climbed.
 */
export class TowerRace implements GameModule {
  id = 'tower-race';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private g!: Phaser.GameObjects.Graphics;
  private climbers = new Map<string, Climber>();
  private seed = Math.floor(Math.random() * 2 ** 31);
  private paused = true;
  private clock = 0;
  private baseY = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    this.baseY = arena.y + arena.h - 150;
    this.g = scene.add.graphics().setDepth(1);
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const sprite = this.scene.add.image(0, 0, shapeKey(entry.slot)).setDepth(5);
    const name = this.scene.add
      .text(0, this.arena.y + 16, entry.name, { ...text(30), stroke: '#000', strokeThickness: 6 })
      .setOrigin(0.5, 0)
      .setDepth(10);
    const floorLabel = this.scene.add
      .text(0, this.arena.y + this.arena.h - 20, '', text(44, SLOTS[entry.slot].colour))
      .setOrigin(0.5, 1)
      .setDepth(10);
    this.climbers.set(entry.playerId, {
      entry,
      sprite,
      name,
      floorLabel,
      floor: entry.score, // restores the score if the display restarted mid-round
      x: 0.5,
      dir: SLOT_IDS.indexOf(entry.slot) % 2 ? -1 : 1,
      cam: entry.score,
      jumpUntil: 0,
      stunUntil: 0,
      lane: { x: 0, w: 0 },
    });
    this.layout();
  }

  removePlayer(id: string) {
    const c = this.climbers.get(id);
    if (!c) return;
    c.sprite.destroy();
    c.name.destroy();
    c.floorLabel.destroy();
    this.climbers.delete(id);
    this.layout();
  }

  updatePlayer(entry: RosterEntry) {
    const c = this.climbers.get(entry.playerId);
    if (!c) return;
    c.entry = entry;
    c.name.setText(entry.name);
  }

  /** One lane per player, in slot order, centred (a lone player gets half the width). */
  private layout() {
    const list = [...this.climbers.values()].sort((a, b) =>
      a.entry.slot.localeCompare(b.entry.slot),
    );
    const n = Math.max(2, list.length);
    const w = this.arena.w / n;
    const x0 = this.arena.x + (this.arena.w - w * list.length) / 2;
    list.forEach((c, i) => {
      c.lane = { x: x0 + i * w, w };
      const size = Math.min(PLAYER_SIZE * 0.75, w * TOWER.spriteFrac);
      c.sprite.setScale(size / PLAYER_SIZE);
      c.name.setX(c.lane.x + w / 2);
      c.floorLabel.setX(c.lane.x + w / 2);
    });
  }

  // ---------------------------------------------------------------- input

  onInput(id: string, input: Input) {
    const c = this.climbers.get(id);
    if (!c || this.paused || input.type !== 'btn' || !input.down) return;
    if (this.clock < c.jumpUntil || this.clock < c.stunUntil) return;
    if (canJump(this.seed, c.floor, this.centreFrac(c))) {
      c.jumpUntil = this.clock + TOWER.jumpMs;
      c.floor += 1;
    } else {
      c.stunUntil = this.clock + TOWER.bonkMs;
      popText(this.scene, c.sprite.x, c.sprite.y - 60, 'BONK!', '#ff8a80', 44);
      this.scene.tweens.add({
        targets: c.sprite,
        angle: { from: -18, to: 18 },
        duration: 80,
        yoyo: true,
        repeat: 3,
        onComplete: () => c.sprite.setAngle(0),
      });
    }
  }

  /** Sprite centre as a fraction of the lane width (what the gap is measured in). */
  private centreFrac(c: Climber) {
    const size = c.sprite.displayWidth;
    return (6 + size / 2 + c.x * (c.lane.w - 12 - size)) / c.lane.w;
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) this.scene.tweens.pauseAll();
    else this.scene.tweens.resumeAll();
  }

  update(_time: number, delta: number) {
    if (!this.paused) this.clock += delta;
    const dt = this.paused ? 0 : delta / 1000;
    const g = this.g.clear();

    for (const c of this.climbers.values()) {
      const { x: lx, w } = c.lane;
      const size = c.sprite.displayWidth;
      // Walk (not while stunned or mid-jump)
      if (dt && this.clock >= c.stunUntil && this.clock >= c.jumpUntil) {
        Object.assign(c, walk(c.x, c.dir, walkSpeed(c.floor) * dt));
      }
      c.cam += (c.floor - c.cam) * Math.min(1, dt * 6);

      // Lane background + walls
      const colour = SLOTS[c.entry.slot].colourNum;
      g.fillStyle(colour, 0.08).fillRect(lx, this.arena.y, w, this.arena.h);
      g.fillStyle(0x0b0d17, 1).fillRect(lx, this.arena.y, 6, this.arena.h);
      g.fillRect(lx + w - 6, this.arena.y, 6, this.arena.h);

      // Floors: slab k is the ceiling of floor k-1, with that floor's gap
      const first = Math.max(0, Math.floor(c.cam) - 1);
      for (let k = first; k < first + 10; k++) {
        const y = this.baseY - (k - c.cam) * TOWER.floorH;
        if (y < this.arena.y + 60 || y > this.arena.y + this.arena.h) continue;
        const next = k === c.floor + 1; // the ceiling you're aiming for
        g.fillStyle(next ? 0xe0e4ff : 0x4a5280, 1);
        if (k === 0) {
          g.fillRect(lx + 6, y, w - 12, SLAB);
          continue;
        }
        const gc = gapCentre(this.seed, k - 1);
        const gw = gapWidth(k - 1);
        const a = lx + 6;
        const b = lx + w - 6;
        const gl = lx + (gc - gw / 2) * w;
        const gr = lx + (gc + gw / 2) * w;
        if (gl > a) g.fillRect(a, y, gl - a, SLAB);
        if (b > gr) g.fillRect(gr, y, b - gr, SLAB);
        if (next) {
          // Light up the shaft under the gap you need to jump through
          g.fillStyle(colour, 0.3).fillRect(gl, y + SLAB, gr - gl, TOWER.floorH - SLAB);
        }
      }

      // Player: standing on floor `floor`, or rising mid-jump
      let shown = c.floor;
      if (this.clock < c.jumpUntil) {
        const t = 1 - (c.jumpUntil - this.clock) / TOWER.jumpMs;
        shown = c.floor - 1 + Phaser.Math.Easing.Quadratic.Out(t);
      }
      const px = lx + this.centreFrac(c) * w;
      const py = this.baseY - (shown - c.cam) * TOWER.floorH - size / 2;
      c.sprite.setPosition(px, py);
      const stunned = this.clock < c.stunUntil;
      c.sprite
        .setAlpha(c.entry.status === 'disconnected' ? 0.45 : 1)
        .setTint(stunned ? 0xff8a80 : 0xffffff);
      const label = `Floor ${c.floor}`;
      if (c.floorLabel.text !== label) c.floorLabel.setText(label);
    }
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    return scoresOf(this.climbers, (c) => c.floor);
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.climbers.keys()]) this.removePlayer(id);
    this.g.destroy();
  }
}
