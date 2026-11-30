import Phaser from 'phaser';
import { SLOT_IDS, SLOTS, type Input, type RosterEntry, type SlotId } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { makeTag, placeTag, popText, sameTeam } from '../common';
import { scoresOf } from '../util';
import { spawnPoint, text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { PAINT, cellsInCircle, makeGrid, paint, percent, type Grid } from './rules';

const FLOOR = 0x161a2e;

interface Painter {
  entry: RosterEntry;
  body: Phaser.Physics.Arcade.Image;
  tag: Phaser.GameObjects.Text;
  axis: { x: number; y: number };
  owner: number;
}

/** Mix a slot colour into the floor colour so paint is clear but sprites stand out. */
function tint(colour: number, amount = 0.62) {
  const mix = (shift: number) =>
    Math.round(((colour >> shift) & 255) * amount + ((FLOOR >> shift) & 255) * (1 - amount));
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

/**
 * Paint Arena (plan §7): your trail paints the floor; most floor in your
 * colour at 0:00 wins. Paint buckets splash a big circle. Score = painted cells.
 */
export class PaintArena implements GameModule {
  id = 'paint-arena';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private grid!: Grid;
  private owners!: Int8Array;
  private counts = [0, 0, 0, 0];
  private canvas!: Phaser.GameObjects.RenderTexture;
  private group!: Phaser.Physics.Arcade.Group;
  private painters = new Map<string, Painter>();
  private bucket: Phaser.GameObjects.Container | null = null;
  private nextBucket: number = PAINT.bucketEveryMs;
  private paused = true;
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    this.grid = makeGrid(arena, PAINT.cell);
    this.owners = new Int8Array(this.grid.cols * this.grid.rows).fill(-1);
    this.counts = [0, 0, 0, 0];

    this.canvas = scene.add
      .renderTexture(
        this.grid.x,
        this.grid.y,
        this.grid.cols * this.grid.cell,
        this.grid.rows * this.grid.cell,
      )
      .setOrigin(0)
      .setDepth(1);

    // Faint grid lines so painted areas read as tiles
    const lines = scene.add.graphics().setDepth(2).lineStyle(2, 0x000000, 0.18);
    for (let c = 1; c < this.grid.cols; c++) {
      const x = this.grid.x + c * this.grid.cell;
      lines.lineBetween(x, this.grid.y, x, this.grid.y + this.grid.rows * this.grid.cell);
    }
    for (let r = 1; r < this.grid.rows; r++) {
      const y = this.grid.y + r * this.grid.cell;
      lines.lineBetween(this.grid.x, y, this.grid.x + this.grid.cols * this.grid.cell, y);
    }

    scene.physics.world.setBounds(arena.x, arena.y, arena.w, arena.h);
    this.group = scene.physics.add.group();
    scene.physics.add.collider(this.group, this.group);
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const p = spawnPoint(SLOTS[entry.slot].corner, this.arena, 160);
    const body = this.scene.physics.add.image(p.x, p.y, shapeKey(entry.slot)).setDepth(5);
    this.group.add(body);
    body
      .setCircle(PLAYER_SIZE / 2 - 8, 8, 8)
      .setDamping(true)
      .setDrag(PAINT.damping)
      .setMaxVelocity(PAINT.maxSpeed)
      .setBounce(0.8)
      .setCollideWorldBounds(true);
    const owner = SLOT_IDS.indexOf(entry.slot);
    this.painters.set(entry.playerId, {
      entry,
      body,
      tag: makeTag(this.scene, entry.name),
      axis: { x: 0, y: 0 },
      owner,
    });
    this.paintAt(owner, p.x, p.y, PAINT.brush * 1.6);
  }

  removePlayer(id: string) {
    const p = this.painters.get(id);
    if (!p) return;
    p.body.destroy();
    p.tag.destroy();
    this.painters.delete(id);
  }

  updatePlayer(entry: RosterEntry) {
    const p = this.painters.get(entry.playerId);
    if (!p) return;
    p.entry = entry;
    p.tag.setText(entry.name);
    if (entry.status === 'disconnected') p.axis = { x: 0, y: 0 };
  }

  onInput(id: string, input: Input) {
    const p = this.painters.get(id);
    if (p && !this.paused && input.type === 'axis') p.axis = { x: input.x, y: input.y };
  }

  // ---------------------------------------------------------------- paint

  private paintAt(owner: number, x: number, y: number, r: number) {
    const me = SLOT_IDS[owner] as SlotId;
    const changed = paint(
      this.owners,
      this.counts,
      cellsInCircle(this.grid, x, y, r),
      owner,
      (prev) => sameTeam(me, SLOT_IDS[prev] as SlotId),
    );
    if (!changed.length) return;
    const colour = tint(SLOTS[SLOT_IDS[owner] as SlotId].colourNum);
    const { cols, cell } = this.grid;
    for (const i of changed) {
      this.canvas.fill(colour, 1, (i % cols) * cell, Math.floor(i / cols) * cell, cell, cell);
    }
  }

  private spawnBucket() {
    const m = 140;
    const x = Phaser.Math.Between(this.arena.x + m, this.arena.x + this.arena.w - m);
    const y = Phaser.Math.Between(this.arena.y + m, this.arena.y + this.arena.h - m);
    const ring = this.scene.add.circle(0, 0, 52, 0xffffff).setStrokeStyle(8, 0x0b0d17);
    // Four paint blobs, one per player colour (no emoji: kiosk fonts vary)
    const blobs = SLOT_IDS.map((id, i) => {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      return this.scene.add.circle(Math.cos(a) * 20, Math.sin(a) * 20, 15, SLOTS[id].colourNum);
    });
    const label = this.scene.add
      .text(0, 78, 'PAINT!', { ...text(30), stroke: '#000', strokeThickness: 6 })
      .setOrigin(0.5);
    this.bucket = this.scene.add
      .container(x, y, [ring, ...blobs, label])
      .setDepth(4)
      .setScale(0);
    this.scene.tweens.add({ targets: this.bucket, scale: 1, duration: 300, ease: 'Back.easeOut' });
    this.scene.tweens.add({
      targets: ring,
      scale: 1.12,
      yoyo: true,
      repeat: -1,
      duration: 450,
    });
  }

  private grabBucket(p: Painter) {
    const b = this.bucket!;
    this.bucket = null;
    this.paintAt(p.owner, b.x, b.y, PAINT.bucketSplash);
    popText(this.scene, b.x, b.y - 40, 'SPLASH!', SLOTS[p.entry.slot].colour, 64);
    const splash = this.scene.add
      .circle(b.x, b.y, PAINT.bucketSplash, SLOTS[p.entry.slot].colourNum, 0.5)
      .setDepth(3);
    this.scene.tweens.add({
      targets: splash,
      alpha: 0,
      scale: 1.2,
      duration: 500,
      onComplete: () => splash.destroy(),
    });
    this.scene.tweens.killTweensOf(b.list); // the ring pulses forever
    b.destroy();
    this.nextBucket = this.clock + PAINT.bucketEveryMs;
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.scene.physics.pause();
      this.scene.tweens.pauseAll();
      for (const p of this.painters.values()) p.axis = { x: 0, y: 0 };
    } else {
      this.scene.physics.resume();
      this.scene.tweens.resumeAll();
    }
  }

  update(_time: number, delta: number) {
    if (!this.paused) {
      this.clock += delta;
      if (!this.bucket && this.clock >= this.nextBucket) this.spawnBucket();
    }
    for (const p of this.painters.values()) {
      if (!this.paused) {
        p.body.setAcceleration(p.axis.x * PAINT.accel, p.axis.y * PAINT.accel);
        this.paintAt(p.owner, p.body.x, p.body.y, PAINT.brush);
        if (
          this.bucket &&
          Phaser.Math.Distance.Between(p.body.x, p.body.y, this.bucket.x, this.bucket.y) <
            PAINT.bucketPickup
        )
          this.grabBucket(p);
      }
      p.body.setAlpha(p.entry.status === 'disconnected' ? 0.45 : 1);
      const pct = percent(this.counts[p.owner]!, this.owners.length);
      const label = `${p.entry.name} ${pct}%`;
      if (p.tag.text !== label) p.tag.setText(label);
      placeTag(p.tag, p.body.x, p.body.y, this.arena.y);
    }
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    return scoresOf(this.painters, (p) => this.counts[p.owner]!);
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.painters.keys()]) this.removePlayer(id);
    this.bucket?.destroy();
    this.canvas.destroy();
  }
}
