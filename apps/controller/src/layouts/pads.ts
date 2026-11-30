import type { Input } from '@kiosk/shared';

/**
 * Touch buttons for the non-joystick layouts (plan §3.4):
 * one big tap button, a 4-way d-pad, and 4 answer choices.
 * All send `btn` events; pointer events so several fingers work at once.
 */

/** Wires one element as a press/release button. Returns a cleanup function. */
function wire(btn: HTMLElement, id: string, send: (i: Input) => void, buzz = 20) {
  let pointer: number | null = null;
  const down = (e: PointerEvent) => {
    e.preventDefault();
    if (pointer !== null) return;
    pointer = e.pointerId;
    try {
      btn.setPointerCapture(e.pointerId); // keeps "up" coming if the finger slides off
    } catch {
      /* some browsers refuse capture; the press still counts */
    }
    btn.classList.add('pressed');
    send({ type: 'btn', id, down: true });
    navigator.vibrate?.(buzz);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    btn.classList.remove('pressed');
    send({ type: 'btn', id, down: false });
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

function el(tag: string, cls: string, textContent = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = textContent;
  return e;
}

/** The whole touch area is one button (Tower Race: tap to jump). */
export function mountOneButton(zone: HTMLElement, label: string, send: (i: Input) => void) {
  const btn = el('button', 'big-btn', label);
  wire(btn, 'a', send, 25);
  zone.appendChild(btn);
  return () => btn.remove();
}

const ARROWS = { up: '▲', left: '◀', right: '▶', down: '▼' } as const;

/** Four arrow buttons in a cross (Light Cycles). Swiping anywhere also turns. */
export function mountDpad(zone: HTMLElement, send: (i: Input) => void) {
  const pad = el('div', 'dpad');
  for (const dir of ['up', 'left', 'right', 'down'] as const) {
    const b = el('button', `dpad-btn dpad-${dir}`, ARROWS[dir]);
    b.setAttribute('aria-label', dir);
    wire(b, dir, send);
    pad.appendChild(b);
  }
  zone.appendChild(pad);
  return () => pad.remove();
}

/** Answer colours, matching the Quiz Battle screen. */
export const CHOICES = [
  { id: 'a', label: 'A', colour: '#e53935' },
  { id: 'b', label: 'B', colour: '#1e88e5' },
  { id: 'c', label: 'C', colour: '#fdd835' },
  { id: 'd', label: 'D', colour: '#43a047' },
] as const;

/** 2×2 answer buttons (Quiz Battle). The last tapped one stays highlighted briefly. */
export function mountChoice4(zone: HTMLElement, send: (i: Input) => void) {
  const grid = el('div', 'choices');
  let clear = 0;
  for (const c of CHOICES) {
    const b = el('button', 'choice-btn', c.label);
    b.style.setProperty('--c', c.colour);
    if (c.id === 'c') b.style.color = '#0b0d17';
    wire(b, c.id, send, 35);
    b.addEventListener('pointerdown', () => {
      grid.querySelectorAll('.chosen').forEach((x) => x.classList.remove('chosen'));
      b.classList.add('chosen');
      clearTimeout(clear);
      clear = window.setTimeout(() => b.classList.remove('chosen'), 2500);
    });
    grid.appendChild(b);
  }
  zone.appendChild(grid);
  return () => {
    clearTimeout(clear);
    grid.remove();
  };
}
