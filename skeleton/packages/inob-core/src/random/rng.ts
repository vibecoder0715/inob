// mulberry32: tiny, fast, deterministic 32-bit PRNG. Core never uses Math.random.
export interface Rng { next(): number; }

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/** Pick an index in [0,len), avoiding `prev` when len >= 2 (Requirement 9.7). */
export function pickIndex(rng: Rng, len: number, prev: number): number {
  if (len <= 1) return 0;
  if (prev < 0 || prev >= len) return Math.floor(rng.next() * len);
  const r = Math.floor(rng.next() * (len - 1));
  return r >= prev ? r + 1 : r; // maps [0,len-1) onto [0,len)\{prev}
}
