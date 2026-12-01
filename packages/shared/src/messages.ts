/**
 * Socket message schemas and types (plan §5.4).
 *
 * Every message a client sends to the server has a zod schema; the server
 * validates it before acting. Messages the server sends are plain TS types.
 */
import { z } from 'zod';
import { SLOT_IDS, type SlotId } from './colours';
import { CONTROLLER_LAYOUTS, GAME_IDS, type ControllerLayout } from './games';
import type { RoundState } from './state';

// ---------- building blocks ----------

export const RoleSchema = z.enum(['display', 'player', 'admin']);
export type Role = z.infer<typeof RoleSchema>;

export const SlotIdSchema = z.enum(SLOT_IDS);
export const LayoutSchema = z.enum(CONTROLLER_LAYOUTS);
export const GameIdSchema = z.enum(GAME_IDS);

export const NAME_MAX = 14;
export const NameSchema = z.string().trim().min(1).max(NAME_MAX);
const IdSchema = z.string().min(1).max(64);

// ---------- client → server ----------

export const HelloSchema = z.object({ role: RoleSchema });

export const JoinSchema = z.object({
  token: z.string().max(64),
  name: NameSchema,
  sessionId: IdSchema.optional(),
});

export const InputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('btn'), id: z.string().min(1).max(16), down: z.boolean() }),
  z.object({ type: z.literal('axis'), x: z.number().min(-1).max(1), y: z.number().min(-1).max(1) }),
]);
export type Input = z.infer<typeof InputSchema>;

export const ScoresSchema = z.record(IdSchema, z.number());
export type Scores = z.infer<typeof ScoresSchema>;

export const AdminLoginSchema = z.object({ pin: z.string().min(1).max(32) });
/** Reply to admin:login. `locked`: too many wrong PINs from this address. */
export type AdminLoginResult =
  { ok: true } | { ok: false; reason: 'wrong' | 'locked'; retryInSecs?: number };
export const AdminSetGameSchema = z.object({ gameId: GameIdSchema });
export const AdminExtendSchema = z.object({ secs: z.number().int().min(1).max(600) });
export const AdminKickSchema = z.object({ id: IdSchema });
export const AdminRenameSchema = z.object({ id: IdSchema, name: NameSchema });
export const AdminPromoteSchema = z.object({ queueId: IdSchema, slot: SlotIdSchema });
export const AdminCpuSchema = z.object({ slot: SlotIdSchema });
export const SettingsSchema = z.object({
  roundSeconds: z.number().int().min(10).max(600),
  lobbyCountdownSeconds: z.number().int().min(0).max(120),
  /** Ready players needed before the lobby countdown starts */
  minPlayers: z.number().int().min(1).max(4),
  rotation: z.enum(['everyone', 'winnerStays']),
  teamMode: z.boolean(),
  /** On: rounds start by themselves once enough players are Ready. Off: admin presses Start. */
  autoLoop: z.boolean(),
  /** After each round, switch to the next game in the list (warm-up skipped) */
  cycleGames: z.boolean(),
});
export type Settings = z.infer<typeof SettingsSchema>;
export const AdminSettingsSchema = SettingsSchema.partial();

// ---------- server → client ----------

export type PlayerStatus = 'joined' | 'ready' | 'playing' | 'disconnected';

export interface RosterEntry {
  playerId: string;
  slot: SlotId;
  name: string;
  colour: string;
  status: PlayerStatus;
  score: number;
  cpu: boolean;
  /** Last round trip reported by the phone, ms */
  ping: number | null;
}

export interface QueueEntryInfo {
  queueId: string;
  name: string;
  connected: boolean;
}

export interface RankEntry {
  playerId: string;
  name: string;
  slot: SlotId;
  score: number;
  /** 1-based; ties share a rank */
  rank: number;
}

export interface LeaderboardEntry {
  name: string;
  slot: SlotId;
  score: number;
  /** Epoch ms */
  at: number;
}

export interface RoundResults {
  gameId: string;
  ranking: RankEntry[];
  /** True when the display didn't send final scores in time and the last live scores were used */
  partial: boolean;
  /** 2v2 round: every score is that player's team total */
  teams: boolean;
  /** All-time best single-round scores for this game, after this round was saved */
  leaderboard: LeaderboardEntry[];
}

