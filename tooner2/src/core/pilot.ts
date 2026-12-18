// Motion Pilot (Cartoon Animator 5.2's Motion Pilot: puppet a character or any object with the mouse). MP-1 2026-12-17, MP-2 2026-12-18
// (owner: "Build MP-2", mockup tests/browser/mockups-mp2.html = the panel control for control as in his three CTA videos).
// The core: the panel's settings (Transform, Wave, Motion, Flock Settings + the Puppet Settings popup), the per-frame simulator that turns
// the cursor into the object's place / turn / size / facing / motion frame, and what a recorded take becomes: transform KEYS on the
// object's own rows + ONE "Puppet Clip" for the blended motion (core/pilotRun.ts). No UI here (ui/motionPilot.tsx runs it live).
import type { Key } from "./anim";
import type { Id, Scene } from "./types";
import { mclipsOf, mend, newMClipId, putMClips, type MClip } from "./motionClips";

export type PAx = "x" | "-x" | "y" | "-y";      // which mouse direction drives a value (CTA: X = right, Y = up)
export const PAXES: [PAx, string][] = [["x", "X"], ["-x", "-X"], ["y", "Y"], ["-y", "-Y"]];
export type PTween = "linear" | "cycle" | "noise";
export const PTWEENS: [PTween, string][] = [["linear", "Linear"], ["cycle", "Random Cycle"], ["noise", "Noise"]];
export type PSpace = "world" | "local";
export type PMKind = "lib" | "ffd" | "anim" | "seq";      // a character motion / an FFD clip / an object animation (elastic, your own) / this group's pictures
export interface PilotOpts {
  // Transform: Move = how strongly it follows the cursor on each axis (1 = with the cursor, 0 = locked); Z (nearer = bigger) by a mouse direction
  move: boolean; mx: number; my: number; mz: number; mzAx: PAx; space: PSpace;
  rot: boolean; rr: number; rAx: PAx;      // Rotate: R 1 = 60 degrees over one frame height of mouse travel
  scale: boolean; sw: number; swAx: PAx; sh: number; shAx: PAx; uni: boolean;      // Scale: 1 = twice the size over one frame height
  faceOn: boolean; face: "flip" | "turn"; fwd: number; smooth: number;      // Face Cursor: Flip = mirrored, Turn = it points along its travel (overrides Rotate); fwd = where the drawing points (0 up, 90 right, 180 down, 270 left)
  // Wave (on top): every channel from .. to, its own tween and loop length (frames there and back)
  wm: boolean; wx0: number; wx1: number; wy0: number; wy1: number; wz0: number; wz1: number; wlx: boolean; wly: boolean; wlz: boolean; wmSpace: PSpace; wmTween: PTween; wmLen: number;      // move: 1 = 1% of the frame height
  wr: boolean; wr0: number; wr1: number; wlr: boolean; wrTween: PTween; wrLen: number;      // degrees
  ws: boolean; wsw0: number; wsw1: number; wsh0: number; wsh1: number; wsLock: boolean; wsTween: PTween; wsLen: number;      // %
  wMouse: boolean; wSpeed: number;      // Use Mouse Movement: the wave runs with the mouse's speed
  // Motion: a saved animation blended in, driven by the mouse's movement or by clicks
  motion: boolean; mId: string | null; mName: string; mKind: PMKind; inPlace: boolean; trig: "move" | "click"; mSpeed: number; reverse: boolean; click: "play" | "loop";
  // Flock Settings (members = the objects that follow the leader; none = no flock)
  leader: Id | null; members: Id[]; delay: "none" | "uniform" | "random"; delayF: number; delayMin: number; delayMax: number;
}
export const PILOT_DEFAULT: PilotOpts = {
  move: true, mx: 1, my: 1, mz: 0, mzAx: "y", space: "world", rot: false, rr: 3, rAx: "x", scale: false, sw: 2, swAx: "y", sh: 2, shAx: "y", uni: true,
  faceOn: false, face: "flip", fwd: 90, smooth: 3,
  wm: false, wx0: 0, wx1: 0, wy0: -2, wy1: 2, wz0: 0, wz1: 0, wlx: true, wly: true, wlz: true, wmSpace: "world", wmTween: "linear", wmLen: 12,
  wr: false, wr0: -90, wr1: 90, wlr: true, wrTween: "linear", wrLen: 32, ws: false, wsw0: 100, wsw1: 200, wsh0: 100, wsh1: 200, wsLock: true, wsTween: "linear", wsLen: 32, wMouse: false, wSpeed: 3,
  motion: false, mId: null, mName: "", mKind: "lib", inPlace: false, trig: "move", mSpeed: 3, reverse: false, click: "play",
  leader: null, members: [], delay: "uniform", delayF: 6, delayMin: 10, delayMax: 60,
};
export interface PuppetSet { lazy: number; start: "object" | "center"; blend: boolean; opt: boolean }      // opt = Transform Key Optimization (fewer keys)
export const PUPPET_DEFAULT: PuppetSet = { lazy: 20, start: "object", blend: false, opt: true };
// the sections' own settings (Reset All; a ready profile changes only its own section)
export const SECTION: Record<"transform" | "wave" | "motion" | "flock", (keyof PilotOpts)[]> = {
  transform: ["move", "mx", "my", "mz", "mzAx", "space", "rot", "rr", "rAx", "scale", "sw", "swAx", "sh", "shAx", "uni", "faceOn", "face", "fwd", "smooth"],
  wave: ["wm", "wx0", "wx1", "wy0", "wy1", "wz0", "wz1", "wlx", "wly", "wlz", "wmSpace", "wmTween", "wmLen", "wr", "wr0", "wr1", "wlr", "wrTween", "wrLen", "ws", "wsw0", "wsw1", "wsh0", "wsh1", "wsLock", "wsTween", "wsLen", "wMouse", "wSpeed"],
  motion: ["motion", "mId", "mName", "mKind", "inPlace", "trig", "mSpeed", "reverse", "click"],
  flock: ["delay", "delayF", "delayMin", "delayMax"],
};
export function sectionOf(o: PilotOpts, sec: keyof typeof SECTION): Partial<PilotOpts> { const out: Record<string, unknown> = {}; for (const k of SECTION[sec]) out[k] = o[k]; return out as Partial<PilotOpts>; }
// settings saved by MP-1 (its own Rotate / Scale / Turn / one wave length) -> today's
export function upOpts(raw: unknown): PilotOpts {
  const r = (raw ?? {}) as Record<string, unknown>; if (!("moveX" in r)) return { ...PILOT_DEFAULT, ...(r as Partial<PilotOpts>) };
  const n = (k: string, d: number) => (typeof r[k] === "number" ? (r[k] as number) : d), b = (k: string) => r[k] === true, k = n("strength", 100) / 100, len = Math.max(2, n("wLen", 24));
  return { ...PILOT_DEFAULT, move: b("moveX") || b("moveY") || b("moveZ"), mx: b("moveX") ? k : 0, my: b("moveY") ? k : 0, mz: b("moveZ") ? 1 : 0,
    faceOn: r.face === "flip" || r.face === "turn" || (b("rot") && n("rotLimit", 45) >= 180), face: b("rot") && r.face === "off" ? "turn" : "flip", fwd: b("faceLeft") ? 270 : 90,
    wm: b("wY"), wy0: Math.round(n("wY0", -20) / 1.08) / 10, wy1: Math.round(n("wY1", 20) / 1.08) / 10, wmLen: len, wr: b("wR"), wr0: n("wR0", -8), wr1: n("wR1", 8), wrLen: len,
    ws: b("wS"), wsw0: n("wS0", 95), wsw1: n("wS1", 105), wsh0: n("wS0", 95), wsh1: n("wS1", 105), wsLen: len, wMouse: b("wSpeed"),
    motion: b("motion"), mId: typeof r.mId === "string" ? r.mId : null, mName: String(r.mName ?? ""), mKind: r.mKind === "ffd" ? "ffd" : "lib", inPlace: r.inPlace !== false, trig: r.trig === "click" ? "click" : "move", mSpeed: n("mSpeed", 3), reverse: b("reverse"), click: r.click === "loop" ? "loop" : "play",
    leader: null, members: [], delay: r.delay === "none" || r.delay === "random" ? r.delay : "uniform", delayF: n("delayF", 6), delayMin: Math.max(1, Math.round(n("delayF", 6) / 2)), delayMax: Math.round(n("delayF", 6) * 2) };
}
export function upSet(raw: unknown): PuppetSet { const r = (raw ?? {}) as Record<string, unknown>; return { ...PUPPET_DEFAULT, ...(typeof r.lazy === "number" ? { lazy: r.lazy } : {}), start: r.start === "center" ? "center" : "object", blend: r.blend === true, opt: typeof r.opt === "boolean" ? r.opt : r.opt !== "off" }; }

