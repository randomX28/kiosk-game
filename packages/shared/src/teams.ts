import type { SlotId } from './colours';

/**
 * 2v2 team mode (plan §5, admin setting): the top corners (P1 red, P2 blue)
 * play the bottom corners (P3 yellow, P4 green).
 */
export type TeamId = 'A' | 'B';

export const teamOf = (slot: SlotId): TeamId => (slot === 'P1' || slot === 'P2' ? 'A' : 'B');

/** Team play only makes sense with players on both sides and two on at least one. */
export function teamsPlayable(slots: readonly SlotId[]): boolean {
  const a = slots.filter((s) => teamOf(s) === 'A').length;
  const b = slots.length - a;
  return a > 0 && b > 0 && Math.max(a, b) >= 2;
}

/** Sum of the scores per team. */
export function teamTotals(
  entries: readonly { slot: SlotId; score: number }[],
): Record<TeamId, number> {
  const t: Record<TeamId, number> = { A: 0, B: 0 };
  for (const e of entries) t[teamOf(e.slot)] += e.score;
  return t;
}
