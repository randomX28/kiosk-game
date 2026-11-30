import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { LogController } from 'fastify';
import fastifyStatic from '@fastify/static';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@kiosk/shared';
import { config, hostIpSource, publicDir } from './config';
import { joinUrl } from './qr';
import { registerSockets } from './sockets';

const app = Fastify({
  logger: { level: config.LOG_LEVEL },
  logController: new LogController({ disableRequestLogging: true }),
});

// Serve each built frontend under its own path.
const apps = [
  { dir: 'display', prefix: '/display/' },
  { dir: 'play', prefix: '/play/' },
  { dir: 'admin', prefix: '/admin/' },
];
let first = true;
for (const a of apps) {
  const root = join(publicDir, a.dir);
  if (!existsSync(root)) {
    app.log.warn(`${root} not found; run "pnpm build" to serve ${a.prefix}`);
    continue;
  }
  await app.register(fastifyStatic, {
    root,
    prefix: a.prefix,
    decorateReply: first,
  });
  first = false;
}

// /play?t=… (from the QR code) → /play/?t=…, keeping the query string
for (const a of apps) {
  const bare = a.prefix.slice(0, -1);
  app.get(bare, async (req, reply) => {
    const q = req.url.indexOf('?');
    return reply.redirect(a.prefix + (q >= 0 ? req.url.slice(q) : ''));
  });
}
app.get('/', async (_req, reply) => reply.redirect('/display/'));
app.get('/health', async () => ({ ok: true, uptime: process.uptime() }));
const io = new Server<ClientToServerEvents, ServerToClientEvents>(app.server, {
  // Fast detection of phones that dropped off the hotspot
  pingInterval: 5000,
  pingTimeout: 5000,
});
const { session, db, stopCpu } = registerSockets(io, app.log);

// Join URL (with the current token) for bots and the phone's "done" screen.
// The token is shown on the lobby screen anyway, so exposing it here is fine.
app.get('/api/info', async () => ({
  joinUrl: joinUrl(session.token),
  token: session.token,
  wifiSsid: config.WIFI_SSID,
}));

await app.listen({ host: '0.0.0.0', port: config.PORT });
app.log.info(`Display:    http://localhost:${config.PORT}/display/`);
app.log.info(`Controller: http://${config.HOST_IP}:${config.PORT}/play/  (${hostIpSource})`);
app.log.info(`Admin:      http://localhost:${config.PORT}/admin/`);

const shutdown = async () => {
  stopCpu();
  session.dispose();
  io.close();
  db.close();
  await app.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
