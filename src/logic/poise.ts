import { weighted, type Seeded } from "./rng.ts";

/**
 * POISE: hang weights on a swinging arm. Pull is weight times distance from the middle.
 * When the arm comes level everything on it is banked, and fuller arms are worth far more.
 */
export interface PoiseState extends Seeded {
  hooks: number[]; next: number[]; score: number; wires: number; levels: number; turns: number; over: boolean;
}
export const ARMS = [-3, -2, -1, 1, 2, 3];
export const cfg = { limit: (lv: number) => Math.max(6, 9 - Math.floor(lv / 5)), wires: 3 };
const draw = (s: PoiseState) => 1 + weighted(s, s.levels < 4 ? [30, 30, 25] : s.levels < 10 ? [26, 26, 24, 16] : [22, 24, 22, 18, 14]);

export function newPoise(seed: number): PoiseState {
  const s: PoiseState = { seed, hooks: ARMS.map(() => 0), next: [], score: 0, wires: cfg.wires, levels: 0, turns: 0, over: false };
  s.next = [draw(s), draw(s), draw(s)];
  return s;
}
export const pull = (h: number[]) => h.reduce((t, w, i) => t + w * ARMS[i], 0);
export const worth = (h: number[]) => { const n = h.filter(Boolean).length; return n * n * h.reduce((a, b) => a + b, 0); };
export const limit = (s: PoiseState) => cfg.limit(s.levels);
export interface PoiseResult { weight: number; hook: number; tilt: number; hung: number[]; outcome: "hang" | "level" | "tip" | "full"; points: number }

export function hang(s: PoiseState, hook: number): PoiseResult | null {
  if (s.over || s.hooks[hook]) return null;
  const weight = s.next.shift()!;
  s.hooks[hook] = weight;
  s.turns++;
  const tilt = pull(s.hooks), hung = [...s.hooks];
  let outcome: PoiseResult["outcome"] = "hang", points = 0;
  if (Math.abs(tilt) > limit(s)) outcome = "tip";
  else if (tilt === 0) outcome = "level";
  else if (s.hooks.every(Boolean)) outcome = "full";
  if (outcome === "level") { points = worth(hung); s.score += points; s.levels++; }
  if (outcome === "tip" || outcome === "full") { s.wires--; s.over = s.wires <= 0; }
  if (outcome !== "hang") s.hooks = ARMS.map(() => 0);
  s.next.push(draw(s));
  return { weight, hook, tilt, hung, outcome, points };
}
