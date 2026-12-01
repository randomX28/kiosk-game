import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  measureClock,
  type AdminSnapshot,
  type ClientToServerEvents,
  type ServerInfo,
  type ServerToClientEvents,
} from '@kiosk/shared';

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();

let offset = 0;
export const serverNow = () => Date.now() + offset;

const PIN_KEY = 'kiosk-admin-pin';
const storage = {
  get: () => {
    try {
      return localStorage.getItem(PIN_KEY);
    } catch {
      return null;
    }
  },
  set: (v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(PIN_KEY);
      else localStorage.setItem(PIN_KEY, v);
    } catch {
      // private window: the PIN just isn't remembered
    }
  },
};

export type AuthState = { kind: 'checking' } | { kind: 'needPin'; error?: string } | { kind: 'ok' };

let auth: AuthState = { kind: storage.get() ? 'checking' : 'needPin' };
const authListeners = new Set<(a: AuthState) => void>();
const setAuth = (a: AuthState) => {
  auth = a;
  for (const l of authListeners) l(a);
};

/** Send the PIN; on success it's remembered in this browser so reloads don't ask again. */
export function login(pin: string) {
  setAuth({ kind: 'checking' });
  socket.emit('admin:login', { pin }, (res) => {
    if (res.ok) {
      storage.set(pin);
      setAuth({ kind: 'ok' });
    } else {
      storage.set(null);
      setAuth({
        kind: 'needPin',
        error:
          res.reason === 'locked'
            ? `Too many wrong PINs. Try again in ${res.retryInSecs ?? 60} s.`
            : 'Wrong PIN.',
      });
    }
  });
}

/** Forget the PIN on this device and go back to the PIN screen. */
export function logout() {
  storage.set(null);
  location.reload();
}

export function useAuth() {
  const [a, setA] = useState(auth);
  useEffect(() => {
    authListeners.add(setA);
    return () => void authListeners.delete(setA);
  }, []);
  return a;
}

socket.on('connect', async () => {
  socket.emit('hello', { role: 'admin' });
  // Log in again on every (re)connect with the remembered PIN
  const pin = storage.get();
  if (pin) login(pin);
  else setAuth({ kind: 'needPin', error: auth.kind === 'needPin' ? auth.error : undefined });
  const ping = () => new Promise<number>((resolve) => socket.emit('clock:ping', resolve));
  offset = (await measureClock(ping)).offset;
});

/** Live admin state pushed by the server. */
export function useAdminState() {
  const [connected, setConnected] = useState(socket.connected);
  const [snap, setSnap] = useState<AdminSnapshot | null>(null);
  const [info, setInfo] = useState<ServerInfo | null>(null);

  useEffect(() => {
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    socket.on('connect', on);
    socket.on('disconnect', off);
    socket.on('snapshot', setSnap);
    socket.on('info', setInfo);
    return () => {
      socket.off('connect', on);
      socket.off('disconnect', off);
      socket.off('snapshot', setSnap);
      socket.off('info', setInfo);
    };
  }, []);

  return { connected, snap, info };
}

/** Re-render a few times a second (for timers). */
export function useNow(ms = 250) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const fmtClock = (ms: number) => {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
