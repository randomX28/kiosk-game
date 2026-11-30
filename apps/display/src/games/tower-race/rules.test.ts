import { describe, expect, it } from 'vitest';
import { canJump, gapCentre, gapWidth, walk, walkSpeed, TOWER } from './rules';

describe('tower race rules', () => {
  it('gives every lane the same tower for a seed', () => {
    expect(gapCentre(42, 7)).toBe(gapCentre(42, 7));
    expect(gapCentre(42, 7)).not.toBe(gapCentre(43, 7));
  });

  it('keeps gaps inside the lane', () => {
    for (let f = 0; f < 200; f++) {
      const c = gapCentre(1234, f);
      const w = gapWidth(f);
      expect(c - w / 2).toBeGreaterThanOrEqual(0);
      expect(c + w / 2).toBeLessThanOrEqual(1);
    }
  });

  it('gets harder going up', () => {
    expect(gapWidth(0)).toBe(TOWER.gapStart);
    expect(gapWidth(1000)).toBe(TOWER.gapMin);
    expect(walkSpeed(1000)).toBe(TOWER.speedMax);
    expect(walkSpeed(10)).toBeGreaterThan(walkSpeed(0));
  });

  it('only jumps through the gap', () => {
    const c = gapCentre(5, 3);
    expect(canJump(5, 3, c)).toBe(true);
    expect(canJump(5, 3, c + gapWidth(3))).toBe(false);
  });

  it('bounces off the walls', () => {
    const w = walk(0.9, 1, 0.2);
    expect(w.x).toBeCloseTo(0.9);
    expect(w.dir).toBe(-1);
    expect(walk(0.1, -1, 0.3).dir).toBe(1);
    expect(walk(0.5, 1, 0.1).x).toBeCloseTo(0.6);
  });
});
