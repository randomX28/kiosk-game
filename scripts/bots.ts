/**
 * Fake players for testing without phones (plan §3.7).
 *
 *   pnpm bots            # 4 bots on http://localhost:8080
 *   pnpm bots 6          # 6 bots: 4 play, 2 wait in the queue
 *   pnpm bots 4 http://192.168.12.1:8080
 *
 * Each bot joins with the current token, taps Ready, steers in a random
 * direction that changes every 0.5–2 s (axis input at 25 Hz), presses the
 * game's buttons now and then (jump, turn, answer, fire), and after being
 * rotated out ("done") rejoins the queue a few seconds later, so rounds keep
 * looping on their own. Ctrl+C to stop.
 */
import { io, type Socket } from 'socket.io-client';
import {
  getGame,
  type ClientToServerEvents,
  type ControllerLayout,
  type ServerToClientEvents,
} from '@kiosk/shared';

const count = Number(process.argv[2] ?? 4);
const url = process.argv[3] ?? 'http://localhost:8080';
const NAMES = ['Botty', 'Robo', 'Chip', 'Sparky', 'Gizmo', 'Widget', 'Bolt', 'Pixel'];

type S = Socket<ServerToClientEvents, ClientToServerEvents>;

async function getToken(): Promise<string> {
  const res = await fetch(`${url}/api/info`);
  return ((await res.json()) as { token: string }).token;
}

function startBot(i: number) {
  const name = `${NAMES[i % NAMES.length]}${i >= NAMES.length ? i : ''}`;
  const socket: S = io(url, { transports: ['websocket'] });
  let sessionId: string | undefined;
  let steer: ReturnType<typeof setInterval> | undefined;
  let send: ReturnType<typeof setInterval> | undefined;
  let axis = { x: 0, y: 0 };
  let layout: ControllerLayout = 'joystick';
  let press: ReturnType<typeof setTimeout> | undefined;

  /** Random button presses for the current layout, like a (not very good) player. */
  const BUTTONS: Partial<Record<ControllerLayout, { ids: string[]; every: [number, number] }>> = {
    oneButton: { ids: ['a'], every: [250, 900] },
    dpad: { ids: ['up', 'down', 'left', 'right'], every: [300, 1400] },
    choice4: { ids: ['a', 'b', 'c', 'd'], every: [1200, 5000] },
    joystickFire: { ids: ['fire'], every: [400, 1300] },
  };
  const pressLoop = () => {
    const b = BUTTONS[layout];
    const [lo, hi] = b?.every ?? [1000, 1000];
    press = setTimeout(pressLoop, lo + Math.random() * (hi - lo));
    if (!b) return;
    const id = b.ids[Math.floor(Math.random() * b.ids.length)]!;
    socket.emit('input', { type: 'btn', id, down: true });
    setTimeout(() => socket.emit('input', { type: 'btn', id, down: false }), 80);
  };

  const join = async () => socket.emit('join', { token: await getToken(), name, sessionId });

  const stopMoving = () => {
    clearInterval(steer);
    clearInterval(send);
    clearTimeout(press);
  };
  const startMoving = () => {
    stopMoving();
    const pick = () => {
      const a = Math.random() * Math.PI * 2;
      const f = Math.random() < 0.2 ? 0 : 0.5 + Math.random() * 0.5;
      axis = { x: +(Math.cos(a) * f).toFixed(2), y: +(Math.sin(a) * f).toFixed(2) };
    };
    pick();
    steer = setInterval(pick, 500 + Math.random() * 1500);
    send = setInterval(() => socket.emit('input', { type: 'axis', ...axis }), 40);
    pressLoop();
  };

  socket.on('connect', () => {
    socket.emit('hello', { role: 'player' });
    void join();
  });

  const onSlot = (slot: string, how: string) => {
    console.log(`${name}: ${how} ${slot}`);
    startMoving();
  };
  socket.on('joined', (j) => {
    sessionId = j.sessionId;
    onSlot(j.slot, 'joined as');
  });
  socket.on('promoted', (j) => {
    sessionId = j.sessionId;
    onSlot(j.slot, 'promoted to');
  });
  socket.on('queued', (q) => {
    sessionId = q.sessionId;
    console.log(`${name}: queued #${q.position}`);
  });

  // Tap Ready whenever we're in a slot and the lobby is open (like a real player would)
  socket.on('round', (r) => {
    layout = getGame(r.gameId)?.controller ?? 'joystick';
    if (r.state === 'LOBBY' && sessionId)
      setTimeout(() => socket.emit('ready'), 500 + Math.random() * 2000);
  });

  socket.on('done', () => {
    console.log(`${name}: rotated out, rejoining the queue soon`);
    stopMoving();
    sessionId = undefined;
    setTimeout(() => void join(), 3000 + Math.random() * 3000);
  });

  socket.on('rejected', ({ reason }) => console.log(`${name}: rejected (${reason})`));
  socket.on('kicked', () => {
    console.log(`${name}: kicked`);
    stopMoving();
    socket.close();
  });
  socket.on('disconnect', stopMoving);
  return socket;
}

const bots = Array.from({ length: count }, (_, i) => startBot(i));
console.log(`Started ${count} bot(s) against ${url}. Ctrl+C to stop.`);

process.on('SIGINT', () => {
  for (const b of bots) {
    b.emit('leave');
    b.close();
  }
  setTimeout(() => process.exit(0), 100);
});
