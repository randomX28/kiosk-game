import Phaser from 'phaser';
import { SLOTS, type Input, type RosterEntry } from '@kiosk/shared';
import type { GameModule } from '../GameModule';
import { popText } from '../common';
import { scoresOf } from '../util';
import { text, type Arena } from '../../layout';
import { PLAYER_SIZE, createPlayerTextures, shapeKey } from '../../textures';
import { QUESTIONS } from './questions';
import { CHOICE_IDS, QUIZ, QuestionDeck, points, type Asked } from './rules';

/** Same colours as the phone's answer buttons. */
const CHOICE_COLOURS = [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047];
const LETTERS = ['A', 'B', 'C', 'D'];

/** Lives across rounds so questions don't repeat until the bank is used up. */
const deck = new QuestionDeck(QUESTIONS);

interface Contestant {
  entry: RosterEntry;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text;
  score: number;
  /** Answer index for the current question, or null */
  answer: number | null;
  answeredAt: number;
}

interface AnswerBox {
  box: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  letter: Phaser.GameObjects.Text;
}

type Phase = 'waiting' | 'ask' | 'reveal';

/**
 * Quiz Battle (plan §7): question on screen, answer on the phone (A–D).
 * Right answers score 50–100 points, more for answering fast.
 */
export class QuizBattle implements GameModule {
  id = 'quiz-battle';
  private scene!: Phaser.Scene;
  private arena!: Arena;
  private players = new Map<string, Contestant>();
  private boxes: AnswerBox[] = [];
  private qText!: Phaser.GameObjects.Text;
  private qNum!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Graphics;
  private current: Asked | null = null;
  private count = 0;
  private phase: Phase = 'waiting';
  private phaseStart = 0;
  private allAnsweredAt = 0;
  private paused = true;
  private clock = 0;

  create(scene: Phaser.Scene, arena: Arena) {
    this.scene = scene;
    this.arena = arena;
    createPlayerTextures(scene);
    const cx = arena.x + arena.w / 2;

    // Question panel
    scene.add
      .rectangle(cx, arena.y + 40, arena.w - 60, 430, 0x232a4d)
      .setOrigin(0.5, 0)
      .setStrokeStyle(6, 0x2f3866);
    this.qNum = scene.add.text(cx, arena.y + 70, '', text(34, '#9aa0b4')).setOrigin(0.5, 0);
    this.qText = scene.add
      .text(cx, arena.y + 270, 'Get ready…', {
        ...text(58),
        align: 'center',
        wordWrap: { width: arena.w - 140 },
        lineSpacing: 10,
      })
      .setOrigin(0.5);
    this.bar = scene.add.graphics();

    // Answers, 2×2 (A B / C D), matching the phone
    const bw = (arena.w - 90) / 2;
    const bh = 250;
    const top = arena.y + 520;
    for (let i = 0; i < 4; i++) {
      const x = arena.x + 30 + (i % 2) * (bw + 30) + bw / 2;
      const y = top + Math.floor(i / 2) * (bh + 30) + bh / 2;
      const dark = i === 2; // yellow box: dark text
      const box = scene.add.rectangle(x, y, bw, bh, CHOICE_COLOURS[i]).setStrokeStyle(0, 0xffffff);
      const letter = scene.add
        .text(x - bw / 2 + 24, y - bh / 2 + 16, LETTERS[i]!, text(48, dark ? '#0b0d17' : '#ffffff'))
        .setAlpha(0.7);
      const label = scene.add
        .text(x, y + 10, '', {
          ...text(50, dark ? '#0b0d17' : '#ffffff'),
          align: 'center',
          wordWrap: { width: bw - 40 },
        })
        .setOrigin(0.5);
      this.boxes.push({ box, label, letter });
    }
    this.showBoxes(false);
  }

  // ---------------------------------------------------------------- players

  addPlayer(entry: RosterEntry) {
    const icon = this.scene.add.image(0, 0, shapeKey(entry.slot)).setScale(0.75);
    const name = this.scene.add.text(0, 0, entry.name, text(32)).setOrigin(0.5, 0);
    const status = this.scene.add.text(0, 0, '', text(40)).setOrigin(0.5, 0);
    this.players.set(entry.playerId, {
      entry,
      icon,
      name,
      status,
      score: entry.score,
      answer: null,
      answeredAt: 0,
    });
    this.layoutPlayers();
  }

  removePlayer(id: string) {
    const c = this.players.get(id);
    if (!c) return;
    c.icon.destroy();
    c.name.destroy();
    c.status.destroy();
    this.players.delete(id);
    this.layoutPlayers();
  }

  updatePlayer(entry: RosterEntry) {
    const c = this.players.get(entry.playerId);
    if (!c) return;
    c.entry = entry;
    c.name.setText(entry.name);
    c.icon.setAlpha(entry.status === 'disconnected' ? 0.4 : 1);
  }

