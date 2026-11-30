import Phaser from 'phaser';
import { SLOTS, getGame, type RoundResults } from '@kiosk/shared';
import { W, text } from '../layout';
import { fmtClock, listen, msLeft, store } from '../net';
import { createPlayerTextures, shapeKey } from '../textures';

/** Winner banner, this round's ranking and the all-time leaderboard (plan §3.3). */
export class ResultsScene extends Phaser.Scene {
  private content!: Phaser.GameObjects.Container;
  private next!: Phaser.GameObjects.Text;

  constructor() {
    super('Results');
  }

  create() {
    createPlayerTextures(this);
    this.add.text(W / 2, 140, 'ROUND OVER', text(110)).setOrigin(0.5);
    this.content = this.add.container(0, 0);
    this.next = this.add.text(W / 2, 1855, '', text(44, '#9aa0b4', false)).setOrigin(0.5);

    listen(this, { results: () => this.render() });
    this.render();
  }

  private render() {
    this.content.removeAll(true);
    const res: RoundResults | null = store.results;
    // Results from an earlier round, or not here yet: the server sends them within 3 s
    if (!res || res.ranking.length === 0 || store.round?.state !== 'RESULTS') {
      this.content.add(
        this.add.text(W / 2, 700, 'Counting scores…', text(64, '#9aa0b4')).setOrigin(0.5),
      );
      return;
    }

    const winners = res.ranking.filter((r) => r.rank === 1);
    const top = winners[0]!;
    const nobody = top.score <= 0;
    // Team games: every winner tied on top while someone else scored less = that team won
    const teamWin =
      (res.teams || Boolean(getGame(res.gameId)?.sharedTeamScore)) &&
      winners.length > 1 &&
      winners.length < res.ranking.length &&
      !nobody;
    const tie = winners.length > 1 && !nobody && !teamWin;
    const banner = nobody
      ? 'NO WINNER THIS TIME!'
      : teamWin
        ? `${winners.map((w) => w.name).join(' & ')} WIN!`
        : tie
          ? "IT'S A TIE!"
          : `${top.name} WINS!`;
    const colour = nobody || tie || teamWin ? '#ffffff' : SLOTS[top.slot].colour;
    // Winner's shape big; for a tie, every tied shape side by side
    const shown = nobody ? [] : winners;
    const gap = 200;
    shown.forEach((w, i) => {
      const x = W / 2 + (i - (shown.length - 1) / 2) * gap;
      this.content.add(
        this.add.image(x, 370, shapeKey(w.slot)).setScale(shown.length > 1 ? 1.1 : 1.6),
      );
    });
    const title = this.add
      .text(W / 2, nobody ? 400 : 550, banner, {
        ...text(nobody ? 80 : 96, colour),
        stroke: '#000',
        strokeThickness: 10,
      })
      .setOrigin(0.5);
    // Long names ("Alexandra & Christopher WIN!"): shrink to fit the screen
    if (title.width > W - 60) title.setScale((W - 60) / title.width);
    this.content.add(title);

    const MEDALS = ['🥇', '🥈', '🥉'];
    res.ranking.forEach((r, i) => {
      const y = 720 + i * 160;
      const s = SLOTS[r.slot];
      this.content.add([
        this.add.rectangle(W / 2, y, 900, 150, 0x161a2e).setStrokeStyle(4, s.colourNum),
        this.add
          .text(W / 2 - 400, y, MEDALS[r.rank - 1] ?? `#${r.rank}`, text(64))
          .setOrigin(0, 0.5),
        this.add.image(W / 2 - 230, y, shapeKey(r.slot)).setScale(0.7),
        this.add.text(W / 2 - 150, y, r.name, text(60)).setOrigin(0, 0.5),
        this.add.text(W / 2 + 410, y, String(r.score), text(64, s.colour)).setOrigin(1, 0.5),
      ]);
    });

    if (res.partial) {
      this.content.add(
        this.add
          .text(
            W / 2,
            720 + res.ranking.length * 160 - 50,
            '(scores from the last update)',
            text(28, '#9aa0b4', false),
          )
          .setOrigin(0.5),
      );
    }

    // All-time best single rounds for this game
    const lb = res.leaderboard;
    if (lb.length > 0) {
      const top0 = 1380;
      const roundIds = new Set(res.ranking.map((r) => `${r.name}|${r.slot}`));
      this.content.add(
        this.add
          .text(
            W / 2,
            top0,
            `ALL-TIME BEST · ${getGame(res.gameId)?.name ?? ''}`,
            text(40, '#ffd54f'),
          )
          .setOrigin(0.5),
      );
      const newest = Math.max(...lb.map((e) => e.at));
      lb.forEach((e, i) => {
        const y = top0 + 70 + i * 62;
        // Highlight entries set in this round: all saved together, so they share
        // the newest timestamp (scores can differ from the screen in 2v2 rounds)
        const fresh =
          e.at === newest && roundIds.has(`${e.name}|${e.slot}`) && Date.now() - e.at < 60_000;
        const colour = fresh ? '#ffd54f' : '#c5cae9';
        this.content.add([
          this.add.text(W / 2 - 330, y, `${i + 1}.`, text(40, colour, false)).setOrigin(0, 0.5),
          this.add.image(W / 2 - 240, y, shapeKey(e.slot)).setScale(0.32),
          this.add
            .text(W / 2 - 190, y, e.name + (fresh ? '  NEW!' : ''), text(40, colour, fresh))
            .setOrigin(0, 0.5),
          this.add.text(W / 2 + 330, y, String(e.score), text(40, colour)).setOrigin(1, 0.5),
        ]);
      });
    }
  }

  update() {
    const r = store.round;
    if (!r || r.state !== 'RESULTS') return;
    const line = `${r.queueLength > 0 ? 'Next players up' : 'Next round'} in ${fmtClock(msLeft(r.endsAt))}`;
    if (this.next.text !== line) this.next.setText(line);
  }
}
