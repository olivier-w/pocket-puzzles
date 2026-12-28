import { rand, randInt, type Seeded } from "./rng.ts";

/**
 * SLICE: swipe a straight line through fruit of one kind. Only what the blade passes through
 * matters, and it stops safely at the first different fruit. Then more fruit ripens.
 */
export interface Fruit { id: number; x: number; y: number; kind: number }
export interface SliceState extends Seeded { fruit: Fruit[]; next: Fruit[]; score: number; turns: number; best: number; nextId: number; over: boolean }
/** From where the finger went down to where it is now. */
export interface Swipe { x: number; y: number; tx: number; ty: number }
export const WIDE = 2.2, DEEP = 2.75;
export const cfg = {
  cap: 16,
  /** A match counts if the blade so much as brushes it; a different fruit only stops a blade that really goes in. */
  touch: .46, block: .27, space: .98,
  kinds: (t: number) => (t < 8 ? 3 : t < 30 ? 4 : 5),
  add: (t: number) => (t < 12 ? 2 : t < 40 ? 2 + t % 2 : 3),
};

function sprout(s: SliceState, n: number) {
  s.next = [];
  while (s.next.length < n) {
    let x = 0, y = 0, room = -1;
    // Take the first roomy spot, or the roomiest of those tried, so fruit stays easy to tell apart.
    for (let i = 0; i < 40 && room < cfg.space; i++) {
      const px = (rand(s) * 2 - 1) * WIDE, py = (rand(s) * 2 - 1) * DEEP;
      const d = Math.min(9, ...[...s.fruit, ...s.next].map(f => Math.hypot(f.x - px, f.y - py)));
      if (d > room) (room = d), (x = px), (y = py);
    }
    s.next.push({ id: s.nextId++, x, y, kind: randInt(s, cfg.kinds(s.turns)) });
  }
}
const ripen = (s: SliceState) => { s.fruit.push(...s.next); sprout(s, cfg.add(s.turns)); };

export function newSlice(seed: number): SliceState {
  const s: SliceState = { seed, fruit: [], next: [], score: 0, turns: 0, best: 0, nextId: 1, over: false };
  sprout(s, 9); ripen(s);
  return s;
}
/** What a swipe would slice, in order, and the fruit that stops it, if any. */
export function trace(s: SliceState, w: Swipe): { hits: Fruit[]; stop: Fruit | null; reach: number } {
  const dx = w.tx - w.x, dy = w.ty - w.y, long = Math.hypot(dx, dy) || 1e-6;
  const near = s.fruit.map(f => {
    const t = Math.min(long, Math.max(0, ((f.x - w.x) * dx + (f.y - w.y) * dy) / long));
    return { f, t, d: Math.hypot(f.x - w.x - dx / long * t, f.y - w.y - dy / long * t) };
  }).filter(n => n.d < cfg.touch).sort((a, b) => a.t - b.t || a.d - b.d);
  // The first fruit the blade really enters decides the kind, so brushing past another is harmless.
  const kind = (near.find(n => n.d < cfg.block) ?? near[0])?.f.kind;
  const stop = near.find(n => n.f.kind !== kind && n.d < cfg.block) ?? null;
  return { hits: near.filter(n => n.f.kind === kind && (!stop || n.t < stop.t)).map(n => n.f), stop: stop?.f ?? null, reach: stop ? Math.max(0, stop.t - .3) : long };
}
export const worth = (n: number) => n * n * 10;

export function cut(s: SliceState, w: Swipe): { hits: Fruit[]; points: number; grown: Fruit[] } | null {
  if (s.over) return null;
  const { hits } = trace(s, w); if (!hits.length) return null;
  const points = worth(hits.length), gone = new Set(hits.map(f => f.id)), grown = s.next;
  s.fruit = s.fruit.filter(f => !gone.has(f.id));
  s.score += points; s.turns++; s.best = Math.max(s.best, hits.length);
  ripen(s);
  s.over = s.fruit.length > cfg.cap;
  return { hits, points, grown };
}
