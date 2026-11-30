import Phaser from 'phaser';
import { SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { makeTag, placeTag, popText, teamRound } from '../common';
import { scoresOf } from '../util';
import { text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { HOCKEY, assignTeams, hitPuck, stepPuck, type Rink, type Team, type Vec } from './rules';

interface Paddle {
  entry: RosterEntry;
  sprite: Phaser.GameObjects.Image;
  tag: Phaser.GameObjects.Text;
  axis: Vec;
  vel: Vec;
  team: Team;
  /** Goals this player is credited with (last of their team to touch the puck) */
  credited: number;
}

const SUBSTEPS = 3;

/**
 * Air Hockey (plan §7): top team vs bottom team, goals at the ends of the
 * portrait rink. Each paddle stays in its own half. Every goal gives one
 * point to each player on the scoring team.
 */
export class AirHockey implements GameModule {
  id = 'air-hockey';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private rink!: Rink;
  private midY = 0;
  private paddles = new Map<string, Paddle>();
  private puck!: Phaser.GameObjects.Container;
  private puckPos: Vec = { x: 0, y: 0 };
  private puckVel: Vec = { x: 0, y: 0 };
  /** Puck is off the table after a goal until this time */
  private resetAt = 0;
  private serveTo: Team = 'top';
  /** Last paddle of each team to hit the puck */
  private lastTouch: Record<Team, string | null> = { top: null, bottom: null };
  private goals: Record<Team, number> = { top: 0, bottom: 0 };
  private teamScore!: Record<Team, Phaser.GameObjects.Text>;
  private teamLabel!: Record<Team, Phaser.GameObjects.Text>;
  private paused = true;
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    this.rink = {
      left: arena.x,
      right: arena.x + arena.w,
      top: arena.y,
      bottom: arena.y + arena.h,
    };
    this.midY = arena.y + arena.h / 2;
    const cx = arena.x + arena.w / 2;

    // Markings
    const g = scene.add.graphics().setDepth(1);
    g.lineStyle(6, 0x3949ab, 0.8).lineBetween(arena.x, this.midY, arena.x + arena.w, this.midY);
    g.strokeCircle(cx, this.midY, 120);
    for (const y of [this.rink.top, this.rink.bottom]) {
      const dir = y === this.rink.top ? 1 : -1;
      g.lineStyle(6, 0xff5252, 0.6);
      g.beginPath();
      g.arc(cx, y, HOCKEY.goalW / 2 + 30, dir > 0 ? 0 : Math.PI, dir > 0 ? Math.PI : 2 * Math.PI);
      g.strokePath();
      // Goal mouth: a gap in the rink wall
      g.fillStyle(0x000000, 1).fillRect(
        cx - HOCKEY.goalW / 2,
        y - (dir > 0 ? 16 : 0),
        HOCKEY.goalW,
        16,
      );
      g.fillStyle(0xffffff, 1);
      g.fillRect(cx - HOCKEY.goalW / 2 - 12, y - 14, 12, 28);
      g.fillRect(cx + HOCKEY.goalW / 2, y - 14, 12, 28);
    }

    // Big faint team scores in each half
    this.teamScore = {
      top: scene.add
        .text(cx, this.midY - 230, '0', text(220, '#ffffff'))
        .setOrigin(0.5)
        .setAlpha(0.08),
      bottom: scene.add
        .text(cx, this.midY + 230, '0', text(220, '#ffffff'))
        .setOrigin(0.5)
        .setAlpha(0.08),
    };

    // Who defends which goal
    const label = (y: number, oy: number) =>
      scene.add.text(cx, y, '', text(30, '#c5cae9')).setOrigin(0.5, oy).setDepth(2);
    this.teamLabel = {
      top: label(this.rink.top + 128, 0),
      bottom: label(this.rink.bottom - 128, 1),
    };

    const disc = scene.add.circle(0, 0, HOCKEY.puckR, 0x0b0d17).setStrokeStyle(8, 0xffffff);
    const dot = scene.add.circle(0, 0, 10, 0xffd54f);
    this.puck = scene.add.container(cx, this.midY, [disc, dot]).setDepth(6);
    this.puckPos = { x: cx, y: this.midY };
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const sprite = this.scene.add
      .image(0, 0, shapeKey(entry.slot))
      .setScale((HOCKEY.paddleR * 2) / PLAYER_SIZE)
      .setDepth(5);
    this.paddles.set(entry.playerId, {
      entry,
      sprite,
      tag: makeTag(this.scene, entry.name),
      axis: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      team: 'top',
      credited: teamRound() ? entry.score : 0,
    });
    this.retarget();
  }

  removePlayer(id: string) {
    const p = this.paddles.get(id);
    if (!p) return;
    p.sprite.destroy();
    p.tag.destroy();
    this.paddles.delete(id);
    this.retarget();
  }

  updatePlayer(entry: RosterEntry) {
    const p = this.paddles.get(entry.playerId);
    if (!p) return;
    p.entry = entry;
    p.tag.setText(entry.name);
    if (entry.status === 'disconnected') p.axis = { x: 0, y: 0 };
  }

  /** Before the round starts, (re)pick teams and line paddles up in front of their goals. */
  private retarget() {
    const teams = assignTeams([...this.paddles.values()].map((p) => p.entry.slot));
    if (this.clock > 0) {
      // Mid-round: keep teams; only a new paddle gets placed
      for (const p of this.paddles.values()) {
        if (!p.sprite.getData('placed')) {
          p.team = teams.get(p.entry.slot)!;
          this.place(p, 0, 1);
        }
      }
    } else {
      for (const team of ['top', 'bottom'] as Team[]) {
        const members = [...this.paddles.values()]
          .filter((p) => teams.get(p.entry.slot) === team)
          .sort((a, b) => a.entry.slot.localeCompare(b.entry.slot));
        members.forEach((p, i) => {
          p.team = team;
          this.place(p, i, members.length);
        });
      }
    }
    this.restoreGoals();
    this.updateLabels();
  }

  /**
   * After a display restart mid-round the roster still has everyone's score:
   * rebuild the team goals from it. Normally every member shows the team's
   * goals; in a 2v2 round each goal is credited to one player, so add them up.
   */
  private restoreGoals() {
    for (const team of ['top', 'bottom'] as Team[]) {
      const members = [...this.paddles.values()].filter((p) => p.team === team);
      const fromRoster = teamRound()
        ? members.reduce((sum, p) => sum + p.entry.score, 0)
        : Math.max(0, ...members.map((p) => p.entry.score));
      if (fromRoster > this.goals[team]) {
        this.goals[team] = fromRoster;
        this.teamScore[team].setText(String(fromRoster));
      }
    }
  }

  private updateLabels() {
    for (const team of ['top', 'bottom'] as Team[]) {
      const names = [...this.paddles.values()]
        .filter((p) => p.team === team)
        .map((p) => p.entry.name);
      this.teamLabel[team].setText(names.length ? `${names.join(' & ')}'s goal` : '');
    }
  }

  private place(p: Paddle, i: number, n: number) {
    const x = this.arena.x + (this.arena.w * (i + 1)) / (n + 1);
    const y = p.team === 'top' ? this.rink.top + 230 : this.rink.bottom - 230;
    p.sprite.setPosition(x, y).setData('placed', true);
  }

  onInput(id: string, input: Input) {
    const p = this.paddles.get(id);
    if (p && !this.paused && input.type === 'axis') p.axis = { x: input.x, y: input.y };
  }

  // ---------------------------------------------------------------- loop

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.scene.tweens.pauseAll();
      for (const p of this.paddles.values()) p.axis = { x: 0, y: 0 };
    } else this.scene.tweens.resumeAll();
  }

  private movePaddles(dt: number) {
    const r = HOCKEY.paddleR;
    for (const p of this.paddles.values()) {
      const minY = p.team === 'top' ? this.rink.top + r : this.midY + HOCKEY.centreGap;
      const maxY = p.team === 'top' ? this.midY - HOCKEY.centreGap : this.rink.bottom - r;
      const ox = p.sprite.x;
      const oy = p.sprite.y;
      const x = Phaser.Math.Clamp(
        ox + p.axis.x * HOCKEY.paddleSpeed * dt,
        this.rink.left + r,
        this.rink.right - r,
      );
      const y = Phaser.Math.Clamp(oy + p.axis.y * HOCKEY.paddleSpeed * dt, minY, maxY);
      p.sprite.setPosition(x, y);
      p.vel = dt ? { x: (x - ox) / dt, y: (y - oy) / dt } : { x: 0, y: 0 };
    }
    this.separatePaddles();
  }

  /** Teammates share a half: push overlapping paddles apart so they don't stack. */
  private separatePaddles() {
    const list = [...this.paddles.values()];
    const minD = HOCKEY.paddleR * 2;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!.sprite;
        const b = list[j]!.sprite;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= minD) continue;
        const nx = d ? dx / d : 1;
        const ny = d ? dy / d : 0;
        const push = (minD - d) / 2;
        a.setPosition(a.x - nx * push, a.y - ny * push);
        b.setPosition(b.x + nx * push, b.y + ny * push);
      }
    }
    // Pushing may have moved a paddle out of its half: clamp again
    const r = HOCKEY.paddleR;
    for (const p of list) {
      const minY = p.team === 'top' ? this.rink.top + r : this.midY + HOCKEY.centreGap;
      const maxY = p.team === 'top' ? this.midY - HOCKEY.centreGap : this.rink.bottom - r;
      p.sprite.setPosition(
        Phaser.Math.Clamp(p.sprite.x, this.rink.left + r, this.rink.right - r),
        Phaser.Math.Clamp(p.sprite.y, minY, maxY),
      );
    }
  }

  private stepPuck(dt: number) {
    for (const p of this.paddles.values()) {
      const hit = hitPuck(this.puckPos, this.puckVel, { x: p.sprite.x, y: p.sprite.y }, p.vel);
      if (hit) {
        this.puckPos = hit.pos;
        this.puckVel = hit.vel;
        this.lastTouch[p.team] = p.entry.playerId;
      }
    }
    const s = stepPuck(this.puckPos, this.puckVel, dt, this.rink);
    this.puckPos = s.pos;
    this.puckVel = s.vel;
    if (s.goal) this.goal(s.goal === 'top' ? 'bottom' : 'top', s.goal);
  }

  private goal(scorer: Team, conceded: Team) {
    this.goals[scorer] += 1;
    this.teamScore[scorer].setText(String(this.goals[scorer]));
    const team = [...this.paddles.values()].filter((p) => p.team === scorer);
    // One player gets the credit: the last of the team to touch the puck, else the first
    const credit = this.paddles.get(this.lastTouch[scorer] ?? '') ?? team[0];
    if (credit) credit.credited += 1;
    this.lastTouch = { top: null, bottom: null };
    const colour = team[0] ? SLOTS[team[0].entry.slot].colour : '#ffffff';
    popText(this.scene, this.arena.x + this.arena.w / 2, this.midY, 'GOAL!', colour, 140);
    for (const p of team) {
      popText(this.scene, p.sprite.x, p.sprite.y - 80, '+1', SLOTS[p.entry.slot].colour, 52);
    }
    this.puck.setVisible(false);
    this.resetAt = this.clock + HOCKEY.resetMs;
    this.serveTo = conceded;
  }

  private servePuck() {
    this.resetAt = 0;
    const cx = this.arena.x + this.arena.w / 2;
    this.puckPos = { x: cx, y: this.midY };
    // Drift gently towards the team that just conceded, so they get it first
    this.puckVel = { x: Phaser.Math.Between(-60, 60), y: this.serveTo === 'top' ? -160 : 160 };
    this.puck.setVisible(true).setScale(0);
    this.scene.tweens.add({ targets: this.puck, scale: 1, duration: 250, ease: 'Back.easeOut' });
  }

  update(_time: number, delta: number) {
    if (!this.paused) {
      this.clock += delta;
      const dt = Math.min(delta, 50) / 1000 / SUBSTEPS;
      for (let i = 0; i < SUBSTEPS; i++) {
        this.movePaddles(dt);
        if (!this.resetAt) this.stepPuck(dt);
      }
      if (this.resetAt && this.clock >= this.resetAt) this.servePuck();
    }
    this.puck.setPosition(this.puckPos.x, this.puckPos.y);
    for (const p of this.paddles.values()) {
      p.sprite.setAlpha(p.entry.status === 'disconnected' ? 0.45 : 1);
      placeTag(p.tag, p.sprite.x, p.sprite.y, this.arena.y, HOCKEY.paddleR * 2);
    }
  }

  // ---------------------------------------------------------------- scores

  /**
   * Normally every player on a team shows the team's goals (Results calls a
   * shared top score a team win). In a 2v2 round the server adds teammates'
   * scores together, so then each goal is credited to one player only.
   */
  getScores() {
    return scoresOf(this.paddles, (p) => (teamRound() ? p.credited : this.goals[p.team]));
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.paddles.keys()]) this.removePlayer(id);
    this.puck.destroy();
  }
}
