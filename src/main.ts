import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Spring, calm, clamp, lerp, smooth, type Game } from "./kit.ts";
import { isMuted, sfx, toggleMute, wake } from "./audio.ts";
import { saveForOffline } from "./offline.ts";
import { Nest } from "./games/nest.ts";
import { Drift } from "./games/drift.ts";
import { Poise } from "./games/poise.ts";
import { Clack } from "./games/clack.ts";
import { Slice } from "./games/slice.ts";
import { Glow } from "./games/glow.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("stage"), home = $("home"), hudEl = $("hud"), scoreEl = $("score"), asideEl = $("aside"), ruleEl = $("rule"), endEl = $("end"), pops = $("pops"), muteEl = $("mute");

const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = .95; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.setScissorTest(true);
const pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), .04).texture;

const games: Game[] = [new Nest(), new Drift(), new Poise(), new Clack(), new Slice(), new Glow()];
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const SAVE = (g: Game) => `save${g.rev}:${g.id}`, BEST = (g: Game) => `best${g.rev}:${g.id}`;

let active: Game | null = null, shown = 0, best = 0;
const open = new Spring(0, 0, 210, 29);

function hud(g: Game) {
  const h = g.hud(); asideEl.textContent = h.aside; ruleEl.classList.toggle("gone", g.turns() >= 3);
  return h.score;
}
/** The bottom sheet: either the end of a game, or a check before throwing one away. */
let asking = false;
function sheet(title: string, text: string, ask: boolean) {
  $("why").textContent = title; $("result").textContent = text; $("again").textContent = ask ? "Start over" : "Play again";
  asking = ask; $("keep").hidden = !ask; endEl.hidden = false;
}
function finish(g: Game) {
  const s = g.hud().score, record = s > 0 && s >= best; best = Math.max(best, s);
  sheet(g.why(), record ? `${s.toLocaleString()} points, your best yet` : `${s.toLocaleString()} points. Your best is ${best.toLocaleString()}`, false); sfx.end();
}
for (const g of games) {
  g.scene.environment = env; g.scene.environmentIntensity = .38;
  const old = read(SAVE(g)); if (old && !old.over) { try { g.load(old); } catch { g.reset(); } }
  g.pop = (text, at) => {
    if (g !== active) return;
    const p = at.clone().project(g.camera), i = document.createElement("i"); i.textContent = text; i.style.color = g.ink;
    pops.append(i); const half = i.offsetWidth / 2 + 12;
    i.style.left = `${clamp((p.x + 1) / 2 * innerWidth, half, innerWidth - half)}px`; i.style.top = `${(1 - p.y) / 2 * innerHeight}px`;
    void i.offsetWidth; i.classList.add("go"); setTimeout(() => i.remove(), 1000);
  };
  g.changed = () => {
    write(SAVE(g), g.save()); hud(g);
    // Bank the best score at once, in case the player leaves before the end sheet appears.
    if (g.over && g.hud().score > (read(BEST(g)) ?? 0)) write(BEST(g), g.hud().score);
    if (g.over && endEl.hidden) g.clock.after(1.1, () => { if (g === active && g.over && endEl.hidden) finish(g); });
  };
}
home.style.setProperty("--n", String(games.length));
home.innerHTML = games.map(g => `<button data-id="${g.id}" style="color:${g.ink}"><b>${g.name}</b><span>${g.line}</span></button>`).join("");
home.addEventListener("click", e => { const b = (e.target as HTMLElement).closest("button"); if (b) location.hash = b.dataset.id!; });

function route() {
  const g = games.find(x => x.id === location.hash.slice(1)) ?? null;
  if (g) {
    active = g; best = read(BEST(g)) ?? 0; if (g.over) g.reset();
    document.body.classList.add("playing"); hudEl.hidden = false; endEl.hidden = true; asking = false;
    document.documentElement.style.setProperty("--ink", g.ink); document.documentElement.style.setProperty("--paper", g.paper);
    hudEl.style.color = g.ink; ruleEl.textContent = g.rule; shown = hud(g); scoreEl.textContent = shown.toLocaleString(); open.to = 1;
  } else { document.body.classList.remove("playing"); hudEl.hidden = true; open.to = 0; }
  document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content = (g ?? games[0]).paper;
  if (calm) open.set(open.to);
}
addEventListener("hashchange", route);
$("back").onclick = () => { location.hash = ""; };
function restart() {
  if (!active) return;
  // Points already earned still count towards the best score.
  const s = active.hud().score; if (s > (read(BEST(active)) ?? 0)) { best = s; write(BEST(active), s); }
  active.reset(); endEl.hidden = true; asking = false; write(SAVE(active), active.save()); hud(active);
}
function keepPlaying() {
  endEl.hidden = true; asking = false;
  // The game may have ended behind the question.
  if (active?.over) finish(active);
}
$("again").onclick = restart; $("keep").onclick = keepPlaying;
$("restart").onclick = () => {
  if (!active || !endEl.hidden) return;
  if (active.turns()) sheet("Start over?", "This board will be cleared. Your best score is safe.", true); else restart();
};
const paintMute = () => muteEl.classList.toggle("muted", isMuted()); paintMute();
muteEl.onclick = () => { toggleMute(); paintMute(); };

