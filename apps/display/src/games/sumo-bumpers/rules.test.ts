import { describe, expect, it } from 'vitest';
import { SUMO, isOffPlatform, koCredit, radiusAt, spawnAngle, startRadius } from './rules';

describe('sumo rules', () => {
  it('starts smaller with fewer players', () => {
    expect(startRadius(2)).toBeLessThan(startRadius(4));
    expect(startRadius(0)).toBe(startRadius(1));
    expect(startRadius(9)).toBe(startRadius(4));
  });

  it('shrinks linearly to the minimum, then holds', () => {
    const r0 = 470;
    expect(radiusAt(r0, 0)).toBe(r0);
    const half = radiusAt(r0, (SUMO.shrinkSeconds * 1000) / 2);
    expect(half).toBeCloseTo((r0 + SUMO.minRadius) / 2);
    expect(radiusAt(r0, SUMO.shrinkSeconds * 1000)).toBe(SUMO.minRadius);
    expect(radiusAt(r0, 10 * 60_000)).toBe(SUMO.minRadius);
  });

  it('credits a KO only to a recent bumper, never to yourself', () => {
    const on = () => true;
    expect(koCredit('a', { by: 'b', at: 1000 }, 1000 + SUMO.koCreditMs, on)).toBe('b');
    expect(koCredit('a', { by: 'b', at: 1000 }, 1001 + SUMO.koCreditMs, on)).toBeNull();
    expect(koCredit('a', { by: 'a', at: 1000 }, 1000, on)).toBeNull();
    expect(koCredit('a', null, 1000, on)).toBeNull();
  });

  it('gives no KO to a bumper who is already off the platform (playtest bug)', () => {
    // I knock B off, then fall myself within 3 s: B must not get a KO for me
    const bIsOff = (id: string) => id !== 'b';
    expect(koCredit('me', { by: 'b', at: 1000 }, 2000, bIsOff)).toBeNull();
  });

  it('spawns each corner on its own side', () => {
    const tl = spawnAngle('top-left');
    expect(Math.cos(tl)).toBeLessThan(0);
    expect(Math.sin(tl)).toBeLessThan(0);
    const br = spawnAngle('bottom-right');
    expect(Math.cos(br)).toBeGreaterThan(0);
    expect(Math.sin(br)).toBeGreaterThan(0);
  });

  it('detects falling off the edge', () => {
    expect(isOffPlatform(100, 0, 0, 0, 100)).toBe(false);
    expect(isOffPlatform(101, 0, 0, 0, 100)).toBe(true);
  });
});
