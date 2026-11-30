import { describe, expect, it } from 'vitest';
import { COINS, blastImpulse, coinsDropped, coinsOnFloor } from './rules';

describe('coin rush rules', () => {
  it('puts more coins down for more players', () => {
    expect(coinsOnFloor(1)).toBeLessThan(coinsOnFloor(4));
    expect(coinsOnFloor(9)).toBe(coinsOnFloor(4));
  });

  it('knocks a few coins loose, never more than you hold', () => {
    expect(coinsDropped(0)).toBe(0);
    expect(coinsDropped(1)).toBe(1);
    expect(coinsDropped(5)).toBe(2);
    expect(coinsDropped(40)).toBe(COINS.dropMax);
  });

  it('pushes players away from the blast, harder up close', () => {
    expect(blastImpulse(COINS.blastR + 1, 0)).toEqual({ x: 0, y: 0 });
    const near = blastImpulse(20, 0);
    const far = blastImpulse(150, 0);
    expect(near.x).toBeGreaterThan(far.x);
    expect(far.x).toBeGreaterThan(0);
    expect(blastImpulse(0, 0).y).toBeLessThan(0);
  });
});
