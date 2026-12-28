import * as THREE from "three";

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const outCubic = (t: number) => 1 - (1 - t) ** 3;
export const inQuad = (t: number) => t * t;
export const outBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/** A spring that keeps its velocity when retargeted, so any motion can be caught midway. */
export class Spring {
  v = 0;
  constructor(public x = 0, public to = x, public k = 260, public c = 24) {}
  step(dt: number) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * dt; this.x += this.v * dt; return this.x; }
  set(x: number) { this.x = this.to = x; this.v = 0; }
}
/** Three springs driving one object's position, with an optional scale spring. */
export class Body {
  to = new THREE.Vector3(); v = new THREE.Vector3(); size: Spring;
  constructor(public o: THREE.Object3D, public k = 320, public c = 27, scale = 1) { this.to.copy(o.position); this.size = new Spring(scale, scale, 380, 22); }
  step(dt: number) {
    const p = this.o.position;
    for (const a of ["x", "y", "z"] as const) { this.v[a] += ((this.to[a] - p[a]) * this.k - this.v[a] * this.c) * dt; p[a] += this.v[a] * dt; }
    this.o.scale.setScalar(Math.max(.0001, this.size.step(dt)));
  }
  jump(x: number, y: number, z: number) { this.to.set(x, y, z); this.o.position.copy(this.to); this.v.set(0, 0, 0); }
}
/** Delays and tweens on the game's own clock, so they pause with the game. */
export class Clock {
  private jobs: { t: number; dur: number; fn: (p: number) => void; end?: () => void }[] = [];
  after(delay: number, end: () => void) { this.jobs.push({ t: -delay, dur: 0, fn: () => {}, end }); }
  tween(dur: number, fn: (p: number) => void, delay = 0, end?: () => void) { this.jobs.push({ t: -delay, dur, fn, end }); }
  step(dt: number) {
    const now = this.jobs; this.jobs = [];
    for (const j of now) {
      j.t += dt;
      if (j.t < 0) { this.jobs.push(j); continue; }
      j.fn(j.dur ? clamp(j.t / j.dur) : 1);
      if (j.t >= j.dur) j.end?.(); else this.jobs.push(j);
    }
  }
  clear() { this.jobs = []; }
}
export interface View { x: number; y: number; z: number; w: number; h: number; pitch: number }
export interface Hud { score: number; aside: string }
export type Pop = (text: string, at: THREE.Vector3) => void;

export abstract class Game {
  abstract id: string; abstract name: string; abstract line: string; abstract rule: string;
  abstract ink: string; abstract paper: string;
  /** Raise this when the rules change enough that old saves and best scores no longer make sense. */
  rev = 1;
  /** What the camera must fit while playing, and the close crop used on the home screen. */
  abstract play: View; abstract shelf: View;
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(26, 1, .1, 80);
  clock = new Clock(); time = 0; touch = false;
  pop: Pop = () => {}; changed: () => void = () => {};
  private ray = new THREE.Raycaster();

  abstract readonly over: boolean;
  abstract hud(): Hud; abstract why(): string; abstract turns(): number;
  abstract reset(): void; abstract save(): unknown; abstract load(s: unknown): void;
  abstract down(ndc: THREE.Vector2): void; abstract move(ndc: THREE.Vector2): void; abstract up(ndc: THREE.Vector2, cancelled: boolean): void;
  protected abstract tick(dt: number): void;

  step(dt: number) { this.time += dt; this.clock.step(dt); this.tick(dt); }

  /** k runs from 0 (home band) to 1 (playing). */
  frame(aspect: number, k: number) {
    const a = this.shelf, b = this.play, m = (f: keyof View) => lerp(a[f], b[f], k), c = this.camera;
    const tan = Math.tan((c.fov * Math.PI) / 360), pitch = m("pitch");
    // On the shelf, fill the band; in play, fit everything.
    const byW = a.w / (2 * tan * aspect), byH = a.h / (2 * tan), fill = Math.max(Math.min(byW, byH), Math.max(byW, byH) * .42), fit = Math.max(b.w / (2 * tan * aspect), b.h / (2 * tan));
    const d = lerp(fill, fit, k), wide = aspect > 1 ? 1 : 0;
    const tx = m("x") - (1 - k) * wide * d * tan * aspect * .5, ty = m("y"), tz = m("z") + (1 - k) * (1 - wide) * d * tan * .42 * Math.sin(pitch);
    c.position.set(tx, ty + Math.sin(pitch) * d, tz + Math.cos(pitch) * d);
    c.lookAt(tx, ty, tz); c.aspect = aspect; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  protected hit(ndc: THREE.Vector2, plane: THREE.Plane, into = new THREE.Vector3()) {
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(plane, into) ?? into.set(99, 0, 99);
  }
  protected light(x: number, y: number, z: number, power: number, sky: string, ground: string, ambient: number, reach = 5) {
    const sun = new THREE.DirectionalLight("#fff3e0", power);
    sun.position.set(x, y, z); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: .5, far: 30 });
    sun.shadow.radius = 5; sun.shadow.normalBias = .02;
    this.scene.add(sun, sun.target, new THREE.HemisphereLight(sky, ground, ambient));
    return sun;
  }
}
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true, receive = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = receive; return o; };
export const matte = (color: string, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: .95, envMapIntensity: .25, ...more });
export function floor(color: string, y = 0) { const f = mesh(new THREE.PlaneGeometry(70, 70), matte(color, { envMapIntensity: 0 }), false); f.rotation.x = -Math.PI / 2; f.position.y = y; return f; }
export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
