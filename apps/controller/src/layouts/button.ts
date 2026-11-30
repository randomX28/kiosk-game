import type { Input } from '@kiosk/shared';

export interface ButtonOptions {
  /** Input id sent to the game, e.g. 'dash' */
  id: string;
  label: string;
  /** Client-side cooldown ring, matching the game's cooldown (visual only; the display enforces it) */
  cooldownMs?: number;
}

/**
 * A big round action button. Sends `btn` down/up events (plan §3.4).
 * Uses pointer events so it works alongside a joystick held with the other thumb.
 */
export function mountButton(
  parent: HTMLElement,
  opts: ButtonOptions,
  send: (i: Input) => void,
): () => void {
  const btn = document.createElement('button');
  btn.className = 'action-btn';
  btn.textContent = opts.label;
  btn.style.setProperty('--cool', '1');
  parent.appendChild(btn);

  let readyAt = 0;
  let raf = 0;
  let pointer: number | null = null;

  const drawCooldown = () => {
    const left = readyAt - performance.now();
    const frac = opts.cooldownMs ? 1 - Math.max(0, left) / opts.cooldownMs : 1;
    btn.style.setProperty('--cool', frac.toFixed(3));
    btn.classList.toggle('cooling', frac < 1);
    if (frac < 1) raf = requestAnimationFrame(drawCooldown);
  };

  const down = (e: PointerEvent) => {
    e.preventDefault();
    if (pointer !== null) return;
    pointer = e.pointerId;
    btn.setPointerCapture(e.pointerId);
    btn.classList.add('pressed');
    send({ type: 'btn', id: opts.id, down: true });
    navigator.vibrate?.(25);
    if (opts.cooldownMs && performance.now() >= readyAt) {
      readyAt = performance.now() + opts.cooldownMs;
      cancelAnimationFrame(raf);
      drawCooldown();
    }
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    btn.classList.remove('pressed');
    send({ type: 'btn', id: opts.id, down: false });
  };

  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());

  return () => {
    cancelAnimationFrame(raf);
    btn.remove();
  };
}
