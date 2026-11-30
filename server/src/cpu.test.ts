import { describe, expect, it } from 'vitest';
import { CpuDriver } from './cpu';

describe('CpuDriver', () => {
  it('steers with the joystick in joystick games', () => {
    const d = new CpuDriver(() => 0.5);
    const out = d.tick(0, 'sumo-bumpers', ['c1']);
    expect(out[0]).toMatchObject({ playerId: 'c1', input: { type: 'axis' } });
    expect(out.some((o) => o.input.type === 'btn')).toBe(false);
  });

  it('presses the right buttons for each layout, not too often', () => {
    const presses = (game: string) => {
      const d = new CpuDriver(() => 0.5);
      const ids = new Set<string>();
      let n = 0;
      for (let t = 0; t < 10_000; t += 40)
        for (const o of d.tick(t, game, ['c1']))
          if (o.input.type === 'btn' && o.input.down) {
            ids.add(o.input.id);
            n++;
          }
      return { ids: [...ids], n };
    };
    expect(presses('tower-race').ids).toEqual(['a']);
    expect(presses('tank-battle').ids).toEqual(['fire']);
    const quiz = presses('quiz-battle');
    expect(quiz.n).toBeGreaterThan(0);
    expect(quiz.n).toBeLessThan(6); // one answer every few seconds
  });

  it('forgets CPUs that left', () => {
    const d = new CpuDriver();
    d.tick(0, 'sumo-bumpers', ['c1', 'c2']);
    expect(d.tick(40, 'sumo-bumpers', ['c2']).every((o) => o.playerId === 'c2')).toBe(true);
  });
});