// Puppet Profiles (CTA: Animation > Puppet Profile, folders 1. Transform .. 4. Flock): a ready profile sets its own section, the rest of
// the panel stays (the sections add up); your own profiles (User Created) keep the whole panel.
export type PFolder = "1. Transform" | "2. Wave" | "3. Motion" | "4. Flock";
export interface PProfile { id: string; folder: PFolder; name: string; note: string; o: Partial<PilotOpts>; set?: Partial<PuppetSet>; motion?: { kind: PMKind; id: string; name: string; objKind?: PMKind; objId?: string; objName?: string } }
const T0 = sectionOf(PILOT_DEFAULT, "transform"), W0 = sectionOf(PILOT_DEFAULT, "wave"), M0 = sectionOf(PILOT_DEFAULT, "motion");
const tr = (id: string, name: string, note: string, o: Partial<PilotOpts>): PProfile => ({ id, folder: "1. Transform", name, note, o: { ...T0, ...o } });
const wv = (id: string, name: string, note: string, o: Partial<PilotOpts>): PProfile => ({ id, folder: "2. Wave", name, note, o: { ...W0, ...o } });
export const PILOT_PROFILES: PProfile[] = [
  tr("follow_flip", "Follow_Flip", "follows the cursor, mirrored to face its way", { faceOn: true, face: "flip" }),
  tr("follow_fwd", "Follow_Forward Angle", "follows the cursor and points along its travel (set the Forward Angle to where the drawing points)", { faceOn: true, face: "turn" }),
  tr("move_depth", "Move_Depth", "left / right with the cursor; mouse down = nearer (bigger), up = further", { mx: 1, my: 0, mz: 1, mzAx: "-y" }),
  tr("move_rot", "Move Rotate_X Clockwise", "follows the cursor and turns clockwise as the mouse goes right", { rot: true, rr: 3, rAx: "x" }),
  tr("move_scale", "Move Scale_X Right Enlarge", "follows the cursor and grows as the mouse goes right", { scale: true, sw: 2, swAx: "x", uni: true }),
  tr("move_rot_scale", "Move Rotate Scale_X Right Enlarge", "follows, turns and grows as the mouse goes right", { rot: true, rr: 3, rAx: "x", scale: true, sw: 2, swAx: "x", uni: true }),
  tr("rot", "Rotate", "stays where it is; the mouse's left / right turns it", { move: false, rot: true, rr: 3, rAx: "x" }),
  tr("rot_scale", "Rotate Scale_X Right Enlarge", "stays where it is; turns and grows as the mouse goes right", { move: false, rot: true, rr: 3, rAx: "x", scale: true, sw: 2, swAx: "x", uni: true }),
  tr("scale_sym", "Scale_Keep Symmetry", "stays where it is; the mouse's left / right sizes it (width and height together)", { move: false, scale: true, sw: 2, swAx: "x", uni: true }),
  wv("vibrate", "Vibrate (car)", "a small fast shake up and down: an engine running", { wm: true, wy0: -0.4, wy1: 0.4, wmTween: "linear", wmLen: 3 }),
  wv("bumpy", "Bumpy (skier)", "rough bumps that get rougher the faster the mouse goes", { wm: true, wy0: -2, wy1: 2, wmTween: "noise", wmLen: 10, wMouse: true, wSpeed: 3 }),
  wv("flutter", "Flutter", "a quick bob with a little rocking: a butterfly, a leaf", { wm: true, wy0: -1.5, wy1: 1.5, wmLen: 8, wr: true, wr0: -6, wr1: 6, wrLen: 8 }),
  wv("sway", "Sway", "a slow rocking from side to side: a lantern, a balloon", { wm: true, wx0: -1, wx1: 1, wy0: 0, wy1: 0, wmLen: 48, wr: true, wr0: -8, wr1: 8, wrLen: 48 }),
  { id: "m_walk", folder: "3. Motion", name: "Walk by mouse movement", note: "the Walk's frames go on while the mouse moves; an object gets the Waddle FFD clip", o: { ...M0, motion: true, trig: "move", mSpeed: 3 }, motion: { kind: "lib", id: "walk", name: "Walk", objKind: "ffd", objId: "waddle", objName: "Waddle" } },
  { id: "m_run", folder: "3. Motion", name: "Run in place", note: "Run with Move in Place: the pilot alone moves it", o: { ...M0, motion: true, trig: "move", mSpeed: 5, inPlace: true }, motion: { kind: "lib", id: "run", name: "Run", objKind: "ffd", objId: "waddle", objName: "Waddle" } },
  { id: "m_flap", folder: "3. Motion", name: "Click to flap", note: "a click starts / stops the looping flap (a character: its Jump once)", o: { ...M0, motion: true, trig: "click", click: "loop" }, motion: { kind: "lib", id: "jump", name: "Jump", objKind: "ffd", objId: "flapFast", objName: "Flap Fast" } },
  { id: "m_fade", folder: "3. Motion", name: "Click to fade in", note: "a click plays the Fade In once (with Flock: one after another)", o: { ...M0, motion: true, trig: "click", click: "play" }, motion: { kind: "anim", id: "el_fadein", name: "Fade In" } },
  { id: "m_seq", folder: "3. Motion", name: "Picture sequence by movement", note: "a group's pictures change while the mouse moves (1-2-3-4, a flame)", o: { ...M0, motion: true, trig: "move", mSpeed: 3 }, motion: { kind: "seq", id: "seq", name: "Picture sequence" } },
  { id: "f_uniform", folder: "4. Flock", name: "Uniform delay", note: "each follower the same number of frames behind the one before: a line", o: { delay: "uniform", delayF: 6 } },
  { id: "f_random", folder: "4. Flock", name: "Random delay", note: "each follower its own delay inside the range: a loose flock", o: { delay: "random", delayMin: 4, delayMax: 20 } },
];
export const PFOLDERS: PFolder[] = ["1. Transform", "2. Wave", "3. Motion", "4. Flock"];

