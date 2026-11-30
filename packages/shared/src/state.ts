export const ROUND_STATES = ['LOBBY', 'COUNTDOWN', 'PLAYING', 'PAUSED', 'RESULTS'] as const;
export type RoundState = (typeof ROUND_STATES)[number];

/** Allowed transitions of the round state machine (plan §5.1). */
export const ROUND_TRANSITIONS: Record<RoundState, readonly RoundState[]> = {
  LOBBY: ['COUNTDOWN'],
  // COUNTDOWN → LOBBY if players drop below the minimum during the 3-2-1
  COUNTDOWN: ['PLAYING', 'LOBBY'],
  PLAYING: ['PAUSED', 'RESULTS'],
  PAUSED: ['PLAYING', 'RESULTS'],
  RESULTS: ['LOBBY'],
};

export function canTransition(from: RoundState, to: RoundState): boolean {
  return ROUND_TRANSITIONS[from].includes(to);
}
