import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Game, Spring, calm, floor, matte, mesh, outCubic, paint } from "../kit.ts";
import { sfx } from "../audio.ts";
import { cfg, crosses, cut, frees, newSlice, RADIUS, side, type Fruit, type Line, type SliceState } from "../logic/slice.ts";
import { newSeed } from "../logic/rng.ts";

const TALL = .82, EDGE = RADIUS + .3, BASE = .2, MID = BASE + .4, FRUIT = 1.32;

/** Jelly is drawn as a clear shell whose edges glow, over a soft tinted base. */
const jellyMat = () => {
  const m = new THREE.MeshPhysicalMaterial({ color: "#ff8fa9", transparent: true, opacity: .24, roughness: .05, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1, depthWrite: false });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `float rim = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 1.6);
    vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float wall = 1. - abs(dot(normalize(normal), up));
    float shine = dot(reflectedLight.directSpecular + clearcoatSpecularDirect + clearcoatSpecularIndirect * .9, vec3(.4));
    outgoingLight = mix(outgoingLight, vec3(.93, .16, .3), wall * .55) + vec3(1., .72, .78) * rim * .18;
    diffuseColor.a = clamp(diffuseColor.a + wall * .42 + rim * .16 + shine, 0., .92);
    #include <opaque_fragment>`); };
  return m;
};
function slab(outline: THREE.Vector2[]) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: TALL - .24, bevelEnabled: true, bevelSize: .12, bevelThickness: .12, bevelSegments: 6, curveSegments: 8 });
  g.rotateX(Math.PI / 2); g.translate(0, BASE + TALL - .12, 0); return g;
}
/** Shape y becomes world z, so outlines can use the rules' own coordinates. */
const round = (r = EDGE - .12) => Array.from({ length: 96 }, (_, i) => new THREE.Vector2(Math.cos(i / 96 * 6.28319) * r, Math.sin(i / 96 * 6.28319) * r));
function clip(points: THREE.Vector2[], l: Line, keep: boolean) {
  const out: THREE.Vector2[] = [], d = (p: THREE.Vector2) => ((p.x - l.x) * l.dy - (p.y - l.y) * l.dx) / Math.hypot(l.dx, l.dy) * (keep ? 1 : -1) - .07;
  points.forEach((a, i) => { const b = points[(i + 1) % points.length], p = d(a), q = d(b); if (p >= 0) out.push(a); if (p >= 0 !== q >= 0) out.push(a.clone().lerp(b, p / (p - q))); });
  return out;
}