// One finger at a time; a second touch is ignored rather than stealing the piece.
let finger: number | null = null; const ndc = new THREE.Vector2();
const point = (e: PointerEvent) => ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
addEventListener("pointerdown", wake, true);
canvas.addEventListener("pointerdown", e => { 
  if (!active || open.x < .9 || e.button) return;
  if (asking) return keepPlaying();
  // A new first touch means the old finger has gone, even if the phone never reported it lifting.
  if (finger !== null) { if (!e.isPrimary) return; active.up(point(e), true); }
  finger = e.pointerId; canvas.setPointerCapture(e.pointerId); active.touch = e.pointerType !== "mouse"; active.down(point(e)); });
canvas.addEventListener("pointermove", e => { if (e.pointerId === finger) active?.move(point(e)); });
const lift = (cancel: boolean) => (e: PointerEvent) => { if (e.pointerId !== finger) return; finger = null; active?.up(point(e), cancel); };
canvas.addEventListener("pointerup", lift(false)); canvas.addEventListener("pointercancel", lift(true));

let W = 0, H = 0;
function size() { if (W === innerWidth && H === innerHeight) return; W = innerWidth; H = innerHeight; gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(W, H, false); }
function draw(g: Game, x: number, y: number, w: number, h: number, k: number) {
  if (w < 1 || h < 1) return; g.frame(w / h, k); gl.setViewport(x, H - y - h, w, h); gl.setScissor(x, H - y - h, w, h); gl.render(g.scene, g.camera);
}
let last = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop); advance(Math.min(.05, (now - last) / 1000)); last = now;
}
function advance(dt: number) {
  size(); const wide = W >= H, n = games.length;
  // Small fixed steps keep the springs stable if a frame runs long.
  for (let t = dt; t > 0; t -= 1 / 120) { const d = Math.min(t, 1 / 120); open.step(d); (open.x > .995 && open.to ? [active!] : games).forEach(g => g.step(d)); }
  const k = open.to === 1 && open.x > .995 ? 1 : clamp(open.x), e = smooth(k);
  const cell = (i: number) => wide ? [Math.round(i * W / n), 0, Math.round((i + 1) * W / n) - Math.round(i * W / n), H] : [0, Math.round(i * H / n), W, Math.round((i + 1) * H / n) - Math.round(i * H / n)];
  if (k < 1) games.forEach((g, i) => { if (g !== active || k < .004) { const [x, y, w, h] = cell(i); draw(g, x, y, w, h, 0); } });
  if (active && k >= .004) { const [x, y, w, h] = cell(games.indexOf(active)); draw(active, lerp(x, 0, e), lerp(y, 0, e), lerp(w, W, e), lerp(h, H, e), e); }
  if (active) { const s = active.hud().score; if (shown !== s) { shown = Math.abs(s - shown) < 1 ? s : shown + (s - shown) * Math.min(1, dt * 12); scoreEl.textContent = Math.round(shown).toLocaleString(); } }
}
route(); if (open.to) open.set(1);
requestAnimationFrame(loop);
// Everything has arrived by the load event. Two frames later the games are on screen, so uncover them.
addEventListener("load", () => requestAnimationFrame(() => requestAnimationFrame(() => {
  const cover = $("loading"); cover.classList.add("gone"); setTimeout(() => cover.remove(), 400);
})));
saveForOffline(() => {
  const note = $("saved"); note.hidden = false;
  setTimeout(() => { note.classList.add("gone"); setTimeout(() => (note.hidden = true), 300); }, 4000);
});
// A handle for playtesting from the console.
Object.assign(window, { lab: { games, get active() { return active; }, advance } });
