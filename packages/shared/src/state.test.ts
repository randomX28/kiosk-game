import { describe, expect, it } from 'vitest';
import { ROUND_STATES, ROUND_TRANSITIONS, canTransition } from './state';

describe('round state machine', () => {
  it('follows the main loop LOBBY → COUNTDOWN → PLAYING → RESULTS → LOBBY', () => {
    expect(canTransition('LOBBY', 'COUNTDOWN')).toBe(true);
    expect(canTransition('COUNTDOWN', 'PLAYING')).toBe(true);
    expect(canTransition('PLAYING', 'RESULTS')).toBe(true);
    expect(canTransition('RESULTS', 'LOBBY')).toBe(true);
  });

  it('allows pause/resume and ending while paused', () => {
    expect(canTransition('PLAYING', 'PAUSED')).toBe(true);
    expect(canTransition('PAUSED', 'PLAYING')).toBe(true);
    expect(canTransition('PAUSED', 'RESULTS')).toBe(true);
  });

  it('rejects skipping states', () => {
    expect(canTransition('LOBBY', 'PLAYING')).toBe(false);
    expect(canTransition('RESULTS', 'PLAYING')).toBe(false);
    expect(canTransition('LOBBY', 'PAUSED')).toBe(false);
  });

  it('every target is a known state', () => {
    for (const s of ROUND_STATES) {
      for (const t of ROUND_TRANSITIONS[s]) expect(ROUND_STATES).toContain(t);
    }
  });
});
