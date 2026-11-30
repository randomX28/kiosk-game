import { describe, expect, it, vi } from 'vitest';
import { measureClock } from './clock';

describe('measureClock', () => {
  it('estimates the server offset from the fastest sample', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const delays = [40, 10, 30];
    let i = 0;
    const ping = async () => {
      const d = delays[i++ % delays.length]!;
      vi.advanceTimersByTime(d / 2);
      const server = Date.now() + 5000; // server is 5 s ahead
      vi.advanceTimersByTime(d / 2);
      return server;
    };
    const { offset, rtt } = await measureClock(ping, 3);
    expect(rtt).toBe(10);
    expect(offset).toBe(5000);
    vi.useRealTimers();
  });
});
