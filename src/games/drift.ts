import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Body, Game, calm, matte, mesh, paint } from "../kit.ts";
import { sfx } from "../audio.ts";
import { dropPad, hexes, newDrift, preview, type DriftState, type Wave } from "../logic/drift.ts";
import { newSeed } from "../logic/rng.ts";

const GAP = 1, TRAY = new THREE.Vector3(0, .12, 3.55);
const at = (i: number) => new THREE.Vector3(GAP * (hexes[i].q + hexes[i].r / 2), 0, GAP * .87 * hexes[i].r);

const leafMap = (a: string, b: string) => paint(256, 256, c => {
  const g = c.createRadialGradient(128, 128, 6, 128, 128, 128); g.addColorStop(0, b); g.addColorStop(.75, a); g.addColorStop(1, b);
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.strokeStyle = b; c.globalAlpha = .55; c.lineWidth = 3;
  for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.283 + .22; c.beginPath(); c.moveTo(128, 128); c.quadraticCurveTo(128 + Math.cos(t + .1) * 70, 128 + Math.sin(t + .1) * 70, 128 + Math.cos(t) * 124, 128 + Math.sin(t) * 124); c.stroke(); }
});
function leaf(r: number) {
  const s = new THREE.Shape(), cut = .2; s.moveTo(0, 0); s.absarc(0, 0, r, cut, Math.PI * 2 - cut, false); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: true, bevelSize: .025, bevelThickness: .018, bevelSegments: 3, curveSegments: 40 });
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); uv.setXY(i, .5 + x / (2.15 * r), .5 + y / (2.15 * r)); }
  g.rotateX(-Math.PI / 2); g.computeVertexNormals(); return g;
}
/** Rings of petals: [count, length, lift in radians, base colour, tip colour]. */
type Ring = [number, number, number, string, string];
function flower(rings: Ring[], heart: string) {
  const parts: THREE.BufferGeometry[] = [];
  const tint = (g: THREE.BufferGeometry, f: (z: number) => THREE.Color) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) f(p.getZ(i)).toArray(c, i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
  rings.forEach(([n, len, up, base, tip], k) => {
    const a = new THREE.Color(base), b = new THREE.Color(tip);
    for (let i = 0; i < n; i++) {
      const g = new THREE.SphereGeometry(.5, 10, 8); g.scale(len * .44, len * .13, len); g.translate(0, 0, len * .5);
      const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const z = p.getZ(j) / len; p.setY(j, p.getY(j) + z * z * len * .3); }
      tint(g, z => a.clone().lerp(b, Math.min(1, Math.max(0, z / len)))); g.rotateX(-up); g.translate(0, .02, .03); g.rotateY((i / n) * 6.283 + k * .4); parts.push(g);
    }
  });
  const h = new THREE.SphereGeometry(.055, 12, 10); h.translate(0, .1, 0); parts.push(tint(h, () => new THREE.Color(heart)));
  const g = mergeGeometries(parts)!; g.computeVertexNormals(); return g;
}
/** Each step up is a clearly different silhouette, not just a new colour. */
const KINDS: { r: number; leaf: number; rings?: Ring[]; heart?: string }[] = [
  { r: 0.264, leaf: 0 },
  { r: 0.363, leaf: 0, rings: [[5, .24, 1.3, "#8fbf4a", "#ff9ec2"]], heart: "#ff9ec2" },
  { r: 0.407, leaf: 1, rings: [[7, .3, .45, "#ffffff", "#ffffff"], [5, .22, .95, "#fff3b8", "#ffffff"]], heart: "#ffc21a" },
  { r: 0.429, leaf: 1, rings: [[9, .35, .35, "#ffe3ee", "#ff5c9a"], [7, .27, .8, "#fff", "#ff86b4"]], heart: "#ffd23c" },
  { r: 0.44, leaf: 2, rings: [[10, .38, .28, "#ffb29a", "#f0341f"], [8, .31, .7, "#ffd0b8", "#ff5a36"], [6, .22, 1.1, "#ffe9c9", "#ff8a4a"]], heart: "#ffe07a" },
  { r: 0.451, leaf: 2, rings: [[12, .4, .25, "#fff6bd", "#ffc400"], [9, .32, .65, "#fffbe0", "#ffd838"], [7, .23, 1.05, "#fff", "#ffe97a"]], heart: "#e0761a" },
  { r: 0.462, leaf: 3, rings: [[14, .41, .2, "#dcc4ff", "#6a2bd9"], [11, .34, .55, "#eadcff", "#8f4bf0"], [8, .26, .95, "#fff", "#b98bff"]], heart: "#ffe25c" },
  { r: 0.484, leaf: 3 },
  { r: 0.484, leaf: 3, rings: [[16, .43, .2, "#fff", "#fff6d8"], [12, .36, .5, "#fff", "#ffeeb0"], [9, .28, .85, "#fff", "#ffe27a"], [6, .2, 1.2, "#fff", "#ffd23c"]], heart: "#ff8a00" },
];