export interface ServerInfo {
  joinUrl: string;
  wifiSsid: string;
  /** PNG data URLs for the lobby screen */
  joinQr: string;
  wifiQr: string;
}

export interface Joined {
  playerId: string;
  sessionId: string;
  slot: SlotId;
  colour: string;
  layout: ControllerLayout;
}

export interface RoundInfo {
  state: RoundState;
  gameId: string;
  /**
   * Server epoch ms when the current phase ends: the lobby countdown (null if
   * not counting down yet), the 3-2-1, the round itself, or the results screen.
   * Null while paused.
   */
  endsAt: number | null;
  /** Ms left in the round, set while paused */
  remaining: number | null;
  queueLength: number;
  /** Ready players needed to start (lobby text) */
  minPlayers: number;
  /** Off: the host starts rounds from the admin page */
  autoLoop: boolean;
  /**
   * 2v2 this round: team mode is on, the game supports it and both sides have
   * players. In the lobby: whether the next round will be a team round.
   */
  teams: boolean;
}

export interface YouInfo {
  score: number;
  rank: number;
  total: number;
}

export interface AdminSnapshot {
  roster: RosterEntry[];
  queue: QueueEntryInfo[];
  round: RoundInfo;
  settings: Settings;
  lastResults: RoundResults | null;
  joinUrl: string;
  /** Sockets connected right now (phones + display + admin) */
  connectedDevices: number;
  displayConnected: boolean;
}

/** Input relayed to the display, tagged with the player it came from. */
export type RelayedInput = Input & { playerId: string };

// ---------- Socket.IO event maps ----------

type Ack<T> = (res: T) => void;

export interface ClientToServerEvents {
  hello: (msg: z.input<typeof HelloSchema>) => void;
  /** Clock sync: ack returns server Date.now() */
  'clock:ping': (ack: Ack<number>) => void;

  // player
  join: (msg: z.input<typeof JoinSchema>) => void;
  ready: () => void;
  unready: () => void;
  playAgain: () => void;
  leave: () => void;
  input: (msg: Input) => void;
  /** Phone reports its measured round trip, for the admin roster */
  rtt: (ms: number) => void;

  // display
  scores: (msg: Scores) => void;
  result: (msg: Scores) => void;

  // admin
  'admin:login': (msg: z.input<typeof AdminLoginSchema>, ack: Ack<AdminLoginResult>) => void;
  'admin:setGame': (msg: z.input<typeof AdminSetGameSchema>) => void;
  'admin:start': () => void;
  'admin:pause': () => void;
  'admin:resume': () => void;
  'admin:extend': (msg: z.input<typeof AdminExtendSchema>) => void;
  'admin:end': () => void;
  'admin:kick': (msg: z.input<typeof AdminKickSchema>) => void;
  'admin:rename': (msg: z.input<typeof AdminRenameSchema>) => void;
  'admin:promote': (msg: z.input<typeof AdminPromoteSchema>) => void;
  'admin:addCpu': (msg: z.input<typeof AdminCpuSchema>) => void;
  'admin:removeCpu': (msg: z.input<typeof AdminCpuSchema>) => void;
  'admin:settings': (msg: z.input<typeof AdminSettingsSchema>) => void;
  'admin:rotateToken': () => void;
  'admin:resetLeaderboard': () => void;
}

export interface ServerToClientEvents {
  // player
  joined: (msg: Joined) => void;
  queued: (msg: { position: number; sessionId: string }) => void;
  queuePosition: (msg: { position: number }) => void;
  rejected: (msg: { reason: string }) => void;
  promoted: (msg: Joined) => void;
  done: () => void;
  kicked: (msg: { reason: string }) => void;
  you: (msg: YouInfo) => void;

  // display
  input: (msg: RelayedInput) => void;

  // everyone
  roster: (msg: RosterEntry[]) => void;
  round: (msg: RoundInfo) => void;
  results: (msg: RoundResults) => void;
  /** Join URL + QR codes (display, admin); resent when the token rotates */
  info: (msg: ServerInfo) => void;

  // admin
  snapshot: (msg: AdminSnapshot) => void;
}
