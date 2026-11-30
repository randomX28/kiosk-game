/** Tuning + pure helpers for Tank Battle (no Phaser, unit-testable). */
export const TANKS = {
  size: 96,
  speed: 330,
  bulletSpeed: 950,
  bulletLifeMs: 1400,
  /** Bullets bounce off walls this many times before vanishing */
  bulletBounces: 1,
  fireCooldownMs: 450,
  respawnMs: 1600,
  shieldMs: 1600,
  /** Joystick dead zone for turning the barrel */
  aimDeadZone: 0.25,
} as const;

/** Wall blocks as fractions of the arena (x, y, w, h), symmetric so no corner is favoured. */
export const WALLS: [number, number, number, number][] = [
  // Centre cross
  [0.42, 0.47, 0.16, 0.06],
  [0.47, 0.4, 0.06, 0.2],
  // Side cover
  [0.12, 0.3, 0.2, 0.04],
  [0.68, 0.3, 0.2, 0.04],
  [0.12, 0.66, 0.2, 0.04],
  [0.68, 0.66, 0.2, 0.04],
  // Bunkers near the top and bottom
  [0.44, 0.14, 0.12, 0.04],
  [0.44, 0.82, 0.12, 0.04],
];

/** Barrel angle (radians) for a joystick vector, or null inside the dead zone. */
export function aimAngle(x: number, y: number): number | null {
  if (Math.hypot(x, y) < TANKS.aimDeadZone) return null;
  return Math.atan2(y, x);
}

/** Can this tank fire now? */
export function canFire(now: number, lastShot: number): boolean {
  return now - lastShot >= TANKS.fireCooldownMs;
}
