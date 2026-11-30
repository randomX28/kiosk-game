import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import type { LeaderboardEntry, RoundResults, SlotId } from '@kiosk/shared';

export const LEADERBOARD_SIZE = 5;

/**
 * SQLite storage (plan §3.2): every finished round, and the all-time
 * leaderboard = best single-round scores per game. Players are anonymous
 * (names aren't unique), so the leaderboard is by round, not by person.
 */
export class ResultsDb {
  private db: Database.Database;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rounds (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id  TEXT    NOT NULL,
        ended_at INTEGER NOT NULL,
        partial  INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS results (
        round_id INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
        name     TEXT    NOT NULL,
        slot     TEXT    NOT NULL,
        score    REAL    NOT NULL,
        rank     INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS results_round ON results(round_id);
      CREATE INDEX IF NOT EXISTS rounds_game ON rounds(game_id);
    `);
    this.db.pragma('foreign_keys = ON');
  }

  /** Save one finished round and return the game's updated leaderboard. */
  saveRound(
    r: Pick<RoundResults, 'gameId' | 'ranking' | 'partial'>,
    endedAt = Date.now(),
  ): LeaderboardEntry[] {
    const insertRound = this.db.prepare(
      'INSERT INTO rounds (game_id, ended_at, partial) VALUES (?, ?, ?)',
    );
    const insertResult = this.db.prepare(
      'INSERT INTO results (round_id, name, slot, score, rank) VALUES (?, ?, ?, ?, ?)',
    );
    this.db.transaction(() => {
      const { lastInsertRowid } = insertRound.run(r.gameId, endedAt, r.partial ? 1 : 0);
      for (const e of r.ranking) insertResult.run(lastInsertRowid, e.name, e.slot, e.score, e.rank);
    })();
    return this.leaderboard(r.gameId);
  }

  /** Best single-round scores for a game (0-point rounds don't count). */
  leaderboard(gameId: string, limit = LEADERBOARD_SIZE): LeaderboardEntry[] {
    const rows = this.db
      .prepare(
        `SELECT res.name, res.slot, res.score, r.ended_at AS at
           FROM results res JOIN rounds r ON r.id = res.round_id
          WHERE r.game_id = ? AND res.score > 0
          ORDER BY res.score DESC, r.ended_at ASC
          LIMIT ?`,
      )
      .all(gameId, limit) as { name: string; slot: SlotId; score: number; at: number }[];
    return rows.map((x) => ({ name: x.name, slot: x.slot, score: x.score, at: x.at }));
  }

  roundCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM rounds').get() as { n: number }).n;
  }

  /** Admin "reset leaderboard": clears all saved rounds. */
  reset() {
    this.db.exec('DELETE FROM results; DELETE FROM rounds;');
  }

  close() {
    this.db.close();
  }
}
