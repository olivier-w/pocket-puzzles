import { weighted, type Seeded } from "./rng.ts";

/**
 * DRIFT: set a pad on open water and its ripple sends every neighbour drifting away.
 * A pad that drifts into its twin merges and blooms, and each bloom sends out a ripple of its own.
 */
export interface Pad { id: number; tier: number }
export interface DriftState extends Seeded {
  cells: (Pad | null)[]; next: number[]; score: number; top: number; turns: number; nextId: number; over: boolean;
}
export const R = 2;
export const hexes: { q: number; r: number }[] = [];
for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) if (Math.abs(q + r) <= R) hexes.push({ q, r });
const index = new Map(hexes.map((h, i) => [`${h.q},${h.r}`, i]));
export const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/** STEP[cell][dir] is the next cell that way, or -1 at the bank. */
export const STEP = hexes.map(h => DIRS.map(([q, r]) => index.get(`${h.q + q},${h.r + r}`) ?? -1));
export const cfg = {
  glide: true, pin: true,
  /** Starts with two kinds of pad and adds another every 22 turns, so the pond always wins in the end. */
  spawn: (turns: number): number[] => Array(Math.min(7, 2 + Math.floor(turns / 22))).fill(1),
};
export const MAX = 9;
export const value = (t: number) => 2 ** t;

const draw = (s: DriftState) => 1 + weighted(s, cfg.spawn(s.turns));

export function newDrift(seed: number): DriftState {
  const s: DriftState = { seed, cells: hexes.map(() => null), next: [], score: 0, top: 1, turns: 0, nextId: 1, over: false };
  s.next = [1, 1, draw(s)];
  // Open mid-scene: a few pads already on the water.
  for (const i of [5, 13, 11]) s.cells[i] = { id: s.nextId++, tier: 1 };
  return s;
}
export interface Move { id: number; from: number; to: number; mergeInto?: number; bump?: boolean }
export interface Wave { centre: number; moves: Move[]; blooms: { cell: number; id: number; tier: number; points: number }[] }

/** Pushes the neighbours of `centre`. Changes `cells`. */
function ripple(cells: (Pad | null)[], centre: number, chain: number): Wave {
  const w: Wave = { centre, moves: [], blooms: [] };
  let pinned = false;
  for (let d = 0; d < 6; d++) {
    const a = STEP[centre][d];
    const pad = a >= 0 ? cells[a] : null;
    if (!pad) continue;
    // Glide over open water until the bank or another pad.
    let rest = a, b = STEP[a][d];
    while (b >= 0 && !cells[b] && (cfg.glide || rest === a)) { rest = b; b = STEP[b][d]; }
    const hit = b >= 0 && (cfg.glide || rest === a) ? cells[b] : null;
    if (hit && hit.tier === pad.tier && pad.tier < MAX) {
      cells[a] = null;
      hit.tier++;
      w.moves.push({ id: pad.id, from: a, to: b, mergeInto: hit.id });
      w.blooms.push({ cell: b, id: hit.id, tier: hit.tier, points: value(hit.tier) * chain });
    } else if (rest !== a) {
      cells[rest] = pad; cells[a] = null;
      w.moves.push({ id: pad.id, from: a, to: rest });
    } else {
      // Pinned against something: if it matches the pad doing the pushing, the two press together.
      const c = cells[centre]!;
      if (cfg.pin && c.tier === pad.tier && !pinned && pad.tier < MAX) {
        cells[a] = null; pinned = true;
        w.moves.push({ id: pad.id, from: a, to: centre, mergeInto: c.id });
      } else w.moves.push({ id: pad.id, from: a, to: a, bump: true });
    }
  }
  if (pinned) {
    const c = cells[centre]!;
    c.tier++;
    w.blooms.push({ cell: centre, id: c.id, tier: c.tier, points: value(c.tier) * chain });
  }
  return w;
}
export function dropPad(s: DriftState, cell: number): { id: number; tier: number; waves: Wave[] } | null {
  if (s.over || s.cells[cell]) return null;
  const pad = { id: s.nextId++, tier: s.next.shift()! };
  s.cells[cell] = pad;
  const waves: Wave[] = [];
  const queue = [cell];
  while (queue.length) {
    const w = ripple(s.cells, queue.shift()!, waves.length + 1);
    waves.push(w);
    for (const b of w.blooms) { s.score += b.points; s.top = Math.max(s.top, b.tier); queue.push(b.cell); }
  }
  s.turns++;
  s.next.push(draw(s));
  s.over = s.cells.every(Boolean);
  return { id: pad.id, tier: pad.tier, waves };
}
/** What the first ripple would do, for the press-and-hold preview. */
export function preview(s: DriftState, cell: number): Wave | null {
  if (s.cells[cell]) return null;
  const cells = s.cells.map(p => p && { ...p });
  cells[cell] = { id: -1, tier: s.next[0] };
  return ripple(cells, cell, 1);
}
