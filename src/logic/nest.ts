import { rand, randInt, weighted, type Seeded } from "./rng.ts";

/**
 * NEST: a bowl fits an empty spot or inside any larger bowl.
 * Three nested bowls of one glaze ring, and the ring clears the four spots beside them.
 */
export interface Bowl { size: 1 | 2 | 3; glaze: number }
export interface NestState extends Seeded {
  cells: Bowl[][]; hand: Bowl[]; score: number; sets: number; streak: number; turns: number; over: boolean;
}
export const N = 3;
export const cfg = { sizes: [30, 34, 36], fourthAt: 12, fifthAt: 40 };

export const glazes = (s: NestState) => (s.sets >= cfg.fifthAt ? 5 : s.sets >= cfg.fourthAt ? 4 : 3);
const deal = (s: NestState): Bowl => ({ size: (weighted(s, cfg.sizes) + 1) as 1 | 2 | 3, glaze: randInt(s, glazes(s)) });

export function newNest(seed: number): NestState {
  const s: NestState = { seed, cells: Array.from({ length: N * N }, () => []), hand: [], score: 0, sets: 0, streak: 0, turns: 0, over: false };
  // The first hand is always playable and always shows off all three sizes.
  s.hand = ([3, 2, 1] as const).map(size => ({ size, glaze: Math.floor(rand(s) * 3) }));
  return s;
}
export const beside = (i: number) => {
  const x = i % N, y = (i / N) | 0;
  return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < N && b < N).map(([a, b]) => b * N + a);
};
export const fits = (s: NestState, cell: number, b: Bowl) => {
  const pile = s.cells[cell];
  return pile.length === 0 || pile[pile.length - 1].size > b.size;
};
export interface NestResult { ring: { cell: number; cleared: number[]; points: number } | null; dealt: Bowl }

export function placeBowl(s: NestState, cell: number, h: number): NestResult | null {
  const b = s.hand[h];
  if (s.over || !b || !fits(s, cell, b)) return null;
  const pile = s.cells[cell];
  pile.push(b);
  s.turns++;
  let ring: NestResult["ring"] = null;
  if (pile.length === 3 && pile.every(p => p.glaze === b.glaze)) {
    s.sets++; s.streak++;
    const cleared = beside(cell).filter(c => s.cells[c].length);
    const bowls = 3 + cleared.reduce((n, c) => n + s.cells[c].length, 0);
    const points = bowls * 10 * s.streak;
    s.score += points;
    s.cells[cell] = [];
    cleared.forEach(c => (s.cells[c] = []));
    ring = { cell, cleared, points };
  } else if (pile.length === 3) s.streak = 0;
  const dealt = (s.hand[h] = deal(s));
  s.over = !s.hand.some(x => s.cells.some((_, c) => fits(s, c, x)));
  return { ring, dealt };
}