  /** A row of player icons under the answers, in slot order. */
  private layoutPlayers() {
    const list = [...this.players.values()].sort((a, b) =>
      a.entry.slot.localeCompare(b.entry.slot),
    );
    const w = this.arena.w / Math.max(1, list.length);
    const y = this.arena.y + this.arena.h - 250;
    list.forEach((c, i) => {
      const x = this.arena.x + w * i + w / 2;
      c.icon.setPosition(x, y + (PLAYER_SIZE * 0.75) / 2);
      c.name.setPosition(x, y + PLAYER_SIZE * 0.75 + 8);
      c.status.setPosition(x, y + PLAYER_SIZE * 0.75 + 52);
    });
  }

  // ---------------------------------------------------------------- input

  onInput(id: string, input: Input) {
    const c = this.players.get(id);
    if (!c || this.paused || this.phase !== 'ask' || input.type !== 'btn' || !input.down) return;
    const idx = CHOICE_IDS.indexOf(input.id as (typeof CHOICE_IDS)[number]);
    if (idx < 0 || c.answer !== null) return; // first answer counts
    c.answer = idx;
    c.answeredAt = this.clock - this.phaseStart;
    c.status.setText('✓').setColor('#ffffff');
    this.scene.tweens.add({ targets: c.icon, scale: 0.9, yoyo: true, duration: 120 });
  }

  // ---------------------------------------------------------------- flow

  private ask() {
    this.current = deck.next();
    this.count += 1;
    this.phase = 'ask';
    this.phaseStart = this.clock;
    this.allAnsweredAt = 0;
    this.qNum.setText(`Question ${this.count}`);
    this.qText.setText(this.current.q);
    this.current.answers.forEach((a, i) => this.boxes[i]!.label.setText(a));
    this.showBoxes(true);
    for (const c of this.players.values()) {
      c.answer = null;
      c.status.setText('…').setColor('#9aa0b4');
    }
  }

  private reveal() {
    const q = this.current!;
    this.phase = 'reveal';
    this.phaseStart = this.clock;
    this.boxes.forEach((b, i) => {
      const right = i === q.correct;
      b.box.setAlpha(right ? 1 : 0.25).setStrokeStyle(right ? 12 : 0, 0xffffff);
      b.label.setAlpha(right ? 1 : 0.4);
      b.letter.setAlpha(right ? 0.9 : 0.3);
    });
    for (const c of this.players.values()) {
      const pts = c.answer === null ? 0 : points(c.answer === q.correct, c.answeredAt);
      c.score += pts;
      if (c.answer === null) c.status.setText('–').setColor('#9aa0b4');
      else if (pts) {
        c.status.setText(`+${pts}`).setColor('#69f0ae');
        popText(this.scene, c.icon.x, c.icon.y - 60, `+${pts}`, SLOTS[c.entry.slot].colour, 48);
      } else c.status.setText('✗').setColor('#ff5252');
    }
  }

  private showBoxes(on: boolean) {
    for (const b of this.boxes) {
      b.box.setVisible(on).setAlpha(1).setStrokeStyle(0, 0xffffff);
      b.label.setVisible(on).setAlpha(1);
      b.letter.setVisible(on).setAlpha(0.7);
    }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) this.scene.tweens.pauseAll();
    else this.scene.tweens.resumeAll();
  }

  update(_time: number, delta: number) {
    if (this.paused) return;
    this.clock += delta;
    const t = this.clock - this.phaseStart;

    if (this.phase === 'waiting') this.ask();
    else if (this.phase === 'ask') {
      const active = [...this.players.values()].filter((c) => c.entry.status !== 'disconnected');
      const allIn = active.length > 0 && active.every((c) => c.answer !== null);
      if (allIn && !this.allAnsweredAt) this.allAnsweredAt = this.clock;
      if (
        t >= QUIZ.answerMs ||
        (this.allAnsweredAt && this.clock - this.allAnsweredAt >= QUIZ.allAnsweredDelayMs)
      )
        this.reveal();
    } else if (t >= QUIZ.revealMs) this.ask();

    // Time-left bar under the question
    const g = this.bar.clear();
    if (this.phase === 'ask') {
      const left = Math.max(0, 1 - (this.clock - this.phaseStart) / QUIZ.answerMs);
      const w = this.arena.w - 120;
      const x = this.arena.x + 60;
      const y = this.arena.y + 430;
      g.fillStyle(0x0b0d17, 1).fillRoundedRect(x, y, w, 18, 9);
      g.fillStyle(left < 0.3 ? 0xff5252 : 0xffd54f, 1).fillRoundedRect(x, y, w * left, 18, 9);
    }
  }

  // ---------------------------------------------------------------- scores

  getScores() {
    return scoresOf(this.players, (c) => c.score);
  }

  onTimeUp() {
    this.setPaused(true);
    return this.getScores();
  }

  destroy() {
    for (const id of [...this.players.keys()]) this.removePlayer(id);
  }
}
