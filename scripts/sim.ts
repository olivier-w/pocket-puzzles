/** Bots play every concept so we can see game length and whether skill matters before drawing a pixel. */
import * as nest from "../src/logic/nest.ts";
import * as drift from "../src/logic/drift.ts";
import * as poise from "../src/logic/poise.ts";
import * as topple from "../src/logic/topple.ts";
import * as slice from "../src/logic/slice.ts";
import * as glow from "../src/logic/glow.ts";

// bun scripts/sim.ts [games] [concept] [bot]: name a concept, or one of its bots, to run it alone, so several can run side by side.
const GAMES = Number(process.argv[2] ?? 60), ONLY = process.argv[3], BOT = process.argv[4], CAP = Number(process.env.CAP ?? 400);
if (process.env.NO_GLIDE) drift.cfg.glide = false;
if (process.env.DRIFT_SPAWN) { const w = JSON.parse(process.env.DRIFT_SPAWN); drift.cfg.spawn = () => w; }
const clone = <T,>(x: T): T => structuredClone(x);
const pick = <T,>(a: T[]) => a[(Math.random() * a.length) | 0];
type Bot<S> = (s: S) => void;
function best<S, M>(s: S, moves: M[], play: (s: S, m: M) => void, val: (s: S) => number) {
  let top = -Infinity, m = moves[0];
  for (const x of moves) { const c = clone(s); play(c, x); const v = val(c) + Math.random() * 1e-3; if (v > top) (top = v), (m = x); }
  play(s, m);
}
function run<S extends { over: boolean; turns: number; score: number }>(name: string, make: (n: number) => S, bots: Record<string, Bot<S>>, extra: (s: S) => string, sec: number) {
  if (ONLY && ONLY !== name) return;
  for (const [b, bot] of Object.entries(bots)) {
    if (BOT && BOT !== b) continue;
    const t: number[] = [], sc: number[] = []; let last!: S, capped = 0;
    for (let i = 0; i < GAMES; i++) { const s = make(i * 7919 + 1); while (!s.over && s.turns < CAP) bot(s); if (!s.over) capped++; t.push(s.turns); sc.push(s.score); last = s; }
    t.sort((a, b) => a - b); sc.sort((a, b) => a - b);
    const q = (a: number[], p: number) => a[Math.floor((a.length - 1) * p)];
    console.log(`${name.padEnd(7)} ${b.padEnd(8)} turns p10/50/90 ${[.1, .5, .9].map(p => q(t, p)).join("/").padEnd(14)} ~${(q(t, .5) * sec / 60).toFixed(1)} min  score p50/p90 ${q(sc, .5)}/${q(sc, .9)}  capped ${capped}  ${extra(last)}`);
  }
}

const nestMoves = (s: nest.NestState) => s.hand.flatMap((b, h) => s.cells.map((_, c) => [c, h] as const).filter(([c]) => nest.fits(s, c, b)));
const nestVal = (s: nest.NestState) => s.over ? -1e4 : s.cells.reduce((v, p, i) => {
  if (!p.length) return v + 6;
  const same = p.every(b => b.glaze === p[0].glaze), top = p[p.length - 1].size;
  if (p.length === 1 && top === 3) return v + 3;
  if (p.length === 2 && same && top === 2 && p[0].size === 3) return v + 5 + nest.beside(i).filter(n => s.cells[n].length && s.cells[n][s.cells[n].length - 1].size === 1).length;
  return v + (top === 1 ? -3 : -1);
}, 0) + s.sets * 12;
run("nest", nest.newNest, {
  random: s => { const [c, h] = pick(nestMoves(s)); nest.placeBowl(s, c, h); },
  greedy: s => best(s, nestMoves(s), (x, [c, h]) => nest.placeBowl(x, c, h), nestVal),
}, s => `sets ${s.sets}`, 3);

