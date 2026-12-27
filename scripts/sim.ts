/** Bots play every concept so we can see game length and whether skill matters before drawing a pixel. */
import * as nest from "../src/logic/nest.ts";
import * as drift from "../src/logic/drift.ts";
import * as poise from "../src/logic/poise.ts";
import * as topple from "../src/logic/topple.ts";

// bun scripts/sim.ts [games] [concept]: name a concept to run it alone, so several can run side by side.
const GAMES = Number(process.argv[2] ?? 60), ONLY = process.argv[3], CAP = Number(process.env.CAP ?? 400);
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
