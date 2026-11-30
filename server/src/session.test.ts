import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameId, Settings } from '@kiosk/shared';
import { COUNTDOWN_MS, GameSession, RESULTS_MS, RESULT_WAIT_MS } from './session';

const SETTINGS: Settings = {
  roundSeconds: 60,
  lobbyCountdownSeconds: 15,
  minPlayers: 2,
  rotation: 'everyone',
  teamMode: false,
  autoLoop: true,
  cycleGames: false,
};
const T = 'tok';

type Sent = { to: string; event: string; args: unknown[] };

function setup(overrides: Partial<Settings> = {}, maxPlayers = 4) {
  const sent: Sent[] = [];
  const results: unknown[] = [];
  const s = new GameSession({
    maxPlayers,
    settings: { ...SETTINGS, ...overrides },
    token: T,
    send: (to, event, ...args) => void sent.push({ to, event, args }),
    onChange: () => {},
    onResults: (r) => void results.push(r),
  });
  s.start();
  const lastTo = (to: string) => sent.filter((m) => m.to === to).at(-1);
  return { s, sent, results, lastTo };
}

/** Advance fake time and let the 250 ms ticker run. */
const advance = (ms: number) => vi.advanceTimersByTime(ms);

describe('GameSession', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  describe('joining', () => {
    it('fills P1..P4 in the lobby, then queues', () => {
      const { s } = setup();
      const kinds = ['a', 'b', 'c', 'd', 'e'].map((n) => s.join(n, n, T));
      expect(kinds.slice(0, 4).map((k) => k.kind === 'joined' && k.player.slot)).toEqual([
        'P1',
        'P2',
        'P3',
        'P4',
      ]);
      expect(kinds[4]).toMatchObject({ kind: 'queued', position: 1 });
      s.dispose();
    });

    it('rejects a wrong token, but lets a known session back in after rotation', () => {
      const { s } = setup();
      expect(s.join('x', 'x', 'nope').kind).toBe('rejected');
      const a = s.join('a', 'a1', T);
      s.rotateToken();
      s.disconnect('a1');
      const back = s.join(
        'a',
        'a2',
        'old-token',
        a.kind === 'joined' ? a.player.sessionId : undefined,
      );
      expect(back).toMatchObject({ kind: 'joined', rejoined: true });
      s.dispose();
    });

    it('answers a repeated join on the same connection instead of ignoring it', () => {
      const { s, sent } = setup({}, 1);
      const first = s.join('a', 'a', T);
      const again = s.join(
        'a',
        'a',
        T,
        first.kind === 'joined' ? first.player.sessionId : undefined,
      );
      expect(again).toMatchObject({ kind: 'joined', rejoined: true });
      expect(sent.filter((m) => m.to === 'a' && m.event === 'joined')).toHaveLength(2);
      expect(s.players()).toHaveLength(1);
      s.join('b', 'b', T); // queued (only 1 slot)
      expect(s.join('b', 'b', T)).toMatchObject({ kind: 'queued', position: 1 });
      expect(s.queueView()).toHaveLength(1);
      s.dispose();
    });

    it('queues anyone who joins during a round, even with a free slot', () => {
      const { s } = setup({ minPlayers: 1 });
      s.join('a', 'a', T);
      s.adminStart();
      expect(s.state).toBe('COUNTDOWN');
      expect(s.join('b', 'b', T).kind).toBe('queued');
      s.dispose();
    });

    it('promotes the queue head when a slot frees up in the lobby', () => {
      const { s, lastTo } = setup({}, 2);
      s.join('a', 'a', T);
      s.join('b', 'b', T);
      s.join('c', 'c', T);
      s.join('d', 'd', T);
      expect(s.queueView().map((q) => q.name)).toEqual(['c', 'd']);
      s.leave('a');
      expect(s.players().map((p) => p.name)).toEqual(['c', 'b']); // c took P1
      expect(lastTo('c')?.event).toBe('promoted');
      expect(lastTo('d')).toMatchObject({ event: 'queuePosition', args: [{ position: 1 }] });
      s.dispose();
    });
  });

  describe('disconnects', () => {
    it('keeps the slot for 10 s and restores it on rejoin', () => {
      const { s } = setup();
      const a = s.join('a', 'a1', T);
      if (a.kind !== 'joined') throw new Error();
      s.disconnect('a1');
      expect(s.roster()[0]?.status).toBe('disconnected');
      advance(9_000);
      const back = s.join('ignored', 'a2', T, a.player.sessionId);
      expect(back).toMatchObject({ kind: 'joined', rejoined: true });
      expect(s.players()[0]?.name).toBe('a');
      advance(5_000); // old grace timer must not fire
      expect(s.players()).toHaveLength(1);
      s.dispose();
    });

    it('frees the slot after the grace period', () => {
      const { s } = setup();
      s.join('a', 'a1', T);
      s.disconnect('a1');
      advance(10_000);
      expect(s.players()).toHaveLength(0);
      s.dispose();
    });
  });

  describe('round flow', () => {
    it('starts the lobby countdown once enough players are ready', () => {
      const { s } = setup();
      s.join('a', 'a', T);
      s.join('b', 'b', T);
      s.setReady('a', true);
      expect(s.endsAt).toBeNull();
      s.setReady('b', true);
      expect(s.endsAt).toBe(Date.now() + 15_000);
      s.setReady('b', false); // drops below min → cancelled
      expect(s.endsAt).toBeNull();
      s.setReady('b', true);
      advance(15_000);
      expect(s.state).toBe('COUNTDOWN');
      advance(COUNTDOWN_MS);
      expect(s.state).toBe('PLAYING');
      expect(s.endsAt).toBe(Date.now() + 60_000);
      s.dispose();
    });

    it('skips the lobby countdown when every slot is filled and ready', () => {
      const { s } = setup({}, 2);
      s.join('a', 'a', T);
      s.join('b', 'b', T);
      s.setReady('a', true);
      s.setReady('b', true);
      expect(s.state).toBe('COUNTDOWN');
      s.dispose();
    });

    it('does not auto-start with auto-loop off', () => {
      const { s } = setup({ autoLoop: false }, 2);
      s.join('a', 'a', T);
      s.join('b', 'b', T);
      s.setReady('a', true);
      s.setReady('b', true);
      advance(30_000);
      expect(s.state).toBe('LOBBY');
      expect(s.adminStart()).toBe(true);
      s.dispose();
    });

    it('pause, resume and extend keep the right time left', () => {
      const { s } = setup({ minPlayers: 1 });
      s.join('a', 'a', T);
      s.adminStart();
      advance(COUNTDOWN_MS);
      advance(20_000); // 40 s left
      s.pause();
      expect(s.state).toBe('PAUSED');
      expect(s.remaining).toBe(40_000);
      advance(60_000); // time doesn't run while paused
      expect(s.state).toBe('PAUSED');
      s.extend(30);
      s.resume();
      expect(s.endsAt).toBe(Date.now() + 70_000);
      s.extend(15);
      advance(84_000);
      expect(s.state).toBe('PLAYING');
      advance(1_000);
      expect(s.state).toBe('RESULTS');
      s.dispose();
    });

    it('uses the display result when it arrives, with shared ranks for ties', () => {
      const { s, results, lastTo } = setup({ minPlayers: 1 });
      const ids = ['a', 'b', 'c'].map((n) => {
        const r = s.join(n, n, T);
        return r.kind === 'joined' ? r.player.playerId : '';
      });
      s.adminStart();
      advance(COUNTDOWN_MS);
      s.end();
      s.submitResult({ [ids[0]!]: 5, [ids[1]!]: 9, [ids[2]!]: 5 });
      expect(results).toHaveLength(1);
      expect(s.lastResults).toMatchObject({
        partial: false,
        ranking: [
          { name: 'b', rank: 1, score: 9 },
          { name: 'a', rank: 2, score: 5 },
          { name: 'c', rank: 2, score: 5 },
        ],
      });
      expect(lastTo('c')).toMatchObject({ event: 'you', args: [{ rank: 2, total: 3, score: 5 }] });
      s.dispose();
    });

    it('falls back to the last live scores after 3 s and marks the round partial', () => {
      const { s } = setup({ minPlayers: 1 });
      const a = s.join('a', 'a', T);
      const id = a.kind === 'joined' ? a.player.playerId : '';
      s.adminStart();
      advance(COUNTDOWN_MS);
      s.submitScores({ [id]: 7 });
      s.end();
      advance(RESULT_WAIT_MS);
      expect(s.lastResults).toMatchObject({ partial: true, ranking: [{ score: 7 }] });
      s.submitResult({ [id]: 99 }); // too late, ignored
      expect(s.lastResults?.ranking[0]?.score).toBe(7);
      s.dispose();
    });
  });

  describe('rotation at the end of a round', () => {
    function playRound(s: GameSession) {
      s.adminStart();
      advance(COUNTDOWN_MS);
      s.end();
      advance(RESULTS_MS);
    }

    it('everyone rotates out when people are waiting', () => {
      const { s, lastTo } = setup({ minPlayers: 1 }, 2);
      ['a', 'b', 'c', 'd', 'e'].forEach((n) => s.join(n, n, T));
      playRound(s);
      expect(s.state).toBe('LOBBY');
      expect(lastTo('a')?.event).toBe('done');
      expect(lastTo('b')?.event).toBe('done');
      expect(s.players().map((p) => p.name)).toEqual(['c', 'd']);
      expect(s.queueView().map((q) => q.name)).toEqual(['e']);
      s.dispose();
    });

    it('winner stays when that rule is on', () => {
      const { s } = setup({ minPlayers: 1, rotation: 'winnerStays' }, 2);
      const b = s.join('a', 'a', T) && s.join('b', 'b', T);
      s.join('c', 'c', T);
      s.adminStart();
      advance(COUNTDOWN_MS);
      s.end();
      s.submitResult({ [b.kind === 'joined' ? b.player.playerId : '']: 3 });
      advance(RESULTS_MS);
      expect(
        s
          .players()
          .map((p) => p.name)
          .sort(),
      ).toEqual(['b', 'c']);
      s.dispose();
    });

    it('keeps everyone (not ready, score reset) when the queue is empty', () => {
      const { s } = setup({ minPlayers: 1 });
      s.join('a', 'a', T);
      s.setReady('a', true);
      playRound(s);
      expect(s.players().map((p) => [p.name, p.ready, p.score])).toEqual([['a', false, 0]]);
      s.dispose();
    });
  });

  describe('admin', () => {
    it('promotes from the queue into a chosen free slot', () => {
      const { s } = setup({}, 2);
      s.join('a', 'a', T);
      s.join('b', 'b', T);
      s.join('c', 'c', T);
      const qid = s.queueView()[0]!.queueId;
      expect(s.promote(qid, 'P1')).toBe(false); // occupied
      s.kick(s.players()[0]!.playerId); // frees P1, auto-fills from queue
      expect(s.players().map((p) => p.name)).toEqual(['c', 'b']);
      s.dispose();
    });

    it('only switches to playable games, and only in the lobby', () => {
      const { s } = setup({ minPlayers: 1 });
      expect(s.setGame('no-such-game' as 'warm-up')).toBe(false);
      expect(s.setGame('paint-arena')).toBe(true);
      s.join('a', 'a', T);
      s.adminStart();
      expect(s.setGame('warm-up')).toBe(false);
      s.dispose();
    });
  });

  describe('2v2 team mode', () => {
    const play = (teamMode: boolean, names: string[], game: GameId = 'sumo-bumpers') => {
      const { s, results } = setup({ teamMode, autoLoop: false });
      s.setGame(game);
      const ids = names.map((n) => {
        const j = s.join(n, n, T);
        return j.kind === 'joined' ? j.player.playerId : '';
      });
      const lobbyTeams = s.roundInfo().teams;
      s.adminStart();
      advance(COUNTDOWN_MS + 300);
      return { s, results, ids, lobbyTeams };
    };

    it("saves each person's own score to the leaderboard, not the team total", () => {
      const saved: { ranking: { name: string; score: number }[] }[] = [];
      const s = new GameSession({
        maxPlayers: 4,
        settings: { ...SETTINGS, teamMode: true, autoLoop: false },
        token: T,
        send: () => {},
        onChange: () => {},
        saveResults: (r) => (saved.push(r), []),
      });
      s.start();
      const ids = ['a', 'b', 'c'].map((n) => {
        const j = s.join(n, n, T);
        return j.kind === 'joined' ? j.player.playerId : '';
      });
      s.adminStart();
      advance(COUNTDOWN_MS + 300);
      s.end();
      s.submitResult({ [ids[0]!]: 3, [ids[1]!]: 1, [ids[2]!]: 5 });
      expect(Object.fromEntries(saved[0]!.ranking.map((r) => [r.name, r.score]))).toEqual({
        a: 3,
        b: 1,
        c: 5,
      });
      expect(s.lastResults!.ranking.find((r) => r.name === 'a')!.score).toBe(4); // screen: team
      s.dispose();
    });

    it('ranks everyone by team total: P1+P2 against P3+P4', () => {
      const { s, results, ids, lobbyTeams } = play(true, ['a', 'b', 'c']);
      expect(lobbyTeams).toBe(true);
      expect(s.roundInfo().teams).toBe(true);
      s.end();
      // Team A (a + b) = 4, team B (c) = 5
      s.submitResult({ [ids[0]!]: 3, [ids[1]!]: 1, [ids[2]!]: 5 });
      const r = results.at(-1) as {
        teams: boolean;
        ranking: { name: string; score: number; rank: number }[];
      };
      expect(r.teams).toBe(true);
      expect(r.ranking.map((x) => [x.name, x.score, x.rank])).toEqual([
        ['c', 5, 1],
        ['a', 4, 2],
        ['b', 4, 2],
      ]);
      s.dispose();
    });

    it('stays solo when the setting is off, for 1 v 1, or for a game without teams', () => {
      expect(play(false, ['a', 'b', 'c']).s.roundInfo().teams).toBe(false);
      expect(play(true, ['a', 'b']).s.roundInfo().teams).toBe(false);
      expect(play(true, ['a', 'b', 'c', 'd'], 'tower-race').s.roundInfo().teams).toBe(false);
    });
  });

  describe('cycle games', () => {
    it('moves to the next game after each round, skipping the warm-up', () => {
      const { s } = setup({ cycleGames: true, autoLoop: false, minPlayers: 1 });
      s.setGame('coin-rush'); // last in the list: wraps around
      s.join('a', 'a', T);
      const playRound = () => {
        s.adminStart();
        advance(COUNTDOWN_MS + 300);
        s.end();
        advance(RESULT_WAIT_MS + RESULTS_MS + 500);
      };
      playRound();
      expect(s.roundInfo()).toMatchObject({ state: 'LOBBY', gameId: 'sumo-bumpers' });
      playRound();
      expect(s.roundInfo().gameId).toBe('paint-arena');
      s.dispose();
    });

    it('stays on the same game when off', () => {
      const { s } = setup({ autoLoop: false, minPlayers: 1 });
      s.setGame('tank-battle');
      s.join('a', 'a', T);
      s.adminStart();
      advance(COUNTDOWN_MS + 300);
      s.end();
      advance(RESULT_WAIT_MS + RESULTS_MS + 500);
      expect(s.roundInfo()).toMatchObject({ state: 'LOBBY', gameId: 'tank-battle' });
      s.dispose();
    });
  });

  describe('CPU players', () => {
    it('are always Ready, so one person plus a CPU can start a round', () => {
      const { s } = setup({ minPlayers: 2 });
      s.join('a', 'a', T);
      const cpu = s.addCpu('P4');
      expect(cpu).toMatchObject({ slot: 'P4', cpu: true });
      expect(s.roster().find((r) => r.cpu)?.status).toBe('ready');
      s.setReady('a', true);
      expect(s.roundInfo().endsAt).not.toBeNull(); // lobby countdown running
      s.dispose();
    });

    it('give their slot to a real person who joins', () => {
      const { s } = setup({}, 2);
      s.join('a', 'a', T);
      s.addCpu();
      const b = s.join('b', 'b', T);
      expect(b).toMatchObject({ kind: 'joined' });
      expect(s.roster().some((r) => r.cpu)).toBe(false);
      s.dispose();
    });

    it('are left off the all-time leaderboard', () => {
      const saved: { ranking: { playerId: string }[] }[] = [];
      const s = new GameSession({
        maxPlayers: 4,
        settings: { ...SETTINGS, autoLoop: false },
        token: T,
        send: () => {},
        onChange: () => {},
        saveResults: (r) => (saved.push(r), []),
      });
      s.start();
      const a = s.join('a', 'a', T);
      const cpu = s.addCpu()!;
      s.adminStart();
      advance(COUNTDOWN_MS + 300);
      s.end();
      s.submitResult({ [cpu.playerId]: 9, [a.kind === 'joined' ? a.player.playerId : '']: 1 });
      expect(saved[0]!.ranking.map((r) => r.playerId)).not.toContain(cpu.playerId);
      expect(s.lastResults!.ranking).toHaveLength(2); // still shown on the results screen
      s.dispose();
    });

    it('can only be added in the lobby, into free slots', () => {
      const { s } = setup({ minPlayers: 1, autoLoop: false });
      s.join('a', 'a', T);
      expect(s.addCpu('P1')?.slot).toBe('P2'); // P1 taken: next free slot
      expect(s.removeCpu('P1')).toBe(false); // not a CPU
      expect(s.removeCpu('P2')).toBe(true);
      s.adminStart();
      expect(s.addCpu()).toBeNull();
      s.dispose();
    });
  });
});
