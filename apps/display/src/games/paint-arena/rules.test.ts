import { describe, expect, it } from 'vitest';
import { cellsInCircle, makeGrid, paint, percent } from './rules';

describe('paint arena rules', () => {
  const g = makeGrid({ x: 0, y: 0, w: 300, h: 300 }, 30);

  it('builds a grid that fits the arena', () => {
    expect(g).toMatchObject({ cols: 10, rows: 10, x: 0, y: 0 });
  });

  it('finds cells under a brush and clips at the edges', () => {
    // 1 cell exactly
    expect(cellsInCircle(g, 15, 15, 5)).toEqual([0]);
    // Corner brush only covers on-grid cells
    const corner = cellsInCircle(g, 0, 0, 40);
    expect(corner.every((i) => i >= 0 && i < 100)).toBe(true);
    expect(corner).toContain(0);
  });

  it('steals cells from another player and keeps counts in step', () => {
    const owners = new Int8Array(100).fill(-1);
    const counts = [0, 0, 0, 0];
    expect(paint(owners, counts, [1, 2, 3], 0)).toEqual([1, 2, 3]);
    expect(paint(owners, counts, [2, 3, 4], 1)).toEqual([2, 3, 4]);
    expect(counts).toEqual([1, 3, 0, 0]);
    // Repainting your own cells changes nothing
    expect(paint(owners, counts, [2], 1)).toEqual([]);
    expect(percent(counts[1]!, 100)).toBe(3);
    // 2v2: a teammate's cells are left alone
    expect(paint(owners, counts, [1, 2, 9], 0, (prev) => prev === 1)).toEqual([9]);
  });
});
