/** Pure helpers shared by game modules (no Phaser, so rules files can use them in tests). */
/** Small seeded random generator (mulberry32), so every lane/round can share a sequence. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Scores keyed by player id from a map of per-player state. */
export function scoresOf<T>(m: Map<string, T>, pick: (v: T) => number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, v] of m) out[id] = pick(v);
  return out;
}
