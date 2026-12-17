// MP-1 Motion Pilot (owner 2026-12-17: "Build MP-1", mockup tests/browser/mockups-mp1.html; Cartoon Animator 5.2's Motion Pilot: puppet a
// character or any object with the mouse). The core: the panel's settings (① Transform ② Wave ③ Motion ④ Flock + ⚙ Puppet Settings), the
// per-frame simulator that turns the cursor into the object's place / turn / size / facing / motion frame, and the take -> ONE motion
// clip ("🕹 Pilot take N", core/motionClips.ts) on the object's 🎥 Motion row. No UI here (ui/motionPilot.tsx runs it live).
import type { Key } from "./anim";
import type { Id, Scene } from "./types";
import { byTime, mclipsOf, mend, newMClipId, putMClips, type MClip } from "./motionClips";

export type PFace = "off" | "flip" | "turn";
export interface PilotOpts {
  // ① Transform
  moveX: boolean; moveY: boolean; moveZ: boolean; strength: number;      // strength in % (100 = glued to the cursor's travel)
  rot: boolean; rotLimit: number;      // follow the cursor's direction, angle limit in degrees (180 = points fully along the path)
  spd: boolean; spdMin: number; spdMax: number;      // scale by the cursor's speed: % at rest .. % at full speed
  face: PFace; faceLeft: boolean;      // Flip = mirrored when the cursor goes the other way, Turn = over a few frames; faceLeft = the art is drawn facing left
  // ② Wave (on top)
  wY: boolean; wY0: number; wY1: number; wR: boolean; wR0: number; wR1: number; wS: boolean; wS0: number; wS1: number; wLen: number; wSpeed: boolean;
  // ③ Motion (a library motion / an FFD clip blended in)
  motion: boolean; mId: string | null; mName: string; mKind: "lib" | "ffd"; mBlend: boolean; inPlace: boolean; trig: "move" | "click"; mSpeed: number; reverse: boolean; click: "play" | "loop";
  // ④ Flock
  flock: boolean; leader: Id | null; members: Id[]; delay: "none" | "uniform" | "random"; delayF: number;
}
export const PILOT_DEFAULT: PilotOpts = {
  moveX: true, moveY: true, moveZ: false, strength: 100, rot: false, rotLimit: 45, spd: false, spdMin: 90, spdMax: 120, face: "off", faceLeft: false,
  wY: false, wY0: -20, wY1: 20, wR: false, wR0: -8, wR1: 8, wS: false, wS0: 95, wS1: 105, wLen: 24, wSpeed: false,
  motion: false, mId: null, mName: "", mKind: "lib", mBlend: true, inPlace: true, trig: "move", mSpeed: 3, reverse: false, click: "play",
  flock: false, leader: null, members: [], delay: "uniform", delayF: 6,
};
export interface PuppetSet { lazy: number; start: "object" | "center"; blend: boolean; opt: "off" | "smooth" | "strong"; half: boolean }
export const PUPPET_DEFAULT: PuppetSet = { lazy: 35, start: "object", blend: true, opt: "smooth", half: false };