// ---- the simulator: one object, one step per timeline frame ----
export interface PIn { x: number; y: number; click: boolean; wheel?: number }      // the cursor (the object's parent space), a click this frame (wheel: MP-1 takes only)
export interface PStart { x: number; y: number; rot: number; sx: number; sy: number; view?: number; flipSx: boolean; side?: number }      // flipSx = it mirrors by its size (objects); a rig turns its view instead (side = its side-view angle)
export interface PMotion { len: number; travel: number; tx?: number[]; raw?: number[]; hold?: boolean }      // the motion's own frames, how far one own frame moves it along the ground (0 = it stays); tx = how far it has gone at each own frame (0..len, never less), raw = where its body is at each own frame (signed, as baked: the feet stay planted when the body follows it); hold = it stays on its frame when the mouse stops (an object animation), else it eases back to rest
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
export interface PEnv { fps: number; ref: number; anchor: [number, number]; motion?: PMotion | null }      // ref = the frame's height (mouse travel is measured against it)
export interface PState { s: PStart; face0: 1 | -1; wx: number | null; cx: number; cy: number; x: number; y: number; vx: number; vy: number; dir: 1 | -1; dc: number; head: number; pm: number; pr: number; ps: number; ww: number; mu: number; mw: number; mt: number; mplay: boolean; go: boolean; idle: number; n: number }
export interface POut { x: number; y: number; rot: number; sx: number; sy: number; view?: number; dir: 1 | -1; mu: number; mk: number; mw: number }
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), DEG = 180 / Math.PI;
const h1 = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const vnoise = (x: number, seed: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f), a = h1(i + seed * 57.3), b = h1(i + 1 + seed * 57.3); return a + (b - a) * u; };
// a wave's place between "from" (0) and "to" (1) at u loops; every tween starts in the middle
export function tweenAt(t: PTween, u: number, seed = 0): number {
  if (t === "linear") { const f = u - 0.25 - Math.floor(u - 0.25); return 0.5 + 0.5 * (4 * Math.abs(f - 0.5) - 1); }      // from the middle up to "to", down to "from", back
  if (t === "cycle") { const k = Math.floor(2 * u), f = 2 * u - k, a = k === 0 ? 0.5 : h1(k + seed * 13.7), b = h1(k + 1 + seed * 13.7), e = f * f * (3 - 2 * f); return a + (b - a) * e; }      // a new place inside the range every half loop
  return cl(0.5 + ((vnoise(u * 2.3, seed) + 0.5 * vnoise(u * 5.1, seed + 9) - 0.75) / 0.75) * 0.5 * (1 - Math.exp(-u * 6)), 0, 1);      // noise: it never repeats
}
// the mouse's travel along a direction (CTA: Y = up), in frame heights
const along = (a: PAx, dx: number, dy: number, ref: number) => (a === "x" ? dx : a === "-x" ? -dx : a === "y" ? -dy : dy) / ref;
export const facesLeft = (fwd: number) => { const a = ((fwd % 360) + 360) % 360; return a > 180 && a < 360; };
export function pilotStart(s: PStart, o: PilotOpts): PState {
  const face0: 1 | -1 = s.flipSx ? ((s.sx < 0 ? -1 : 1) * (facesLeft(o.fwd) ? -1 : 1) as 1 | -1) : (s.view ?? 0) < 0 ? -1 : 1;
  return { s, face0, wx: null, cx: 0, cy: 0, x: s.x, y: s.y, vx: 0, vy: 0, dir: face0, dc: 0, head: s.rot, pm: 0, pr: 0, ps: 0, ww: 0, mu: 0, mw: 0, mt: 0, mplay: false, go: false, idle: 99, n: 0 };
}
export function pilotStep(st: PState, o: PilotOpts, set: PuppetSet, inp: PIn, env: PEnv): POut {
  const s = st.s, fps = env.fps, dt = 1 / fps, ref = env.ref;
  // Lazy Mouse: the cursor's travel from where it started, eased (0 = glued, 100 = about 1.2 s behind)
  const tau = Math.pow(cl(set.lazy, 0, 100) / 100, 2) * 1.2, a = tau > 1e-4 ? 1 - Math.exp(-dt / tau) : 1, px = st.x, py = st.y;
  st.cx += (inp.x - env.anchor[0] - st.cx) * a; st.cy += (inp.y - env.anchor[1] - st.cy) * a;
  // Move: X / Y strengths (Local = along the object's own turned axes)
  let ox = o.move ? st.cx * o.mx : 0, oy = o.move ? st.cy * o.my : 0;
  if (o.move && o.space === "local" && s.rot) { const r = s.rot / DEG, c = Math.cos(r), q = Math.sin(r), tx = ox * c - oy * q; oy = ox * q + oy * c; ox = tx; }
  st.x = s.x + ox; st.y = s.y + oy;
  const dx = st.x - px, dy = st.y - py; st.vx += (dx - st.vx) * 0.5; st.vy += (dy - st.vy) * 0.5;
  const sp = Math.hypot(st.vx, st.vy) * fps, slow = ref * 0.04;      // units a second
  st.idle = Math.hypot(dx, dy) * fps > slow ? 0 : st.idle + 1; st.n++;
  // Face Cursor. Flip: the cursor's left / right travel (two frames the same way before it turns - no jitter)
  if (o.faceOn && o.face === "flip") { const want = st.vx * fps > slow ? 1 : st.vx * fps < -slow ? -1 : 0; if (want && want !== st.dir) { if (++st.dc >= 2) { st.dir = want as 1 | -1; st.dc = 0; } } else st.dc = 0; }
  // Turn (Override Rotation): it points along its travel (Smoothness = how gently); it keeps its heading while it stands
  const turn = o.faceOn && o.face === "turn";
  if (turn && sp > slow) { let h = Math.atan2(st.vy, st.vx) * DEG - (o.fwd - 90); while (h - st.head > 180) h -= 360; while (h - st.head < -180) h += 360; st.head += (h - st.head) / (1 + Math.max(0, o.smooth)); }
  // Rotate / Scale / Move Z: an amount and the mouse direction that drives it
  const rAxis = o.rot && !turn ? o.rr * 60 * along(o.rAx, st.cx, st.cy, ref) : 0;
  const zf = o.move && o.mz ? Math.pow(2, o.mz * along(o.mzAx, st.cx, st.cy, ref)) : 1;
  const sxF = o.scale ? Math.pow(2, o.sw * along(o.swAx, st.cx, st.cy, ref)) : 1, syF = o.scale ? (o.uni ? sxF : Math.pow(2, o.sh * along(o.shAx, st.cx, st.cy, ref))) : 1;
  // Wave on top (it eases in over the first frames; Use Mouse Movement: it runs with the mouse's speed)
  const run = o.wMouse ? cl((sp / (ref * 0.5)) * (Math.max(0, o.wSpeed) / 3), 0, 4) : 1; st.ww = Math.min(1, st.ww + 1 / 8);
  st.pm += run / Math.max(2, o.wmLen); st.pr += run / Math.max(2, o.wrLen); st.ps += run / Math.max(2, o.wsLen);
  const wav = (a0: number, a1: number, t: PTween, ph: number, seed: number, rest: number) => rest + (a0 + (a1 - a0) * tweenAt(t, ph, seed) - rest) * st.ww;
  const U = ref / 100; let wxo = 0, wyo = 0, wz = 0, wr = 0, wsx = 1, wsy = 1;
  if (o.wm) { wxo = wav(o.wx0, o.wx1, o.wmTween, st.pm, 1, 0) * U; wyo = -wav(o.wy0, o.wy1, o.wmTween, st.pm, 2, 0) * U; wz = wav(o.wz0, o.wz1, o.wmTween, st.pm, 3, 0); }      // Y up = positive
  if (o.wr) wr = wav(o.wr0, o.wr1, o.wrTween, st.pr, 4, 0);
  if (o.ws) { wsx = wav(o.wsw0, o.wsw1, o.wsTween, st.ps, 5, 100) / 100; wsy = o.wsLock ? wsx : wav(o.wsh0, o.wsh1, o.wsTween, st.ps, 6, 100) / 100; }
  const rot = (turn ? st.head : s.rot + rAxis) + wr;
  if (o.wm && o.wmSpace === "local" && rot) { const r = rot / DEG, c = Math.cos(r), q = Math.sin(r), tx = wxo * c - wyo * q; wyo = wxo * q + wyo * c; wxo = tx; }
  // Motion: its own frame follows the mouse's travel (Speed 3 = the feet keep up with the ground) or plays on a click
  let mk = 0, mu = 0; const M = o.motion ? env.motion : null;
  if (M) {
    const rate = Math.max(0.1, o.mSpeed) / 3, L = Math.max(1, M.len);
    if (o.trig === "move") {
      const ground = M.travel > 1e-3, dist = o.my > 0 ? Math.hypot(dx, dy) : Math.abs(dx);
      let sg = ground && !(o.faceOn && o.face === "flip") && Math.abs(dx) > 1e-6 ? (dx * st.face0 >= 0 ? 1 : -1) : 1; if (o.reverse) sg = -sg;      // a walk against its facing (no Flip) steps backward
      const step = ground ? timeAt(M, Math.max(0, travelAt(M, Math.abs(st.mu)) + dist * rate)) - Math.abs(st.mu) : st.idle < 3 ? rate : 0;      // Speed 3 = the feet keep up with the ground exactly
      const u0 = st.mu; st.mu += Math.min(step, L / 3) * sg; const active = st.idle < 3; if (active) st.go = true;
      // walking along the ground (Move X only): the body goes where the motion's own steps put it - the standing foot stays planted
      if (M.raw && ground && o.move && o.mx > 0 && o.my === 0) { st.wx = (st.wx ?? s.x) + bodyAt(M, st.mu) - bodyAt(M, u0); }
      st.mw = M.hold ? (st.go ? 1 : 0) : st.mw + ((active ? 1 : 0) - st.mw) * (active ? 0.35 : 0.12);
    } else {
      if (inp.click) { st.go = true; if (o.click === "play") { st.mplay = true; st.mt = 0; } else st.mplay = !st.mplay; }
      if (st.mplay) { st.mt += rate; if (o.click === "play" && st.mt >= L) { st.mt = L; st.mplay = false; } }
      st.mu = o.reverse ? L - st.mt : st.mt; st.mw = st.go ? (M.hold ? 1 : st.mw + (1 - st.mw) * 0.6) : 0;      // from the first click it is the motion's (a played one holds its last frame)
    }
    if (o.trig === "click" && o.click === "play") { mu = cl(st.mu, 0, L); }
    else { mk = Math.floor(st.mu / L + 1e-9); mu = st.mu - mk * L; }
  }
  const flipOn = o.faceOn && o.face === "flip", flip = s.flipSx && flipOn ? st.dir * st.face0 : 1, zw = zf * Math.pow(2, wz / 50);
  return { x: (st.wx ?? st.x) + wxo, y: st.y + wyo, rot, sx: s.sx * zw * sxF * wsx * flip, sy: s.sy * zw * syF * wsy, ...(s.flipSx || !flipOn ? {} : { view: (s.side ?? 90) * st.dir }), dir: st.dir, mu, mk, mw: M ? st.mw : 0 };
}
// the flock: how many frames each member is behind the leader (leader first = 0). Uniform = each one "frames" behind the one before;
// Random = each its own delay between min and max
export function flockDelays(n: number, how: PilotOpts["delay"], frames: number, min = Math.max(1, frames * 0.5), max = frames * 2): number[] {
  const out = [0]; let seed = 7; const lo = Math.max(0, Math.min(min, max)), hi = Math.max(min, max);
  for (let i = 1; i < n; i++) { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; out.push(how === "none" ? 0 : how === "uniform" ? i * Math.max(0, Math.round(frames)) : Math.round(lo + (hi - lo) * r)); }
  return out;
}

