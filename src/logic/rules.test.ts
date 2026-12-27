import { describe, expect, test } from "bun:test";
import { newNest, placeBowl, beside, fits } from "./nest.ts";
import { newDrift, dropPad, hexes, preview, STEP } from "./drift.ts";
import { newPoise, hang, pull, worth } from "./poise.ts";
import { newTopple, flick, runFrom, step, type Domino } from "./topple.ts";

describe("nest", () => {
  test("a matched set rings and clears the spots beside it", () => {
    const s = newNest(1);
    s.cells = s.cells.map(() => []);
    s.cells[4] = [{ size: 3, glaze: 1 }, { size: 2, glaze: 1 }]; s.cells[1] = [{ size: 1, glaze: 0 }]; s.cells[0] = [{ size: 1, glaze: 0 }];
    s.hand[0] = { size: 1, glaze: 1 };
    const r = placeBowl(s, 4, 0)!;
    expect(r.ring!.cleared).toEqual([1]);
    expect(s.score).toBe(40);
    expect(s.cells[4]).toEqual([]); expect(s.cells[1]).toEqual([]); expect(s.cells[0].length).toBe(1);
  });
  test("a bowl never goes into one its own size or smaller", () => {
    const s = newNest(1); s.cells[0] = [{ size: 2, glaze: 0 }];
    expect(fits(s, 0, { size: 2, glaze: 0 })).toBe(false); expect(fits(s, 0, { size: 3, glaze: 0 })).toBe(false); expect(fits(s, 0, { size: 1, glaze: 2 })).toBe(true);
    expect(beside(0).sort()).toEqual([1, 3]);
  });
});
describe("drift", () => {
  const at = (q: number, r: number) => hexes.findIndex(h => h.q === q && h.r === r);
  const empty = (n: number[]) => { const s = newDrift(1); s.cells = s.cells.map(() => null); s.next = [...n, 1, 1, 1]; return s; };
  test("a neighbour glides to the bank", () => {
    const s = empty([1]); s.cells[at(0, 0)] = { id: 90, tier: 2 };
    dropPad(s, at(-1, 0)); expect(s.cells[at(2, 0)]?.id).toBe(90);
  });
  test("a pad pushed into its twin blooms", () => {
    const s = empty([1]); s.cells[at(0, 0)] = { id: 90, tier: 2 }; s.cells[at(2, 0)] = { id: 91, tier: 2 };
    const r = dropPad(s, at(-1, 0))!; expect(s.cells[at(2, 0)]).toEqual({ id: 91, tier: 3 }); expect(r.waves.length).toBe(2);
  });
  test("a pinned twin presses into the pad pushing it", () => {
    const s = empty([2]); s.cells[at(2, 0)] = { id: 90, tier: 2 };
    dropPad(s, at(1, 0)); expect(s.cells[at(1, 0)]?.tier).toBe(3); expect(s.cells[at(2, 0)]).toBe(null);
  });
  test("previewing leaves the pond alone", () => {
    const s = newDrift(4), before = JSON.stringify(s); hexes.forEach((_, i) => preview(s, i)); expect(JSON.stringify(s)).toBe(before);
  });
  test("steps are symmetrical", () => STEP.forEach((row, i) => row.forEach((j, d) => { if (j >= 0) expect(STEP[j][(d + 3) % 6]).toBe(i); })));
});
describe("poise", () => {
  test("levelling banks the arm", () => {
    const s = newPoise(1); s.hooks = [0, 0, 2, 0, 0, 0]; s.next[0] = 1;
    expect(hang(s, 3)!.outcome).toBe("hang"); s.next[0] = 1; s.hooks = [0, 1, 0, 0, 0, 0];
    const r = hang(s, 4)!; expect(r.outcome).toBe("level"); expect(r.points).toBe(worth([0, 1, 0, 0, 1, 0])); expect(s.wires).toBe(3);
  });
  test("too much pull costs a wire", () => {
    const s = newPoise(1); s.hooks = [3, 0, 0, 0, 0, 0]; s.next[0] = 1;
    expect(hang(s, 1)!.outcome).toBe("tip"); expect(s.wires).toBe(2); expect(pull(s.hooks)).toBe(0);
  });
});
describe("clack", () => {
  const d = (dir: number, fork = false, id = Math.random()): Domino => ({ id, dir, fork });
  test("each domino falls its own way; forks split", () => {
    const s = newTopple(1); s.cells.fill(null);
    s.cells[10] = d(1); s.cells[11] = d(0, true); s.cells[12] = d(1); s.cells[13] = d(1);
    expect(runFrom(s.cells, 10).map(f => f.cell)).toEqual([10, 11, 12, 13]);
    expect(step(4, 1)).toBe(-1);
  });
  test("a long run costs no flick, a short one does", () => {
    const s = newTopple(1); s.cells.fill(null); s.cells[0] = d(1); flick(s, 0); expect(s.flicks).toBe(2);
    for (let i = 0; i < 5; i++) s.cells[i] = d(1);
    const r = flick(s, 0)!; expect(r.earned).toBe(true); expect(s.flicks).toBe(2); expect(r.points).toBe(25);
  });
});

