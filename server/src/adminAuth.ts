import { createHash, timingSafeEqual } from 'node:crypto';

export type LoginResult =
  { ok: true } | { ok: false; reason: 'wrong' | 'locked'; retryInSecs?: number };

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Admin PIN check (plan M5). A short PIN is easy to guess, so each address
 * gets `maxFails` tries and is then locked out for `lockMs`.
 */
export class AdminGate {
  private readonly pin: Buffer;
  private fails = new Map<string, { count: number; lockedUntil: number }>();

  constructor(
    pin: string,
    private readonly maxFails = 5,
    private readonly lockMs = 60_000,
  ) {
    this.pin = digest(pin);
  }

  check(addr: string, pin: string, now = Date.now()): LoginResult {
    const f = this.fails.get(addr);
    if (f && f.lockedUntil > now)
      return { ok: false, reason: 'locked', retryInSecs: Math.ceil((f.lockedUntil - now) / 1000) };
    if (timingSafeEqual(digest(pin), this.pin)) {
      this.fails.delete(addr);
      return { ok: true };
    }
    const count = (f?.count ?? 0) + 1;
    if (count >= this.maxFails) {
      this.fails.set(addr, { count: 0, lockedUntil: now + this.lockMs });
      return { ok: false, reason: 'locked', retryInSecs: Math.ceil(this.lockMs / 1000) };
    }
    this.fails.set(addr, { count, lockedUntil: 0 });
    return { ok: false, reason: 'wrong' };
  }
}
