import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Body, Game, calm, floor, matte, mesh, outCubic, paint } from "../kit.ts";
import { sfx } from "../audio.ts";
import { fits, glazes, newNest, placeBowl, type Bowl, type NestState } from "../logic/nest.ts";
import { newSeed } from "../logic/rng.ts";

const GAP = 1.2, TOP = .22, TRAY_Z = 3.05;
const DIM = { 3: [.53, .36], 2: [.38, .31], 1: [.235, .25] } as const;
const LIFT = { 3: 0, 2: .075, 1: .15 } as const;
const spot = (i: number) => new THREE.Vector3(((i % 3) - 1) * GAP, TOP, (((i / 3) | 0) - 1) * GAP);
const handAt = (h: number) => new THREE.Vector3((h - 1) * 1.25, .1, TRAY_Z);

/** Each glaze has its own brushwork as well as its own colour, so the game never relies on hue alone. */
const GLAZES: { base: string; rim: string; mark: (c: CanvasRenderingContext2D) => void }[] = [
  { base: "#2447a6", rim: "#e9eef7", mark: c => { c.fillStyle = "#e9eef7"; c.fillRect(0, 70, 256, 7); c.fillRect(0, 88, 256, 3); } },
  { base: "#db4a22", rim: "#5c1a0c", mark: c => { c.fillStyle = "#ffd9a0"; for (let i = 0; i < 12; i++) c.fillRect(i * 21.3 + 6, 44, 5, 62); } },
  { base: "#9ccdb0", rim: "#4f7d66", mark: c => { c.strokeStyle = "#5c9378"; c.lineWidth = 2.5; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(i * 32 + 16, 100, 15, Math.PI, 0); c.stroke(); } } },
  { base: "#f6efdf", rim: "#2b2a33", mark: c => { c.fillStyle = "#2b2a33"; for (let i = 0; i < 10; i++) { c.beginPath(); c.ellipse(i * 25.6 + 12, 76, 5, 9, 0, 0, 7); c.fill(); } } },
  { base: "#3a2333", rim: "#d9a441", mark: c => { c.fillStyle = "#d9a441"; for (let i = 0; i < 90; i++) { c.beginPath(); c.arc((i * 83) % 256, 30 + ((i * 47) % 90), 1.2 + (i % 3) * .7, 0, 7); c.fill(); } } },
];
function glazeMap(g: (typeof GLAZES)[number]) {
  // Canvas rows run rim-side up: 0-128 is the inside, 128-256 the outside down to the raw clay foot.
  return paint(256, 256, c => {
    c.fillStyle = g.base; c.fillRect(0, 0, 256, 256);
    const pool = c.createLinearGradient(0, 0, 0, 60); pool.addColorStop(0, "rgba(0,0,0,.26)"); pool.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = pool; c.fillRect(0, 0, 256, 60);
    g.mark(c);
    c.fillStyle = g.rim; c.fillRect(0, 118, 256, 14);
    c.fillStyle = "#c98f6d"; c.fillRect(0, 214, 256, 42);
    c.fillStyle = "rgba(40,20,10,.16)"; for (let i = 0; i < 160; i++) c.fillRect((i * 97) % 256, (i * 61) % 256, 1.6, 1.6);
  });
}
function bowlShape(r: number, h: number) {
  const p: THREE.Vector2[] = [], foot = r * .44, n = 12, add = (x: number, y: number) => p.push(new THREE.Vector2(x, y));
  add(0, .02); add(foot * .9, .02); add(foot, 0); add(foot * 1.06, .03);
  for (let i = 1; i <= n; i++) { const t = i / n; add(foot * 1.06 + (r - foot * 1.06) * Math.sin(t * Math.PI / 2) ** .8, .03 + (h - .03) * t ** 1.5); }
  add(r - .012, h + .014);
  for (let i = n; i >= 0; i--) { const t = i / n; add(foot * .5 + (r - .036 - foot * .5) * Math.sin(t * Math.PI / 2) ** .8, .055 + (h - .055) * t ** 1.5); }
  add(0, .05);
  const g = new THREE.LatheGeometry(p, 56), uv = g.attributes.uv, pos = g.attributes.position;
  // Re-map v so inside and outside each get half of the glaze, by height.
  const per = p.length, half = n + 4;
  for (let i = 0; i < uv.count; i++) { const k = i % per, y = pos.getY(i) / h; uv.setY(i, k <= half ? .5 * Math.min(1, y) : 1 - .5 * Math.min(1, Math.max(0, y - .12) / .9)); }
  return g;
}