function fruitKinds(): { g: THREE.BufferGeometry; m: THREE.Material; extra?: [THREE.BufferGeometry, THREE.Material] }[] {
  const glossy = (color: string, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .35, clearcoat: .6, clearcoatRoughness: .2, envMapIntensity: .6, ...more });
  const disc = (map: THREE.Texture, rim: string) => { const g = new THREE.CylinderGeometry(.25, .25, .13, 40); return { g, m: [glossy(rim), new THREE.MeshPhysicalMaterial({ map, roughness: .3, clearcoat: .8, envMapIntensity: .5 }), glossy(rim)] as unknown as THREE.Material }; };
  // Strawberry: a plump teardrop lying on its side, with seeds and a leafy cap.
  const seeds = paint(256, 128, c => { c.fillStyle = "#e01f2d"; c.fillRect(0, 0, 256, 128); c.fillStyle = "#ffd98a"; for (let y = 0; y < 8; y++) for (let x = 0; x < 14; x++) { c.beginPath(); c.ellipse(x * 18.3 + (y % 2) * 9, y * 16 + 8, 1.7, 3, 0, 0, 7); c.fill(); } });
  const berry = new THREE.LatheGeometry(Array.from({ length: 18 }, (_, i) => { const t = i / 17; return new THREE.Vector2(.225 * Math.sin(Math.PI * t ** .72) ** .85 + .0001, t * .52 - .27); }), 28); berry.rotateX(-Math.PI / 2); berry.scale(1, .8, 1);
  const cap = mergeGeometries(Array.from({ length: 6 }, (_, i) => { const l = new THREE.ConeGeometry(.05, .19, 5); l.translate(0, .1, 0); l.rotateX(1.25); l.rotateY(i / 6 * 6.283); l.rotateX(-Math.PI / 2); l.translate(0, .02, -.23); return l; }))!;
  const blue = new THREE.SphereGeometry(.2, 28, 20); const crown = new THREE.TorusGeometry(.07, .024, 8, 6); crown.rotateX(Math.PI / 2); crown.translate(0, .185, 0);
  const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28319, r = i % 2 ? .13 : .29; i ? star.lineTo(Math.sin(a) * r, Math.cos(a) * r) : star.moveTo(0, r); } star.closePath();
  const sg = new THREE.ExtrudeGeometry(star, { depth: .06, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 4 }); sg.rotateX(-Math.PI / 2); sg.translate(0, -.03, 0);
  const pip = mergeGeometries(Array.from({ length: 5 }, (_, i) => { const e = new THREE.SphereGeometry(.024, 8, 6); e.scale(.8, .4, 1.5); e.translate(0, .07, -.075); e.rotateY(i / 5 * 6.283); return e; }))!;
  const kiwi = paint(128, 128, c => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, "#fbffe0"); g.addColorStop(.26, "#f3fbc4"); g.addColorStop(.36, "#8ed02c"); g.addColorStop(.9, "#5fae1c"); g.addColorStop(1, "#7a5a2a"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); c.fillStyle = "#1d1a12"; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, r = 27 + (i % 2) * 5; c.beginPath(); c.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 4.4, 2.1, a, 0, 7); c.fill(); } });
  const orange = paint(128, 128, c => { c.fillStyle = "#ff8a00"; c.fillRect(0, 0, 128, 128); c.fillStyle = "#fff1d2"; c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fill(); c.fillStyle = "#ff9d1f"; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; c.beginPath(); c.moveTo(64 + Math.cos(a + .39) * 9, 64 + Math.sin(a + .39) * 9); c.arc(64, 64, 52, a + .07, a + .715); c.closePath(); c.fill(); } });
  return [
    { g: berry, m: new THREE.MeshPhysicalMaterial({ map: seeds, roughness: .3, clearcoat: .8, envMapIntensity: .6 }), extra: [cap, glossy("#3f9a2c")] },
    { g: blue, m: glossy("#2b3fa8", { roughness: .5 }), extra: [crown, glossy("#141c55")] },
    { g: sg, m: glossy("#ffd21f"), extra: [pip, glossy("#8a5a12")] },
    disc(kiwi, "#7a5a2a"), disc(orange, "#ff8a00"),
  ];
}

