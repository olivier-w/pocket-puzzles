import * as THREE from "three";
import { Body, Game, Spring, calm, matte, mesh } from "../kit.ts";
import { sfx } from "../audio.ts";
import { ARMS, hang, limit, newPoise, pull, worth, type PoiseState } from "../logic/poise.ts";
import { newSeed } from "../logic/rng.ts";

const PIVOT = new THREE.Vector3(0, 1.75, 0), STEP = .64, DROP = { 1: .72, 2: 1.38, 3: .62 } as Record<number, number>, MAX_TILT = .3, TRAY = new THREE.Vector3(0, -2.75, .25);
const bow = (x: number) => .1 - .035 * x * x;

/** Cut metal shapes. The holes punched in each one are its weight. */
function plate(w: number) {
  const s = new THREE.Shape(), dots: [number, number][] = [[[0, 0]], [[-.1, 0], [.1, 0]], [[0, .1], [-.105, -.075], [.105, -.075]], [[-.1, .1], [.1, .1], [-.1, -.1], [.1, -.1]], [[0, 0], [-.14, .14], [.14, .14], [-.14, -.14], [.14, -.14]]][w - 1] as [number, number][];
  let top = .2;
  if (w === 1) s.absarc(0, 0, .19, 0, Math.PI * 2);
  if (w === 2) { s.moveTo(-.34, 0); s.bezierCurveTo(-.24, .25, .2, .27, .34, .02); s.bezierCurveTo(.2, -.2, -.22, -.23, -.34, 0); top = .19; }
  if (w === 3) { s.moveTo(0, .33); s.bezierCurveTo(.1, .33, .36, -.12, .32, -.2); s.bezierCurveTo(.27, -.29, -.27, -.29, -.32, -.2); s.bezierCurveTo(-.36, -.12, -.1, .33, 0, .33); top = .33; }
  if (w === 4) { s.moveTo(-.1, .32); s.bezierCurveTo(.2, .37, .37, .2, .33, -.05); s.bezierCurveTo(.3, -.32, .05, -.35, -.16, -.31); s.bezierCurveTo(-.36, -.26, -.37, .27, -.1, .32); top = .33; }
  if (w === 5) { s.absellipse(0, 0, .37, .41, 0, Math.PI * 2, false, 0); top = .41; }
  for (const [x, y] of dots) { const h = new THREE.Path(); h.absarc(x, y, .047, 0, Math.PI * 2, true); s.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: true, bevelSize: .012, bevelThickness: .01, bevelSegments: 2, curveSegments: 28 });
  g.translate(0, -top - .03, -.015); return g;
}
const COLORS = ["#e2331f", "#fffaf0", "#1f53b5", "#17161a", "#d8568c"];

interface Piece { o: THREE.Group; w: number; swing: Spring; hook: number; wire: THREE.Mesh; fall?: THREE.Vector3; spin: number }
export class Poise extends Game {
  id = "poise"; name = "Poise"; line = "Bring the arm to rest";
  rule = "Weight is the holes. Reach is the beads. Drag a shape to a hook; bring both sides equal to bank it.";
  ink = "#2a1c04"; paper = "#ffd24a";
  play = { x: 0, y: -.72, z: 0, w: 4.8, h: 8, pitch: .04 };
  shelf = { x: 0, y: .95, z: 0, w: 5.6, h: 3.1, pitch: .04 };
  s: PoiseState = newPoise(1);
  private plates = [1, 2, 3, 4, 5].map(plate); private mats = COLORS.map(c => matte(c, { roughness: .5, envMapIntensity: .5 }));
  private black = matte("#1c1710", { roughness: .45 }); private arm = new THREE.Group(); private angle = new Spring(0, 0, 46, 4.2);
  private pieces: Piece[] = []; private loose: Piece[] = []; private queue: Body[] = []; private rings: THREE.Mesh[] = []; private marks: THREE.Mesh[] = [];
  private held = false; private aim = -1; private front = new THREE.Plane(new THREE.Vector3(0, 0, 1), -.3);

