import Phaser from 'phaser';
import {
  SLOT_IDS,
  SLOTS,
  getGame,
  teamTotals,
  type RelayedInput,
  type RosterEntry,
  type RoundInfo,
  type SlotId,
} from '@kiosk/shared';
import type { GameModule } from '../games/GameModule';
import { createModule } from '../games';
import { ARENA, H, W, text } from '../layout';
import { fmtClock, listen, msLeft, socket, store } from '../net';
import { createPlayerTextures, shapeKey } from '../textures';

const SCORE_SEND_MS = 1000;

/**
 * Generic host for one round: runs the selected GameModule and draws the
 * shared HUD (timer, corner scores, 3-2-1 countdown, pause overlay).
 */
export class GameScene extends Phaser.Scene {
  private module!: GameModule;
  private players = new Map<string, RosterEntry>();
  private timer!: Phaser.GameObjects.Text;
  private corners = new Map<SlotId, Phaser.GameObjects.Text>();
  private countdown!: Phaser.GameObjects.Text;
  /** The game's one-line rules, shown under the 3-2-1 */
  private countdownHint!: Phaser.GameObjects.Text;
  /** 2v2 rounds: "● ■  12 – 9  ▲ ★" under the timer */
  private teamBar!: Phaser.GameObjects.Container;
  private teamScore!: Phaser.GameObjects.Text;
  private teamIcons: Phaser.GameObjects.Image[] = [];
  private pauseLayer!: Phaser.GameObjects.Container;
  private lastScoreSend = 0;
  private finished = false;
  /** ?debug: fps + input rate */
  private debug: Phaser.GameObjects.Text | null = null;
  private inputCount = 0;
  private debugAt = 0;

  constructor() {
    super('Game');
  }

  create() {
    this.players.clear();
    this.corners.clear();
    this.finished = false;
    const round = store.round;

    // Arena floor
    this.add
      .rectangle(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 0x161a2e)
      .setOrigin(0)
      .setStrokeStyle(6, 0x2c3257);

    this.module = createModule(round?.gameId ?? 'warm-up');
    this.module.create(this, ARENA);

    // HUD: game name + big timer at the top, one score box per corner
    this.add
      .text(W / 2, 40, getGame(round?.gameId ?? '')?.name ?? '', text(36, '#9aa0b4'))
      .setOrigin(0.5, 0);
    this.timer = this.add
      .text(W / 2, 150, '', text(110))
      .setOrigin(0.5)
      .setDepth(20);
    for (const id of SLOT_IDS) {
      const s = SLOTS[id];
      const left = s.corner.endsWith('left');
      const top = s.corner.startsWith('top');
      const t = this.add
        .text(left ? 50 : W - 50, top ? 235 : H - 235, '', {
          ...text(44, s.colour),
          align: left ? 'left' : 'right',
        })
        .setOrigin(left ? 0 : 1, top ? 1 : 0)
        .setDepth(20);
      this.corners.set(id, t);
    }

    createPlayerTextures(this);
    this.teamScore = this.add.text(0, 0, '', text(42)).setOrigin(0.5);
    this.teamIcons = (['P1', 'P2', 'P3', 'P4'] as SlotId[]).map((slot) =>
      this.add.image(0, 0, shapeKey(slot)).setScale(0.28),
    );
    this.teamBar = this.add
      .container(W / 2, 233, [this.teamScore, ...this.teamIcons])
      .setDepth(20)
      .setVisible(false);

    this.countdown = this.add
      .text(W / 2, H / 2, '', { ...text(360), stroke: '#000', strokeThickness: 20 })
      .setOrigin(0.5)
      .setDepth(30);
    this.countdownHint = this.add
      .text(W / 2, H / 2 + 250, getGame(round?.gameId ?? '')?.howTo ?? '', {
        ...text(50),
        stroke: '#000',
        strokeThickness: 10,
        align: 'center',
        wordWrap: { width: W - 140 },
      })
      .setOrigin(0.5, 0)
      .setDepth(30)
      .setVisible(false);

    const shade = this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0);
    const label = this.add.text(W / 2, H / 2, 'PAUSED', text(160)).setOrigin(0.5);
    this.pauseLayer = this.add.container(0, 0, [shade, label]).setDepth(40).setVisible(false);