// ---- a take: transform keys on the object's own rows + one Puppet Clip ----
const tolOf = (p: string) => (p === "t.x" || p === "t.y" ? 1 : p === "t.sx" || p === "t.sy" ? 0.003 : p === "opacity" ? 0.004 : 0.12);      // px / size factor / degrees
export const TRK = ["t.x", "t.y", "t.rot", "t.sx", "t.sy", "rig.view"];      // what a take writes as keys (the Transform track)
const HOLD = (p: string) => p === "seq";      // values that switch (a picture sequence)
// thin a row of per-frame values: a key stays where a straight line between its neighbours would be off by more than tol
export function thinKeys(v: number[], tol: number): Key[] {
  const K = (f: number): Key => ({ f, v: Math.round(v[f] * 1e4) / 1e4, i: "linear", o: "linear" });
  if (tol <= 0 || v.length < 3) return v.map((_, f) => K(f));
  const keep = new Set<number>([0, v.length - 1]);
  const rdp = (a: number, b: number) => { let worst = -1, wd = tol; for (let i = a + 1; i < b; i++) { const d = Math.abs(v[i] - (v[a] + ((v[b] - v[a]) * (i - a)) / (b - a))); if (d > wd) { wd = d; worst = i; } } if (worst >= 0) { rdp(a, worst); keep.add(worst); rdp(worst, b); } };
  rdp(0, v.length - 1);
  return [...keep].sort((a, b) => a - b).map(K);
}
const column = (frames: Record<string, number>[], p: string) => frames.map((r, i) => { let q = r[p]; for (let j = i - 1; q === undefined && j >= 0; j--) q = frames[j][p]; return q ?? 0; });
// the take's transform as keys from frame f0 (Transform Key Optimization = the fewest keys that keep the path, never smoothed: a planted
// foot stays planted); keys
// that were inside the take's frames are replaced. Only what the take moved is keyed (a row that has keys already always is).
export function takeKeys(s: Scene, id: Id, f0: number, frames: Record<string, number>[], pre: Record<string, number>, opt: boolean): { scene: Scene; props: string[] } {
  const N = frames.length, A = s.anim ?? { fps: 24, frames: 120, tracks: {} }, tr = { ...(A.tracks[id] ?? {}) }, props: string[] = [];
  for (const p of TRK) {
    if (!frames.some((r) => r[p] !== undefined)) continue; const v = column(frames, p), had = !!tr[p]?.length;
    if (!had && pre[p] !== undefined && v.every((q) => Math.abs(q - pre[p]) < 1e-6)) continue;      // it never moved
    const ks = thinKeys(v, opt ? tolOf(p) : 0).map((k) => ({ ...k, f: k.f + f0 }));
    tr[p] = [...(tr[p] ?? []).filter((k) => k.f < f0 || k.f > f0 + N - 1), ...ks].sort((a, b) => a.f - b.f); props.push(p);
  }
  if (!props.length) return { scene: s, props };
  return { scene: { ...s, anim: { ...A, frames: Math.max(A.frames, f0 + N), tracks: { ...A.tracks, [id]: tr } } }, props };
}
// the blended motion as ONE Puppet Clip (the values the motion drove frame by frame: bones, opacity, picture...); null = nothing to keep
export function puppetClip(s: Scene, char: Id, name: string, at: number, frames: Record<string, number>[], pre: Record<string, number>, fb = false): MClip | null {
  const props = [...new Set(frames.flatMap((r) => Object.keys(r)))].filter((p) => !TRK.includes(p)), keys: Record<string, Key[]> = {}, N = frames.length; if (!N) return null;
  for (const p of props) {
    const v = column(frames, p);
    if (pre[p] !== undefined && v.every((q) => Math.abs(q - pre[p]) < 1e-6)) continue;      // a value that never moved
    keys[p] = HOLD(p) ? v.map((q, f) => ({ f, v: q, i: "linear" as const, o: "hold" as const })).filter((k, i, a) => i === 0 || i === a.length - 1 || k.v !== a[i - 1].v) : thinKeys(v, tolOf(p));
  }
  if (!Object.keys(keys).length) return null;
  const n = s.nodes[char];
  return { id: newMClipId(), char, name, at: Math.max(0, Math.round(at)), off: 0, len: N, full: N, keys, pre, t0: { x: n?.t.x ?? 0, y: n?.t.y ?? 0, sx: n?.t.sx ?? 1, sy: n?.t.sy ?? 1 }, src: { kind: "pilot" }, align: "off", pin: 1, tk: 1, ...(fb ? { fb: 1 as const } : {}) };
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
export const puppetName = (motion: string) => "🕹 Puppet Clip" + (motion ? " · " + motion : "");
