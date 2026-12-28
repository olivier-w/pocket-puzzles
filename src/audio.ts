/** Every sound is synthesised, so nothing has to download. */
let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;
let muted = false;
try { muted = localStorage.getItem("muted") === "1"; } catch {}
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; try { localStorage.setItem("muted", muted ? "1" : "0"); } catch {} return muted; }

/** Browsers only allow audio after a touch, so call this from the first pointerdown. */
export function wake() {
  if (!ctx) {
    ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = .55; out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
}
function tone(f: number, dur: number, vol: number, type: OscillatorType = "sine", to = f, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
}
function hiss(f: number, dur: number, vol: number, q = 1.5) {
  if (!ctx || muted) return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; b.type = "bandpass"; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(b).connect(g).connect(out); s.start(t, Math.random() * .2, dur);
}
const SCALE = [0, 2, 4, 7, 9];
export const note = (i: number, base = 262) => base * 2 ** ((SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);
/** Phones that support it also get a buzz. iOS Safari does not; the native app would use Core Haptics. */
const buzz = (p: number | number[]) => { if (!muted) navigator.vibrate?.(p); };

export const sfx = {
  lift() { hiss(1800, .05, .1); buzz(4); },
  no() { tone(150, .12, .18, "sine", 110); },
  clay(size: number) { const f = [1500, 1050, 720][size - 1]; tone(f, .16, .16); tone(f * 2.71, .07, .08); hiss(f * 1.6, .03, .22); buzz(8); },
  chime(step: number) { const f = note(step, 523); [1, 2.76, 5.4].forEach((m, i) => tone(f * m, 1.7 / (i + 1), .22 / (i + 1))); tone(f * 1.5, 1.4, .08, "sine", f * 1.5, .09); buzz([12, 40, 22]); },
  plop() { tone(330, .13, .3, "sine", 760); hiss(900, .07, .08); buzz(8); },
  bloom(step: number) { const f = note(step, 330); tone(f, .7, .2, "triangle"); tone(f * 2, .9, .09); buzz(14); },
  metal(w: number) { const f = 940 / (1 + w * .28); [1, 2.32, 4.25].forEach((m, i) => tone(f * m, .5 / (i + 1), .13 / (i + 1))); buzz(8); },
  level(n: number) { for (let i = 0; i < n; i++) tone(note(i, 392), 1, .14, "triangle", note(i, 392), i * .07); buzz([10, 30, 10, 30, 24]); },
  crash() { for (let i = 0; i < 5; i++) tone(260 + Math.random() * 700, .4, .1, "triangle", 120, i * .06); hiss(500, .3, .3, .6); buzz([30, 30, 50]); },
  clack(i: number) { const f = note(i, 440); hiss(2400, .025, .5, .9); tone(f, .12, .2, "triangle"); tone(190, .05, .2); buzz(7); },
  stand() { hiss(1500, .03, .4, 1); tone(240, .06, .18); buzz(6); },
  slice() { hiss(3800, .09, .35, .7); tone(240, .22, .16, "sine", 120); buzz(6); },
  /** The blade reaching one more matching fruit. */
  ready(i: number) { tone(note(i, 392), .09, .09, "triangle"); buzz(4); },
  juice(i: number) { hiss(1300, .11, .4, .8); tone(note(i, 523), .26, .16, "sine", note(i, 523) * 1.02); tone(300, .09, .16, "sine", 130); buzz(9); },
  stretch() { tone(200, .07, .05, "triangle", 230); buzz(3); },
  fling(p: number) { tone(180, .22, .16 * p + .04, "triangle", 420 + 300 * p); buzz(10); },
  knock(v: number) { const g = Math.min(1, v / 6); tone(900, .06, .12 * g); hiss(3000, .02, .2 * g); buzz(4); },
  melt(b: number) { [0, 2, 4].slice(0, b + 1).forEach((n, i) => tone(note(n, 294), .8, .1, "sine", note(n, 294), i * .04)); buzz(12); },
  white(c: number) { [0, 2, 4, 5, 7].forEach((n, i) => tone(note(n + c, 392), 1.5, .11, "sine", note(n + c, 392), i * .03)); hiss(5000, .35, .12, .5); buzz([20, 30, 40]); },
  end() { [4, 2, 1, 0].forEach((n, i) => tone(note(n, 220), .7, .14, "triangle", note(n, 220), i * .13)); },
};