import { cut, frees, newSlice, cfg as sliceCfg } from "./slice.ts";
import { fling, newGlow, resolve, settle, still, tick, type Orb } from "./glow.ts";
describe("slice", () => {
  const with_ = (...f: [number, number, number][]) => { const s = newSlice(3); s.fruit = f.map(([x, y, kind], i) => ({ id: 500 + i, x, y, kind })); return s; };
  const down = { x: 0, y: 0, dx: 0, dy: 1 };
  test("only a side with a single kind comes free", () => {
    const s = with_([-1, 0, 0], [-1, 1, 0], [1, 0, 1], [1, 1, 2]), r = cut(s, down)!;
    expect(r.freed.flat().map(f => f.id).sort()).toEqual([500, 501]); expect(r.points).toBe(40); expect(r.clean).toBe(false);
  });
  test("a clean cut frees both sides and doubles", () => expect(cut(with_([-1, 0, 0], [1, 0, 1]), down)!.points).toBe(40));
  test("previewing frees nothing", () => { const s = newSlice(2), b = JSON.stringify(s); frees(s, down); expect(JSON.stringify(s)).toBe(b); });
  test("a cut that misses is ignored; overfilling ends it", () => {
    const s = newSlice(2); expect(cut(s, { x: 9, y: 0, dx: 0, dy: 1 })).toBe(null); expect(s.turns).toBe(0);
    for (let i = 0; i < 60 && !s.over; i++) cut(s, { x: 0, y: 2.2, dx: 1, dy: 0 }); expect(s.over).toBe(true); expect(s.fruit.length).toBeGreaterThan(sliceCfg.cap);
  });
});
describe("glow", () => {
  const dish = (...o: [number, number, number][]) => { const s = newGlow(3); s.orbs = o.map(([x, y, mask], i): Orb => ({ id: 500 + i, x, y, mask, vx: 0, vy: 0 })); return s; };
  const play = (s: ReturnType<typeof dish>) => { const seen: string[] = []; for (let i = 0; i < 2400 && !still(s); i++) seen.push(...tick(s).map(e => e.type)); return seen; };
  test("orbs with no colour in common melt; sharing one knocks", () => {
    const a = dish([-1, 0, 1], [0, 0, 2]); fling(a, 500, 1, 0); expect(play(a)).toContain("melt"); expect(a.orbs.map(o => o.mask)).toEqual([3]);
    const b = dish([-1, 0, 1], [0, 0, 3]); fling(b, 500, 1, 0); expect(play(b)).toContain("knock"); expect(b.orbs.length).toBe(2);
  });
  test("all three colours burst into white", () => { const s = dish([-1, 0, 1], [0, 0, 6]); fling(s, 500, 1, 0); expect(play(s)).toContain("white"); expect(s.orbs.length).toBe(0); expect(s.whites).toBe(1); });
  test("same seed and shot always end the same way", () => { const f = () => { const s = newGlow(9); fling(s, s.orbs[0].id, .7, .6); resolve(s); return JSON.stringify(s); }; expect(f()).toBe(f()); });
  test("orbs stay in the dish and always come to rest", () => { const s = newGlow(5); for (let i = 0; i < 12 && !s.over; i++) { fling(s, s.orbs[0].id, Math.cos(i), Math.sin(i)); play(s); expect(still(s)).toBe(true); s.orbs.forEach(o => expect(Math.hypot(o.x, o.y)).toBeLessThan(2.75)); settle(s); } });
});
