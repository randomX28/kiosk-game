/**
 * Clock sync (plan §5.2). Takes several ping samples and keeps the one with the
 * lowest round trip, which gives the most accurate offset.
 *
 * serverNow ≈ Date.now() + offset
 */
export async function measureClock(
  ping: () => Promise<number>,
  samples = 5,
): Promise<{ offset: number; rtt: number }> {
  let best = { offset: 0, rtt: Infinity };
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now();
    const serverTime = await ping();
    const t1 = Date.now();
    const rtt = t1 - t0;
    if (rtt < best.rtt) best = { offset: serverTime - (t0 + rtt / 2), rtt };
  }
  return best;
}