// the templates: one click fills the sections (motion = a library motion's id, for characters)
export interface PTemplate { id: string; name: string; note: string; o: Partial<PilotOpts>; set?: Partial<PuppetSet>; motion?: [string, string] }
const OFF: Partial<PilotOpts> = { moveX: true, moveY: false, moveZ: false, strength: 100, rot: false, spd: false, face: "off", wY: false, wR: false, wS: false, wSpeed: false, motion: false, trig: "move", mSpeed: 3, reverse: false, inPlace: true, mBlend: true };
export const PILOT_TEMPLATES: PTemplate[] = [
  { id: "walk", name: "Walk under the cursor", note: "X only, Flip, the Walk's frames follow the mouse", o: { ...OFF, face: "flip", motion: true }, motion: ["walk", "Walk"], set: { lazy: 35 } },
  { id: "run", name: "Run under the cursor", note: "as Walk, with Run at speed 5", o: { ...OFF, face: "flip", motion: true, mSpeed: 5 }, motion: ["run", "Run"], set: { lazy: 20 } },
  { id: "fly", name: "Fly anywhere", note: "X + Y, the nose follows the path, a flutter on top", o: { ...OFF, moveY: true, rot: true, rotLimit: 45, face: "flip", wY: true, wY0: -12, wY1: 12, wLen: 10, wSpeed: true }, set: { lazy: 25 } },
  { id: "balloon", name: "Float like a balloon", note: "X + Y, slow follow, it sways", o: { ...OFF, moveY: true, rot: true, rotLimit: 20, wR: true, wR0: -6, wR1: 6, wY: true, wY0: -8, wY1: 8, wLen: 48 }, set: { lazy: 60 } },
  { id: "hop", name: "Hop", note: "X only, Flip, a click plays the Jump", o: { ...OFF, face: "flip", motion: true, trig: "click", click: "play" }, motion: ["jump", "Jump"], set: { lazy: 30 } },
  { id: "swim", name: "Swim", note: "X + Y, the nose follows the path, a slow sway", o: { ...OFF, moveY: true, rot: true, rotLimit: 60, face: "flip", wR: true, wR0: -10, wR1: 10, wLen: 20, wSpeed: true }, set: { lazy: 45 } },
  { id: "shake", name: "Shake / nervous", note: "a small fast wave, it stays where it is", o: { ...OFF, moveX: false, wY: true, wY0: -4, wY1: 4, wR: true, wR0: -3, wR1: 3, wLen: 4 }, set: { lazy: 0 } },
  { id: "flock", name: "Follow the leader", note: "X + Y, Flock on with a uniform delay", o: { ...OFF, moveY: true, rot: true, rotLimit: 45, wY: true, wY0: -12, wY1: 12, wLen: 10, wSpeed: true, flock: true, delay: "uniform", delayF: 6 }, set: { lazy: 25 } },
];

