import { describe, expect, it } from 'vitest';
import { HOCKEY, assignTeams, hitPuck, stepPuck } from './rules';

const rink = { left: 0, right: 1000, top: 0, bottom: 1400 };

describe('air hockey rules', () => {
  it('splits players into top and bottom teams', () => {
    expect(Object.fromEntries(assignTeams(['P1', 'P2', 'P3', 'P4']))).toEqual({
      P1: 'top',
      P2: 'top',
      P3: 'bottom',
      P4: 'bottom',
    });
    // Only the two top slots joined: alternate so it's 1 v 1
    expect(Object.fromEntries(assignTeams(['P2', 'P1']))).toEqual({ P1: 'top', P2: 'bottom' });
    expect(Object.fromEntries(assignTeams(['P1', 'P3']))).toEqual({ P1: 'top', P3: 'bottom' });
    // Three players: 2 v 1 is fine
    expect([...assignTeams(['P1', 'P2', 'P4']).values()].sort()).toEqual(['bottom', 'top', 'top']);
  });

  it('bounces the puck off a still paddle', () => {
    const r = hitPuck({ x: 0, y: -90 }, { x: 0, y: 500 }, { x: 0, y: 0 }, { x: 0, y: 0 });
    expect(r).not.toBeNull();
    expect(r!.vel.y).toBeLessThan(0); // now moving up, away from the paddle
    expect(r!.pos.y).toBeCloseTo(-(HOCKEY.paddleR + HOCKEY.puckR));
  });

  it('a moving paddle hits the puck harder, up to the speed cap', () => {
    const still = hitPuck({ x: 0, y: -90 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 })!;
    const swing = hitPuck({ x: 0, y: -90 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: -900 })!;
    expect(Math.abs(swing.vel.y)).toBeGreaterThan(Math.abs(still.vel.y));
    const huge = hitPuck({ x: 0, y: -90 }, { x: 0, y: 3000 }, { x: 0, y: 0 }, { x: 0, y: -3000 })!;
    expect(Math.hypot(huge.vel.x, huge.vel.y)).toBeLessThanOrEqual(HOCKEY.puckMax + 1e-6);
  });

  it('ignores a paddle that is not touching', () => {
    expect(hitPuck({ x: 0, y: -300 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBeNull();
  });

  it('bounces off side walls and scores in the goal mouth only', () => {
    const side = stepPuck({ x: 20, y: 700 }, { x: -500, y: 0 }, 0.016, rink);
    expect(side.vel.x).toBeGreaterThan(0);
    // Off-centre at the top wall: bounce
    const wall = stepPuck({ x: 100, y: 40 }, { x: 0, y: -800 }, 0.016, rink);
    expect(wall.goal).toBeNull();
    expect(wall.vel.y).toBeGreaterThan(0);
    // Centre, already past the line: goal in the top goal
    let s = { pos: { x: 500, y: 30 }, vel: { x: 0, y: -900 }, goal: null as string | null };
    for (let i = 0; i < 20 && !s.goal; i++) s = stepPuck(s.pos, s.vel, 0.016, rink);
    expect(s.goal).toBe('top');
  });
});
