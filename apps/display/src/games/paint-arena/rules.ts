/** Tuning + pure helpers for Paint Arena (no Phaser, unit-testable). */
export const PAINT = {
  cell: 30,
  /** Brush radius in px around the player's centre */
  brush: 56,
  accel: 1500,
  maxSpeed: 430,
  damping: 0.2,
  /** A paint bucket appears this often; grabbing it splashes a big circle */
  bucketEveryMs: 7000,
  bucketSplash: 170,
  bucketPickup: 85,
} as const;

export interface Grid {
  cols: number;
  rows: number;
  /** Top-left of the grid in screen px */
  x: number;
  y: number;
  cell: number;
}

export function makeGrid(
  arena: { x: number; y: number; w: number; h: number },
  cell: number,
): Grid {
  const cols = Math.floor(arena.w / cell);
  const rows = Math.floor(arena.h / cell);
  return {
    cols,
    rows,
    cell,
    x: arena.x + (arena.w - cols * cell) / 2,
    y: arena.y + (arena.h - rows * cell) / 2,
  };
}

/** Indexes of the cells whose centres are within `r` px of (px, py). */
export function cellsInCircle(g: Grid, px: number, py: number, r: number): number[] {
  const out: number[] = [];
  const c0 = Math.max(0, Math.floor((px - r - g.x) / g.cell));
  const c1 = Math.min(g.cols - 1, Math.floor((px + r - g.x) / g.cell));
  const r0 = Math.max(0, Math.floor((py - r - g.y) / g.cell));
  const r1 = Math.min(g.rows - 1, Math.floor((py + r - g.y) / g.cell));
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const cx = g.x + (col + 0.5) * g.cell;
      const cy = g.y + (row + 0.5) * g.cell;
      if ((cx - px) ** 2 + (cy - py) ** 2 <= r * r) out.push(row * g.cols + col);
    }
  }
  return out;
}

/**
 * Paints `cells` for `owner` (an index 0–3; -1 = unpainted).
 * Keeps `counts` in step and returns the cells that actually changed.
 */
export function paint(
  owners: Int8Array,
  counts: number[],
  cells: number[],
  owner: number,
  /** Owners whose cells can't be painted over (2v2 teammates) */
  keep: (prev: number) => boolean = () => false,
) {
  const changed: number[] = [];
  for (const i of cells) {
    const prev = owners[i]!;
    if (prev === owner || (prev >= 0 && keep(prev))) continue;
    if (prev >= 0) counts[prev]!--;
    owners[i] = owner;
    counts[owner]!++;
    changed.push(i);
  }
  return changed;
}

/** Share of the floor in percent (whole numbers for the HUD). */
export const percent = (count: number, total: number) =>
  total ? Math.round((count / total) * 100) : 0;