export class Nest extends Game {
  id = "nest"; name = "Nest"; line = "Fit bowls inside bowls";
  rule = "Drag a bowl to an empty spot, or inside a bigger one. Three of one glaze ring and clear their neighbours.";
  ink = "#4a1f16"; paper = "#ecc0ad";
  play = { x: 0, y: 0, z: .62, w: 4.5, h: 7.4, pitch: 1.02 };
  shelf = { x: 0, y: .2, z: .1, w: 6.4, h: 3.5, pitch: .72 };
  s: NestState = newNest(1);
  private geo = { 1: bowlShape(...DIM[1]), 2: bowlShape(...DIM[2]), 3: bowlShape(...DIM[3]) };
  private mat = GLAZES.map(g => new THREE.MeshPhysicalMaterial({ map: glazeMap(g), roughness: .34, clearcoat: 1, clearcoatRoughness: .12, side: THREE.DoubleSide, envMapIntensity: .8 }));
  private faded = this.mat.map(m => { const f = m.clone(); f.transparent = true; f.opacity = .3; f.side = THREE.FrontSide; return f; });
  private piles: Body[][] = []; private hand: Body[] = []; private bodies = new Set<Body>();
  private wells: THREE.Mesh[] = []; private held = -1; private over_ = -1;
  private table = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.7);

  constructor() {
    super();
    this.light(-4, 7.5, -2.6, 2.9, "#fff3ea", "#d99a80", .75);
    this.scene.add(floor("#dfa38c"));
    const slab = mesh(new RoundedBoxGeometry(3.86, TOP, 3.86, 5, .1), matte("#f0cbb8")); slab.position.y = TOP / 2; this.scene.add(slab);
    for (let i = 0; i < 9; i++) {
      const w = mesh(new THREE.CircleGeometry(.5, 48), matte("#dca48e"), false); w.rotation.x = -Math.PI / 2; w.position.copy(spot(i)).setY(TOP + .003);
      this.scene.add(w); this.wells.push(w);
    }
    const tray = mesh(new RoundedBoxGeometry(3.86, .1, 1.2, 4, .05), matte("#cf8a70")); tray.position.set(0, .05, TRAY_Z); this.scene.add(tray);
    this.reset();
  }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { return { score: this.s.score, aside: this.s.streak ? `Next ring counts ${this.s.streak + 1}×` : `${this.s.sets} ${this.s.sets === 1 ? "set" : "sets"} rung` }; }
  why() { return "No bowl fits"; }
  reset() {
    const s = newNest(newSeed());
    s.cells[0] = [{ size: 3, glaze: 0 }]; s.cells[4] = [{ size: 3, glaze: 1 }, { size: 2, glaze: 1 }]; s.cells[5] = [{ size: 3, glaze: 2 }]; s.cells[7] = [{ size: 2, glaze: 0 }];
    s.hand[2] = { size: 1, glaze: 1 };
    this.load(s);
  }
  save() { return this.s; }
  load(s: unknown) {
    this.s = s as NestState; this.clock.clear(); this.held = -1;
    this.bodies.forEach(b => this.scene.remove(b.o)); this.bodies.clear();
    this.piles = this.s.cells.map((p, i) => p.map(b => this.make(b, spot(i).setY(TOP + LIFT[b.size]))));
    this.hand = this.s.hand.map((b, h) => this.make(b, handAt(h)));
  }
  private make(b: Bowl, at: THREE.Vector3) {
    const o = mesh(this.geo[b.size], this.mat[b.glaze]); o.position.copy(at); o.rotation.y = Math.random() * 6; this.scene.add(o);
    const body = new Body(o, 420, 30); this.bodies.add(body); return body;
  }
  private drop(b: Body) { this.scene.remove(b.o); this.bodies.delete(b); }

  private target(p: THREE.Vector3) {
    let best = -1, d = .82;
    for (let i = 0; i < 9; i++) { const q = spot(i), l = Math.hypot(q.x - p.x, q.z - p.z); if (l < d) (d = l), (best = i); }
    return best;
  }
  down(n: THREE.Vector2) {
    const p = this.hit(n, new THREE.Plane(new THREE.Vector3(0, 1, 0), -.2));
    if (p.z < 2.25 || this.s.over) return;
    this.held = Math.max(0, Math.min(2, Math.round(p.x / 1.25) + 1)); sfx.lift(); this.move(n);
  }
  move(n: THREE.Vector2) {
    if (this.held < 0) return;
    const p = this.hit(n, this.table), b = this.hand[this.held];
    // Ride just above the fingertip so the bowl stays visible.
    b.jump(p.x, .72, p.z - (this.touch ? .75 : .12));
    const c = this.target(b.to); this.over_ = c >= 0 && fits(this.s, c, this.s.hand[this.held]) ? c : -1;
  }
  up(_: THREE.Vector2, cancelled: boolean) {
    const h = this.held, c = this.over_; if (h < 0) return;
    this.held = this.over_ = -1;
    const b = this.hand[h], size = this.s.hand[h].size;
    if (cancelled || c < 0) { b.to.copy(handAt(h)); if (b.o.position.z < 1.9) sfx.no(); return; }
    const glazesBefore = glazes(this.s), r = placeBowl(this.s, c, h)!;
    b.to.copy(spot(c)).setY(TOP + LIFT[size]); b.v.y = -4; this.piles[c].push(b); sfx.clay(size);
    // Bowls already there feel the knock.
    this.piles[c].slice(0, -1).forEach(q => (q.v.y += .5));
    this.hand[h] = this.make(r.dealt, handAt(h).add(new THREE.Vector3(0, 0, 1.8))); this.hand[h].to.copy(handAt(h));
    if (r.ring) this.ring(r.ring, this.s.streak);
    if (glazes(this.s) > glazesBefore) this.clock.after(.9, () => this.pop("A new glaze", new THREE.Vector3(0, 1, 0)));
    if (this.s.over) this.clock.after(.3, () => this.bodies.forEach(x => (x.v.y += 1 + Math.random())));
    this.changed();
  }
  private ring(r: { cell: number; cleared: number[]; points: number }, streak: number) {
    const set = this.piles[r.cell], at = spot(r.cell); this.piles[r.cell] = [];
    const gone = r.cleared.map(c => { const p = this.piles[c]; this.piles[c] = []; return p; });
    this.clock.after(.14, () => {
      sfx.chime(streak + 1); this.pop(`+${r.points}`, at.clone().setY(.9));
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(1, .022, 8, 80), new THREE.MeshBasicMaterial({ color: "#fffaf2", transparent: true }));
        w.rotation.x = Math.PI / 2; w.position.copy(at).setY(TOP + .04); this.scene.add(w); w.scale.setScalar(.001);
        this.clock.tween(.75, p => { w.scale.setScalar(.45 + outCubic(p) * 1.5); w.material.opacity = 1 - p; }, i * .1, () => { this.scene.remove(w); w.geometry.dispose(); w.material.dispose(); });
      }
      set.forEach((b, i) => { b.to.y += .55 + i * .2; const y = b.o.rotation.y; if (!calm) this.clock.tween(.7, p => (b.o.rotation.y = y + outCubic(p) * 4)); this.clock.after(.42, () => (b.size.to = 0)); this.clock.after(.8, () => this.drop(b)); });
    });
    gone.flat().forEach((b, i) => { this.clock.after(.26 + i * .03, () => { b.v.y += 3.4; b.size.to = 0; }); this.clock.after(.75, () => this.drop(b)); });
  }
  protected tick(dt: number) {
    this.bodies.forEach(b => b.step(dt));
    // Bowls that fit nowhere fade, so the ones still in play stand out. They keep their size, since size is the puzzle.
    this.hand.forEach((b, h) => {
      const bowl = this.s.hand[h], can = this.s.cells.some((_, c) => fits(this.s, c, bowl)), o = b.o as THREE.Mesh;
      o.material = (can ? this.mat : this.faded)[bowl.glaze]; o.castShadow = can;
    });
    this.wells.forEach((w, i) => {
      const can = this.held >= 0 && fits(this.s, i, this.s.hand[this.held]), m = w.material as THREE.MeshStandardMaterial;
      m.color.lerp(TINT[i === this.over_ ? 2 : can ? 1 : 0], Math.min(1, dt * 16));
      // Bowls hide the spot beneath them, so a pile with room also rises and its spot spreads into a halo.
      const full = this.piles[i].length > 0, up = can && full ? (i === this.over_ ? .3 : .2) : 0;
      this.piles[i].forEach((b, j) => (b.to.y = TOP + LIFT[this.s.cells[i][j].size] + up));
      const g = can && full ? 1.24 : i === this.over_ ? 1.1 : 1; w.scale.x += (g - w.scale.x) * Math.min(1, dt * 16); w.scale.y = w.scale.x;
    });
  }
}
const TINT = [new THREE.Color("#dca48e"), new THREE.Color("#fbe6d8"), new THREE.Color("#ffffff")];
