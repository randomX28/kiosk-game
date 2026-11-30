import Phaser from 'phaser';
import { SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { makeTag, placeTag } from '../common';
import { spawnPoint, text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';

const SPEED = 750; // px/s at full joystick
const PX_PER_POINT = 100;

interface Avatar {
  entry: RosterEntry;
  body: Phaser.Physics.Arcade.Image;
  tag: Phaser.GameObjects.Text;
  axis: { x: number; y: number };
  /** Distance travelled in px; the score */
  dist: number;
  last: { x: number; y: number };
}

/**
 * Warm-up: move around the arena and bump into each other.
 * Score = distance travelled, so keep moving! Used to test the round flow.
 */
export class WarmUp implements GameModule {
  id = 'warm-up';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private avatars = new Map<string, Avatar>();
  private group!: Phaser.Physics.Arcade.Group;
  private paused = true;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    scene.physics.world.setBounds(arena.x, arena.y, arena.w, arena.h);
    this.group = scene.physics.add.group({ collideWorldBounds: true, bounceX: 0.6, bounceY: 0.6 });
    scene.physics.add.collider(this.group, this.group);
    scene.add
      .text(arena.x + arena.w / 2, arena.y + arena.h / 2, 'Keep moving!\nDistance = points', {
        ...text(56, '#2c3257'),
        align: 'center',
      })
      .setOrigin(0.5);
  }

  addPlayer(entry: RosterEntry) {
    const p = spawnPoint(SLOTS[entry.slot].corner, this.arena);
    const body = this.scene.physics.add.image(p.x, p.y, shapeKey(entry.slot));
    this.group.add(body);
    body.setCircle(PLAYER_SIZE / 2 - 8, 8, 8);
    const tag = makeTag(this.scene, entry.name);
    this.avatars.set(entry.playerId, {
      entry,
      body,
      tag,
      axis: { x: 0, y: 0 },
      dist: entry.score * PX_PER_POINT,
      last: { x: p.x, y: p.y },
    });
    this.updatePlayer(entry);
  }

  removePlayer(id: string) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.body.destroy();
    a.tag.destroy();
    this.avatars.delete(id);
  }

  updatePlayer(entry: RosterEntry) {
    const a = this.avatars.get(entry.playerId);
    if (!a) return;
    a.entry = entry;
    a.tag.setText(entry.name);
    const gone = entry.status === 'disconnected';
    a.body.setAlpha(gone ? 0.35 : 1);
    if (gone) a.axis = { x: 0, y: 0 }; // freeze during the grace period
  }

  onInput(id: string, input: Input) {
    const a = this.avatars.get(id);
    if (a && input.type === 'axis') a.axis = { x: input.x, y: input.y };
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.scene.physics.pause();
      for (const a of this.avatars.values()) a.axis = { x: 0, y: 0 };
    } else {
      this.scene.physics.resume();
    }
  }

  update() {
    for (const a of this.avatars.values()) {
      if (!this.paused) {
        const { x, y } = a.axis;
        const v = a.body.body!.velocity;
        if (x !== 0 || y !== 0) a.body.setVelocity(x * SPEED, y * SPEED);
        else a.body.setVelocity(v.x * 0.85, v.y * 0.85);
        a.dist += Phaser.Math.Distance.Between(a.last.x, a.last.y, a.body.x, a.body.y);
      }
      a.last = { x: a.body.x, y: a.body.y };
      placeTag(a.tag, a.body.x, a.body.y, this.arena.y);
    }
  }

  getScores() {
    const out: Record<string, number> = {};
    for (const [id, a] of this.avatars) out[id] = Math.floor(a.dist / PX_PER_POINT);
    return out;
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.avatars.keys()]) this.removePlayer(id);
  }
}
