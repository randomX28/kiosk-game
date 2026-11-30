import Phaser from 'phaser';
import { io, type Socket } from 'socket.io-client';
import {
  measureClock,
  type ClientToServerEvents,
  type RelayedInput,
  type RosterEntry,
  type RoundInfo,
  type RoundResults,
  type ServerInfo,
  type ServerToClientEvents,
} from '@kiosk/shared';

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();

/** Latest server state. Scenes read this when they start and listen on `bus` for changes. */
export const store = {
  roster: [] as RosterEntry[],
  round: null as RoundInfo | null,
  results: null as RoundResults | null,
  info: null as ServerInfo | null,
  /** serverNow ≈ Date.now() + offset */
  offset: 0,
};

/** Events: 'roster', 'round', 'results', 'info', 'input', 'connection' */
export const bus = new Phaser.Events.EventEmitter();

export const serverNow = () => Date.now() + store.offset;

/** Ms left until `endsAt` (server time), never negative. */
export const msLeft = (endsAt: number | null | undefined) =>
  endsAt == null ? 0 : Math.max(0, endsAt - serverNow());

export const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

socket.on('connect', async () => {
  socket.emit('hello', { role: 'display' });
  bus.emit('connection', true);
  // Clock sync (plan §5.2)
  const ping = () => new Promise<number>((resolve) => socket.emit('clock:ping', resolve));
  const { offset } = await measureClock(ping);
  store.offset = offset;
});
socket.on('disconnect', () => bus.emit('connection', false));

socket.on('roster', (r) => {
  store.roster = r;
  bus.emit('roster', r);
});
socket.on('round', (r) => {
  const prev = store.round;
  store.round = r;
  bus.emit('round', r, prev);
});
socket.on('results', (r) => {
  store.results = r;
  bus.emit('results', r);
});
socket.on('info', (i) => {
  store.info = i;
  bus.emit('info', i);
});
socket.on('input', (i: RelayedInput) => bus.emit('input', i));

/** Subscribe to bus events for the lifetime of a scene. */
export function listen(scene: Phaser.Scene, handlers: Record<string, (...args: never[]) => void>) {
  for (const [ev, fn] of Object.entries(handlers)) bus.on(ev, fn);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    for (const [ev, fn] of Object.entries(handlers)) bus.off(ev, fn);
  });
}