  constructor() {
    super();
    this.light(-4.5, 6.5, 9, 2.7, "#fffaf0", "#f0c040", .7, 5.5);
    const wall = mesh(new THREE.PlaneGeometry(60, 60), matte("#ffc20e", { envMapIntensity: 0 }), false); wall.position.z = -.95; this.scene.add(wall);
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => { const x = -2.02 + (i / 14) * 4.04; return new THREE.Vector3(x, bow(x), 0); }));
    this.arm.add(mesh(new THREE.TubeGeometry(curve, 60, .027, 10), this.black)); this.arm.position.copy(PIVOT); this.scene.add(this.arm);
    const cord = mesh(new THREE.CylinderGeometry(.012, .012, .78, 6), this.black); cord.position.set(0, PIVOT.y + .49, 0); this.scene.add(cord);
    // A peg in the wall carries the whole thing.
    const peg = mesh(new THREE.CylinderGeometry(.045, .045, 1.15, 16), this.black); peg.rotation.x = Math.PI / 2; peg.position.set(0, PIVOT.y + .9, -.42);
    const cap = mesh(new THREE.CylinderGeometry(.1, .1, .05, 28), matte("#e2331f", { roughness: .4 })); cap.rotation.x = Math.PI / 2; cap.position.set(0, PIVOT.y + .9, .17); this.scene.add(peg, cap);
    this.arm.add(Object.assign(mesh(new THREE.SphereGeometry(.075, 20, 16), this.black), {}) as THREE.Mesh); this.arm.children[1].position.y = bow(0);
    const bead = new THREE.SphereGeometry(.052, 16, 12), red = matte("#e2331f", { roughness: .35 });
    ARMS.forEach((d, i) => {
      const n = Math.abs(d), x = d * STEP; for (let k = 0; k < n; k++) { const b = mesh(bead, red), bx = x + (k - (n - 1) / 2) * .115; b.position.set(bx, bow(bx) + .07, 0); this.arm.add(b); }
      const r = mesh(new THREE.TorusGeometry(.085, .016, 8, 28), this.black.clone()); this.scene.add(r); this.rings.push(r); void i;
    });
    // Painted marks on the wall show how far the arm may dip.
    for (const s of [-1, 1]) for (const v of [-1, 1]) { const m = mesh(new THREE.PlaneGeometry(.26, .035), matte("#b9780a", { envMapIntensity: 0 }), false); this.scene.add(m); this.marks.push(m); const a = MAX_TILT * v, x = s * 2.28; m.position.set(Math.cos(a) * x, PIVOT.y + Math.sin(a) * x + bow(2), -.93); }
    this.reset();
  }
  /** In a tall home column the waiting shapes would sit behind the title. */
  override frame(aspect: number, k: number) { this.queue.forEach(b => (b.o.visible = k > .3 || aspect > 1)); super.frame(aspect, k); }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { const w = worth(this.s.hooks); return { score: this.s.score, aside: `${this.s.wires} ${this.s.wires === 1 ? "try" : "tries"} left` + (w ? `, level now for ${w}` : "") }; }
  why() { return "Out of tries"; }
  reset() { const s = newPoise(newSeed()); s.hooks = [0, 2, 0, 0, 0, 1]; s.next = [3, 1, 2]; this.load(s); }
  save() { return this.s; }
  load(s: unknown) {
    this.s = s as PoiseState; this.clock.clear(); this.held = false; this.aim = -1;
    [...this.pieces, ...this.loose].forEach(p => this.scene.remove(p.o)); this.queue.forEach(b => this.scene.remove(b.o)); this.pieces = []; this.loose = []; this.queue = [];
    this.s.hooks.forEach((w, i) => w && this.pieces.push(this.hangPiece(w, i)));
    this.angle.set(this.lean()); this.refill();
  }
  private lean(t = pull(this.s.hooks)) { return -(t / limit(this.s)) * MAX_TILT; }
  private hangPiece(w: number, hook: number): Piece {
    const o = new THREE.Group(), len = DROP[Math.abs(ARMS[hook])], wire = mesh(new THREE.CylinderGeometry(.009, .009, len, 6), this.black), p = mesh(this.plates[w - 1], this.mats[w - 1]);
    wire.position.y = -len / 2; p.position.y = -len; o.add(wire, p); this.scene.add(o);
    return { o, w, hook, wire, swing: new Spring(0, 0, 30, 2.6), spin: Math.random() * 6 };
  }
  private refill() {
    const xs = [0, 1.22, 1.95], size = [1.25, .72, .5];
    while (this.queue.length < 3) { const w = this.s.next[this.queue.length], o = new THREE.Group(), m = mesh(this.plates[w - 1], this.mats[w - 1]); m.position.y = .3; o.add(m); o.position.set(2.8, TRAY.y, TRAY.z); this.scene.add(o); this.queue.push(new Body(o, 260, 25, .01)); }
    this.queue.forEach((b, i) => { b.to.set(TRAY.x + xs[i], TRAY.y, TRAY.z); b.size.to = size[i]; });
  }
  private hookPos(i: number, out = new THREE.Vector3()) { const x = ARMS[i] * STEP, y = bow(x), a = this.angle.x; return out.set(PIVOT.x + x * Math.cos(a) - y * Math.sin(a), PIVOT.y + x * Math.sin(a) + y * Math.cos(a), 0); }

  down(n: THREE.Vector2) { if (this.s.over || this.hit(n, this.front).y > -1.75) return; this.held = true; sfx.lift(); this.move(n); }
  move(n: THREE.Vector2) {
    if (!this.held) return;
    const p = this.hit(n, this.front), b = this.queue[0]; b.jump(p.x, p.y + (this.touch ? .62 : 0), .35); b.size.to = 1;
    let best = -1, d = 9;
    if (p.y > -1.6) ARMS.forEach((_, i) => { if (this.s.hooks[i]) return; const l = Math.abs(this.hookPos(i).x - p.x); if (l < d) (d = l), (best = i); });
    this.aim = d < .6 ? best : -1;
  }
  up(_: THREE.Vector2, cancelled: boolean) {
    if (!this.held) return; this.held = false; const i = this.aim; this.aim = -1;
    if (cancelled || i < 0) { this.refill(); return; }
    const r = hang(this.s, i)!, b = this.queue.shift()!; this.scene.remove(b.o);
    const p = this.hangPiece(r.weight, i); p.swing.x = Math.max(-.6, Math.min(.6, (b.o.position.x - this.hookPos(i).x) * .8)); this.pieces.push(p); sfx.metal(r.weight);
    const a = this.lean(r.tilt); this.angle.to = r.outcome === "tip" ? Math.sign(a) * .62 : a; this.pieces.forEach(q => (q.swing.v += (Math.random() - .5) * 1.4));
    this.refill();
    if (r.outcome === "level") {
      const all = this.pieces; this.pieces = [];
      this.loose.push(...all);
      this.clock.after(.42, () => {
        sfx.level(all.length + 2); this.pop(`Level, +${r.points}`, new THREE.Vector3(0, .35, .3));
        all.forEach((q, k) => { const y = q.o.rotation.y; this.clock.tween(.8, t => { if (!calm) q.o.rotation.y = y + t * t * 9; q.o.scale.setScalar(1 - t ** 4); q.o.position.y += t * .05; }, k * .06, () => this.discard(q)); });
      });
    } else if (r.outcome !== "hang") {
      const all = this.pieces; this.pieces = []; this.loose.push(...all);
      this.pop(r.outcome === "tip" ? "Too far" : "Every hook used, not level", new THREE.Vector3(0, .35, .3));
      this.clock.after(.34, () => { sfx.crash(); all.forEach(q => (q.fall = new THREE.Vector3((Math.random() - .5) * 1.2, 1 + Math.random(), .8))); this.angle.to = 0; });
      this.clock.after(1.6, () => all.forEach(q => this.discard(q)));
    }
    this.changed();
  }
  private discard(p: Piece) { this.scene.remove(p.o); const i = this.loose.indexOf(p); if (i >= 0) this.loose.splice(i, 1); }
  protected tick(dt: number) {
    const was = this.angle.x; this.angle.step(dt); this.arm.rotation.z = this.angle.x; const jerk = (this.angle.x - was) / Math.max(dt, .001);
    const breeze = calm ? 0 : 1;
    for (const p of [...this.pieces, ...this.loose]) {
      p.swing.v += jerk * dt * 3; p.swing.step(dt);
      if (p.fall) { p.fall.y -= 14 * dt; p.o.position.addScaledVector(p.fall, dt); p.o.rotation.z += p.fall.x * dt * 3; continue; }
      if (this.pieces.includes(p)) { this.hookPos(p.hook, p.o.position); p.o.rotation.y = Math.sin(this.time * .5 + p.spin) * .28 * breeze; }
      p.o.rotation.z = p.swing.x + Math.sin(this.time * .9 + p.spin) * .014 * breeze;
    }
    this.queue.forEach(b => b.step(dt));
    this.rings.forEach((r, i) => { this.hookPos(i, r.position); r.position.y -= .11; r.visible = !this.s.hooks[i]; const on = i === this.aim; r.scale.setScalar(r.scale.x + ((on ? 1.9 : this.held ? 1.3 : 1) - r.scale.x) * Math.min(1, dt * 16)); (r.material as THREE.MeshStandardMaterial).color.set(on ? "#e2331f" : "#1c1710"); });
  }
}
