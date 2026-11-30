import { io, type Socket } from 'socket.io-client';
import {
  SLOTS,
  getGame,
  measureClock,
  teamOf,
  type ClientToServerEvents,
  type Joined,
  type RosterEntry,
  type RoundInfo,
  type ServerToClientEvents,
  type SlotShape,
  type YouInfo,
} from '@kiosk/shared';
import { mountLayout } from './layouts';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();

// =====================================================================
// State
// =====================================================================

type Phase = 'join' | 'joining' | 'queued' | 'slot' | 'done' | 'kicked' | 'rejected';

const st = {
  connected: false,
  phase: 'join' as Phase,
  me: null as Joined | null,
  queuePos: 0,
  round: null as RoundInfo | null,
  roster: [] as RosterEntry[],
  you: null as YouInfo | null,
  rejectReason: '',
  offset: 0,
  ssid: 'the game Wi-Fi',
};

const serverNow = () => Date.now() + st.offset;
const msLeft = (t: number | null | undefined) => (t == null ? 0 : Math.max(0, t - serverNow()));
const fmt = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const myEntry = () => st.roster.find((r) => r.playerId === st.me?.playerId);
const buzz = (ms: number | number[]) => navigator.vibrate?.(ms);

// ---------- local storage (rejoin keeps name, colour and score — plan §3.4) ----------

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(`kiosk.${k}`);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(`kiosk.${k}`);
      else localStorage.setItem(`kiosk.${k}`, v);
    } catch {
      /* private mode: we just can't rejoin after a reload */
    }
  },
};

const token = new URLSearchParams(location.search).get('t') ?? '';

// =====================================================================
// DOM
// =====================================================================

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const screens = {
  msg: $('screen-msg'),
  join: $('screen-join'),
  queued: $('screen-queued'),
  lobby: $('screen-lobby'),
  pad: $('screen-pad'),
  results: $('screen-results'),
  done: $('screen-done'),
};
type ScreenName = keyof typeof screens;
let current: ScreenName = 'msg';

const el = {
  msgText: $('msg-text'),
  msgBtn: $<HTMLButtonElement>('msg-btn'),
  joinForm: $<HTMLFormElement>('join-form'),
  name: $<HTMLInputElement>('name'),
  queuePos: $('queue-pos'),
  readyBtn: $<HTMLButtonElement>('ready-btn'),
  lobbyGame: $('lobby-game'),
  lobbyHowTo: $('lobby-howto'),
  lobbyStatus: $('lobby-status'),
  padTime: $('pad-time'),
  padPing: $('pad-ping'),
  padScore: $('pad-score'),
  padRank: $('pad-rank'),
  padZone: $('pad-zone'),
  padHint: $('pad-hint'),
  padButtons: $('pad-buttons'),
  padOverlay: $('pad-overlay'),
  resRank: $('res-rank'),
  resScore: $('res-score'),
  resNext: $('res-next'),
  doneText: $('done-text'),
};

const SHAPE_ICON: Record<SlotShape, string> = {
  circle: '●',
  square: '■',
  triangle: '▲',
  star: '★',
};
let unmountPad: (() => void) | null = null;

// =====================================================================
// Render
// =====================================================================

function pickScreen(): ScreenName {
  if (!st.connected) return 'msg';
  switch (st.phase) {
    case 'join':
      return 'join';
    case 'joining':
    case 'kicked':
    case 'rejected':
      return 'msg';
    case 'queued':
      return 'queued';
    case 'done':
      return 'done';
    case 'slot': {
      const s = st.round?.state;
      if (s === 'COUNTDOWN' || s === 'PLAYING' || s === 'PAUSED') return 'pad';
      if (s === 'RESULTS') return 'results';
      return 'lobby';
    }
  }
}

