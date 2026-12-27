import * as THREE from "three";
import { Game, Spring, calm, clamp, mesh, outCubic, paint } from "../kit.ts";
import { sfx } from "../audio.ts";
import { cfg, DISH, fling, newGlow, OR, settle, STEP, still, tick, type GlowState, type Orb } from "../logic/glow.ts";
import { newSeed } from "../logic/rng.ts";

/** Light adds up: these are the true sums of the three primaries. */
const LIGHT = [0, 0xff2a1f, 0x18e04a, 0xffd400, 0x2f5bff, 0xff2fd0, 0x19e0ff, 0xffffff].map(c => new THREE.Color(c)), Y = .3;
const halo = () => paint(256, 256, c => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); for (let i = 0; i <= 12; i++) { const t = i / 12; g.addColorStop(t, `rgba(255,255,255,${(.95 * (1 - t) ** 2.4).toFixed(3)})`); } c.fillStyle = g; c.fillRect(0, 0, 256, 256); });
const arc = (i: number) => { const g = new THREE.RingGeometry(.115, .2, 18, 1, i * 2.0944 + .16 + Math.PI / 2, 2.0944 - .32); g.rotateX(-Math.PI / 2); return g; };

interface Ball { o: THREE.Group; glass: THREE.ShaderMaterial; pool: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; arcs: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[]; color: THREE.Color; mask: number; size: Spring; lit: number; seed: number }
export class Glow extends Game {
  id = "glow"; name = "Glow"; line = "Fling colours into white light";
  rule = "Pull an orb back and let go. Orbs that share no colour melt together; fill all three slots to make white.";
  ink = "#f6edff"; paper = "#2c1b4a";
  play = { x: 0, y: 0, z: .1, w: 5.75, h: 7.8, pitch: 1.2 }; shelf = { x: 0, y: .2, z: 0, w: 6.2, h: 3.3, pitch: .8 };
  s: GlowState = newGlow(1);
  private map = halo(); private ball = new THREE.SphereGeometry(OR, 36, 26); private sheet = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); private rings = [0, 1, 2].map(arc);
  private balls = new Map<number, Ball>(); private fading: Ball[] = []; private soon: THREE.Group[] = []; private dots: THREE.Mesh[] = []; private saved: GlowState = this.s;
  private held: Orb | null = null; private pull = new THREE.Vector2(); private moving = false; private owed = 0; private flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), -Y);

  constructor() {
    super();
    this.scene.background = new THREE.Color("#150b2a");
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#150b2a" })); ground.position.y = -.02; this.scene.add(ground);
    const dish = new THREE.Mesh(new THREE.CircleGeometry(DISH + .06, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#241443" })); this.scene.add(dish);
    const rim = mesh(new THREE.TorusGeometry(DISH + .09, .075, 18, 120).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: "#6a4fa0", roughness: .25, metalness: .7, clearcoat: 1 }), false); rim.position.y = .06; this.scene.add(rim, new THREE.HemisphereLight("#cdb8ff", "#2b1650", 2.2));
    for (let i = 0; i < 26; i++) { const d = new THREE.Mesh(new THREE.CircleGeometry(.045, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthTest: false })); d.visible = false; d.renderOrder = 6; this.scene.add(d); this.dots.push(d); }
    this.reset();
  }
  get over() { return this.s.over; }
  turns() { return this.s.turns; }
  hud() { const n = cfg.cap - this.s.orbs.length; return { score: this.s.score, aside: n > 0 ? `Room for ${n} more` : "Dish full, clear some now" }; }
  why() { return "The dish overflowed"; }
  reset() { this.load(newGlow(newSeed())); }
  /** Mid-shot, the save is the moment before it, so a resumed game is always at rest. */
  save() { return this.moving ? this.saved : this.s; }
  load(s: unknown) {
    this.s = s as GlowState; this.saved = structuredClone(this.s); this.clock.clear(); this.moving = false; this.held = null; this.dots.forEach(d => (d.visible = false));
    [...this.balls.values(), ...this.fading].forEach(b => this.drop(b)); this.balls.clear(); this.fading = [];
    this.s.orbs.forEach(o => this.balls.set(o.id, this.make(o))); this.herald();
  }
  private glowSheet(color: THREE.Color, size: number, opacity: number) {
    const m = new THREE.Mesh(this.sheet, new THREE.MeshBasicMaterial({ map: this.map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.scale.setScalar(size); m.renderOrder = 1; return m;
  }
  private make(q: Orb, size = 1): Ball {
    const o = new THREE.Group(), color = LIGHT[q.mask].clone();
    const glass = new THREE.ShaderMaterial({
      uniforms: { c: { value: color }, k: { value: 1 } }, toneMapped: false,
      vertexShader: `varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }`,
      fragmentShader: `uniform vec3 c; uniform float k; varying vec3 n; varying vec3 v; void main(){ float f = max(0., dot(n, v)); vec3 col = c*(.34+.5*pow(f,1.5)) + c*pow(1.-f,2.2)*.95 + vec3(1.)*pow(f,14.)*.16; float s = max(0., dot(n, normalize(vec3(-.45,.75,.5)))); col += vec3(1.)*(smoothstep(.955,.985,s)*.85); gl_FragColor = vec4(col*k,1.);
        #include <colorspace_fragment>
      }`,
    });
    const b = new THREE.Mesh(this.ball, glass); b.renderOrder = 3; o.add(b);
    const arcs = this.rings.map((g, i) => { const a = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, toneMapped: false })); a.position.y = OR * .8; a.renderOrder = 4; o.add(a); void i; return a; });
    const pool = this.glowSheet(color, 3, .62) as Ball["pool"]; pool.position.y = .012; o.position.set(q.x, Y, q.y); this.scene.add(o, pool);
    const ball: Ball = { o, glass, pool, arcs, color, mask: q.mask, size: new Spring(size, 1, 260, 15), lit: 1, seed: q.id * 1.7 }; this.slots(ball); return ball;
  }
  /** Three slots on top of every orb say what it holds, so colour is never the only cue. */
  private slots(b: Ball) { b.arcs.forEach((a, i) => { const on = b.mask & (1 << i); a.material.color.set(on ? "#ffffff" : "#0d0620"); a.material.opacity = on ? .96 : .42; }); }
  private drop(b: Ball) { this.scene.remove(b.o, b.pool); b.glass.dispose(); b.pool.material.dispose(); b.arcs.forEach(a => a.material.dispose()); }
  private herald() {
    this.soon.forEach(g => this.scene.remove(g));
    this.soon = this.s.next.map(n => { const g = new THREE.Group(), ring = new THREE.Mesh(new THREE.RingGeometry(OR * .82, OR * .92, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: LIGHT[n.mask], transparent: true, opacity: .75, toneMapped: false })), i = [1, 2, 4].indexOf(n.mask), a = new THREE.Mesh(this.rings[i], ring.material); g.add(ring, a); g.position.set(n.x, .03, n.y); this.scene.add(g); return g; });
  }
  down(n: THREE.Vector2) {
    if (this.moving || this.s.over) return;
    const p = this.hit(n, this.flat); let d = .75; this.held = null;
    for (const o of this.s.orbs) { const l = Math.hypot(o.x - p.x, o.y - p.z); if (l < d) (d = l), (this.held = o); }
    this.pull.set(0, 0); if (this.held) sfx.lift();
  }
  move(n: THREE.Vector2) {
    const o = this.held; if (!o) return;
    const p = this.hit(n, this.flat); this.pull.set(o.x - p.x, o.y - p.z).divideScalar(1.7); if (this.pull.length() > 1) this.pull.normalize(); this.aim();
  }
  /** Runs the real rules ahead to the first thing the orb touches, and dots the way there. */
  private aim() {
    this.dots.forEach(d => (d.visible = false)); if (!this.held || this.pull.length() < .14) return;
    const c = structuredClone(this.s), o = c.orbs.find(q => q.id === this.held!.id)!; fling(c, o.id, this.pull.x, this.pull.y); const path: [number, number][] = [];
    for (let i = 0; i < 260 && (o.vx || o.vy); i++) { if (tick(c).some(e => e.type !== "wall" || e.orb.id !== o.id)) break; path.push([o.x, o.y]); }
    let far = 0, k = 0; for (let i = 1; i < path.length && k < this.dots.length; i++) { far += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); if (far >= .2 * (k + 1) + .24) { const d = this.dots[k++]; d.visible = true; d.position.set(path[i][0], Y, path[i][1]); (d.material as THREE.MeshBasicMaterial).opacity = .95 - k * .028; } }
  }
  up(_: THREE.Vector2, cancelled: boolean) {
    const o = this.held; this.held = null; this.dots.forEach(d => (d.visible = false)); if (!o || cancelled || this.pull.length() < .14) return;
    this.saved = structuredClone(this.s); if (!fling(this.s, o.id, this.pull.x, this.pull.y)) return; this.moving = true; this.owed = 0; sfx.fling(this.pull.length());
  }
  private advance(dt: number) {
    this.owed += dt;
    while (this.owed >= STEP && this.moving) {
      this.owed -= STEP;
      for (const e of tick(this.s)) {
        const b = this.balls.get(e.orb.id);
        if (e.type === "knock") sfx.knock(e.speed);
        else if (e.type === "wall") sfx.knock(e.speed * .5);
        else if (e.type === "melt") {
          const g = this.balls.get(e.gone.id); if (g) { this.balls.delete(e.gone.id); this.fading.push(g); g.size.to = 0; this.clock.after(.25, () => { this.drop(g); this.fading.splice(this.fading.indexOf(g), 1); }); }
          if (b) { b.mask = e.orb.mask; this.slots(b); b.size.x = 1.25; b.size.v = 3; b.lit = 2.1; } if (e.orb.mask !== 7) sfx.melt(1);
        } else if (b) this.burst(b, e.orb, e.points, e.chain);
      }
      if (still(this.s)) { this.moving = false; settle(this.s); this.s.orbs.forEach(o => { if (!this.balls.has(o.id)) this.balls.set(o.id, this.make(o, .05)); }); this.herald(); sfx.stretch(); this.changed(); }
    }
  }
  private burst(b: Ball, at: Orb, points: number, chain: number) {
    this.balls.delete(at.id); this.fading.push(b); b.color.set("#ffffff"); b.o.position.set(at.x, Y, at.y); sfx.white(chain); this.pop(chain > 1 ? `${chain} in a row, +${points}` : `+${points}`, new THREE.Vector3(at.x, .9, at.y));
    this.clock.tween(.4, p => { b.size.set(1 + p * .5 - p * p * 1.5 + .001); }, 0, () => { this.drop(b); this.fading.splice(this.fading.indexOf(b), 1); });
    const flash = this.glowSheet(new THREE.Color("#fff6e8"), 1, 1); flash.position.set(at.x, .02, at.y); this.scene.add(flash); const fm = flash.material as THREE.MeshBasicMaterial;
    this.clock.tween(.75, p => { flash.scale.setScalar(2 + outCubic(p) * (calm ? 3 : 8)); fm.opacity = (1 - p) ** 1.6 * (calm ? .5 : 1); }, 0, () => { this.scene.remove(flash); fm.dispose(); });
    const ring = new THREE.Mesh(new THREE.RingGeometry(.94, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, toneMapped: false })); ring.position.set(at.x, .05, at.y); this.scene.add(ring);
    this.clock.tween(.5, p => { ring.scale.setScalar(.3 + outCubic(p) * cfg.reach); ring.material.opacity = 1 - p; }, 0, () => { this.scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
    // The white light splits back into its colours as it leaves.
    if (!calm) for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, s = this.glowSheet(LIGHT[[1, 3, 2, 6, 4, 5][i % 6]], .5, 1), far = 1.6 + (i % 3) * .5; s.position.set(at.x, Y, at.y); this.scene.add(s); const m = s.material as THREE.MeshBasicMaterial; this.clock.tween(.8, p => { const e = outCubic(p); s.position.set(at.x + Math.cos(a) * far * e, Y + Math.sin(p * 3.14) * .5, at.y + Math.sin(a) * far * e); m.opacity = 1 - p; }, .03, () => { this.scene.remove(s); m.dispose(); }); }
  }
  protected tick(dt: number) {
    if (this.moving) this.advance(dt);
    const ease = Math.min(1, dt * 14);
    for (const o of this.s.orbs) { const b = this.balls.get(o.id); if (!b) continue; const h = o === this.held, back = h ? .32 : 0; b.o.position.set(o.x - this.pull.x * back, Y, o.y - this.pull.y * back); b.color.lerp(LIGHT[b.mask], ease); const mate = this.held && !h ? (o.mask & this.held.mask ? .5 : 1.3) : 1; b.lit += (mate - b.lit) * ease; }
    for (const b of [...this.balls.values(), ...this.fading]) { const z = Math.max(.001, b.size.step(dt)), breathe = calm ? 1 : 1 + Math.sin(this.time * 1.6 + b.seed) * .06; b.o.scale.setScalar(z); b.pool.position.x = b.o.position.x; b.pool.position.z = b.o.position.z; b.pool.scale.setScalar(3.1 * z * (.85 + .15 * b.lit)); b.pool.material.opacity = clamp(.62 * b.lit * breathe); b.glass.uniforms.k.value = .55 + .45 * Math.min(1.25, b.lit); }
    this.soon.forEach((g, i) => g.scale.setScalar(calm ? 1 : 1 + Math.sin(this.time * 2.4 + i) * .07));
  }
}
