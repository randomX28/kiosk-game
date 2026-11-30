import type { SlotId } from '@kiosk/shared';

/** Tuning + pure helpers for Air Hockey (no Phaser, unit-testable). */
export const HOCKEY = {
  paddleR: 62,
  puckR: 38,
  paddleSpeed: 760,
  puckMax: 1500,
  /** Fraction of puck speed kept per second (air friction) */
  puckDrag: 0.55,
  /** How much of the paddle's own velocity is passed to the puck on a hit */
  carry: 0.9,
  /** Extra kick on every hit so a still paddle still bounces the puck back */
  minHitSpeed: 420,
  wallBounce: 0.9,
  goalW: 380,
  /** Paddle centres stay this far from the centre line (small, so a puck stopped there is reachable) */
  centreGap: 20,
  resetMs: 1200,
} as const;

export type Team = 'top' | 'bottom';

/**
 * Teams: players on the top corners (P1, P2) defend the top goal, bottom
 * corners (P3, P4) the bottom one. If that leaves one side 2+ players
 * short (e.g. only P1 and P2 joined), alternate in slot order instead.
 */
export function assignTeams(slots: SlotId[]): Map<SlotId, Team> {
  const sorted = [...slots].sort();
  const natural = new Map(
    sorted.map((s) => [s, s === 'P1' || s === 'P2' ? 'top' : 'bottom'] as const),
  );
  const top = [...natural.values()].filter((t) => t === 'top').length;
  if (Math.abs(top - (sorted.length - top)) <= 1) return natural;
  return new Map(sorted.map((s, i) => [s, i % 2 === 0 ? 'top' : 'bottom'] as const));
}

export interface Vec {
  x: number;
  y: number;
}

/**
 * Resolve a paddle–puck overlap: push the puck out along the contact normal
 * and bounce it off the moving paddle. Returns null if they don't touch.
 */
export function hitPuck(
  puck: Vec,
  vel: Vec,
  paddle: Vec,
  paddleVel: Vec,
): { pos: Vec; vel: Vec } | null {
  const dx = puck.x - paddle.x;
  const dy = puck.y - paddle.y;
  const dist = Math.hypot(dx, dy);
  const minD = HOCKEY.paddleR + HOCKEY.puckR;
  if (dist >= minD) return null;
  const nx = dist ? dx / dist : 0;
  const ny = dist ? dy / dist : -1;
  const pos = { x: paddle.x + nx * minD, y: paddle.y + ny * minD };
  // Velocity relative to the paddle, reflected along the normal
  const rvx = vel.x - paddleVel.x;
  const rvy = vel.y - paddleVel.y;
  const along = rvx * nx + rvy * ny;
  let vx = vel.x;
  let vy = vel.y;
  if (along < 0) {
    vx = vel.x - 2 * along * nx;
    vy = vel.y - 2 * along * ny;
  }
  vx += paddleVel.x * HOCKEY.carry * 0.5;
  vy += paddleVel.y * HOCKEY.carry * 0.5;
  // Always leave the paddle at a decent speed
  const out = vx * nx + vy * ny;
  if (out < HOCKEY.minHitSpeed) {
    vx += nx * (HOCKEY.minHitSpeed - out);
    vy += ny * (HOCKEY.minHitSpeed - out);
  }
  const sp = Math.hypot(vx, vy);
  if (sp > HOCKEY.puckMax) {
    vx = (vx / sp) * HOCKEY.puckMax;
    vy = (vy / sp) * HOCKEY.puckMax;
  }
  return { pos, vel: { x: vx, y: vy } };
}

export interface Rink {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Move the puck one step, bouncing off the walls. A puck crossing the top or
 * bottom line inside the goal mouth enters that goal (`goal` = whose goal it
 * was, so the other team scores).
 */
export function stepPuck(
  pos: Vec,
  vel: Vec,
  dt: number,
  rink: Rink,
): { pos: Vec; vel: Vec; goal: Team | null } {
  const r = HOCKEY.puckR;
  const k = Math.pow(HOCKEY.puckDrag, dt);
  let vx = vel.x * k;
  let vy = vel.y * k;
  let x = pos.x + vx * dt;
  let y = pos.y + vy * dt;
  const cx = (rink.left + rink.right) / 2;
  const inMouth = Math.abs(x - cx) < HOCKEY.goalW / 2 - r * 0.3;

  if (x - r < rink.left) {
    x = rink.left + r;
    vx = Math.abs(vx) * HOCKEY.wallBounce;
  } else if (x + r > rink.right) {
    x = rink.right - r;
    vx = -Math.abs(vx) * HOCKEY.wallBounce;
  }
  if (y - r < rink.top) {
    if (inMouth) {
      if (y < rink.top - r) return { pos: { x, y }, vel: { x: vx, y: vy }, goal: 'top' };
    } else {
      y = rink.top + r;
      vy = Math.abs(vy) * HOCKEY.wallBounce;
    }
  } else if (y + r > rink.bottom) {
    if (inMouth) {
      if (y > rink.bottom + r) return { pos: { x, y }, vel: { x: vx, y: vy }, goal: 'bottom' };
    } else {
      y = rink.bottom - r;
      vy = -Math.abs(vy) * HOCKEY.wallBounce;
    }
  }
  return { pos: { x, y }, vel: { x: vx, y: vy }, goal: null };
}
