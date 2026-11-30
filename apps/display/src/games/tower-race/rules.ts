/** Tuning + pure helpers for Tower Race (no Phaser, unit-testable). */
export const TOWER = {
  /** Vertical distance between floors, px */
  floorH: 210,
  /** Gap width as a fraction of the lane, at floor 0 and the narrowest it gets */
  gapStart: 0.34,
  gapMin: 0.2,
  /** Floors over which the gap narrows to the minimum */
  gapShrinkFloors: 40,
  /** Walking speed in lane-widths per second, at floor 0 and the fastest */
  speedStart: 0.42,
  speedMax: 0.95,
  speedPerFloor: 0.018,
  jumpMs: 280,
  /** Stunned after hitting your head on the ceiling */
  bonkMs: 650,
  /** Player sprite size as a fraction of the lane width (capped in px by the module) */
  spriteFrac: 0.3,
} as const;

/** Centre of the gap in floor `n`'s ceiling, 0–1 across the lane. Same for every lane. */
export function gapCentre(seed: number, floor: number): number {
  // Hash (seed, floor) → 0..1, deterministic so all lanes share one tower
  let h = (seed ^ Math.imul(floor + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  // Keep gaps away from the walls, where the sprite can't fully reach
  return 0.22 + (h / 4294967296) * 0.56;
}

export function gapWidth(floor: number): number {
  const t = Math.min(1, floor / TOWER.gapShrinkFloors);
  return TOWER.gapStart - (TOWER.gapStart - TOWER.gapMin) * t;
}

export function walkSpeed(floor: number): number {
  return Math.min(TOWER.speedMax, TOWER.speedStart + floor * TOWER.speedPerFloor);
}

/** Can a player at lane position `x` (0–1) on `floor` jump through the ceiling above? */
export function canJump(seed: number, floor: number, x: number): boolean {
  return Math.abs(x - gapCentre(seed, floor)) <= gapWidth(floor) / 2;
}

/** Walks back and forth between 0 and 1, bouncing off the walls. */
export function walk(x: number, dir: 1 | -1, dist: number): { x: number; dir: 1 | -1 } {
  let nx = x + dir * dist;
  let nd = dir;
  if (nx > 1) {
    nx = 2 - nx;
    nd = -1;
  } else if (nx < 0) {
    nx = -nx;
    nd = 1;
  }
  return { x: Math.min(1, Math.max(0, nx)), dir: nd };
}
