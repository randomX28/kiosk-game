/** Tuning + pure helpers for Coin Rush (no Phaser, unit-testable). */
export const COINS = {
  accel: 1500,
  maxSpeed: 420,
  damping: 0.2,
  /** Coins kept on the floor at once, by player count */
  onFloor: { 1: 6, 2: 8, 3: 10, 4: 12 } as Record<number, number>,
  coinR: 22,
  pickupR: 75,
  /** Big coin worth 5, every so often */
  bigEvery: 12_000,
  bigValue: 5,
  /** Bombs: one appears every bombEvery ms; it explodes after fuseMs */
  bombEvery: 2600,
  fuseMs: 2200,
  blastR: 190,
  blastPush: 900,
  /** Coins knocked loose by a blast (at most) */
  dropMax: 3,
  stunMs: 700,
  /** Dropped coins can't be picked up again by the same player for a moment */
  dropLockMs: 900,
} as const;

export function coinsOnFloor(players: number): number {
  return COINS.onFloor[Math.min(4, Math.max(1, players))]!;
}

/** How many coins a blast knocks loose from a player holding `held`. */
export function coinsDropped(held: number): number {
  return Math.min(COINS.dropMax, Math.ceil(held / 3), held);
}

/** Push away from the blast centre; stronger closer in. Zero outside the radius. */
export function blastImpulse(dx: number, dy: number): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  if (d >= COINS.blastR) return { x: 0, y: 0 };
  const k = COINS.blastPush * (1 - (d / COINS.blastR) * 0.5);
  if (d < 1) return { x: 0, y: -k };
  return { x: (dx / d) * k, y: (dy / d) * k };
}
