import { rand, randInt, type Seeded } from "./rng.ts";

/**
 * TOPPLE: stand dominoes on the floor, then flick one. Each falls the way it points and
 * knocks the next. Flicks are scarce; a long enough run earns one back.
 */
export interface Domino { id: number; dir: number; fork: boolean }
export interface ToppleState extends Seeded {
  cells: (Domino | null)[]; next: Domino[]; score: number; flicks: number; longest: number; runs: number; turns: number; nextId: number; over: boolean;
}
export const S = 5;
/** 0 up, 1 right, 2 down, 3 left */
export const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const cfg = { flicks: 3, goal: (runs: number) => Math.min(12, 5 + Math.floor(runs / 2)), fork: 0.12 };
export const goal = (s: ToppleState) => cfg.goal(s.runs);
export const step = (c: number, d: number) => {
  const x = (c % S) + DIR[d][0], y = ((c / S) | 0) + DIR[d][1];
  return x < 0 || y < 0 || x >= S || y >= S ? -1 : y * S + x;
};
const draw = (s: ToppleState): Domino => ({ id: s.nextId++, dir: randInt(s, 4), fork: rand(s) < cfg.fork });

export function newTopple(seed: number): ToppleState {
  const s: ToppleState = { seed, cells: Array(S * S).fill(null), next: [], score: 0, flicks: cfg.flicks, longest: 0, runs: 0, turns: 0, nextId: 1, over: false };
  s.next = [draw(s), draw(s), draw(s)];
  return s;
}
/** A fork knocks both sides instead of straight ahead. */
export const hits = (d: Domino) => (d.fork ? [(d.dir + 1) % 4, (d.dir + 3) % 4] : [d.dir]);
export interface Fall { cell: number; id: number; at: number; dir: number }

/** The run that flicking `start` would set off, in order, with `at` counting beats. */
export function runFrom(cells: (Domino | null)[], start: number): Fall[] {
  const out: Fall[] = [], seen = new Set([start]), q: Fall[] = [];
  const first = cells[start];
  if (!first) return out;
  q.push({ cell: start, id: first.id, at: 0, dir: first.dir });
  while (q.length) {
    const f = q.shift()!;
    out.push(f);
    for (const d of hits(cells[f.cell]!)) {
      const c = step(f.cell, d);
      if (c < 0 || !cells[c] || seen.has(c)) continue;
      seen.add(c);
      q.push({ cell: c, id: cells[c]!.id, at: f.at + 1, dir: cells[c]!.dir });
    }
  }
  return out;
}
const settle = (s: ToppleState) => { s.over = s.flicks <= 0 && s.cells.every(Boolean); };

export function stand(s: ToppleState, cell: number): Domino | null {
  if (s.over || s.cells[cell]) return null;
  const d = s.next.shift()!;
  s.cells[cell] = d;
  s.next.push(draw(s));
  s.turns++;
  settle(s);
  return d;
}
export function flick(s: ToppleState, cell: number): { falls: Fall[]; points: number; earned: boolean } | null {
  if (s.over || s.flicks <= 0 || !s.cells[cell]) return null;
  const falls = runFrom(s.cells, cell), n = falls.length;
  const earned = n >= goal(s);
  s.flicks += earned ? 0 : -1;
  if (earned) s.runs++;
  falls.forEach(f => (s.cells[f.cell] = null));
  const points = n * n;
  s.score += points;
  s.longest = Math.max(s.longest, n);
  s.turns++;
  settle(s);
  return { falls, points, earned };
}