interface Bit { f: Fruit; o: THREE.Group; size: Spring; up: Spring; look: number }
export class Slice extends Game {
  id = "slice"; name = "Slice"; line = "Cut the fruit free";
  rule = "Swipe a straight cut across the jelly. Any side holding only one kind of fruit comes free.";
  ink = "#2f3a0c"; paper = "#d6e59a";
  play = { x: 0, y: .2, z: .1, w: 6.1, h: 8.2, pitch: 1.12 }; shelf = { x: 0, y: .25, z: 0, w: 7.4, h: 3.9, pitch: .74 };
  s: SliceState = newSlice(1);
  private kinds = fruitKinds(); private mat = jellyMat(); private tint = matte("#ff7f9a", { envMapIntensity: 0, side: THREE.DoubleSide }); private group = new THREE.Group();
  private shell = new THREE.Mesh(slab(round()), this.mat); private base: THREE.Mesh;
  private bits = new Map<number, Bit>(); private seeds: Bit[] = []; private halves: THREE.Object3D[] = [];
  private squash = new Spring(1, 1, 210, 9); private knife: THREE.Mesh; private from: THREE.Vector3 | null = null; private blade: Line | null = null; private busy = false;
  private top = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BASE + TALL));

  constructor() {
    super();
    this.light(-4, 8, -2.5, 2.9, "#fdffe8", "#a9bf57", .85, 5);
    this.scene.add(floor("#a2b56c"));
    const white = new THREE.MeshPhysicalMaterial({ color: "#fffdf4", roughness: .3, clearcoat: .8, envMapIntensity: .5, side: THREE.DoubleSide });
    const plate = new THREE.Mesh(new THREE.LatheGeometry([[0, .06], [2.3, .06], [2.65, .1], [2.98, .2], [3.04, .21]].map(([x, y]) => new THREE.Vector2(x, y)), 96), white); plate.receiveShadow = true; this.scene.add(plate);
    // The thin plate shadows itself badly, so a plain disc nobody sees casts for it.
    const caster = mesh(new THREE.CylinderGeometry(2.98, 2.6, .12, 64), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), true, false); caster.position.y = .06; this.scene.add(caster);
    this.base = this.bed(round());
    // A wet highlight along the rim, where the light comes from.
    const shine = new THREE.Mesh(new THREE.RingGeometry(EDGE - .5, EDGE - .33, 60, 1, 1.95, 1.0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: .62, depthWrite: false })), dab = new THREE.Mesh(new THREE.CircleGeometry(.085, 24).rotateX(-Math.PI / 2), shine.material);
    shine.position.y = dab.position.y = BASE + TALL + .012; dab.position.x = Math.cos(1.78) * (EDGE - .415); dab.position.z = -Math.sin(1.78) * (EDGE - .415); shine.renderOrder = dab.renderOrder = 6; this.shell.add(shine, dab);
    this.shell.renderOrder = 5; this.group.add(this.base, this.shell); this.scene.add(this.group);
    this.knife = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: .95, depthTest: false })); this.knife.renderOrder = 9; this.knife.visible = false; this.scene.add(this.knife);
    this.reset();
  }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { const n = cfg.cap - this.s.fruit.length; return { score: this.s.score, aside: n > 0 ? `Room for ${n} more fruit` : "No room left" }; }
  why() { return "The jelly is full"; }
  reset() { this.load(newSlice(newSeed())); }
  save() { return this.s; }
  load(s: unknown) {
    this.s = s as SliceState; this.clock.clear(); this.busy = false; this.from = this.blade = null; this.knife.visible = false; this.shell.visible = this.base.visible = true;
    [...this.bits.values(), ...this.seeds].forEach(b => b.o.removeFromParent()); this.halves.forEach(h => h.removeFromParent()); this.halves = []; this.bits.clear(); this.seeds = [];
    this.s.fruit.forEach(f => this.bits.set(f.id, this.make(f, 1))); this.sow();
  }
  /** The tinted underside, cut to the same outline as the jelly above it. */
  private bed(outline: THREE.Vector2[]) { const g = new THREE.ShapeGeometry(new THREE.Shape(outline)); g.rotateX(Math.PI / 2); const m = mesh(g, this.tint, false, true); m.position.y = BASE + .02; return m; }
  private make(f: Fruit, scale: number): Bit {
    const o = new THREE.Group(), k = this.kinds[f.kind]; o.add(mesh(k.g, k.m)); if (k.extra) o.add(mesh(...k.extra));
    o.position.set(f.x, MID, f.y); o.rotation.y = (f.id * 2.4) % 6.28; o.scale.setScalar(scale); this.group.add(o);
    return { f, o, size: new Spring(scale, scale, 300, 18), up: new Spring(0, 0, 300, 20), look: o.rotation.y };
  }
  private sow() { this.seeds = this.s.next.map(f => { const b = this.make(f, .01); b.size.to = .34; return b; }); }

  down(n: THREE.Vector2) { if (this.busy || this.s.over) return; this.from = this.hit(n, this.top).clone(); this.blade = null; }
  move(n: THREE.Vector2) {
    if (!this.from) return;
    const p = this.hit(n, this.top), dx = p.x - this.from.x, dy = p.z - this.from.z, long = Math.hypot(dx, dy), l = { x: this.from.x, y: this.from.z, dx, dy };
    this.blade = long > .55 && crosses(l) ? l : null; this.knife.visible = !!this.blade; const lit = new Set<number>();
    if (this.blade) {
      const free = frees(this.s, l); free.flat().forEach(f => lit.add(f.id));
      // The blade line spans the whole jelly, so you always see exactly where the cut will land.
      const t = -(l.x * dx + l.y * dy) / long ** 2, cx = l.x + dx * t, cy = l.y + dy * t, half = Math.sqrt(Math.max(.1, (EDGE + .25) ** 2 - cx * cx - cy * cy));
      this.knife.position.set(cx, BASE + TALL + .03, cy); this.knife.rotation.set(-Math.PI / 2, 0, -Math.atan2(dy, dx)); this.knife.scale.set(half * 2, lit.size ? .07 : .035, 1);
    }
    const was = [...this.bits.values()].filter(b => b.up.to).length;
    this.bits.forEach(b => { const on = lit.has(b.f.id); b.up.to = on ? .16 : 0; b.size.to = on ? 1.16 : 1; }); if (lit.size > was) sfx.stretch();
  }
  up(_: THREE.Vector2, cancelled: boolean) {
    const l = this.blade; this.from = this.blade = null; this.knife.visible = false; this.bits.forEach(b => { b.up.to = 0; b.size.to = 1; });
    if (cancelled || !l) return;
    const r = cut(this.s, l); if (!r) return;
    this.busy = true; sfx.slice(); this.shell.visible = this.base.visible = false;
    const len = Math.hypot(l.dx, l.dy), nx = l.dy / len, ny = -l.dx / len, any = r.points > 0;
    ([true, false] as const).forEach((which, i) => {
      const freed = r.freed[i], out = which ? 1 : -1, piece = new THREE.Group(), outline = clip(round(), l, which); if (outline.length < 3) return;
      const m = new THREE.Mesh(slab(outline), this.mat); m.renderOrder = 5; const bed = this.bed(outline); piece.add(m, bed); this.group.add(piece); this.halves.push(piece);
      freed.forEach(f => { const b = this.bits.get(f.id)!; this.bits.delete(f.id); piece.add(b.o); });
      const held = freed.length ? [] : [...this.bits.values()].filter(b => side(l, b.f) === which), end = () => { piece.removeFromParent(); m.geometry.dispose(); bed.geometry.dispose(); };
      if (freed.length) {
        this.clock.tween(calm ? .3 : .72, p => { const e = outCubic(Math.min(1, p * 1.25)); piece.position.set(nx * out * e * 1.5, Math.sin(Math.min(1, p) * Math.PI * .5) * 1.1, ny * out * e * 1.5); piece.scale.setScalar(Math.max(.001, 1 - Math.max(0, p - .45) ** 2 * 3.3)); }, .05, end);
        const mid = freed.reduce((v, f) => v.add(new THREE.Vector3(f.x, 0, f.y)), new THREE.Vector3()).divideScalar(freed.length);
        this.clock.after(.16, () => { sfx.free(freed.length, i * 2); this.pop(r.clean ? `Clean cut, +${r.points}` : `+${r.points}`, r.clean && i ? new THREE.Vector3(0, -9, 0) : mid.setY(1)); });
      } else this.clock.tween(.42, p => { const g = Math.sin(p * Math.PI) * .13 * out; piece.position.set(nx * g, 0, ny * g); held.forEach(b => b.o.position.set(b.f.x + nx * g, MID, b.f.y + ny * g)); }, 0, end);
    });
    if (!any) this.pop("Nothing came free", new THREE.Vector3(0, .8, 0));
    this.clock.after(.4, () => {
      this.halves.length = 0; this.shell.visible = this.base.visible = true; this.squash.x = .86; this.squash.v = 1.5; sfx.wobble();
      this.seeds.forEach(b => { b.size.to = 1; this.bits.set(b.f.id, b); }); this.sow(); this.busy = false; this.changed();
    });
  }
  protected tick(dt: number) {
    const q = calm ? 1 : this.squash.step(dt); this.group.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    for (const b of [...this.bits.values(), ...this.seeds]) { b.o.scale.setScalar(Math.max(.001, b.size.step(dt)) * FRUIT); b.o.position.y = MID + b.up.step(dt); if (!calm) b.o.rotation.y = b.look + Math.sin(this.time * .7 + b.f.id) * .06; }
  }
}