// ---- the simulator: one object, one step per timeline frame ----
export interface PIn { x: number; y: number; wheel: number; click: boolean }      // the cursor (the object's parent space), wheel notches so far, a click this frame
export interface PStart { x: number; y: number; rot: number; sx: number; sy: number; view?: number; flipSx: boolean; side?: number }      // flipSx = it mirrors by its size (objects); a rig turns its view instead (side = its side-view angle)
export interface PMotion { len: number; travel: number; tx?: number[]; raw?: number[] }      // the motion's own frames, how far one own frame moves it along the ground (0 = it stays); tx = how far it has gone at each own frame (0..len, never less), raw = where its body is at each own frame (signed, as baked: the feet stay planted when the body follows it)
// along a motion's ground travel: how far at own time u (loops add up), and the own time at a distance (the inverse)
export function travelAt(M: PMotion, u: number): number {
  const L = Math.max(1, M.len), k = Math.floor(u / L), r = u - k * L, tx = M.tx;
  if (!tx || tx.length < 2) return u * M.travel;
  const tot = tx[tx.length - 1], i = Math.min(tx.length - 2, Math.floor(r)), w = r - i; return k * tot + tx[i] + (tx[i + 1] - tx[i]) * w;
}
// where the motion's body is at own time u (signed; a pass adds its whole travel; u < 0 = played backward)
export function bodyAt(M: PMotion, u: number): number {
  const raw = M.raw; if (!raw || raw.length < 2) return 0;
  const sg = u < 0 ? -1 : 1, a = Math.abs(u), L = Math.max(1, M.len), k = Math.floor(a / L), r = a - k * L, i = Math.min(raw.length - 2, Math.floor(r)), w = r - i;
  return sg * (k * raw[raw.length - 1] + raw[i] + (raw[i + 1] - raw[i]) * w);
}
export function timeAt(M: PMotion, d: number): number {
  const L = Math.max(1, M.len), tx = M.tx;
  if (!tx || tx.length < 2 || tx[tx.length - 1] < 1e-6) return M.travel > 1e-6 ? d / M.travel : 0;
  const tot = tx[tx.length - 1], k = Math.floor(d / tot), r = d - k * tot; let i = 0; while (i < tx.length - 2 && tx[i + 1] < r) i++;
  const span = tx[i + 1] - tx[i]; return k * L + i + (span > 1e-9 ? (r - tx[i]) / span : 0);
}
export interface PEnv { fps: number; ref: number; anchor: [number, number]; motion?: PMotion | null }      // ref = the frame's height (speeds are measured against it)
export interface PState { s: PStart; face0: 1 | -1; wx: number | null; x: number; y: number; vx: number; vy: number; dir: 1 | -1; dc: number; tp: number; r: number; head: number; z: number; ss: number; ph: number; ww: number; mu: number; mw: number; mt: number; mplay: boolean; idle: number; n: number }
export interface POut { x: number; y: number; rot: number; sx: number; sy: number; view?: number; dir: 1 | -1; tp: number; mu: number; mk: number; mw: number }
export const TURN_FRAMES = 6;
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), DEG = 180 / Math.PI;
export function pilotStart(s: PStart, o: PilotOpts): PState {
  const face0: 1 | -1 = s.flipSx ? ((s.sx < 0 ? -1 : 1) * (o.faceLeft ? -1 : 1) as 1 | -1) : (s.view ?? 0) < 0 ? -1 : 1;
  return { s, face0, wx: null, x: s.x, y: s.y, vx: 0, vy: 0, dir: face0, dc: 0, tp: face0, r: 0, head: 0, z: 1, ss: 1, ph: 0, ww: 0, mu: 0, mw: o.mBlend ? 0 : 1, mt: 0, mplay: false, idle: 99, n: 0 };
}
export function pilotStep(st: PState, o: PilotOpts, set: PuppetSet, inp: PIn, env: PEnv): POut {
  const s = st.s, fps = env.fps, dt = 1 / fps, k = o.strength / 100;
  const tx = o.moveX ? s.x + (inp.x - env.anchor[0]) * k : s.x, ty = o.moveY ? s.y + (inp.y - env.anchor[1]) * k : s.y;
  const tau = Math.pow(cl(set.lazy, 0, 100) / 100, 2) * 1.2, a = tau > 1e-4 ? 1 - Math.exp(-dt / tau) : 1, px = st.x, py = st.y;      // Lazy Mouse: 0 = glued, 100 = about 1.2 s behind
  st.x += (tx - st.x) * a; st.y += (ty - st.y) * a;
  const dx = st.x - px, dy = st.y - py; st.vx += (dx - st.vx) * 0.5; st.vy += (dy - st.vy) * 0.5;
  const sp = Math.hypot(st.vx, st.vy) * fps, fast = cl(sp / (env.ref * 1.5), 0, 1), slow = env.ref * 0.04;      // units a second; "fast" = 1.5 frame heights a second
  st.idle = Math.hypot(dx, dy) * fps > slow ? 0 : st.idle + 1; st.n++;
  // which way it faces: the cursor's left / right travel (two frames the same way before it turns - no jitter)
  if (o.face !== "off") { const want = st.vx * fps > slow ? 1 : st.vx * fps < -slow ? -1 : 0; if (want && want !== st.dir) { if (++st.dc >= 2) { st.dir = want as 1 | -1; st.dc = 0; } } else st.dc = 0; }
  if (o.face === "turn") st.tp = st.tp < st.dir ? Math.min(st.dir, st.tp + 2 / TURN_FRAMES) : Math.max(st.dir, st.tp - 2 / TURN_FRAMES); else st.tp = st.dir;
  // rotate: along the path (Flip / Turn: nose up / down), a lean toward where it goes (Off), or the full heading (limit 180, Off)
  let rt = 0;
  if (o.rot) {
    const moving = cl(sp / (env.ref * 0.15), 0, 1), lim = cl(o.rotLimit, 0, 180);
    if (o.face === "off" && lim >= 180) { if (moving > 0.3) { let h = Math.atan2(st.vy, st.vx) * DEG - (o.faceLeft ? 180 : 0); while (h - st.head > 180) h -= 360; while (h - st.head < -180) h += 360; st.head = h; } rt = st.head; }
    else if (o.face === "off") rt = lim * cl((st.vx * fps) / (env.ref * 1.5), -1, 1);
    else rt = cl(Math.atan2(st.vy, Math.abs(st.vx)) * DEG, -lim, lim) * st.dir * moving;
  }
  st.r += (rt - st.r) * 0.3;
  // size: Move Z (the wheel) and the cursor's speed
  if (o.moveZ) st.z += (cl(Math.exp(inp.wheel * 0.1), 0.1, 10) - st.z) * 0.35;
  let sc = st.z; if (o.spd) { st.ss += ((o.spdMin + (o.spdMax - o.spdMin) * fast) / 100 - st.ss) * 0.25; sc *= st.ss; }
  // wave on top (it eases in over the first frames)
  st.ww = Math.min(1, st.ww + 1 / 8); st.ph += ((2 * Math.PI) / Math.max(2, o.wLen)) * (o.wSpeed ? cl(sp / (env.ref * 0.5), 0, 3) : 1);
  const wave = (on: boolean, a0: number, a1: number, ph: number, rest: number) => (on ? rest + ((a0 + a1) / 2 + ((a1 - a0) / 2) * Math.sin(st.ph + ph) - rest) * st.ww : rest);
  const wy = wave(o.wY, o.wY0, o.wY1, 0, 0), wr = wave(o.wR, o.wR0, o.wR1, Math.PI / 2, 0), ws = wave(o.wS, o.wS0, o.wS1, 0, 100) / 100;
  // motion: its own frame follows the mouse's travel (Speed 3 = the feet keep up with the ground) or plays on a click
  let mk = 0, mu = 0; const M = o.motion ? env.motion : null;
  if (M) {
    const rate = Math.max(0.1, o.mSpeed) / 3, L = Math.max(1, M.len); let active = false;
    if (o.trig === "move") {
      const dist = o.moveY ? Math.hypot(dx, dy) : Math.abs(dx); let sg = o.face === "off" && Math.abs(dx) > 1e-6 ? (dx * st.face0 >= 0 ? 1 : -1) : 1; if (o.reverse) sg = -sg;
      const step = M.travel > 1e-3 ? timeAt(M, Math.max(0, travelAt(M, Math.abs(st.mu)) + dist * rate)) - Math.abs(st.mu) : st.idle < 3 ? rate : 0;      // Speed 3 = the feet keep up with the ground exactly
      const u0 = st.mu; st.mu += Math.min(step, L / 3) * sg; active = st.idle < 3;
      // walking along the ground (Move X only): the body goes where the motion's own steps put it - the standing foot stays planted
      if (M.raw && M.travel > 1e-3 && o.moveX && !o.moveY) { st.wx = (st.wx ?? s.x) + bodyAt(M, st.mu) - bodyAt(M, u0); }
    } else {
      if (inp.click) { if (o.click === "play") { st.mplay = true; st.mt = 0; } else st.mplay = !st.mplay; }
      if (st.mplay) { st.mt += rate; if (o.click === "play" && st.mt >= L) { st.mt = L; st.mplay = false; } }
      st.mu = o.reverse ? L - st.mt : st.mt; active = st.mplay;
    }
    st.mw = o.mBlend ? st.mw + ((active ? 1 : 0) - st.mw) * (active ? 0.35 : 0.12) : 1;
    if (o.trig === "click" && o.click === "play") { mu = cl(st.mu, 0, L); }
    else { mk = Math.floor(st.mu / L + 1e-9); mu = st.mu - mk * L; }
  }
  const flip = s.flipSx ? st.tp * st.face0 : 1, P = o.face === "turn" ? 90 : s.side ?? 90;
  return { x: st.wx ?? st.x, y: st.y + wy, rot: s.rot + st.r + wr, sx: s.sx * sc * ws * flip, sy: s.sy * sc * ws, ...(s.flipSx || o.face === "off" ? {} : { view: P * st.tp }), dir: st.dir, tp: st.tp, mu, mk, mw: M ? st.mw : 0 };
}
// the flock: how many frames each member is behind the leader (leader first = 0)
export function flockDelays(n: number, how: PilotOpts["delay"], frames: number): number[] {
  const out = [0]; let seed = 7;
  for (let i = 1; i < n; i++) { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; out.push(how === "none" ? 0 : how === "uniform" ? i * Math.max(0, Math.round(frames)) : Math.round(Math.max(1, frames) * (0.5 + 1.5 * r))); }
  return out;
}