function render() {
  const next = pickScreen();
  if (next !== current) {
    for (const [k, node] of Object.entries(screens)) node.hidden = k !== next;
    if (current === 'pad') {
      unmountPad?.();
      unmountPad = null;
    }
    if (next === 'pad') mountPad();
    current = next;
  }

  // Player identity on every coloured screen
  if (st.me) {
    const slot = SLOTS[st.me.slot];
    const root = document.documentElement.style;
    root.setProperty('--player', slot.colour);
    root.setProperty('--on-player', st.me.slot === 'P3' ? '#0b0d17' : '#ffffff'); // readable on yellow
    for (const b of document.querySelectorAll('.badge'))
      b.textContent = `${SHAPE_ICON[slot.shape]} ${st.me.slot}`;
    for (const n of document.querySelectorAll('.name'))
      n.textContent = myEntry()?.name ?? store.get('name') ?? '';
  }

  switch (next) {
    case 'msg':
      renderMsg();
      break;
    case 'queued':
      el.queuePos.textContent = `#${st.queuePos}`;
      break;
    case 'lobby': {
      const ready = myEntry()?.status === 'ready';
      el.readyBtn.classList.toggle('on', ready);
      el.readyBtn.textContent = ready ? 'READY ✓' : 'READY';
      {
        const game = getGame(st.round?.gameId ?? '');
        el.lobbyGame.textContent = `Next game: ${game?.name ?? ''}`;
        const me = st.me?.slot;
        const mates = st.roster
          .filter((r) => me && r.slot !== me && teamOf(r.slot) === teamOf(me))
          .map((r) => r.name);
        el.lobbyHowTo.textContent =
          st.round?.teams && me
            ? `Team round: you${mates.length ? ` + ${mates.join(' + ')}` : ''} vs the others. ${game?.howTo ?? ''}`
            : (game?.howTo ?? '');
      }
      break;
    }
    case 'done':
      el.doneText.textContent = `Please disconnect from "${st.ssid}" so others can join.`;
      break;
  }
  tick();
}

function renderMsg() {
  let text = 'Connecting…';
  let btn: string | null = null;
  if (st.connected) {
    if (st.phase === 'joining') text = 'Joining…';
    if (st.phase === 'kicked') {
      text = 'You were removed from the game by the host.';
      btn = 'Join again';
    }
    if (st.phase === 'rejected') {
      text =
        st.rejectReason === 'token'
          ? 'This QR code has expired. Please scan the code on the big screen again.'
          : st.rejectReason === 'queueFull'
            ? 'The line is full right now. Try again in a few minutes!'
            : 'Could not join. Please try again.';
      btn = st.rejectReason === 'token' ? null : 'Try again';
    }
  } else if (st.phase !== 'join') {
    text = 'Connection lost. Reconnecting…';
  }
  el.msgText.textContent = text;
  el.msgBtn.hidden = btn === null;
  if (btn) el.msgBtn.textContent = btn;
}

/** Time-based text, refreshed a few times a second. */
function tick() {
  const r = st.round;
  if (!r) return;
  if (current === 'lobby') {
    const ready = st.roster.filter((p) => p.status === 'ready').length;
    const need = Math.max(0, r.minPlayers - ready);
    const mine = myEntry()?.status === 'ready';
    el.lobbyStatus.textContent =
      r.endsAt !== null
        ? `Starting in ${fmt(msLeft(r.endsAt))}`
        : !mine
          ? 'Tap READY when you can see yourself on the big screen'
          : !r.autoLoop
            ? 'Waiting for the host to start'
            : need > 0
              ? `Waiting for ${need} more ${need === 1 ? 'player' : 'players'}…`
              : 'Get ready…';
  }
  if (current === 'pad') {
    const counting = r.state === 'COUNTDOWN';
    const paused = r.state === 'PAUSED';
    el.padTime.textContent = fmt(paused ? (r.remaining ?? 0) : counting ? 0 : msLeft(r.endsAt));
    el.padOverlay.hidden = !counting && !paused;
    el.padOverlay.textContent = paused
      ? 'PAUSED'
      : String(Math.max(1, Math.ceil(msLeft(r.endsAt) / 1000)));
    el.padScore.textContent = `${st.you?.score ?? myEntry()?.score ?? 0} pts`;
    el.padRank.textContent = st.you ? `#${st.you.rank} of ${st.you.total}` : '';
  }
  if (current === 'results') {
    el.resRank.textContent = st.you ? `#${st.you.rank}` : '…';
    el.resScore.textContent = st.you
      ? `of ${st.you.total} · ${st.you.score} pts`
      : 'Counting scores…';
    el.resNext.textContent =
      r.queueLength > 0 ? 'New players are up next' : `Next round in ${fmt(msLeft(r.endsAt))}`;
  }
}
setInterval(tick, 200);

