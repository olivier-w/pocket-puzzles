import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Game, Spring, calm, clamp, floor, inQuad, matte, mesh, outBack, outCubic, paint } from "../kit.ts";
import { sfx } from "../audio.ts";
import { cfg, cut, DEEP, newSlice, trace, WIDE, type Fruit, type SliceState, type Swipe } from "../logic/slice.ts";
import { newSeed } from "../logic/rng.ts";

/** Height of the board's surface, and of the middle of the fruit, where the blade runs. */
const TOP = .3, MID = TOP + .4, PI = Math.PI;
type Pair = [THREE.BufferGeometry, THREE.Material];
interface Kind { whole: Pair[]; halves: [Pair[], Pair[]]; tilt: number; r: number; juice: string }

const glossy = (color: string, more: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .38, clearcoat: .55, clearcoatRoughness: .25, envMapIntensity: .6, ...more });
const ball = (r: number, squash = 1) => Array.from({ length: 25 }, (_, i) => new THREE.Vector2(Math.max(.0001, r * Math.sin(i / 24 * PI)), -r * squash * Math.cos(i / 24 * PI)));
/** Leaves or a stem at the fruit's far end (-z). */
function leaves(n: number, long: number, wide: number, lean: number, z: number) {
  const g = mergeGeometries(Array.from({ length: n }, (_, i) => { const l = new THREE.ConeGeometry(wide, long, 6); l.scale(1, 1, .4); l.translate(0, long / 2, 0); l.rotateX(lean); l.rotateZ(i / n * PI * 2); return l; }))!;
  g.translate(0, 0, z); return g;
}
const stem = (z: number) => { const g = new THREE.CylinderGeometry(.022, .034, .16, 8); g.rotateX(-PI / 2); g.translate(0, 0, z - .05); return g; };