// ---- a take -> one motion clip ----
const TOL: Record<PuppetSet["opt"], number> = { off: 0, smooth: 1, strong: 3 };
const tolOf = (p: string) => (p === "t.x" || p === "t.y" ? 0.35 : p === "t.sx" || p === "t.sy" ? 0.003 : 0.12);      // px / size factor / degrees
const TR = new Set(["t.x", "t.y", "t.rot", "t.sx", "t.sy"]);
function smooth(v: number[], passes: number): number[] {
  let a = v; for (let q = 0; q < passes; q++) { const b = a.slice(); for (let i = 1; i < a.length - 1; i++) if (a[i - 1] * a[i + 1] > 0 || (a[i - 1] === 0 && a[i + 1] === 0)) b[i] = (a[i - 1] + 2 * a[i] + a[i + 1]) / 4; a = b; } return a;
}
// thin a row of per-frame values: a key stays where a straight line between its neighbours would be off by more than tol
export function thinKeys(v: number[], tol: number): Key[] {
  const K = (f: number): Key => ({ f, v: Math.round(v[f] * 1e4) / 1e4, i: "linear", o: "linear" });
  if (tol <= 0 || v.length < 3) return v.map((_, f) => K(f));
  const keep = new Set<number>([0, v.length - 1]);
  const rdp = (a: number, b: number) => { let worst = -1, wd = tol; for (let i = a + 1; i < b; i++) { const d = Math.abs(v[i] - (v[a] + ((v[b] - v[a]) * (i - a)) / (b - a))); if (d > wd) { wd = d; worst = i; } } if (worst >= 0) { rdp(a, worst); keep.add(worst); rdp(worst, b); } };
  rdp(0, v.length - 1);
  return [...keep].sort((a, b) => a - b).map(K);
}
// frames = the object's values frame by frame (absolute: t.x, t.y, t.rot, t.sx, t.sy, rig.view, bones...); start = where it stood
export function takeClip(s: Scene, char: Id, name: string, at: number, frames: Record<string, number>[], pre: Record<string, number>, opt: PuppetSet["opt"], fb = false): MClip | null {
  if (!frames.length) return null;
  const first = byTime(mclipsOf(s, char))[0], f0 = frames[0], t0 = first?.t0 ?? { x: f0["t.x"] ?? 0, y: f0["t.y"] ?? 0, sx: f0["t.sx"] ?? 1, sy: f0["t.sy"] ?? 1 };
  const props = [...new Set(frames.flatMap((r) => Object.keys(r)))], keys: Record<string, Key[]> = {}, N = frames.length;
  for (const p of props) {
    let v = frames.map((r, i) => { let q = r[p]; for (let j = i - 1; q === undefined && j >= 0; j--) q = frames[j][p]; return q ?? 0; });
    if (p === "t.x" || p === "t.y") { const b = v[0]; v = v.map((q) => q - b); }      // from its start (the clip adds it to the place)
    else if (p === "t.sx") v = v.map((q) => q / (Math.abs(t0.sx) > 1e-9 ? t0.sx : 1)); else if (p === "t.sy") v = v.map((q) => q / (Math.abs(t0.sy) > 1e-9 ? t0.sy : 1));
    if (opt !== "off" && TR.has(p)) v = smooth(v, opt === "strong" ? 3 : 1);
    if (v.every((q) => Math.abs(q - v[0]) < 1e-9) && !TR.has(p) && pre[p] !== undefined && Math.abs(pre[p] - v[0]) < 1e-6) continue;      // a value that never moved
    keys[p] = thinKeys(v, TOL[opt] * tolOf(p));
  }
  if (!keys["t.x"]) keys["t.x"] = [{ f: 0, v: 0, i: "linear", o: "linear" }];
  return { id: newMClipId(), char, name, at: Math.max(0, Math.round(at)), off: 0, len: N, full: N, keys, pre, t0, src: { kind: "pilot" }, align: "off", pin: 1, ax: (f0["t.x"] ?? t0.x) - t0.x, ay: (f0["t.y"] ?? t0.y) - t0.y, ...(fb ? { fb: 1 as const } : {}) };
}
// Blend with current motion off: the take replaces what was there - the object's other clips are cut where the take plays
export function cutUnder(s: Scene, char: Id, at: number, end: number): Scene {
  const out: MClip[] = [];
  for (const c of mclipsOf(s)) {
    if (c.char !== char || mend(c) <= at || c.at >= end) { out.push(c); continue; }
    if (c.at < at) out.push({ ...c, loop: ((at - c.at) * (c.speed ?? 1)) / Math.max(1e-6, c.len) });      // it ends where the take starts
  }
  return putMClips(s, out);
}
export const takeName = (s: Scene, char: Id) => "🕹 Pilot take " + (mclipsOf(s, char).filter((c) => c.src.kind === "pilot").length + 1);
