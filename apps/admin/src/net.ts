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

socket.on('connect', async () => {
  socket.emit('hello', { role: 'admin' });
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
