import { rand, randInt, type Seeded } from "./rng.ts";

/**
 * SLICE: fruit is set in a round of jelly. Cut straight across; any side holding a single
 * kind of fruit comes free. The jelly then closes up and more fruit sets where the seeds showed.
 */
export interface Fruit { id: number; x: number; y: number; kind: number }
export interface SliceState extends Seeded { fruit: Fruit[]; next: Fruit[]; score: number; cuts: number; turns: number; best: number; nextId: number; over: boolean }
export interface Line { x: number; y: number; dx: number; dy: number }
export const RADIUS = 2.35, SPACE = .6;
export const cfg = {
  cap: 18,
  kinds: (t: number) => (t < 10 ? 3 : t < 35 ? 4 : 5),
  add: (t: number) => (t < 14 ? 2 : t < 45 ? 3 : 4),
};

function sprout(s: SliceState, n: number) {
  s.next = [];
  while (s.next.length < n) {
    let x = 0, y = 0, room = 0;
    // Take the roomiest of a few random spots, so fruit never overlaps for long.
    for (let i = 0; i < 24; i++) {
      const a = rand(s) * Math.PI * 2, r = Math.sqrt(rand(s)) * (RADIUS - .4), px = Math.cos(a) * r, py = Math.sin(a) * r;
      const d = Math.min(9, ...[...s.fruit, ...s.next].map(f => Math.hypot(f.x - px, f.y - py)));
      if (d > room) (room = d), (x = px), (y = py);
      if (d > SPACE && i > 2) break;
    }
    s.next.push({ id: s.nextId++, x, y, kind: randInt(s, cfg.kinds(s.turns)) });
  }
}
const ripen = (s: SliceState) => { s.fruit.push(...s.next); sprout(s, cfg.add(s.turns)); };

export function newSlice(seed: number): SliceState {
  const s: SliceState = { seed, fruit: [], next: [], score: 0, cuts: 0, turns: 0, best: 0, nextId: 1, over: false };
  sprout(s, 8); ripen(s);
  return s;
}
export const side = (l: Line, f: { x: number; y: number }) => (f.x - l.x) * l.dy - (f.y - l.y) * l.dx > 0;
/** The fruit on each side that a cut would free. */
export function frees(s: SliceState, l: Line): [Fruit[], Fruit[]] {
  const a = s.fruit.filter(f => side(l, f)), b = s.fruit.filter(f => !side(l, f)), one = (g: Fruit[]) => (g.length && g.every(f => f.kind === g[0].kind) ? g : []);
  return [one(a), one(b)];
}
/** True when the line really crosses the jelly. */
export const crosses = (l: Line) => Math.abs(l.x * l.dy - l.y * l.dx) / Math.hypot(l.dx, l.dy) < RADIUS * .97;

export function cut(s: SliceState, l: Line): { freed: [Fruit[], Fruit[]]; points: number; clean: boolean; grown: Fruit[] } | null {
  if (s.over || !crosses(l)) return null;
  const freed = frees(s, l), clean = !!freed[0].length && !!freed[1].length;
  const points = (freed[0].length ** 2 + freed[1].length ** 2) * 10 * (clean ? 2 : 1);
  const gone = new Set(freed.flat().map(f => f.id));
  s.fruit = s.fruit.filter(f => !gone.has(f.id));
  s.score += points; s.turns++; if (gone.size) s.cuts++; s.best = Math.max(s.best, freed[0].length, freed[1].length);
  const grown = s.next;
  ripen(s);
  s.over = s.fruit.length > cfg.cap;
  return { freed, points, clean, grown };
}
