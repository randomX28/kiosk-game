import type { Corner } from '@kiosk/shared';

/** Tuning knobs for Sumo Bumpers. Pure data + functions, no Phaser, so it's unit-testable. */
export const SUMO = {
  /** Platform radius at the start of a round, by player count (smaller with 2, plan §7) */
  startRadius: { 1: 360, 2: 380, 3: 430, 4: 470 } as Record<number, number>,
  minRadius: 230,
  /** Seconds of play to shrink from the start radius to the minimum */
  shrinkSeconds: 50,
  /** Joystick acceleration, px/s² */
  accel: 1300,
  /** Top speed, px/s (was 620 in the first playtest: too fast) */
  maxSpeed: 400,
  /** Fraction of velocity kept per second with no input (Arcade damping) */
  damping: 0.25,
  /** A fall counts as a KO for whoever bumped you within this window */
  koCreditMs: 3000,
  fallMs: 600,
  respawnMs: 1500,
  /** Can't be bumped right after respawning */
  shieldMs: 1500,
  /** Spawn distance from the centre, as a fraction of the current radius */
  spawnFrac: 0.6,
} as const;

export function startRadius(players: number): number {
  return SUMO.startRadius[Math.min(4, Math.max(1, players))]!;
}

/** Platform radius after `playMs` of (unpaused) play. Shrinks linearly, then holds. */
export function radiusAt(r0: number, playMs: number): number {
  const t = Math.min(1, Math.max(0, playMs / (SUMO.shrinkSeconds * 1000)));
  return Math.max(SUMO.minRadius, r0 - (r0 - SUMO.minRadius) * t);
}

export interface LastHit {
  by: string;
  at: number;
}

/**
 * Who gets the KO when `victim` falls at `now`? Null for a solo fall.
 * The bumper must still be on the platform: if they already fell (or left),
 * nobody gets the KO.
 */
export function koCredit(
  victim: string,
  lastHit: LastHit | null,
  now: number,
  isOnPlatform: (id: string) => boolean,
): string | null {
  if (!lastHit || lastHit.by === victim) return null;
  if (now - lastHit.at > SUMO.koCreditMs) return null;
  return isOnPlatform(lastHit.by) ? lastHit.by : null;
}

/** Spawn direction (radians, screen coords) so each player starts on their own corner's side. */
export function spawnAngle(corner: Corner): number {
  const deg = { 'top-left': 225, 'top-right': 315, 'bottom-left': 135, 'bottom-right': 45 }[corner];
  return (deg * Math.PI) / 180;
}

export function isOffPlatform(
  x: number,
  y: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  return Math.hypot(x - cx, y - cy) > radius;
}
