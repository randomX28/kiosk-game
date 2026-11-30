import { randomBytes, randomUUID } from 'node:crypto';
import {
  DEFAULT_GAME,
  SLOT_IDS,
  SLOTS,
  canTransition,
  getGame,
  nextGame,
  teamOf,
  teamTotals,
  teamsPlayable,
  type GameId,
  type Joined,
  type LeaderboardEntry,
  type PlayerStatus,
  type QueueEntryInfo,
  type RankEntry,
  type RosterEntry,
  type RoundInfo,
  type RoundResults,
  type RoundState,
  type Scores,
  type ServerToClientEvents,
  type Settings,
  type SlotId,
} from '@kiosk/shared';

// ---------- types ----------

export interface Player {
  playerId: string;
  sessionId: string;
  name: string;
  slot: SlotId;
  socketId: string | null;
  connected: boolean;
  ready: boolean;
  score: number;
  cpu: boolean;
  ping: number | null;
  lastSeen: number;
}

export interface QueueEntry {
  queueId: string;
  sessionId: string;
  name: string;
  socketId: string | null;
  connected: boolean;
}

export type JoinResult =
  | { kind: 'joined'; player: Player; rejoined: boolean }
  | { kind: 'queued'; entry: QueueEntry; position: number; rejoined: boolean }
  | { kind: 'rejected'; reason: 'token' | 'queueFull' };

type Send = <E extends keyof ServerToClientEvents>(
  socketId: string,
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
) => void;

export interface SessionOptions {
  maxPlayers: number;
  settings: Settings;
  /** Send an event to one socket */
  send: Send;
  /** Something changed: broadcast roster / round / snapshot */
  onChange: () => void;
  /** Persist a finished round; returns the game's updated all-time leaderboard */
  saveResults?: (results: Omit<RoundResults, 'leaderboard'>) => LeaderboardEntry[];
  /** A round finished and its results are final */
  onResults?: (results: RoundResults) => void;
  graceMs?: number;
  queueGraceMs?: number;
  /** Fixed token for tests */
  token?: string;
}

// ---------- timings (plan §5.1, §5.2) ----------

export const COUNTDOWN_MS = 3_000;
export const RESULTS_MS = 10_000;
/** How long the server waits for the display's final scores */
export const RESULT_WAIT_MS = 3_000;
export const TICK_MS = 250;
export const QUEUE_MAX = 50;

const newToken = () => randomBytes(4).toString('hex');

/**
 * The single source of truth for one game room: slots P1–P4, the queue, the
 * round state machine and the server-owned timer. No socket code in here; it
 * talks to the outside world through `send` and `onChange`.
 */
export class GameSession {
  settings: Settings;
  token: string;
  gameId: GameId = DEFAULT_GAME;
  state: RoundState = 'LOBBY';
  /** End of the current phase (server epoch ms), see RoundInfo.endsAt */
  endsAt: number | null = null;
  /** Ms left while paused */
  remaining: number | null = null;
  lastResults: RoundResults | null = null;

  private slots = new Map<SlotId, Player>();
  private queue: QueueEntry[] = [];
  private grace = new Map<string, ReturnType<typeof setTimeout>>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private lastScores: Scores = {};
  /** 2v2 for the current round (decided when the countdown starts) */
  private roundTeams = false;
  /** While in RESULTS: when to stop waiting for the display's final scores */
  private resultDeadline: number | null = null;
  private readonly graceMs: number;
  private readonly queueGraceMs: number;

  constructor(private readonly opts: SessionOptions) {
    this.settings = { ...opts.settings };
    this.token = opts.token ?? newToken();
    this.graceMs = opts.graceMs ?? 10_000;
    this.queueGraceMs = opts.queueGraceMs ?? 30_000;
  }

  start() {
    this.ticker ??= setInterval(() => this.tick(), TICK_MS);
  }

