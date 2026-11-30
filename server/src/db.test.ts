import { describe, expect, it } from 'vitest';
import { ResultsDb } from './db';

const round = (gameId: string, scores: [string, number][]) => ({
  gameId,
  partial: false,
  ranking: scores.map(([name, score], i) => ({
    playerId: name,
    name,
    slot: 'P1' as const,
    score,
    rank: i + 1,
  })),
});

describe('ResultsDb', () => {
  it('keeps the best single-round scores per game, best first', () => {
    const db = new ResultsDb(':memory:');
    db.saveRound(
      round('sumo-bumpers', [
        ['Ann', 3],
        ['Bob', 1],
      ]),
      1000,
    );
    db.saveRound(
      round('sumo-bumpers', [
        ['Cat', 5],
        ['Ann', 0],
      ]),
      2000,
    );
    const lb = db.saveRound(round('warm-up', [['Dan', 99]]), 3000);

    expect(lb.map((e) => e.name)).toEqual(['Dan']); // other game not mixed in
    expect(db.leaderboard('sumo-bumpers').map((e) => [e.name, e.score])).toEqual([
      ['Cat', 5],
      ['Ann', 3],
      ['Bob', 1],
    ]); // 0-point rounds left out
    expect(db.roundCount()).toBe(3);
    db.close();
  });

  it('breaks ties by who got there first, and limits the list', () => {
    const db = new ResultsDb(':memory:');
    for (let i = 0; i < 8; i++) db.saveRound(round('g', [[`P${i}`, 4]]), 1000 + i);
    const lb = db.leaderboard('g');
    expect(lb).toHaveLength(5);
    expect(lb[0]?.name).toBe('P0');
    db.close();
  });

  it('reset clears everything', () => {
    const db = new ResultsDb(':memory:');
    db.saveRound(round('g', [['A', 1]]));
    db.reset();
    expect(db.leaderboard('g')).toEqual([]);
    expect(db.roundCount()).toBe(0);
    db.close();
  });
});
