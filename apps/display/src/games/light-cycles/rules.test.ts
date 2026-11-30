import { describe, expect, it } from 'vitest';
import { queueTurn, startFor, step, stepMsAt, CYCLES, type Rider } from './rules';

const rider = (id: string, x: number, y: number, dir: Rider['dir']): Rider => ({
  id,
  x,
  y,
  dir,
  queue: [],
  alive: true,
});

describe('light cycles rules', () => {
  it('starts riders in their corners, heading inwards', () => {
    expect(startFor('top-left', 50, 70)).toEqual({ x: 11, y: 10, dir: 'down' });
    expect(startFor('bottom-right', 50, 70)).toMatchObject({ dir: 'up' });
    // No rider starts in the same column as the one coming the other way
    const cols = new Set(
      (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map(
        (c) => startFor(c, 50, 70).x,
      ),
    );
    expect(cols.size).toBe(4);
  });

  it('ignores U-turns and limits queued turns', () => {
    const r = rider('a', 5, 5, 'up');
    queueTurn(r, 'down');
    expect(r.queue).toEqual([]);
    queueTurn(r, 'left');
    queueTurn(r, 'up');
    queueTurn(r, 'right');
    expect(r.queue).toEqual(['left', 'up']);
  });

  it('moves, leaves a trail and crashes into walls and trails', () => {
    const grid = new Uint8Array(10 * 10);
    const a = rider('a', 0, 5, 'left');
    const b = rider('b', 5, 5, 'right');
    grid[5 * 10 + 6] = 3; // someone's trail right in front of b
    expect(step([a, b], grid, 10, 10, () => 0).sort()).toEqual(['a', 'b']);
    const c = rider('c', 2, 2, 'down');
    step([c], grid, 10, 10, () => 1);
    expect(c).toMatchObject({ x: 2, y: 3, alive: true });
    expect(grid[3 * 10 + 2]).toBe(2);
  });

  it('head-on into the same cell crashes both', () => {
    const grid = new Uint8Array(100);
    const a = rider('a', 3, 5, 'right');
    const b = rider('b', 5, 5, 'left');
    expect(step([a, b], grid, 10, 10, () => 0).sort()).toEqual(['a', 'b']);
  });

  it('speeds up over a heat', () => {
    expect(stepMsAt(0)).toBe(CYCLES.stepMs);
    expect(stepMsAt(100000)).toBe(CYCLES.minStepMs);
  });
});