const RIPPLES = 12;
const water = () => new THREE.ShaderMaterial({
  uniforms: { t: { value: 0 }, rip: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0)) } },
  vertexShader: `varying vec2 p; void main(){ vec4 w = modelMatrix*vec4(position,1.); p = w.xz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `
    varying vec2 p; uniform float t; uniform vec4 rip[${RIPPLES}];
    float wave(vec2 q){ return sin(q.x*1.7+t*.5+sin(q.y*1.3-t*.35)*1.4)+sin(q.y*2.1-t*.42+sin(q.x*1.1+t*.3)*1.6); }
    void main(){
      vec2 g = vec2(0.); float crest = 0.;
      for(int i=0;i<${RIPPLES};i++){ vec2 d=p-rip[i].xy; float l=length(d)+.001, a=t-rip[i].z; if(a<0.||a>2.6) continue;
        float x=l-a*2.3, e=exp(-abs(x)*4.5)*exp(-a*1.7)*rip[i].w; float s=sin(x*13.); g+=d/l*s*e; crest+=max(0.,cos(x*13.))*e; }
      float w = wave(p)*.25; float c = pow(1.-abs(wave(p*1.6+3.)*.5), 7.);
      vec3 col = mix(vec3(.004,.125,.135), vec3(.012,.27,.25), smoothstep(-.6,.7,w + p.y*-.08));
      col += vec3(.05,.17,.14)*c*.5;
      col += vec3(.5,.85,.72)*crest*.34 + vec3(.3,.6,.5)*max(0.,dot(g,normalize(vec2(-.6,-.8))))*.6;
      col -= vec3(.0,.05,.05)*max(0.,dot(g,normalize(vec2(.6,.8))));
      gl_FragColor = vec4(col*1.12,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

interface PadView { body: Body; tier: number; spin: number; look: THREE.Object3D }
export class Drift extends Game {
  id = "drift"; name = "Drift"; line = "Let ripples do the matching";
  rule = "Hold to see the ripple, let go to drop. Push matching pads together and they bloom.";
  ink = "#e9fff4"; paper = "#07423f";
  play = { x: 0, y: 0, z: .95, w: 5.3, h: 7.7, pitch: 1.08 };
  shelf = { x: 0, y: 0, z: 0, w: 6.2, h: 3.7, pitch: .82 };
  s: DriftState = newDrift(1);
  private water = water(); private views = new Map<number, PadView>(); private fading: PadView[] = []; private next: PadView[] = [];
  private leafMat = [["#8cc63e", "#5d9a2b"], ["#4fae4a", "#2d7d3a"], ["#2f9465", "#1b6a4c"], ["#a34a5e", "#6d2c45"]].map(([a, b]) => new THREE.MeshPhysicalMaterial({ map: leafMap(a, b), roughness: .5, clearcoat: .5, clearcoatRoughness: .35, envMapIntensity: .6 }));
  private petal = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .55, side: THREE.DoubleSide, sheen: .4, envMapIntensity: .5 });
  private leaves = KINDS.map(k => leaf(k.r)); private flowers = KINDS.map(k => k.rings && flower(k.rings, k.heart!));
  private dots: THREE.Mesh[] = []; private koi: { parts: THREE.Mesh[]; r: number; sp: number; ph: number }[] = [];
  private hover = -1; private busy = false; private rip = 0;
  private surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor() {
    super();
    this.light(-3.5, 8, -3, 3.1, "#e8fff6", "#0c5a50", 1);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), this.water); w.rotation.x = -Math.PI / 2; this.scene.add(w);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.ShadowMaterial({ opacity: .42, color: "#00211f" })); shade.rotation.x = -Math.PI / 2; shade.position.y = .012; shade.receiveShadow = true; this.scene.add(shade);
    hexes.forEach((_, i) => { const d = new THREE.Mesh(new THREE.CircleGeometry(.07, 24), new THREE.MeshBasicMaterial({ color: "#bff5dd", transparent: true, opacity: .4 })); d.rotation.x = -Math.PI / 2; d.position.copy(at(i)).setY(.014); this.scene.add(d); this.dots.push(d); });
    const fish = [["#ff6a2b", 2.1, .22, 0], ["#fff0dc", 1.35, -.28, 2.4], ["#ff8d3a", 2.9, .16, 4]] as const;
    for (const [c, r, sp, ph] of fish) {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color("#0a5a55").lerp(new THREE.Color(c), .42) });
      const parts = [.06, .085, .1, .11, .116, .118, .116, .11, .102, .092, .08, .067, .054, .042, .032, .045, .06, .07].map(k => { const o = new THREE.Mesh(new THREE.CircleGeometry(k, 20), m); o.rotation.x = -Math.PI / 2; o.position.y = .006; this.scene.add(o); return o; });
      this.koi.push({ parts, r, sp, ph });
    }
    this.reset();
  }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { return { score: this.s.score, aside: `${this.s.cells.filter(p => !p).length} open` }; }
  why() { return "The pond is full"; }
  reset() {
    const s = newDrift(newSeed());
    [[5, 1], [13, 2], [11, 1], [8, 3], [1, 2]].forEach(([i, tier]) => (s.cells[i] = { id: s.nextId++, tier })); s.top = 3;
    this.load(s);
  }
  save() { return this.s; }
  load(s: unknown) {
    this.s = s as DriftState; this.clock.clear(); this.busy = false; this.hover = -1;
    [...this.views.values(), ...this.fading, ...this.next].forEach(v => this.scene.remove(v.body.o)); this.views.clear(); this.fading = []; this.next = [];
    this.s.cells.forEach((p, i) => p && this.views.set(p.id, this.make(p.tier, at(i))));
    this.queue();
  }
  private dress(tier: number) {
    const g = new THREE.Group(), k = KINDS[tier - 1]; g.add(mesh(this.leaves[tier - 1], this.leafMat[k.leaf]));
    const f = this.flowers[tier - 1]; if (f) { const o = mesh(f, this.petal); o.position.y = .04; g.add(o); }
    if (tier === 8) g.add(frog());
    return g;
  }
  private make(tier: number, p: THREE.Vector3, scale = 1): PadView {
    const o = new THREE.Group(), look = this.dress(tier); o.add(look); look.rotation.y = Math.random() * 6; o.position.copy(p); this.scene.add(o);
    return { body: new Body(o, 170, 19, scale), tier, spin: Math.random() * 6, look };
  }
  private queue() {
    const spots = [TRAY, TRAY.clone().add(new THREE.Vector3(1.25, 0, .1)), TRAY.clone().add(new THREE.Vector3(2, 0, .15))], size = [1.15, .72, .5];
    while (this.next.length < 3) { const i = this.next.length, v = this.make(this.s.next[i], spots[2].clone().add(new THREE.Vector3(.8, 0, 0)), .01); this.next.push(v); }
    this.next.forEach((v, i) => { v.body.to.copy(spots[i]); v.body.size.to = size[i]; });
  }
  private splash(p: THREE.Vector3, power = 1) { (this.water.uniforms.rip.value as THREE.Vector4[])[this.rip++ % RIPPLES].set(p.x, p.z, this.time, power); }

  private cellAt(n: THREE.Vector2) {
    const p = this.hit(n, this.surface); let b = -1, d = .62;
    hexes.forEach((_, i) => { const q = at(i), l = Math.hypot(q.x - p.x, q.z - p.z); if (l < d) (d = l), (b = i); });
    return b;
  }
  down(n: THREE.Vector2) { this.move(n); }
  move(n: THREE.Vector2) {
    if (this.busy || this.s.over) return;
    const c = this.cellAt(n), h = c >= 0 && !this.s.cells[c] ? c : -1; if (h === this.hover) return;
    this.hover = h; this.rest();
    if (h < 0) { this.queue(); return; }
    this.next[0].body.to.copy(at(h)).setY(.42);
    // Neighbours lean the way they are about to go; twins that will bloom swell.
    const w = preview(this.s, h)!;
    for (const m of w.moves) if (!m.bump) {
      const v = this.views.get(m.id)!, a = at(m.from), b = at(m.to); v.body.to.copy(a).lerp(b, .24 / a.distanceTo(b));
      if (m.mergeInto !== undefined) { v.body.size.to = 1.12; const t = this.views.get(m.mergeInto); if (t) t.body.size.to = 1.12; }
    }
  }
  private rest() { this.s.cells.forEach((p, i) => { const v = p && this.views.get(p.id); if (v) { v.body.to.copy(at(i)); v.body.size.to = 1; } }); }
  up(_: THREE.Vector2, cancelled: boolean) {
    const c = this.hover; this.hover = -1; if (c < 0 || this.busy) return;
    if (cancelled) { this.rest(); this.queue(); return; }
    this.rest();
    const r = dropPad(this.s, c)!, v = this.next.shift()!; this.busy = true;
    this.views.set(r.id, v); v.body.to.copy(at(c)); v.body.size.to = 1; v.body.v.y = -3; sfx.plop(); this.queue();
    let when = .07;
    r.waves.forEach((w, i) => { this.clock.after(when, () => this.wave(w, i)); when += w.moves.length ? .27 : .08; });
    this.clock.after(when, () => { this.busy = false; this.rest(); if (this.s.over) this.changed(); });
    this.changed();
  }
  private wave(w: Wave, n: number) {
    this.splash(at(w.centre), 1 + n * .15);
    for (const m of w.moves) {
      const v = this.views.get(m.id); if (!v) continue;
      if (m.bump) { const d = at(m.from).sub(at(w.centre)).setY(0).normalize(); v.body.v.addScaledVector(d, 1.6); continue; }
      v.body.to.copy(at(m.to));
      if (m.mergeInto !== undefined) { this.views.delete(m.id); this.fading.push(v); this.clock.after(.13, () => (v.body.size.to = 0)); this.clock.after(.34, () => { this.scene.remove(v.body.o); this.fading.splice(this.fading.indexOf(v), 1); }); }
    }
    for (const b of w.blooms) this.clock.after(.15, () => {
      const v = this.views.get(b.id); if (!v) return;
      v.body.o.remove(v.look); v.look = this.dress(b.tier); v.tier = b.tier; v.body.o.add(v.look); v.body.size.x = .55; v.body.size.v = 9;
      sfx.bloom(b.tier + n); this.pop(`+${b.points}`, at(b.cell).setY(.5));
    });
  }
  protected tick(dt: number) {
    this.water.uniforms.t.value = this.time;
    const sway = (v: PadView, amp = 1) => { v.body.step(dt); if (!calm) { v.look.position.y = Math.sin(this.time * 1.3 + v.spin) * .012 * amp; v.look.rotation.z = Math.sin(this.time * .9 + v.spin) * .03 * amp; v.look.rotation.y += dt * .04 * Math.sin(v.spin); } };
    this.views.forEach(v => sway(v)); this.fading.forEach(v => sway(v)); this.next.forEach(v => sway(v, 1.6));
    this.dots.forEach((d, i) => { const m = d.material as THREE.MeshBasicMaterial; m.opacity += ((this.s.cells[i] ? 0 : i === this.hover ? .9 : .4) - m.opacity) * Math.min(1, dt * 12); d.scale.setScalar(i === this.hover ? 2.2 : 1); });
    if (!calm || this.time < .1) this.koi.forEach(k => k.parts.forEach((o, i) => { const a = this.time * k.sp + k.ph - Math.sign(k.sp) * i * .036 / k.r, r = k.r + Math.sin(this.time * 4 - i * .3) * .005 * i + Math.sin(a * 3) * .25; o.position.x = Math.cos(a) * r; o.position.z = Math.sin(a) * r * .9; }));
    if (!calm && Math.random() < dt * .16) this.splash(new THREE.Vector3((Math.random() - .5) * 6, 0, (Math.random() - .5) * 7), .35);
  }
}
function frog() {
  const g = new THREE.Group(), skin = matte("#b8e03a", { roughness: .4 }), dark = matte("#13251c", { roughness: .2 }), white = matte("#ffffff", { roughness: .3 });
  const ball = (r: number, x: number, y: number, z: number, m: THREE.Material, sx = 1, sy = 1, sz = 1) => { const o = mesh(new THREE.SphereGeometry(r, 20, 16), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); g.add(o); };
  ball(.24, 0, .17, 0, skin, 1, .72, 1.05); for (const s of [-1, 1]) { ball(.085, s * .11, .34, .1, skin); ball(.055, s * .115, .36, .145, white); ball(.032, s * .118, .365, .185, dark); ball(.12, s * .2, .09, -.06, skin, .7, .6, 1.3); ball(.05, s * .15, .05, .22, skin, 1.3, .5, 1.2); }
  return g;
}