const open = (a: unknown[]) => a.flatMap((x, i) => (x ? [] : [i]));
const driftVal = (s: drift.DriftState) => {
  let v = s.over ? -1e4 : open(s.cells).length * 3;
  s.cells.forEach((p, i) => { if (p) drift.STEP[i].forEach(j => { const o = j >= 0 && s.cells[j]; if (o && o.tier === p.tier) v += .4; }); });
  return v;
};
run("drift", drift.newDrift, {
  random: s => { drift.dropPad(s, pick(open(s.cells))); },
  greedy: s => best(s, open(s.cells), (x, c) => drift.dropPad(x, c), driftVal),
}, s => `top tier ${s.top}`, 2.5);

run("poise", poise.newPoise, {
  random: s => { poise.hang(s, pick(open(s.hooks))); },
  careful: s => best(s, open(s.hooks), (x, h) => poise.hang(x, h), x => x.wires * 1000 - Math.abs(poise.pull(x.hooks)) + x.levels * 50),
  bold: s => best(s, open(s.hooks), (x, h) => poise.hang(x, h), x => {
    const n = x.hooks.filter(Boolean).length;
    return x.wires * 300 + x.score * 2 + (n ? 6 * n - Math.abs(poise.pull(x.hooks)) * 2 : 0);
  }),
}, s => `levels ${s.levels}`, 4);

const chainBest = (c: topple.ToppleState["cells"]) => Math.max(0, ...c.map((d, i) => (d ? topple.runFrom(c, i).length : 0)));
const flickBest = (s: topple.ToppleState) => {
  let m = -1, n = 0; s.cells.forEach((d, i) => { if (d) { const l = topple.runFrom(s.cells, i).length; if (l > n) (n = l), (m = i); } }); topple.flick(s, m);
};
run("topple", topple.newTopple, {
  random: s => { const o = open(s.cells); if (!o.length || Math.random() < .08 && s.flicks && o.length < 25) flickBest(s); else topple.stand(s, pick(o)); },
  greedy: s => {
    const o = open(s.cells), l = chainBest(s.cells);
    if (s.flicks && (o.length < 3 || l >= topple.goal(s) + 1)) return flickBest(s);
    best(s, o, (x, c) => topple.stand(x, c), x => chainBest(x.cells) * 4 + x.cells.reduce((v, d, i) => v + (d ? topple.runFrom(x.cells, i).length * .3 : 0), 0));
  },
}, s => `longest ${s.longest} runs ${s.runs}`, 2.5);

/** Planners look ahead only through the pieces a player can actually see. */
function plan<S extends { over: boolean }, M>(s: S, depth: number, moves: (s: S) => M[], play: (s: S, m: M) => void, val: (s: S) => number, width = 6): [number, M | null] {
  if (!depth || s.over) return [val(s), null];
  const next = moves(s).map(m => { const c = clone(s); play(c, m); return { m, c, v: val(c) }; }).sort((a, b) => b.v - a.v).slice(0, width);
  let top = -Infinity, bm: M | null = null;
  for (const n of next) { const v = plan(n.c, depth - 1, moves, play, val, width)[0]; if (v > top) (top = v), (bm = n.m); }
  return [top, bm];
}
{
  run("nest", nest.newNest, { planner: s => { const m = plan(s, 2, nestMoves, (x, [c, h]) => { nest.placeBowl(x, c, h); }, nestVal)[1]!; nest.placeBowl(s, m[0], m[1]); } }, s => `sets ${s.sets}`, 3);
  run("drift", drift.newDrift, { planner: s => { drift.dropPad(s, plan(s, 3, x => open(x.cells), (x, c) => { drift.dropPad(x, c); }, driftVal)[1]!); } }, s => `top ${s.top}`, 2.5);
  run("poise", poise.newPoise, { planner: s => { poise.hang(s, plan(s, 3, x => open(x.hooks), (x, h) => { poise.hang(x, h); }, x => x.wires * 400 + x.score * 2 - Math.abs(poise.pull(x.hooks)) * 2 + 6 * x.hooks.filter(Boolean).length)[1]!); } }, s => `levels ${s.levels}`, 4);
}