    if (new URLSearchParams(location.search).has('debug')) {
      this.debug = this.add
        .text(W / 2, H - 40, '', text(28, '#80deea', false))
        .setOrigin(0.5)
        .setDepth(50);
    }

    listen(this, {
      roster: (r: RosterEntry[]) => this.syncRoster(r),
      round: (r: RoundInfo) => this.onRound(r),
      input: (i: RelayedInput) => this.onInput(i),
    });
    this.syncRoster(store.roster);
    if (round) this.onRound(round);
  }

  private syncRoster(roster: RosterEntry[]) {
    const ids = new Set(roster.map((r) => r.playerId));
    for (const id of this.players.keys()) {
      if (!ids.has(id)) {
        this.module.removePlayer(id);
        this.players.delete(id);
      }
    }
    for (const r of roster) {
      if (this.players.has(r.playerId)) this.module.updatePlayer(r);
      else this.module.addPlayer(r);
      this.players.set(r.playerId, r);
    }
  }

  private onRound(r: RoundInfo) {
    // Only PLAYING runs the game; the 3-2-1 and admin pause freeze it
    this.module.setPaused(r.state !== 'PLAYING');
    this.pauseLayer.setVisible(r.state === 'PAUSED');
  }

  private onInput(i: RelayedInput) {
    this.inputCount++;
    if (store.round?.state === 'PLAYING') this.module.onInput(i.playerId, i);
  }

  /**
   * Called by the director when the round leaves the Game scene.
   * On time-up, send the final scores (plan §5.2 handshake).
   */
  finish(sendResult: boolean) {
    if (this.finished) return;
    this.finished = true;
    const scores = this.module.onTimeUp();
    if (sendResult) socket.emit('result', scores);
  }

  update(time: number, delta: number) {
    this.module.update(time, delta);
    const r = store.round;
    if (!r) return;

    // Timer + countdown
    if (r.state === 'COUNTDOWN') {
      const s = Math.ceil(msLeft(r.endsAt) / 1000);
      this.countdown.setText(s > 0 ? String(s) : 'GO!').setVisible(true);
      this.countdownHint.setVisible(true);
      this.timer.setText(fmtClock(r.remaining ?? 0));
    } else {
      // Flash "GO!" for a moment after the countdown
      this.countdown.setVisible(false);
      this.countdownHint.setVisible(false);
      const left = r.state === 'PAUSED' ? (r.remaining ?? 0) : msLeft(r.endsAt);
      this.timer
        .setText(fmtClock(left))
        .setColor(left <= 10_000 && r.state === 'PLAYING' ? '#ff5252' : '#ffffff');
    }

    // Corner scores
    const scores = this.module.getScores();
    const bySlot = new Map([...this.players.values()].map((p) => [p.slot, p]));
    for (const [id, t] of this.corners) {
      const p = bySlot.get(id);
      const label = p
        ? `${p.name}${p.status === 'disconnected' ? ' (lost)' : ''}\n${scores[p.playerId] ?? 0}`
        : '';
      if (t.text !== label) t.setText(label);
    }

    // 2v2: team totals (the server ranks by these too)
    this.teamBar.setVisible(Boolean(r.teams));
    if (r.teams) {
      const t = teamTotals(
        [...this.players.values()].map((p) => ({ slot: p.slot, score: scores[p.playerId] ?? 0 })),
      );
      const label = `${t.A}  –  ${t.B}`;
      if (this.teamScore.text !== label) {
        this.teamScore.setText(label);
        // Team A's shapes left of the score, team B's right of it
        const edge = this.teamScore.width / 2 + 34;
        [-edge - 44, -edge, edge, edge + 44].forEach((x, i) => this.teamIcons[i]!.setX(x));
      }
    }

    // Live scores to the server about once a second
    if (r.state === 'PLAYING' && time - this.lastScoreSend >= SCORE_SEND_MS) {
      this.lastScoreSend = time;
      socket.emit('scores', scores);
    }

    if (this.debug && time - this.debugAt >= 1000) {
      const secs = (time - this.debugAt) / 1000;
      this.debug.setText(
        `fps ${this.game.loop.actualFps.toFixed(0)} · inputs/s ${(this.inputCount / secs).toFixed(0)} · players ${this.players.size}`,
      );
      this.inputCount = 0;
      this.debugAt = time;
    }
  }
}
