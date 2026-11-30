import Phaser from 'phaser';
import { SLOT_IDS, SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { popText } from '../common';
import { scoresOf } from '../util';
import { text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { CYCLES, DIRS, queueTurn, startFor, step, stepMsAt, type Dir, type Rider } from './rules';

interface Cycle {
  entry: RosterEntry;
  rider: Rider;
  head: Phaser.GameObjects.Image;
  tag: Phaser.GameObjects.Text;
  score: number;
}

type Phase = 'between' | 'riding';

/**
 * Light Cycles (plan §7): turn with the d-pad, never hit a wall or a trail.
 * Played in short heats: every crash gives +1 to everyone still riding, and
 * the last rider standing gets +1 more. Solo: +1 per 30 cells survived.
 */
export class LightCycles implements GameModule {
  id = 'light-cycles';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private cols = 0;
  private rows = 0;
  private gx = 0;
  private gy = 0;
  private grid!: Uint8Array;
  private canvas!: Phaser.GameObjects.RenderTexture;
  private cycles = new Map<string, Cycle>();
  private banner!: Phaser.GameObjects.Text;
  private phase: Phase = 'between';
  private phaseAt = 0;
  private heat = 0;
  private steps = 0;
  private stepAcc = 0;
  private heatPlayers = 0;
  private paused = true;
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    const c = CYCLES.cell;
    this.cols = Math.floor(arena.w / c);
    this.rows = Math.floor(arena.h / c);
    this.gx = arena.x + (arena.w - this.cols * c) / 2;
    this.gy = arena.y + (arena.h - this.rows * c) / 2;
    this.grid = new Uint8Array(this.cols * this.rows);

    const lines = scene.add.graphics().setDepth(1).lineStyle(1, 0x2c3257, 0.6);
    for (let x = 0; x <= this.cols; x += 5)
      lines.lineBetween(this.gx + x * c, this.gy, this.gx + x * c, this.gy + this.rows * c);
    for (let y = 0; y <= this.rows; y += 5)
      lines.lineBetween(this.gx, this.gy + y * c, this.gx + this.cols * c, this.gy + y * c);

    this.canvas = scene.add
      .renderTexture(this.gx, this.gy, this.cols * c, this.rows * c)
      .setOrigin(0)
      .setDepth(2);
    this.banner = scene.add
      .text(arena.x + arena.w / 2, arena.y + arena.h / 2, '', {
        ...text(120),
        stroke: '#000',
        strokeThickness: 14,
      })
      .setOrigin(0.5)
      .setDepth(20);
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const head = this.scene.add
      .image(0, 0, shapeKey(entry.slot))
      .setScale((CYCLES.cell * 2.6) / PLAYER_SIZE)
      .setDepth(5);
    const tag = this.scene.add
      .text(0, 0, entry.name, { ...text(30), stroke: '#000', strokeThickness: 6 })
      .setOrigin(0.5, 1)
      .setDepth(10);
    const rider: Rider = { id: entry.playerId, x: 0, y: 0, dir: 'up', queue: [], alive: false };
    this.cycles.set(entry.playerId, { entry, rider, head, tag, score: entry.score });
    if (this.phase === 'between') this.placeAtStart(this.cycles.get(entry.playerId)!);
    else head.setVisible(false); // joins the next heat
  }

  removePlayer(id: string) {
    const c = this.cycles.get(id);
    if (!c) return;
    c.head.destroy();
    c.tag.destroy();
    this.cycles.delete(id);
  }

  updatePlayer(entry: RosterEntry) {
    const c = this.cycles.get(entry.playerId);
    if (!c) return;
    c.entry = entry;
    c.tag.setText(entry.name);
  }

  onInput(id: string, input: Input) {
    const c = this.cycles.get(id);
    if (!c || this.paused || input.type !== 'btn' || !input.down) return;
    if (input.id in DIRS && c.rider.alive) queueTurn(c.rider, input.id as Dir);
  }

  // ---------------------------------------------------------------- heats

  private owner(id: string) {
    const c = this.cycles.get(id);
    return c ? SLOT_IDS.indexOf(c.entry.slot) : 0;
  }

  private fillCell(x: number, y: number, colour: number, alpha = 1) {
    const c = CYCLES.cell;
    this.canvas.fill(colour, alpha, x * c + 1, y * c + 1, c - 2, c - 2);
  }

  private placeAtStart(c: Cycle) {
    const s = startFor(SLOTS[c.entry.slot].corner, this.cols, this.rows);
    Object.assign(c.rider, s, { queue: [], alive: true });
    this.grid[s.y * this.cols + s.x] = this.owner(c.entry.playerId) + 1;
    this.fillCell(s.x, s.y, SLOTS[c.entry.slot].colourNum);
    c.head.setVisible(true).setAlpha(1).setAngle(0);
    this.placeHead(c);
  }

  private startHeat() {
    this.heat += 1;
    this.steps = 0;
    this.stepAcc = 0;
    this.grid.fill(0);
    this.canvas.clear();
    for (const c of this.cycles.values()) this.placeAtStart(c);
    this.heatPlayers = this.cycles.size;
    this.phase = 'riding';
    this.phaseAt = this.clock;
    this.banner.setText('GO!').setAlpha(1);
    this.scene.tweens.add({ targets: this.banner, alpha: 0, delay: 300, duration: 400 });
  }

  private endHeat(winner: Cycle | null) {
    this.phase = 'between';
    this.phaseAt = this.clock;
    if (winner && this.heatPlayers > 1) {
      winner.score += 1;
      this.banner.setText(`${winner.entry.name} wins!`).setColor(SLOTS[winner.entry.slot].colour);
    } else this.banner.setText(this.heatPlayers > 1 ? 'Draw!' : 'Crashed!').setColor('#ffffff');
    this.banner.setAlpha(1);
  }

  private doStep() {
    const riders = [...this.cycles.values()].map((c) => c.rider);
    const crashed = step(riders, this.grid, this.cols, this.rows, (id) => this.owner(id));
    this.steps += 1;
    for (const c of this.cycles.values()) {
      if (c.rider.alive) this.fillCell(c.rider.x, c.rider.y, SLOTS[c.entry.slot].colourNum);
    }
    const alive = [...this.cycles.values()].filter((c) => c.rider.alive);
    if (crashed.length) {
      for (const id of crashed) {
        const c = this.cycles.get(id)!;
        popText(this.scene, c.head.x, c.head.y, 'CRASH!', SLOTS[c.entry.slot].colour, 48);
        this.scene.tweens.add({ targets: c.head, alpha: 0.25, angle: 180, duration: 400 });
      }
      // Everyone still riding outlived them
      for (const c of alive) c.score += crashed.length;
    }
    if (this.heatPlayers === 1) {
      const solo = [...this.cycles.values()][0];
      if (solo && solo.rider.alive && this.steps % CYCLES.soloStepsPerPoint === 0) solo.score += 1;
      if (!alive.length) this.endHeat(null);
    } else if (alive.length <= 1) this.endHeat(alive[0] ?? null);
  }

  private placeHead(c: Cycle) {
    const cell = CYCLES.cell;
    const x = this.gx + (c.rider.x + 0.5) * cell;
    const y = this.gy + (c.rider.y + 0.5) * cell;
    c.head.setPosition(x, y);
    const above = y - 40 > this.arena.y;
    c.tag.setOrigin(0.5, above ? 1 : 0).setPosition(x, above ? y - 32 : y + 32);
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) this.scene.tweens.pauseAll();
    else this.scene.tweens.resumeAll();
  }

  update(_time: number, delta: number) {
    if (this.paused) return;
    this.clock += delta;
    if (this.phase === 'between') {
      if (this.cycles.size && (this.heat === 0 || this.clock - this.phaseAt >= CYCLES.betweenMs))
        this.startHeat();
      return;
    }
    this.stepAcc += delta;
    let guard = 4;
    while (this.phase === 'riding' && this.stepAcc >= stepMsAt(this.steps) && guard--) {
      this.stepAcc -= stepMsAt(this.steps);
      this.doStep();
    }
    for (const c of this.cycles.values()) {
      if (c.rider.alive) this.placeHead(c);
      if (c.rider.alive) c.head.setAlpha(c.entry.status === 'disconnected' ? 0.45 : 1);
    }
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    return scoresOf(this.cycles, (c) => c.score);
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.cycles.keys()]) this.removePlayer(id);
    this.canvas.destroy();
  }
}
