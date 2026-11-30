import type { ControllerLayout, Input } from '@kiosk/shared';
import { mountButton } from './button';
import { mountJoystick } from './joystick';

export interface PadElements {
  /** Touch area for the joystick */
  zone: HTMLElement;
  /** Overlay area for action buttons (outside the joystick zone) */
  buttons: HTMLElement;
  hint: HTMLElement;
}

/** Game-specific timings mirrored on the phone for the cooldown ring. */
const DASH_COOLDOWN_MS = 1200;

/**
 * Mounts a controller layout (plan §3.4) and returns a cleanup function.
 * Layouts not built yet fall back to the plain joystick.
 */
export function mountLayout(
  layout: ControllerLayout,
  el: PadElements,
  send: (i: Input) => void,
): () => void {
  const cleanups: (() => void)[] = [];
  switch (layout) {
    case 'joystickDash':
      el.hint.textContent = 'Drag to move · DASH to ram';
      cleanups.push(mountJoystick(el.zone, send));
      cleanups.push(
        mountButton(el.buttons, { id: 'dash', label: 'DASH', cooldownMs: DASH_COOLDOWN_MS }, send),
      );
      break;
    case 'joystickFire':
      el.hint.textContent = 'Drag to move · FIRE';
      cleanups.push(mountJoystick(el.zone, send));
      cleanups.push(mountButton(el.buttons, { id: 'fire', label: 'FIRE' }, send));
      break;
    default:
      el.hint.textContent = 'Drag anywhere to move';
      cleanups.push(mountJoystick(el.zone, send));
  }
  return () => cleanups.forEach((c) => c());
}
