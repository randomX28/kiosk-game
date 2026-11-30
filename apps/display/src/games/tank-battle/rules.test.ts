import { describe, expect, it } from 'vitest';
import { TANKS, WALLS, aimAngle, canFire } from './rules';

describe('tank battle rules', () => {
  it('aims with the joystick outside the dead zone', () => {
    expect(aimAngle(0.1, 0.1)).toBeNull();
    expect(aimAngle(1, 0)).toBe(0);
    expect(aimAngle(0, 1)).toBeCloseTo(Math.PI / 2);
  });

  it('limits the rate of fire', () => {
    expect(canFire(1000, 1000 - TANKS.fireCooldownMs)).toBe(true);
    expect(canFire(1000, 900)).toBe(false);
  });

  it('keeps the walls inside the arena and away from the spawn corners', () => {
    for (const [x, y, w, h] of WALLS) {
      expect(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1).toBe(true);
      // Spawn points sit at roughly (0.18, 0.12) etc.; keep them clear
      for (const [sx, sy] of [
        [0.18, 0.12],
        [0.82, 0.12],
        [0.18, 0.88],
        [0.82, 0.88],
      ])
        expect(sx! > x && sx! < x + w && sy! > y && sy! < y + h).toBe(false);
    }
  });
});
