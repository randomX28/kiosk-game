import { describe, expect, it } from 'vitest';
import { teamOf, teamTotals, teamsPlayable } from './teams';

describe('teams', () => {
  it('puts the top corners against the bottom corners', () => {
    expect(['P1', 'P2', 'P3', 'P4'].map((s) => teamOf(s as 'P1'))).toEqual(['A', 'A', 'B', 'B']);
  });

  it('needs both sides filled and a pair on one of them', () => {
    expect(teamsPlayable(['P1', 'P2', 'P3', 'P4'])).toBe(true);
    expect(teamsPlayable(['P1', 'P2', 'P3'])).toBe(true);
    expect(teamsPlayable(['P1', 'P3'])).toBe(false); // just 1 v 1
    expect(teamsPlayable(['P1', 'P2'])).toBe(false); // one side empty
  });

  it('adds up team scores', () => {
    expect(
      teamTotals([
        { slot: 'P1', score: 3 },
        { slot: 'P2', score: 4 },
        { slot: 'P4', score: 5 },
      ]),
    ).toEqual({ A: 7, B: 5 });
  });
});