/** Every fruit is one outline spun around z, so it can be cut cleanly along its length. */
function fruit(outline: THREE.Vector2[], skin: THREE.Material, face: THREE.Texture, top: Pair[], tilt: number, juice: string): Kind {
  const spin = (from: number, part: number) => {
    const g = new THREE.LatheGeometry(outline, Math.round(40 * part), from * PI * 2, part * PI * 2), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, from + uv.getX(i) * part);
    g.rotateX(PI / 2); return g;
  };
  const r = Math.max(...outline.map(p => p.x)), a = outline[0].y, b = outline[outline.length - 1].y;
  const flat = new THREE.ShapeGeometry(new THREE.Shape([...outline.map(p => new THREE.Vector2(p.y, p.x)), ...[...outline].reverse().map(p => new THREE.Vector2(p.y, -p.x))])), at = flat.attributes.position, uv = flat.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) - a) / (b - a), (at.getY(i) + r) / (2 * r));
  flat.rotateY(-PI / 2);
  const inside = new THREE.MeshPhysicalMaterial({ map: face, roughness: .32, clearcoat: .7, clearcoatRoughness: .2, envMapIntensity: .5, side: THREE.DoubleSide });
  return { whole: [[spin(0, 1), skin], ...top], halves: [[[spin(0, .5), skin], [flat, inside]], [[spin(.5, .5), skin], [flat, inside], ...top]], tilt, r, juice };
}
const disc = (c: CanvasRenderingContext2D, r: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(128, 128, r, 0, 7); c.fill(); };
const citrus = (rim: string, pith: string, flesh: string, pale: string) => paint(256, 256, c => {
  c.fillStyle = rim; c.fillRect(0, 0, 256, 256); disc(c, 117, pith);
  const g = c.createRadialGradient(128, 128, 10, 128, 128, 106); g.addColorStop(0, pale); g.addColorStop(.6, flesh); c.fillStyle = g;
  for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; c.beginPath(); c.moveTo(128 + Math.cos(a + .35) * 14, 128 + Math.sin(a + .35) * 14); c.arc(128, 128, 105, a + .05, a + .65); c.closePath(); c.fill(); }
});
function kinds(): Kind[] {
  const green = glossy("#4c9a2e"), bark = matte("#6b4a24");
  const peel = paint(128, 128, c => { c.fillStyle = "#ff8412"; c.fillRect(0, 0, 128, 128); c.fillStyle = "#ef7205"; for (let i = 0; i < 260; i++) c.fillRect((i * 47.3) % 128, (i * 29.7) % 128, 1.6, 1.6); });
  const stripes = paint(512, 128, c => {
    c.fillStyle = "#5fb548"; c.fillRect(0, 0, 512, 128); c.fillStyle = "#14562b";
    for (let i = 0; i < 9; i++) { const x = (i + .5) * 512 / 9, w = (y: number) => 9 + Math.sin(y * .21 + i * 2) * 4; c.beginPath(); for (let y = 0; y <= 128; y += 4) c.lineTo(x - w(y), y); for (let y = 128; y >= 0; y -= 4) c.lineTo(x + w(y + 9), y); c.fill(); }
  });
  const melon = paint(256, 256, c => {
    c.fillStyle = "#1d6b33"; c.fillRect(0, 0, 256, 256); disc(c, 119, "#d9f0b4"); disc(c, 107, "#ff8a83"); disc(c, 101, "#f8333f"); c.fillStyle = "#33130f";
    for (let i = 0; i < 17; i++) { const a = i / 17 * PI * 2, r = i % 2 ? 78 : 56; c.beginPath(); c.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 7.5, 4.2, a, 0, 7); c.fill(); }
  });
  const plum = paint(256, 256, c => { c.fillStyle = "#5a1d6e"; c.fillRect(0, 0, 256, 256); disc(c, 119, "#c0397a"); const g = c.createRadialGradient(128, 128, 40, 128, 128, 114); g.addColorStop(0, "#ffd062"); g.addColorStop(.75, "#ffb43f"); g.addColorStop(1, "#f0703f"); c.fillStyle = g; c.beginPath(); c.arc(128, 128, 113, 0, 7); c.fill(); c.fillStyle = "#7c4320"; c.beginPath(); c.ellipse(128, 128, 48, 33, 0, 0, 7); c.fill(); c.fillStyle = "#a4622f"; c.beginPath(); c.ellipse(122, 121, 33, 19, 0, 0, 7); c.fill(); });
  const seeds = paint(256, 128, c => { c.fillStyle = "#e3192c"; c.fillRect(0, 0, 256, 128); c.fillStyle = "#ffdc8c"; for (let y = 0; y < 8; y++) for (let x = 0; x < 14; x++) { c.beginPath(); c.ellipse(x * 18.3 + (y % 2) * 9 + 4, y * 16 + 8, 1.7, 3, 0, 0, 7); c.fill(); } });
  const berry = paint(256, 256, c => { c.fillStyle = "#e3192c"; c.fillRect(0, 0, 256, 256); const g = c.createRadialGradient(100, 128, 8, 118, 128, 118); g.addColorStop(0, "#fff3ec"); g.addColorStop(.22, "#ffb9b0"); g.addColorStop(.6, "#ff6a6a"); g.addColorStop(1, "#ee2a3c"); c.fillStyle = g; c.beginPath(); c.ellipse(124, 128, 116, 112, 0, 0, 7); c.fill(); });
  const zest = Array.from({ length: 41 }, (_, i) => { const z = -Math.cos(i / 40 * PI) * .53, body = .335 * Math.sqrt(Math.max(0, 1 - (z / .46) ** 2)) ** .9, tip = .09 * Math.sqrt(Math.max(0, 1 - (z / .53) ** 2)) ** .5; return new THREE.Vector2(Math.max(.0001, Math.hypot(body, tip)), z); });
  const heart = Array.from({ length: 29 }, (_, i) => { const t = i / 28; return new THREE.Vector2(Math.max(.0001, .38 * Math.sin(PI * t ** .7) ** .8), t * .86 - .42); });
  return [
    fruit(ball(.41), glossy("#ffffff", { map: peel, roughness: .5 }), citrus("#ff8412", "#fff0cf", "#ff9420", "#ffc05e"), [[leaves(5, .13, .04, .15, -.415), green]], .95, "#ff9a2a"),
    fruit(ball(.47), glossy("#ffffff", { map: stripes }), melon, [[stem(-.47), bark]], .7, "#ff4a52"),
    fruit(ball(.37, 1.06), glossy("#5b1f78", { roughness: .45 }), plum, [[stem(-.38), bark]], .95, "#d8508a"),
    fruit(zest, glossy("#ffd91c", { roughness: .45 }), citrus("#ffd91c", "#fffbe2", "#ffe65a", "#fff6b8"), [], 0, "#ffe04a"),
    fruit(heart, new THREE.MeshPhysicalMaterial({ map: seeds, roughness: .3, clearcoat: .8, envMapIntensity: .6 }), berry, [[leaves(7, .3, .075, .12, -.425), green]], .5, "#f0404c"),
  ];
}

