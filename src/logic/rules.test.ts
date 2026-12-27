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