/** Swipes through every matching pair and on across the board, straight or a little off centre. */
const swipes = (s: slice.SliceState): slice.Swipe[] => s.fruit.flatMap(a => [{ x: a.x, y: a.y, tx: a.x + .01, ty: a.y }, ...s.fruit.filter(b => b !== a && b.kind === a.kind).flatMap(b => {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  return [[0, 0], [.25, -.25], [-.25, .25], [.25, .25], [-.25, -.25]].map(([p, q]) => { const x = a.x + nx * p, y = a.y + ny * p, ex = b.x + nx * q - x, ey = b.y + ny * q - y, k = 8 / Math.hypot(ex, ey); return { x, y, tx: x + ex * k, ty: y + ey * k }; });
})]);
if (process.env.SLICE) { const [a, b, k4, k5, cap] = JSON.parse(process.env.SLICE); Object.assign(slice.cfg, { cap, kinds: (t: number) => (t < k4 ? 3 : t < k5 ? 4 : 5), add: (t: number) => (t < a ? 2 : t < b ? 2 + t % 2 : 3) }); }
const longest = (s: slice.SliceState) => Math.max(0, ...swipes(s).map(w => slice.trace(s, w).hits.length));
run("slice", slice.newSlice, {
  random: s => { const f = pick(s.fruit), a = Math.random() * 6.3; slice.cut(s, { x: f.x, y: f.y, tx: f.x + Math.cos(a) * 3, ty: f.y + Math.sin(a) * 3 }); },
  // Takes the first pair it sees, like someone who is half awake.
  pairs: s => { const m = swipes(s).filter(w => slice.trace(s, w).hits.length > 1); slice.cut(s, m.length ? pick(m) : swipes(s)[0]); },
  greedy: s => { slice.cut(s, swipes(s).map(w => ({ w, n: slice.trace(s, w).hits.length })).sort((a, b) => b.n - a.n)[0].w); },
  planner: s => {
    const seen = new Set<string>(), few = swipes(s).map(w => ({ w, hits: slice.trace(s, w).hits })).sort((a, b) => b.hits.length - a.hits.length)
      .filter(t => { const k = t.hits.map(f => f.id).sort().join(); return !seen.has(k) && seen.add(k); }).slice(0, 14);
    slice.cut(s, few.map(t => { const c = clone(s); slice.cut(c, t.w); return { w: t.w, v: c.over ? -99 : t.hits.length + longest(c) }; }).sort((a, b) => b.v - a.v)[0].w);
  },
}, s => `best cut ${s.best}`, 3);

const shot = (s: glow.GlowState, id: number, a: number, p: number) => { glow.fling(s, id, Math.cos(a) * p, Math.sin(a) * p); glow.resolve(s); };
/** Aims at every partner, straight on, with a few angles and strengths. Wobble stands in for a real thumb. */
const shots = (s: glow.GlowState, n: number) => s.orbs.flatMap(o => s.orbs.filter(q => q !== o && !(q.mask & o.mask)).flatMap(q => Array.from({ length: n }, (_, i) => [o.id, Math.atan2(q.y - o.y, q.x - o.x) + (i % 3 - 1) * .12, i < 3 ? 1 : .6] as const)));
const wobble = () => (Math.random() - .5) * .1;
run("glow", glow.newGlow, {
  random: s => shot(s, pick(s.orbs).id, Math.random() * 6.3, 1),
  aimer: s => { const m = shots(s, 1); const [id, a, p] = m.length ? pick(m) : [pick(s.orbs).id, Math.random() * 6.3, 1] as const; shot(s, id, a + wobble(), p); },
  planner: s => { const m = shots(s, 3); if (!m.length) return shot(s, pick(s.orbs).id, Math.random() * 6.3, 1);
    let top = -Infinity, b = m[0]; for (const x of m) { const c = clone(s); shot(c, x[0], x[1], x[2]); const v = -c.orbs.length * 3 + (c.score - s.score) * .02; if (v > top) (top = v), (b = x); } shot(s, b[0], b[1] + wobble(), b[2]); },
}, s => `whites ${s.whites}`, 5);
