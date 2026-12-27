import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Body, Game, floor, inQuad, matte, mesh, paint } from "../kit.ts";
import { sfx } from "../audio.ts";
import { DIR, flick, goal, newTopple, runFrom, S, stand, type Domino, type ToppleState } from "../logic/topple.ts";
import { newSeed } from "../logic/rng.ts";

const H = .78, W = .56, D = .15, BACK = .27, TRAY = new THREE.Vector3(0, 0, 3.75);
const at = (c: number) => new THREE.Vector3((c % S) - 2, 0, ((c / S) | 0) - 2);
const turn = (d: number) => Math.atan2(DIR[d][0], DIR[d][1]);

const PIPS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];
const face = (a: number, b: number, ink: string) => paint(116, 184, c => {
  c.fillStyle = ink; [a, b].forEach((n, k) => PIPS[n].forEach(([x, y]) => { c.beginPath(); c.arc(58 + x * 28, 47 + k * 90 + y * 26, 10.5, 0, 7); c.fill(); })); c.fillRect(14, 90, 88, 4);
});
function arrow() { const s = new THREE.Shape(); s.moveTo(0, .17); s.lineTo(.24, -.09); s.lineTo(-.24, -.09); s.closePath(); const g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2); return g; }

interface Tile { d: Domino; body: Body; halves: { pivot: THREE.Group; axis: "x" | "z"; sign: number }[]; arrows: THREE.Mesh[]; lift: number }
export class Clack extends Game {
  id = "clack"; name = "Clack"; line = "Set up one perfect flick";
  rule = "Tap a square to stand the next domino. Each falls the way its arrow points. Flick one to set off the run.";
  ink = "#fff7e6"; paper = "#1f3fb8";
  play = { x: 0, y: .2, z: 1.05, w: 5.5, h: 7.9, pitch: 1.17 };
  shelf = { x: 0, y: .3, z: 0, w: 6, h: 3.6, pitch: .66 };
  s: ToppleState = newTopple(1);
  private slab = new RoundedBoxGeometry(W, H, D, 4, .055); private half = new RoundedBoxGeometry(D * .8, H, W, 4, .05); private tri = arrow(); private decal = new THREE.PlaneGeometry(W, H);
  private cream = new THREE.MeshPhysicalMaterial({ color: "#fff3da", roughness: .35, clearcoat: .7, clearcoatRoughness: .2, envMapIntensity: .6 }); private red = new THREE.MeshPhysicalMaterial({ color: "#f0452b", roughness: .35, clearcoat: .7, clearcoatRoughness: .2, envMapIntensity: .6 });
  private faces = Array.from({ length: 12 }, (_, i) => new THREE.MeshStandardMaterial({ map: face(1 + ((i * 5) % 6), 1 + ((i * 7 + 2) % 6), "#1b1a2e"), transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 }));
  private yellow = matte("#ffd23c", { envMapIntensity: 0, side: THREE.DoubleSide }); private squares: THREE.Mesh[] = [];
  private tiles = new Map<number, Tile>(); private falling = new Set<Tile>(); private queue: Tile[] = [];
  private start = new THREE.Vector2(); private picked = -1; private hover = -1; private flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); private standing = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.4);

  constructor() {
    super();
    this.light(-4.5, 7, -2, 2.9, "#eef1ff", "#1f3fb8", .8, 5.5);
    this.scene.add(floor("#1b3cc4"));
    for (let i = 0; i < 25; i++) { const q = mesh(new THREE.ShapeGeometry(rounded(.93, .12)), matte("#2f55e0", { envMapIntensity: 0 }), false); q.rotation.x = -Math.PI / 2; q.position.copy(at(i)).setY(.004); this.scene.add(q); this.squares.push(q); }
    this.reset();
  }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { const f = this.s.flicks; return { score: this.s.score, aside: `${f} ${f === 1 ? "flick" : "flicks"}, a run of ${goal(this.s)} is free` }; }
  why() { return "Full floor, no flicks left"; }
  reset() {
    const s = newTopple(newSeed()); ([[6, 1], [7, 1], [8, 2], [13, 2], [16, 0], [18, 3]] as const).forEach(([c, dir]) => (s.cells[c] = { id: s.nextId++, dir, fork: false }));
    this.load(s);
  }
  save() { return this.s; }
  load(s: unknown) {
    this.s = s as ToppleState; this.clock.clear(); this.picked = this.hover = -1;
    [...this.tiles.values(), ...this.falling, ...this.queue].forEach(t => this.scene.remove(t.body.o)); this.tiles.clear(); this.falling.clear(); this.queue = [];
    this.s.cells.forEach((d, c) => d && this.tiles.set(d.id, this.make(d, at(c)))); this.refill();
  }
  private make(d: Domino, p: THREE.Vector3, scale = 1): Tile {
    const o = new THREE.Group(), inner = new THREE.Group(); o.position.copy(p); o.add(inner); inner.rotation.y = turn(d.dir); this.scene.add(o);
    const halves: Tile["halves"] = [], arrows: THREE.Mesh[] = [], put = (x: number, z: number, r: number) => { const a = mesh(this.tri, this.yellow, false); a.position.set(x, .012, z); a.rotation.y = r; inner.add(a); arrows.push(a); };
    const pips = (g: THREE.Group, m: THREE.Material) => (a: number[], ry: number) => { const f = new THREE.Mesh(this.decal, m); f.position.set(a[0], a[1], a[2]); f.rotation.y = ry; g.add(f); };
    if (d.fork) for (const s of [-1, 1]) {
      const pivot = new THREE.Group(), m = mesh(this.half, this.red); pivot.position.x = s * D * .82; m.position.set(-s * D * .4, H / 2, 0); pivot.add(m); pips(pivot, this.faces[d.id % 12])([s * .003, H / 2, 0], s * Math.PI / 2);
      inner.add(pivot); halves.push({ pivot, axis: "z", sign: -s }); put(s * .36, 0, s * Math.PI / 2);
    } else {
      const pivot = new THREE.Group(), m = mesh(this.slab, this.cream); pivot.position.z = -BACK + D / 2; m.position.set(0, H / 2, -D / 2); pivot.add(m);
      const f = pips(pivot, this.faces[d.id % 12]); f([0, H / 2, .003], 0); f([0, H / 2, -D - .003], Math.PI); inner.add(pivot); halves.push({ pivot, axis: "x", sign: 1 }); put(0, .27, 0);
    }
    return { d, body: new Body(o, 340, 26, scale), halves, arrows, lift: 0 };
  }
  private refill() {
    const xs = [0, 1.35, 2.15], size = [1.1, .72, .52];
    while (this.queue.length < 3) this.queue.push(this.make(this.s.next[this.queue.length], TRAY.clone().add(new THREE.Vector3(3, 0, 0)), .01));
    this.queue.forEach((t, i) => { t.body.to.copy(TRAY).add(new THREE.Vector3(xs[i], 0, .1 * i)); t.body.size.to = size[i]; });
  }
  private cellAt(n: THREE.Vector2) {
    // A standing domino is taller than its square, so test its body first.
    const near = (p: THREE.Vector3, max: number) => { const x = Math.round(p.x + 2), y = Math.round(p.z + 2); return x < 0 || y < 0 || x > 4 || y > 4 || Math.hypot(p.x + 2 - x, p.z + 2 - y) > max ? -1 : y * S + x; };
    const tall = near(this.hit(n, this.standing), .5); if (tall >= 0 && this.s.cells[tall]) return tall;
    return near(this.hit(n, this.flat), .72);
  }
  down(n: THREE.Vector2) {
    if (this.s.over) return; const c = this.cellAt(n); this.start.copy(n); this.picked = c >= 0 && this.s.cells[c] ? c : -1; this.hover = this.picked < 0 ? c : -1;
    if (this.hover >= 0) this.aim(); else if (this.picked >= 0) sfx.lift();
  }
  private aim() { const t = this.queue[0]; t.body.to.copy(at(this.hover)).setY(.5); t.body.size.to = 1; }
  move(n: THREE.Vector2) {
    if (this.picked >= 0) return;
    if (this.hover < 0 && this.start.y > -.55) return;
    const c = this.cellAt(n), h = c >= 0 && !this.s.cells[c] ? c : -1; if (h === this.hover) return;
    this.hover = h; if (h >= 0) this.aim(); else this.refill();
  }
  up(n: THREE.Vector2, cancelled: boolean) {
    const p = this.picked, h = this.hover; this.picked = this.hover = -1;
    if (cancelled) { this.refill(); return; }
    if (p >= 0) { const dx = (n.x - this.start.x) * this.camera.aspect, dy = n.y - this.start.y; if (Math.hypot(dx, dy) > .035) this.go(p); return; }
    if (h < 0) return;
    const d = stand(this.s, h); if (!d) return;
    const t = this.queue.shift()!; this.tiles.set(d.id, t); t.body.to.copy(at(h)); t.body.size.to = 1; t.body.v.y = -3; sfx.stand(); this.refill(); this.changed();
  }
  private go(cell: number) {
    const r = flick(this.s, cell); if (!r) { sfx.no(); this.pop("No flicks left", at(cell).setY(1)); return; }
    let last = 0;
    r.falls.forEach((f, i) => {
      const t = this.tiles.get(f.id)!; this.tiles.delete(f.id); this.falling.add(t); t.lift = 0; const when = f.at * .1; last = Math.max(last, when);
      this.clock.tween(.24, p => t.halves.forEach(h => (h.pivot.rotation[h.axis] = h.sign * inQuad(p) * 1.43)), when, () => {});
      this.clock.after(when + .1, () => { sfx.clack(i); t.arrows.forEach(a => (a.visible = false)); });
    });
    const end = r.falls[r.falls.length - 1];
    this.clock.after(last + .25, () => { this.pop(r.earned ? `${r.falls.length} in a run, +${r.points}` : `+${r.points}`, at(end.cell).setY(.8).multiplyScalar(.7)); if (r.earned) sfx.level(4); });
    this.clock.after(last + .62, () => r.falls.forEach((f, i) => { const t = [...this.falling].find(x => x.d.id === f.id); if (!t) return; this.clock.after(i * .025, () => (t.body.size.to = 0)); this.clock.after(i * .025 + .35, () => { this.scene.remove(t.body.o); this.falling.delete(t); }); }));
    this.changed();
  }
  protected tick(dt: number) {
    // Touching a domino lifts everything its run would take, in order.
    const run = this.picked >= 0 ? new Map(runFrom(this.s.cells, this.picked).map((f, i) => [f.id, i])) : null;
    this.tiles.forEach(t => { const on = run?.has(t.d.id); t.lift += ((on ? .16 : 0) - t.lift) * Math.min(1, dt * 14); t.body.step(dt); t.body.o.children[0].position.y = t.lift; });
    this.falling.forEach(t => { t.body.step(dt); t.body.o.children[0].position.y *= .8; }); this.queue.forEach(t => t.body.step(dt));
    this.squares.forEach((q, i) => { const d = this.s.cells[i], on = i === this.hover || (d && run?.has(d.id)); (q.material as THREE.MeshStandardMaterial).color.lerp(on ? LIT : DIM, Math.min(1, dt * 16)); });
  }
}
const LIT = new THREE.Color("#8fa9ff"), DIM = new THREE.Color("#2f55e0");
function rounded(w: number, r: number) { const s = new THREE.Shape(), a = w / 2; s.moveTo(-a + r, -a); s.lineTo(a - r, -a); s.quadraticCurveTo(a, -a, a, -a + r); s.lineTo(a, a - r); s.quadraticCurveTo(a, a, a - r, a); s.lineTo(-a + r, a); s.quadraticCurveTo(-a, a, -a, a - r); s.lineTo(-a, -a + r); s.quadraticCurveTo(-a, -a, -a + r, -a); return s; }