function mountPad() {
  const layout = getGame(st.round?.gameId ?? '')?.controller ?? 'joystick';
  unmountPad = mountLayout(
    layout,
    { zone: el.padZone, buttons: el.padButtons, hint: el.padHint },
    (input) => socket.emit('input', input),
  );
}

// =====================================================================
// Actions
// =====================================================================

function join(name: string) {
  store.set('name', name);
  st.phase = 'joining';
  render();
  socket.emit('join', { token, name, sessionId: store.get('sessionId') ?? undefined });
}

function forgetSession() {
  store.set('sessionId', null);
  st.me = null;
  st.you = null;
}

el.joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = el.name.value.trim();
  if (name) join(name);
});

el.readyBtn.addEventListener('click', () => {
  const ready = myEntry()?.status === 'ready';
  socket.emit(ready ? 'unready' : 'ready');
  buzz(30);
});

const leave = () => {
  socket.emit('leave');
  forgetSession();
  st.phase = 'join';
  el.name.value = store.get('name') ?? '';
  render();
};
$('lobby-leave').addEventListener('click', leave);
$('queue-leave').addEventListener('click', leave);

el.msgBtn.addEventListener('click', () => {
  st.phase = 'join';
  el.name.value = store.get('name') ?? '';
  render();
});

$('done-again').addEventListener('click', () => {
  const name = store.get('name');
  if (name) join(name);
  else {
    st.phase = 'join';
    render();
  }
});

// =====================================================================
// Socket
// =====================================================================

socket.on('connect', async () => {
  st.connected = true;
  socket.emit('hello', { role: 'player' });
  const name = store.get('name');
  const settled = st.phase === 'done' || st.phase === 'kicked' || st.phase === 'rejected';
  // Reconnect/reload with a saved session, or a join still in flight: (re)join.
  // The server answers a repeated join with the same slot, so this is safe.
  if (name && !settled && (store.get('sessionId') || st.phase === 'joining')) join(name);
  else if (st.phase === 'join') el.name.value = name ?? '';
  render();
  const ping = () => new Promise<number>((resolve) => socket.emit('clock:ping', resolve));
  st.offset = (await measureClock(ping)).offset;
});

socket.on('disconnect', () => {
  st.connected = false;
  render();
});

const onSlot = (j: Joined) => {
  st.me = j;
  st.phase = 'slot';
  store.set('sessionId', j.sessionId);
  render();
};
socket.on('joined', onSlot);
socket.on('promoted', (j) => {
  buzz([200, 100, 200]); // "your turn!"
  onSlot(j);
});

socket.on('queued', ({ position, sessionId }) => {
  st.phase = 'queued';
  st.queuePos = position;
  store.set('sessionId', sessionId);
  render();
});
socket.on('queuePosition', ({ position }) => {
  st.queuePos = position;
  render();
});

socket.on('rejected', ({ reason }) => {
  forgetSession();
  st.phase = 'rejected';
  st.rejectReason = reason;
  render();
});

socket.on('kicked', () => {
  forgetSession();
  st.phase = 'kicked';
  render();
});

socket.on('done', () => {
  forgetSession();
  st.phase = 'done';
  buzz(100);
  render();
});

socket.on('roster', (r) => {
  st.roster = r;
  render();
});

socket.on('round', (r) => {
  const prev = st.round?.state;
  st.round = r;
  if (r.state === 'COUNTDOWN' && prev !== 'COUNTDOWN') {
    st.you = null; // new round, fresh score
    if (st.phase === 'slot') buzz(80);
  }
  render();
});

socket.on('you', (y) => {
  st.you = y;
  tick();
});

// ---------- latency readout + report to the admin page ----------

setInterval(() => {
  if (!socket.connected || current !== 'pad') return;
  const t0 = performance.now();
  socket.emit('clock:ping', () => {
    const rtt = Math.round(performance.now() - t0);
    el.padPing.textContent = `${rtt} ms`;
    el.padPing.className = `ping ${rtt < 60 ? 'ok' : rtt < 100 ? 'warn' : 'bad'}`;
    socket.emit('rtt', rtt);
  });
}, 2000);

// Wi-Fi name for the "please disconnect" screen
fetch('/api/info')
  .then((r) => r.json() as Promise<{ wifiSsid?: string }>)
  .then((i) => {
    if (i.wifiSsid) st.ssid = i.wifiSsid;
  })
  .catch(() => {});

render();