  dispose() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    for (const t of this.grace.values()) clearTimeout(t);
    this.grace.clear();
  }

  // =====================================================================
  // Joining, queue, leaving
  // =====================================================================

  join(name: string, socketId: string, token: string, sessionId?: string): JoinResult {
    // Same connection asking again (e.g. a join sent twice around a reconnect):
    // answer with where it already is, so the phone never waits on silence
    const mine = this.findPlayer((x) => x.socketId === socketId);
    if (mine) {
      this.opts.send(socketId, 'joined', this.joinedMsg(mine));
      return { kind: 'joined', player: mine, rejoined: true };
    }
    const mineQ = this.queue.find((x) => x.socketId === socketId);
    if (mineQ) {
      const position = this.queue.indexOf(mineQ) + 1;
      this.opts.send(socketId, 'queued', { position, sessionId: mineQ.sessionId });
      return { kind: 'queued', entry: mineQ, position, rejoined: true };
    }

    // Reconnect with a known session: always allowed, even after the token rotated
    if (sessionId) {
      const p = this.findPlayer((x) => x.sessionId === sessionId);
      if (p) {
        this.clearGrace(p.playerId);
        Object.assign(p, { socketId, connected: true, lastSeen: Date.now() });
        this.opts.send(socketId, 'joined', this.joinedMsg(p));
        this.changed();
        return { kind: 'joined', player: p, rejoined: true };
      }
      const q = this.queue.find((x) => x.sessionId === sessionId);
      if (q) {
        this.clearGrace(q.queueId);
        Object.assign(q, { socketId, connected: true });
        const position = this.queue.indexOf(q) + 1;
        this.opts.send(socketId, 'queued', { position, sessionId: q.sessionId });
        this.changed();
        return { kind: 'queued', entry: q, position, rejoined: true };
      }
    }

    if (token !== this.token) {
      this.opts.send(socketId, 'rejected', { reason: 'token' });
      return { kind: 'rejected', reason: 'token' };
    }

    // Free slot during the lobby (and nobody already waiting ahead) → straight in.
    // A CPU player makes room for a real person.
    let free = this.freeSlot();
    if (!free && this.state === 'LOBBY' && this.queue.length === 0) free = this.bumpCpu();
    if (this.state === 'LOBBY' && free && this.queue.length === 0) {
      const p = this.addPlayer(free, name, socketId, randomUUID());
      this.opts.send(socketId, 'joined', this.joinedMsg(p));
      this.evaluateLobby();
      this.changed();
      return { kind: 'joined', player: p, rejoined: false };
    }

    if (this.queue.length >= QUEUE_MAX) {
      this.opts.send(socketId, 'rejected', { reason: 'queueFull' });
      return { kind: 'rejected', reason: 'queueFull' };
    }
    const entry: QueueEntry = {
      queueId: randomUUID(),
      sessionId: randomUUID(),
      name,
      socketId,
      connected: true,
    };
    this.queue.push(entry);
    const position = this.queue.length;
    this.opts.send(socketId, 'queued', { position, sessionId: entry.sessionId });
    this.changed();
    return { kind: 'queued', entry, position, rejoined: false };
  }

  /** Socket dropped: hold the slot / queue place for a grace period. */
  disconnect(socketId: string) {
    const p = this.findPlayer((x) => x.socketId === socketId);
    if (p) {
      Object.assign(p, { socketId: null, connected: false });
      this.setGrace(p.playerId, this.graceMs, () => this.removePlayer(p.playerId));
      this.evaluateLobby();
      this.changed();
      return p;
    }
    const q = this.queue.find((x) => x.socketId === socketId);
    if (q) {
      Object.assign(q, { socketId: null, connected: false });
      this.setGrace(q.queueId, this.queueGraceMs, () => this.removeQueued(q.queueId));
      this.changed();
    }
    return undefined;
  }

  /** The phone tapped Leave. */
  leave(socketId: string) {
    const p = this.findPlayer((x) => x.socketId === socketId);
    if (p) return void this.removePlayer(p.playerId);
    const q = this.queue.find((x) => x.socketId === socketId);
    if (q) this.removeQueued(q.queueId);
  }

  setReady(socketId: string, ready: boolean) {
    const p = this.findPlayer((x) => x.socketId === socketId);
    if (!p || this.state !== 'LOBBY' || p.ready === ready) return;
    p.ready = ready;
    this.evaluateLobby();
    this.changed();
  }

  setPing(socketId: string, ms: number) {
    const p = this.findPlayer((x) => x.socketId === socketId);
    if (p && Number.isFinite(ms) && ms >= 0 && ms < 60_000) p.ping = Math.round(ms);
  }

  // =====================================================================
  // Display → server: scores
  // =====================================================================

  /** Live scores, about once a second while playing. */
  submitScores(scores: Scores) {
    if (this.state !== 'PLAYING' && this.state !== 'PAUSED') return;
    this.lastScores = { ...this.lastScores, ...scores };
    this.applyScores(this.lastScores);
    this.sendYou();
    this.changed();
  }

  /** Final scores after time-up (plan §5.2 handshake). */
  submitResult(scores: Scores) {
    if (this.state !== 'RESULTS' || this.resultDeadline === null) return;
    this.finalize(scores, false);
  }

  // =====================================================================
  // Admin
  // =====================================================================

  setGame(id: GameId): boolean {
    if (this.state !== 'LOBBY' || !getGame(id)?.available) return false;
    this.gameId = id;
    this.changed();
    return true;
  }

  /** Admin Start: skip the ready check. Needs at least one connected player. */
  adminStart(): boolean {
    if (this.state !== 'LOBBY') return false;
    if (!this.players().some((p) => p.connected)) return false;
    this.enterCountdown();
    return true;
  }

  pause(): boolean {
    if (this.state !== 'PLAYING' || this.endsAt === null) return false;
    this.remaining = Math.max(0, this.endsAt - Date.now());
    this.endsAt = null;
    this.transition('PAUSED');
    return true;
  }

  resume(): boolean {
    if (this.state !== 'PAUSED' || this.remaining === null) return false;
    this.endsAt = Date.now() + this.remaining;
    this.remaining = null;
    this.transition('PLAYING');
    return true;
  }

  extend(secs: number): boolean {
    if (this.state === 'PLAYING' && this.endsAt !== null) this.endsAt += secs * 1000;
    else if (this.state === 'PAUSED' && this.remaining !== null) this.remaining += secs * 1000;
    else return false;
    this.changed();
    return true;
  }

  end(): boolean {
    if (this.state !== 'PLAYING' && this.state !== 'PAUSED') return false;
    this.enterResults();
    return true;
  }

  // ---------- CPU players (plan §9: when only one person shows up) ----------

  /** Lobby only: put a computer player in a free slot (or `slot`). CPUs are always Ready. */
  addCpu(slot?: SlotId): Player | null {
    if (this.state !== 'LOBBY') return null;
    const wanted = slot && this.activeSlots().includes(slot) && !this.slots.has(slot);
    const s = wanted ? slot : this.freeSlot();
    if (!s) return null;
    const p = this.addPlayer(s, `CPU ${s.slice(1)}`, null, randomUUID());
    Object.assign(p, { cpu: true, connected: true, ready: true });
    this.evaluateLobby();
    this.changed();
    return p;
  }

  removeCpu(slot: SlotId): boolean {
    const p = this.slots.get(slot);
    if (!p?.cpu) return false;
    this.removePlayer(p.playerId);
    return true;
  }

  /** A real person wants a slot: free the last CPU's slot (lobby only). */
  private bumpCpu(): SlotId | undefined {
    if (this.state !== 'LOBBY') return undefined;
    const cpu = this.players()
      .filter((p) => p.cpu)
      .at(-1);
    if (!cpu) return undefined;
    this.clearGrace(cpu.playerId);
    this.slots.delete(cpu.slot);
    return cpu.slot;
  }

  kick(id: string): boolean {
    const p = this.findPlayer((x) => x.playerId === id);
    const q = this.queue.find((x) => x.queueId === id);
    const socketId = p?.socketId ?? q?.socketId;
    if (socketId) this.opts.send(socketId, 'kicked', { reason: 'Removed by the host' });
    if (p) this.removePlayer(p.playerId);
    else if (q) this.removeQueued(q.queueId);
    return Boolean(p || q);
  }

  rename(id: string, name: string): boolean {
    const t = this.findPlayer((x) => x.playerId === id) ?? this.queue.find((x) => x.queueId === id);
    if (!t) return false;
    t.name = name;
    this.changed();
    return true;
  }

  /** Move someone from the queue into a free slot (lobby only). */
  promote(queueId: string, slot: SlotId): boolean {
    if (this.state !== 'LOBBY' || this.slots.has(slot) || !this.activeSlots().includes(slot))
      return false;
    const idx = this.queue.findIndex((x) => x.queueId === queueId);
    if (idx < 0) return false;
    const [entry] = this.queue.splice(idx, 1);
    this.promoteEntry(entry!, slot);
    this.evaluateLobby();
    this.changed();
    return true;
  }

  updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    this.evaluateLobby();
    this.changed();
  }

  rotateToken(): string {
    this.token = newToken();
    this.changed();
    return this.token;
  }

  // =====================================================================
  // Timer + state machine
  // =====================================================================

  /** Runs every 250 ms (plan §5.2). Public so tests can drive it. */
  tick() {
    const now = Date.now();
    switch (this.state) {
      case 'LOBBY':
        if (this.endsAt !== null && now >= this.endsAt) this.enterCountdown();
        break;
      case 'COUNTDOWN':
        if (this.endsAt !== null && now >= this.endsAt) this.enterPlaying();
        break;
      case 'PLAYING':
        if (this.endsAt !== null && now >= this.endsAt) this.enterResults();
        break;
      case 'RESULTS':
        if (this.resultDeadline !== null && now >= this.resultDeadline) {
          // Display never answered: use the last live scores, mark the round partial
          this.finalize(this.lastScores, true);
        }
        if (this.endsAt !== null && now >= this.endsAt) this.enterLobby();
        break;
      case 'PAUSED':
        break;
    }
  }

  private transition(to: RoundState) {
    if (!canTransition(this.state, to)) throw new Error(`Bad transition ${this.state} → ${to}`);
    this.state = to;
    this.changed();
  }

  /**
   * LOBBY rules: once `minPlayers` are Ready, start the lobby countdown.
   * If every slot is filled and Ready, go straight to the 3-2-1.
   * With auto-loop off, only the admin starts rounds.
   */
  private evaluateLobby() {
    if (this.state !== 'LOBBY') return;
    const players = this.players();
    const ready = players.filter((p) => p.ready && p.connected).length;
    const enough = this.settings.autoLoop && ready >= Math.max(1, this.settings.minPlayers);

    if (!enough) {
      this.endsAt = null;
      return;
    }
    const allIn = players.length === this.opts.maxPlayers && ready === players.length;
    if (allIn) return void this.enterCountdown();
    this.endsAt ??= Date.now() + this.settings.lobbyCountdownSeconds * 1000;
  }

  /** Would a round starting now be 2v2? */
  private teamsNow(): boolean {
    return (
      this.settings.teamMode &&
      Boolean(getGame(this.gameId)?.teams) &&
      teamsPlayable(this.players().map((p) => p.slot))
    );
  }

  private enterCountdown() {
    this.roundTeams = this.teamsNow();
    for (const p of this.players()) p.score = 0;
    this.lastScores = {};
    this.lastResults = null;
    this.endsAt = Date.now() + COUNTDOWN_MS;
    this.remaining = null;
    this.transition('COUNTDOWN');
  }

  private enterPlaying() {
    this.endsAt = Date.now() + this.settings.roundSeconds * 1000;
    this.transition('PLAYING');
  }

  private enterResults() {
    this.remaining = null;
    this.endsAt = Date.now() + RESULTS_MS;
    this.resultDeadline = Date.now() + RESULT_WAIT_MS;
    this.transition('RESULTS');
  }

  private finalize(scores: Scores, partial: boolean) {
    this.resultDeadline = null;
    this.applyScores(scores);
    const ranking = this.ranking();
    const base = { gameId: this.gameId, ranking, partial, teams: this.roundTeams };
    let leaderboard: LeaderboardEntry[] = [];
    try {
      // The all-time leaderboard keeps each person's own score (not 2v2 team
      // totals, which would crowd out solo rounds), and never CPU players
      const cpus = new Set(
        this.players()
          .filter((p) => p.cpu)
          .map((p) => p.playerId),
      );
      const own = this.rank(false).filter((r) => !cpus.has(r.playerId));
      leaderboard = this.opts.saveResults?.({ ...base, ranking: own }) ?? [];
    } catch (err) {
      // A storage problem must never stop the game
      console.error('saving results failed', err);
    }
    this.lastResults = { ...base, leaderboard };
    for (const r of ranking) {
      const p = this.findPlayer((x) => x.playerId === r.playerId);
      if (p?.socketId)
        this.opts.send(p.socketId, 'you', { score: r.score, rank: r.rank, total: ranking.length });
    }
    this.opts.onResults?.(this.lastResults);
    this.changed();
  }

  /** RESULTS → LOBBY: rotate players out if people are waiting, then refill from the queue. */
  private enterLobby() {
    if (this.resultDeadline !== null) this.finalize(this.lastScores, true);

    if (this.queue.length > 0) {
      const winner = this.lastResults?.ranking[0]?.playerId;
      for (const p of this.players()) {
        const stays = this.settings.rotation === 'winnerStays' && p.playerId === winner;
        if (stays) continue;
        if (p.socketId) this.opts.send(p.socketId, 'done');
        this.removePlayer(p.playerId, { silent: true });
      }
    }
    for (const p of this.players()) {
      p.ready = p.cpu; // CPUs are always Ready
      p.score = 0;
    }
    this.endsAt = null;
    this.roundTeams = false;
    if (this.settings.cycleGames) this.gameId = nextGame(this.gameId);
    this.transition('LOBBY');
    this.fillFromQueue();
    this.evaluateLobby();
    this.changed();
  }

  // =====================================================================
  // Helpers
  // =====================================================================

  private activeSlots(): SlotId[] {
    return SLOT_IDS.slice(0, this.opts.maxPlayers);
  }

  private freeSlot(): SlotId | undefined {
    return this.activeSlots().find((s) => !this.slots.has(s));
  }

  players(): Player[] {
    return this.activeSlots().flatMap((s) => (this.slots.has(s) ? [this.slots.get(s)!] : []));
  }

  findPlayer(pred: (p: Player) => boolean): Player | undefined {
    return this.players().find(pred);
  }

  private addPlayer(
    slot: SlotId,
    name: string,
    socketId: string | null,
    sessionId: string,
  ): Player {
    const p: Player = {
      playerId: randomUUID(),
      sessionId,
      name,
      slot,
      socketId,
      connected: socketId !== null,
      ready: false,
      score: 0,
      cpu: false,
      ping: null,
      lastSeen: Date.now(),
    };
    this.slots.set(slot, p);
    return p;
  }

  private removePlayer(playerId: string, { silent = false } = {}) {
    const p = this.findPlayer((x) => x.playerId === playerId);
    if (!p) return;
    this.clearGrace(playerId);
    this.slots.delete(p.slot);
    if (silent) return;
    // A slot opened in the lobby: the next person in line gets it
    if (this.state === 'LOBBY') this.fillFromQueue();
    this.evaluateLobby();
    this.changed();
  }

  private removeQueued(queueId: string) {
    const idx = this.queue.findIndex((x) => x.queueId === queueId);
    if (idx < 0) return;
    this.clearGrace(queueId);
    this.queue.splice(idx, 1);
    this.sendQueuePositions();
    this.changed();
  }

  /** Lobby only: move connected people from the front of the queue into free slots. */
  private fillFromQueue() {
    if (this.state !== 'LOBBY') return;
    // Free slots first; then CPUs give way to people who are waiting
    const nextSlot = () =>
      this.freeSlot() ?? (this.queue.some((q) => q.connected) ? this.bumpCpu() : undefined);
    let slot = nextSlot();
    while (slot) {
      const idx = this.queue.findIndex((q) => q.connected);
      if (idx < 0) break;
      const [entry] = this.queue.splice(idx, 1);
      this.promoteEntry(entry!, slot);
      slot = nextSlot();
    }
    this.sendQueuePositions();
  }

  private promoteEntry(entry: QueueEntry, slot: SlotId) {
    this.clearGrace(entry.queueId);
    // Same sessionId, so a phone that reloads finds its new slot
    const p = this.addPlayer(slot, entry.name, entry.socketId, entry.sessionId);
    if (!entry.connected) {
      p.connected = false;
      this.setGrace(p.playerId, this.graceMs, () => this.removePlayer(p.playerId));
    }
    if (p.socketId) this.opts.send(p.socketId, 'promoted', this.joinedMsg(p));
  }

  private sendQueuePositions() {
    this.queue.forEach((q, i) => {
      if (q.socketId) this.opts.send(q.socketId, 'queuePosition', { position: i + 1 });
    });
  }

  private applyScores(scores: Scores) {
    for (const p of this.players()) {
      const s = scores[p.playerId];
      if (typeof s === 'number' && Number.isFinite(s)) p.score = s;
    }
  }

  /**
   * Highest score first; equal scores share a rank (1, 2, 2, 4).
   * In a 2v2 round every player is ranked by their team's total.
   */
  ranking(): RankEntry[] {
    return this.rank(this.roundTeams && this.state !== 'LOBBY');
  }

  private rank(teams: boolean): RankEntry[] {
    const totals = teamTotals(this.players());
    const sorted = this.players()
      .map((p) => ({
        playerId: p.playerId,
        name: p.name,
        slot: p.slot,
        score: teams ? totals[teamOf(p.slot)] : p.score,
      }))
      .sort((a, b) => b.score - a.score || a.slot.localeCompare(b.slot));
    return sorted.map((e, i) => ({
      ...e,
      rank: sorted.findIndex((x) => x.score === e.score) + 1 || i + 1,
    }));
  }

  private sendYou() {
    const ranking = this.ranking();
    for (const r of ranking) {
      const p = this.findPlayer((x) => x.playerId === r.playerId);
      if (p?.socketId)
        this.opts.send(p.socketId, 'you', { score: r.score, rank: r.rank, total: ranking.length });
    }
  }

  private joinedMsg(p: Player): Joined {
    return {
      playerId: p.playerId,
      sessionId: p.sessionId,
      slot: p.slot,
      colour: SLOTS[p.slot].colour,
      layout: getGame(this.gameId)?.controller ?? 'joystick',
    };
  }

  private setGrace(key: string, ms: number, fn: () => void) {
    this.clearGrace(key);
    this.grace.set(
      key,
      setTimeout(() => {
        this.grace.delete(key);
        fn();
      }, ms),
    );
  }

  private clearGrace(key: string) {
    const t = this.grace.get(key);
    if (t) clearTimeout(t);
    this.grace.delete(key);
  }

  private changed() {
    this.opts.onChange();
  }

  // ---------- views ----------

  roster(): RosterEntry[] {
    const playing =
      this.state === 'COUNTDOWN' || this.state === 'PLAYING' || this.state === 'PAUSED';
    return this.players().map((p) => {
      const status: PlayerStatus = !p.connected
        ? 'disconnected'
        : playing
          ? 'playing'
          : p.ready
            ? 'ready'
            : 'joined';
      return {
        playerId: p.playerId,
        slot: p.slot,
        name: p.name,
        colour: SLOTS[p.slot].colour,
        status,
        score: p.score,
        cpu: p.cpu,
        ping: p.ping,
      };
    });
  }

  queueView(): QueueEntryInfo[] {
    return this.queue.map((q) => ({ queueId: q.queueId, name: q.name, connected: q.connected }));
  }

  roundInfo(): RoundInfo {
    return {
      state: this.state,
      gameId: this.gameId,
      endsAt: this.endsAt,
      remaining: this.remaining,
      queueLength: this.queue.length,
      minPlayers: this.settings.minPlayers,
      autoLoop: this.settings.autoLoop,
      teams: this.state === 'LOBBY' ? this.teamsNow() : this.roundTeams,
    };
  }
}