interface Bit { f: Fruit; o: THREE.Group; body: THREE.Group; size: Spring; up: Spring; yaw: Spring; look: number; shake: number }
interface Stain { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; left: number }
const WORDS = ["", "", "", "Three! ", "Four! ", "Five! ", "Six! "];

export class Slice extends Game {
  id = "slice"; name = "Slice"; line = "Matching fruit in one cut"; rev = 2;
  rule = "Swipe a straight cut through matching fruit. More in one cut scores far more.";
  ink = "#2f3a0c"; paper = "#d6e59a";
  play = { x: 0, y: .2, z: .05, w: 5.9, h: 8.5, pitch: 1.16 }; shelf = { x: 0, y: .3, z: 0, w: 6.4, h: 3.6, pitch: .8 };
  s: SliceState = newSlice(1);
  private kinds = kinds(); private bits = new Map<number, Bit>(); private seeds: Bit[] = []; private fx = new THREE.Group(); private stains: Stain[] = [];
  private from: THREE.Vector3 | null = null; private swipe: Swipe | null = null; private lit = 0; private stop = 0;
  private knife = new THREE.Group(); private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -MID);
  private drop = new THREE.SphereGeometry(.055, 10, 8); private wet = this.kinds.map(k => glossy(k.juice, { roughness: .15 }));

  constructor() {
    super();
    this.light(-4, 8, -2.5, 2.9, "#fdffe8", "#a9bf57", .85, 5);
    this.scene.add(floor("#a2b56c"));
    const slab = (w: number, h: number, r: number) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, PI / 2, PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, PI, PI * 1.5); return s; };
    const w = WIDE * 2 + 1.12, h = DEEP * 2 + 1.36, back = -.14;
    const board = new THREE.ExtrudeGeometry(slab(w - .12, h - .12, .62), { depth: TOP - .12, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 5, curveSegments: 20 }); board.rotateX(-PI / 2); board.translate(0, .06, back);
    this.scene.add(mesh(board, new THREE.MeshPhysicalMaterial({ color: "#fff6e2", roughness: .55, clearcoat: .25, envMapIntensity: .4 })));
    // A shallow groove near the edge, as on a real carving board.
    const groove = slab(w - .3, h - .3, .53); groove.holes.push(slab(w - .42, h - .42, .47)); const line = mesh(new THREE.ShapeGeometry(groove, 20).rotateX(-PI / 2), matte("#e6d6b4"), false); line.position.set(0, TOP + .003, back); this.scene.add(line);
    // The blade is a long sliver: a dark edge under a white one, so it shows over any fruit.
    const sliver = new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [.03, .24], [.9, .5], [1, 0], [.9, -.5], [.03, -.24]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-PI / 2);
    [this.ink, "#ffffff"].forEach((color, i) => { const m = new THREE.Mesh(sliver, new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false })); m.renderOrder = 8 + i; if (i) { m.scale.set(.975, 1, .5); m.position.x = .015; } this.knife.add(m); });
    this.knife.visible = false; this.scene.add(this.knife, this.fx);
    this.reset();
  }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { const n = cfg.cap - this.s.fruit.length; return { score: this.s.score, aside: n > 0 ? `Room for ${n} more fruit` : "No room left" }; }
  why() { return "The board is full"; }
  reset() { this.load(newSlice(newSeed())); }
  save() { return this.s; }
  load(s: unknown) {
    this.s = s as SliceState; this.clock.clear(); this.rest(); this.knife.visible = false;
    [...this.bits.values(), ...this.seeds].forEach(b => b.o.removeFromParent()); this.bits.clear(); this.fx.clear();
    this.stains.forEach(t => this.wipe(t)); this.stains = [];
    this.s.fruit.forEach(f => this.bits.set(f.id, this.make(f, 1))); this.sow();
  }
  private wipe(t: Stain) { t.m.removeFromParent(); t.m.geometry.dispose(); t.m.material.dispose(); }
  private make(f: Fruit, scale: number): Bit {
    const o = new THREE.Group(), body = new THREE.Group(), k = this.kinds[f.kind], look = Math.sin(f.id * 2.4) * .9;
    k.whole.forEach(p => body.add(mesh(...p))); body.rotation.x = k.tilt; o.add(body); o.position.set(f.x, MID, f.y); o.scale.setScalar(scale); this.scene.add(o);
    return { f, o, body, size: new Spring(scale, scale, 300, 17), up: new Spring(0, 0, 300, 20), yaw: new Spring(look, look, 260, 24), look, shake: 0 };
  }
  /** Small fruit show where the next ones will ripen. */
  private sow() { this.seeds = this.s.next.map(f => { const b = this.make(f, .01); b.size.to = .36; return b; }); }
  /** Lets go of everything the blade was lifting. */
  private rest() { this.from = this.swipe = null; this.lit = this.stop = 0; this.bits.forEach(b => { b.up.to = 0; b.size.to = 1; b.yaw.to = b.look; }); }

  down(n: THREE.Vector2) { if (this.s.over) return; this.from = this.hit(n, this.plane).clone(); this.swipe = null; }
  move(n: THREE.Vector2) {
    if (!this.from) return;
    const p = this.hit(n, this.plane), dx = p.x - this.from.x, dy = p.z - this.from.z, long = Math.hypot(dx, dy);
    // A tap or a tiny slip is not a cut.
    this.swipe = long > .3 ? { x: this.from.x, y: this.from.z, tx: p.x, ty: p.z } : null;
    const t = this.swipe ? trace(this.s, this.swipe) : { hits: [], stop: null, reach: 0 }, on = new Set(t.hits.map(f => f.id)), turn = Math.atan2(dx, dy);
    this.knife.visible = !!this.swipe && t.reach > .05;
    this.knife.position.set(this.from.x, MID, this.from.z); this.knife.rotation.y = Math.atan2(-dy, dx); this.knife.scale.set(Math.max(.01, t.reach), 1, .15);
    this.bits.forEach(b => {
      const lit = on.has(b.f.id); b.up.to = lit ? .22 : 0; b.size.to = lit ? 1.12 : 1;
      // Fruit about to be cut turns to lie along the blade, whichever way round is nearer.
      b.yaw.to = lit ? turn + Math.round((b.look - turn) / PI) * PI : b.look;
    });
    if (t.hits.length > this.lit) sfx.ready(t.hits.length - 1);
    const stop = t.stop?.id ?? 0; if (stop && stop !== this.stop) { this.bits.get(stop)!.shake = 1; sfx.no(); }
    this.lit = t.hits.length; this.stop = stop;
  }
  up(_: THREE.Vector2, cancelled: boolean) {
    const w = this.swipe, reach = this.knife.scale.x; this.rest(); this.knife.visible = false;
    if (cancelled || !w) return;
    const r = cut(this.s, w); if (!r) return;
    const turn = Math.atan2(w.tx - w.x, w.ty - w.y), ux = Math.sin(turn), uy = Math.cos(turn);
    // The blade whips along to its tip while the fruit falls open behind it.
    this.knife.visible = true; sfx.slice();
    this.clock.tween(.16, p => { if (this.from) return; const e = outCubic(p); this.knife.position.set(w.x + ux * reach * e, MID, w.y + uy * reach * e); this.knife.scale.x = Math.max(.01, reach * (1 - e)); }, 0, () => { if (!this.from) this.knife.visible = false; });
    this.stains = this.stains.filter(t => --t.left > 0 || (this.wipe(t), false));
    r.hits.forEach((f, i) => { const b = this.bits.get(f.id)!; this.bits.delete(f.id); this.clock.after(i * .06, () => this.open(b, turn, i)); });
    const mid = r.hits.reduce((v, f) => v.add(new THREE.Vector3(f.x, 0, f.y)), new THREE.Vector3()).divideScalar(r.hits.length).setY(1);
    this.clock.after(.1 + r.hits.length * .05, () => this.pop(`${WORDS[Math.min(6, r.hits.length)]}+${r.points}`, mid));
    this.seeds.forEach(b => { this.bits.set(b.f.id, b); b.size.to = .36; this.clock.after(.2, () => { b.size.to = 1; }); });
    this.sow(); this.changed();
  }
  /** One fruit falls into two halves, cut side up, then both are swept off the board. */
  private open(b: Bit, turn: number, i: number) {
    const k = this.kinds[b.f.kind], pair = new THREE.Group(), y = b.o.position.y; b.o.removeFromParent(); sfx.juice(i);
    pair.position.set(b.f.x, y, b.f.y); pair.rotation.y = turn + Math.round((b.yaw.x - turn) / PI) * PI; this.fx.add(pair);
    const parts = k.halves.map((h, j) => { const o = new THREE.Group(); h.forEach(p => o.add(mesh(...p))); pair.add(o); return { o, out: j ? -1 : 1 }; });
    this.clock.tween(calm ? .5 : .95, p => {
      const e = calm ? 1 : outBack(clamp(p / .34)), go = inQuad(clamp((p - .6) / .4));
      parts.forEach(({ o, out }) => { o.position.x = out * k.r * 1.04 * e; o.rotation.set(k.tilt * (1 - clamp(e)), 0, -out * PI / 2 * e, "ZXY"); });
      pair.position.y = y + (calm ? 0 : Math.sin(clamp(p / .34) * PI) * .35 + go * 1.6); pair.position.z = b.f.y - (calm ? 0 : go * 1.8); pair.scale.setScalar(Math.max(.001, 1.1 * (1 - go)));
    }, 0, () => pair.removeFromParent());
    this.splash(b.f, k, turn);
  }
  private splash(f: Fruit, k: Kind, turn: number) {
    const n = 64, blob = new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2, r = k.r * (.82 + .16 * Math.sin(a * 3 + f.id) + .08 * Math.sin(a * 5 + f.id * 2)); return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r * 1.25); }))).rotateX(-PI / 2);
    const m = new THREE.Mesh(blob, new THREE.MeshStandardMaterial({ color: k.juice, roughness: .25, transparent: true, opacity: 0, depthWrite: false })); m.receiveShadow = true;
    m.position.set(f.x, TOP + .006 + (f.id % 20) * .0004, f.y); m.rotation.y = turn; this.scene.add(m); this.stains.push({ m, left: 3 });
    if (calm) return;
    for (let i = 0; i < 9; i++) {
      const d = new THREE.Mesh(this.drop, this.wet[f.kind]), a = Math.random() * PI * 2, v = .5 + Math.random() * 1.1, h = 2 + Math.random() * 1.8, size = .5 + Math.random() * .9; d.castShadow = true; this.fx.add(d);
      this.clock.tween(.55, p => { const t = p * .62; d.position.set(f.x + Math.cos(a) * v * t * 1.5, Math.max(TOP, MID + h * t - 7 * t * t), f.y + Math.sin(a) * v * t * 1.5); d.scale.setScalar(Math.max(.001, size * (1 - p ** 3))); }, 0, () => d.removeFromParent());
    }
  }
  protected tick(dt: number) {
    for (const b of [...this.bits.values(), ...this.seeds]) {
      const size = Math.max(.001, b.size.step(dt)), r = this.kinds[b.f.kind].r; b.shake = Math.max(0, b.shake - dt * 3);
      b.o.scale.setScalar(size); b.o.position.y = TOP + r * size + b.up.step(dt);
      b.o.position.x = b.f.x + (calm ? 0 : Math.sin(b.shake * 22) * b.shake * .07); b.o.rotation.y = b.yaw.step(dt) + (calm ? 0 : Math.sin(this.time * .7 + b.f.id) * .05);
    }
    for (const t of this.stains) { const o = t.m.material; o.opacity += (t.left * .17 - o.opacity) * Math.min(1, dt * 9); }
  }
}
