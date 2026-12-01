import { describe, expect, it } from 'vitest';
import { AdminGate } from './adminAuth';

describe('AdminGate', () => {
  it('accepts the right PIN and rejects a wrong one', () => {
    const g = new AdminGate('4821');
    expect(g.check('a', '4821').ok).toBe(true);
    expect(g.check('a', '1234')).toEqual({ ok: false, reason: 'wrong' });
  });

  it('locks an address out after too many wrong tries, even with the right PIN', () => {
    const g = new AdminGate('4821', 3, 60_000);
    expect(g.check('a', 'x', 0).ok).toBe(false);
    expect(g.check('a', 'x', 0).ok).toBe(false);
    expect(g.check('a', 'x', 0)).toMatchObject({ reason: 'locked', retryInSecs: 60 });
    expect(g.check('a', '4821', 30_000)).toMatchObject({ reason: 'locked', retryInSecs: 30 });
    // Other addresses are unaffected
    expect(g.check('b', '4821', 30_000).ok).toBe(true);
    // After the lock-out it works again, with a fresh set of tries
    expect(g.check('a', 'x', 60_001)).toEqual({ ok: false, reason: 'wrong' });
    expect(g.check('a', '4821', 60_001).ok).toBe(true);
  });

  it('a right PIN resets the wrong-try count', () => {
    const g = new AdminGate('4821', 3);
    g.check('a', 'x');
    g.check('a', 'x');
    g.check('a', '4821');
    expect(g.check('a', 'x')).toEqual({ ok: false, reason: 'wrong' });
  });
});
