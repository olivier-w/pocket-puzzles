/** Seeded random. The seed lives inside each game's state, so a saved game resumes identically. */
export interface Seeded { seed: number }

export function rand(s: Seeded): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (s: Seeded, n: number) => Math.floor(rand(s) * n);

/** Index picked in proportion to its weight. */
export function weighted(s: Seeded, w: number[]): number {
  let r = rand(s) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return i;
  return w.length - 1;
}
export const newSeed = () => (Math.random() * 2 ** 31) | 0;
