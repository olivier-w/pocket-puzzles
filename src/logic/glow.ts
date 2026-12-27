import { rand, randInt, type Seeded } from "./rng.ts";

/**
 * GLOW: pull an orb back and let it fly. Orbs that share no colour melt together;
 * red, green and blue in one orb make white light, which bursts and shoves its neighbours.
 * Colours are bits: 1 red, 2 green, 4 blue.
 */
export interface Orb { id: number; x: number; y: number; vx: number; vy: number; mask: number }
export interface GlowState extends Seeded { orbs: Orb[]; next: { x: number; y: number; mask: number }[]; score: number; turns: number; whites: number; chain: number; nextId: number; over: boolean }
export type GlowEvent = { type: "melt"; orb: Orb; gone: Orb } | { type: "white"; orb: Orb; points: number; chain: number } | { type: "knock"; orb: Orb; speed: number } | { type: "wall"; orb: Orb; speed: number };
export const DISH = 2.5, OR = .34, STEP = 1 / 120;
export const cfg = {
  cap: 12, power: 9, drag: 1.5, burst: 4.2, reach: 1.7,
  add: (t: number) => (t < 8 ? 1 : t < 22 ? 1 + (t % 2) : t < 45 ? 2 : t < 65 ? 2 + (t % 2) : 3 + Math.floor((t - 65) / 30)),
};
const bits = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);

function announce(s: GlowState, n: number) {
  s.next = [];
  while (s.next.length < n) {
    let x = 0, y = 0, room = -1;
    for (let i = 0; i < 20; i++) {
      const a = rand(s) * Math.PI * 2, r = Math.sqrt(rand(s)) * (DISH - OR - .1), px = Math.cos(a) * r, py = Math.sin(a) * r;
      const d = Math.min(9, ...[...s.orbs, ...s.next].map(o => Math.hypot(o.x - px, o.y - py)));
      if (d > room) (room = d), (x = px), (y = py);
      if (d > OR * 2.6 && i > 1) break;
    }
    // Lean towards whichever colour the dish is short of, so it never runs dry of one.
    const have = [1, 2, 4].map(b => s.orbs.filter(o => o.mask & b).length + s.next.filter(o => o.mask & b).length), low = Math.min(...have);
    const mask = rand(s) < .45 ? [1, 2, 4][have.indexOf(low)] : [1, 2, 4][randInt(s, 3)];
    s.next.push({ x, y, mask });
  }
}
const arrive = (s: GlowState) => { for (const n of s.next) s.orbs.push({ id: s.nextId++, ...n, vx: 0, vy: 0 }); };

export function newGlow(seed: number): GlowState {
  const s: GlowState = { seed, orbs: [], next: [], score: 0, turns: 0, whites: 0, chain: 0, nextId: 1, over: false };
  announce(s, 6); arrive(s); announce(s, 1);
  return s;
}
/** Sends an orb off. dx, dy is the pull, already limited to a length of 1. */
export function fling(s: GlowState, id: number, dx: number, dy: number) {
  const o = s.orbs.find(q => q.id === id);
  if (s.over || !o || !still(s)) return false;
  o.vx = dx * cfg.power; o.vy = dy * cfg.power; s.chain = 0; s.turns++;
  return true;
}
export const still = (s: GlowState) => s.orbs.every(o => !o.vx && !o.vy);

/** One fixed step of the dish. Call until `still`, then `settle`. */
export function tick(s: GlowState): GlowEvent[] {
  const ev: GlowEvent[] = [], keep = Math.exp(-cfg.drag * STEP), gone = new Set<number>();
  for (const o of s.orbs) {
    if (!o.vx && !o.vy) continue;
    o.x += o.vx * STEP; o.y += o.vy * STEP; o.vx *= keep; o.vy *= keep;
    if (Math.hypot(o.vx, o.vy) < .16) o.vx = o.vy = 0;
    const d = Math.hypot(o.x, o.y), far = DISH - OR;
    if (d > far) {
      const nx = o.x / d, ny = o.y / d, v = o.vx * nx + o.vy * ny;
      o.x = nx * far; o.y = ny * far;
      if (v > 0) { o.vx -= 1.8 * v * nx; o.vy -= 1.8 * v * ny; if (v > .5) ev.push({ type: "wall", orb: o, speed: v }); }
    }
  }
  for (let i = 0; i < s.orbs.length; i++) for (let j = i + 1; j < s.orbs.length; j++) {
    const a = s.orbs[i], b = s.orbs[j]; if (gone.has(a.id) || gone.has(b.id)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .001;
    if (d >= OR * 2) continue;
    if (!a.vx && !a.vy && !b.vx && !b.vy) { // two resting orbs that arrived overlapping: ease apart
      const p = (OR * 2 - d) / 2 + .001; a.x -= dx / d * p; a.y -= dy / d * p; b.x += dx / d * p; b.y += dy / d * p; continue;
    }
    if (!(a.mask & b.mask)) {
      gone.add(b.id); ev.push({ type: "melt", orb: a, gone: b });
      a.x = (a.x + b.x) / 2; a.y = (a.y + b.y) / 2; a.vx = (a.vx + b.vx) * .6; a.vy = (a.vy + b.vy) * .6; a.mask |= b.mask;
      if (a.mask === 7) {
        gone.add(a.id); s.chain++; s.whites++; const points = 50 * s.chain ** 2; s.score += points;
        ev.push({ type: "white", orb: a, points, chain: s.chain });
        for (const o of s.orbs) if (!gone.has(o.id)) { const ox = o.x - a.x, oy = o.y - a.y, r = Math.hypot(ox, oy) || .001; if (r < cfg.reach) { const f = cfg.burst * (1 - r / cfg.reach * .6) / r; o.vx += ox * f; o.vy += oy * f; } }
      } else s.score += 5 * bits(a.mask);
      continue;
    }
    const nx = dx / d, ny = dy / d, p = (OR * 2 - d) / 2; a.x -= nx * p; a.y -= ny * p; b.x += nx * p; b.y += ny * p;
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (v > 0) { const k = v * .96; a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny; if (v > .4) ev.push({ type: "knock", orb: a, speed: v }); }
  }
  if (gone.size) s.orbs = s.orbs.filter(o => !gone.has(o.id));
  return ev;
}
/** After everything stops: the announced orbs light up and the next ones are announced. */
export function settle(s: GlowState) {
  arrive(s);
  s.over = s.orbs.length > cfg.cap;
  announce(s, cfg.add(s.turns));
}
export function resolve(s: GlowState) { for (let i = 0; i < 2400 && !still(s); i++) tick(s); s.orbs.forEach(o => (o.vx = o.vy = 0)); settle(s); }
