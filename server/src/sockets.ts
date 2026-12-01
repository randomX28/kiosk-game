import type { FastifyBaseLogger } from 'fastify';
import type { Server, Socket } from 'socket.io';
import {
  AdminCpuSchema,
  AdminExtendSchema,
  AdminKickSchema,
  AdminLoginSchema,
  AdminPromoteSchema,
  AdminRenameSchema,
  AdminSetGameSchema,
  AdminSettingsSchema,
  HelloSchema,
  InputSchema,
  JoinSchema,
  ScoresSchema,
  type AdminSnapshot,
  type ClientToServerEvents,
  type Role,
  type ServerInfo,
  type ServerToClientEvents,
} from '@kiosk/shared';
import { AdminGate } from './adminAuth';
import { config } from './config';
import { ResultsDb } from './db';
import { buildInfo, joinUrl } from './qr';
import { CpuDriver } from './cpu';
import { GameSession } from './session';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;
type S = Socket<ClientToServerEvents, ServerToClientEvents>;

/** Socket handlers per role (plan §3.2). All game rules live in GameSession. */
export function registerSockets(io: IO, log: FastifyBaseLogger) {
  const db = new ResultsDb(config.DB_PATH);
  const gate = new AdminGate(config.ADMIN_PIN);
  if (config.ADMIN_PIN === '1234')
    log.warn('ADMIN_PIN is still the default 1234: set your own in .env before the event');
  log.info({ path: config.DB_PATH, rounds: db.roundCount() }, 'results database ready');

  // Coalesce bursts of changes into one broadcast per event-loop turn
  let pending = false;
  const broadcast = () => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      io.emit('roster', session.roster());
      io.emit('round', session.roundInfo());
      io.to('admin').emit('snapshot', snapshot());
    });
  };

  const session = new GameSession({
    maxPlayers: config.MAX_PLAYERS,
    settings: {
      roundSeconds: config.ROUND_SECONDS,
      lobbyCountdownSeconds: config.LOBBY_COUNTDOWN_SECONDS,
      minPlayers: config.MIN_PLAYERS,
      rotation: 'everyone',
      teamMode: false,
      autoLoop: true,
      cycleGames: false,
    },
    send: (socketId, event, ...args) => io.to(socketId).emit(event, ...args),
    onChange: broadcast,
    saveResults: (r) => db.saveRound(r),
    onResults: (results) => {
      io.emit('results', results);
      log.info({ results }, 'round finished');
    },
  });
  session.start();

  let info: ServerInfo | null = null;
  const refreshInfo = async () => {
    info = await buildInfo(session.token);
    io.to('display').to('admin').emit('info', info);
  };
  void refreshInfo();

  const snapshot = (): AdminSnapshot => ({
    roster: session.roster(),
    queue: session.queueView(),
    round: session.roundInfo(),
    settings: session.settings,
    lastResults: session.lastResults,
    joinUrl: joinUrl(session.token),
    connectedDevices: io.engine.clientsCount,
    displayConnected: (io.sockets.adapter.rooms.get('display')?.size ?? 0) > 0,
  });

  io.on('connection', (socket: S) => {
    let role: Role | null = null;
    /** Admin sockets only get state and controls after a correct PIN. */
    let authed = false;
    const is = (r: Role) => role === r && (r !== 'admin' || authed);

    socket.on('clock:ping', (ack) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    socket.on('hello', (raw) => {
      const msg = HelloSchema.safeParse(raw);
      if (!msg.success || role) return; // role is fixed for the socket's lifetime
      role = msg.data.role;
      log.info({ id: socket.id, role }, 'client connected');
      if (role === 'admin') return; // waits for admin:login
      void socket.join(role);
      sendState();
    });

    socket.on('admin:login', (raw, ack) => {
      if (role !== 'admin' || typeof ack !== 'function') return;
      const msg = AdminLoginSchema.safeParse(raw);
      if (!msg.success) return ack({ ok: false, reason: 'wrong' });
      const res = gate.check(socket.handshake.address, msg.data.pin);
      ack(res);
      if (!res.ok)
        return void log.warn({ addr: socket.handshake.address, res }, 'admin login failed');
      if (authed) return;
      authed = true;
      void socket.join('admin');
      log.info({ id: socket.id, addr: socket.handshake.address }, 'admin logged in');
      sendState();
    });

    const sendState = () => {
      // Full state on every (re)connect (plan §3.3 resilience)
      socket.emit('roster', session.roster());
      socket.emit('round', session.roundInfo());
      if (session.lastResults) socket.emit('results', session.lastResults);
      if (role !== 'player' && info) socket.emit('info', info);
      if (role === 'admin') socket.emit('snapshot', snapshot());
      broadcast(); // device count / display status changed
    };

    // ---------- player ----------

    socket.on('join', (raw) => {
      if (!is('player')) return;
      const msg = JoinSchema.safeParse(raw);
      if (!msg.success) return void socket.emit('rejected', { reason: 'invalid' });
      const r = session.join(msg.data.name, socket.id, msg.data.token, msg.data.sessionId);
      log.info({ name: msg.data.name, result: r.kind }, 'join');
    });

    socket.on('ready', () => is('player') && session.setReady(socket.id, true));
    socket.on('playAgain', () => is('player') && session.setReady(socket.id, true));
    socket.on('unready', () => is('player') && session.setReady(socket.id, false));
    socket.on('leave', () => is('player') && session.leave(socket.id));
    socket.on(
      'rtt',
      (ms) => is('player') && typeof ms === 'number' && session.setPing(socket.id, ms),
    );

    socket.on('input', (raw) => {
      // Inputs only count while the round is running (dropped while paused, plan §5.2)
      if (session.state !== 'PLAYING') return;
      const p = session.findPlayer((x) => x.socketId === socket.id);
      if (!p) return;
      const msg = InputSchema.safeParse(raw);
      if (!msg.success) return;
      p.lastSeen = Date.now();
      const out = { ...msg.data, playerId: p.playerId };
      // Axis updates are superseded by the next one, so they may be dropped under load.
      // Button presses must arrive.
      if (out.type === 'axis') io.to('display').volatile.emit('input', out);
      else io.to('display').emit('input', out);
    });

    // ---------- display ----------

    socket.on('scores', (raw) => {
      if (!is('display')) return;
      const msg = ScoresSchema.safeParse(raw);
      if (msg.success) session.submitScores(msg.data);
    });

    socket.on('result', (raw) => {
      if (!is('display')) return;
      const msg = ScoresSchema.safeParse(raw);
      if (msg.success) session.submitResult(msg.data);
    });

    // ---------- admin (only after admin:login, see `is`) ----------

    const admin = <T>(
      schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } },
      fn: (data: T) => unknown,
    ) => {
      return (raw: unknown) => {
        if (!is('admin')) return;
        const msg = schema.safeParse(raw);
        if (msg.success) fn(msg.data);
      };
    };
    const adminNoArgs = (fn: () => unknown) => () => {
      if (is('admin')) fn();
    };

    socket.on(
      'admin:setGame',
      admin(AdminSetGameSchema, (m) => session.setGame(m.gameId)),
    );
    socket.on(
      'admin:start',
      adminNoArgs(() => session.adminStart()),
    );
    socket.on(
      'admin:pause',
      adminNoArgs(() => session.pause()),
    );
    socket.on(
      'admin:resume',
      adminNoArgs(() => session.resume()),
    );
    socket.on(
      'admin:extend',
      admin(AdminExtendSchema, (m) => session.extend(m.secs)),
    );
    socket.on(
      'admin:end',
      adminNoArgs(() => session.end()),
    );
    socket.on(
      'admin:kick',
      admin(AdminKickSchema, (m) => session.kick(m.id)),
    );
    socket.on(
      'admin:rename',
      admin(AdminRenameSchema, (m) => session.rename(m.id, m.name)),
    );
    socket.on(
      'admin:promote',
      admin(AdminPromoteSchema, (m) => session.promote(m.queueId, m.slot)),
    );
    socket.on(
      'admin:settings',
      admin(AdminSettingsSchema, (m) => session.updateSettings(m)),
    );
    socket.on(
      'admin:rotateToken',
      adminNoArgs(() => {
        session.rotateToken();
        void refreshInfo();
      }),
    );
    socket.on(
      'admin:addCpu',
      admin(AdminCpuSchema, (m) => session.addCpu(m.slot)),
    );
    socket.on(
      'admin:removeCpu',
      admin(AdminCpuSchema, (m) => session.removeCpu(m.slot)),
    );
    socket.on(
      'admin:resetLeaderboard',
      adminNoArgs(() => {
        db.reset();
        if (session.lastResults) session.lastResults.leaderboard = [];
        log.info('leaderboard reset');
        broadcast();
      }),
    );

    socket.on('disconnect', (reason) => {
      if (role === 'player') session.disconnect(socket.id);
      log.info({ id: socket.id, role, reason }, 'client disconnected');
      broadcast();
    });
  });

  // CPU players: generate their inputs while a round is running (plan §9)
  const cpu = new CpuDriver();
  const cpuTimer = setInterval(() => {
    if (session.state !== 'PLAYING') return;
    const ids = session
      .players()
      .filter((p) => p.cpu)
      .map((p) => p.playerId);
    if (!ids.length) return;
    for (const { playerId, input } of cpu.tick(Date.now(), session.gameId, ids)) {
      const out = { ...input, playerId };
      if (out.type === 'axis') io.to('display').volatile.emit('input', out);
      else io.to('display').emit('input', out);
    }
  }, 40);
  const stopCpu = () => clearInterval(cpuTimer);

  return { session, db, stopCpu };
}
