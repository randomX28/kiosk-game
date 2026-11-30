import nipplejs from 'nipplejs';
import type { Input } from '@kiosk/shared';

const SEND_INTERVAL_MS = 40; // ~25 Hz (plan §3.4)

/**
 * Full-zone floating joystick: appears wherever the thumb lands.
 * Sends `axis` input at most every 40 ms, and immediately on release.
 * Returns a cleanup function.
 */
export function mountJoystick(zone: HTMLElement, send: (i: Input) => void): () => void {
  const manager = nipplejs.create({
    zone,
    mode: 'dynamic',
    color: 'white',
    size: 160,
    multitouch: false,
  });

  let axis = { x: 0, y: 0 };
  let sent = { x: 0, y: 0 };
  const round = (n: number) => Math.round(n * 100) / 100;
  const clamp = (n: number) => Math.max(-1, Math.min(1, n));

  const flush = () => {
    if (axis.x === sent.x && axis.y === sent.y) return;
    sent = axis;
    send({ type: 'axis', x: axis.x, y: axis.y });
  };

  manager.on('move', (evt) => {
    const v = evt.data.vector;
    // nipplejs y is positive when pushing up; the game uses screen coordinates (down = +y)
    axis = { x: round(clamp(v.x)), y: round(clamp(-v.y)) };
  });
  manager.on('end', () => {
    axis = { x: 0, y: 0 };
    flush();
  });

  const timer = setInterval(flush, SEND_INTERVAL_MS);

  return () => {
    clearInterval(timer);
    manager.destroy();
  };
}
