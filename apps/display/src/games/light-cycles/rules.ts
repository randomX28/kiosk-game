import type { Corner } from '@kiosk/shared';

/** Tuning + pure grid logic for Light Cycles (no Phaser, unit-testable). */
export const CYCLES = {
  cell: 20,
  /** Ms per step at the start of a heat, and the fastest it gets */
  stepMs: 75,
  minStepMs: 50,
  /** The heat speeds up every this many steps */
  speedUpEvery: 120,
  /** Pause between heats */
  betweenMs: 1800,
  /** Solo play: one point per this many steps survived */
  soloStepsPerPoint: 30,
} as const;

export type Dir = 'up' | 'down' | 'left' | 'right';
export const DIRS: Record<Dir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export interface Rider {
  id: string;
  x: number;
  y: number;
  dir: Dir;
  /** Turns tapped but not used yet (max 2, so quick double taps work) */
  queue: Dir[];
  alive: boolean;
}

/**
 * Start cell + heading for each corner: top riders head down, bottom riders up.
 * The bottom pair starts further in, so nobody begins on a head-on course.
 */
export function startFor(
  corner: Corner,
  cols: number,
  rows: number,
): Pick<Rider, 'x' | 'y' | 'dir'> {
  const left = corner.endsWith('left');
  const top = corner.startsWith('top');
  const inset = top ? 0.22 : 0.36;
  return {
    x: left ? Math.floor(cols * inset) : Math.ceil(cols * (1 - inset)) - 1,
    y: top ? Math.floor(rows * 0.15) : Math.ceil(rows * 0.85) - 1,
    dir: top ? 'down' : 'up',
  };
}

/** Queue a turn. Reversing into your own trail and repeats are ignored. */
export function queueTurn(r: Rider, dir: Dir) {
  const last = r.queue[r.queue.length - 1] ?? r.dir;
  if (dir === last || dir === OPPOSITE[last] || r.queue.length >= 2) return;
  r.queue.push(dir);
}

/**
 * Advance every living rider one cell. `grid` holds 0 for empty or
 * (owner index + 1) for trail. Riders that hit a wall, a trail, or each other
 * head-on crash. Returns the ids that crashed this step.
 */
export function step(
  riders: Rider[],
  grid: Uint8Array,
  cols: number,
  rows: number,
  owner: (id: string) => number,
): string[] {
  const alive = riders.filter((r) => r.alive);
  const next = new Map<Rider, { x: number; y: number }>();
  for (const r of alive) {
    const turn = r.queue.shift();
    if (turn) r.dir = turn;
    const d = DIRS[r.dir];
    next.set(r, { x: r.x + d.dx, y: r.y + d.dy });
  }
  const crashed = new Set<Rider>();
  for (const [r, n] of next) {
    if (n.x < 0 || n.y < 0 || n.x >= cols || n.y >= rows || grid[n.y * cols + n.x]) crashed.add(r);
    for (const [o, m] of next) if (o !== r && m.x === n.x && m.y === n.y) crashed.add(r);
  }
  for (const [r, n] of next) {
    if (crashed.has(r)) {
      r.alive = false;
      continue;
    }
    r.x = n.x;
    r.y = n.y;
    grid[n.y * cols + n.x] = owner(r.id) + 1;
  }
  return [...crashed].map((r) => r.id);
}

export function stepMsAt(steps: number): number {
  return Math.max(CYCLES.minStepMs, CYCLES.stepMs - Math.floor(steps / CYCLES.speedUpEvery) * 5);
}
