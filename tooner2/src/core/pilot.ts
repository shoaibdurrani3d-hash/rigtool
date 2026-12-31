// Motion Pilot (Cartoon Animator 5.2's Motion Pilot: puppet a character or any object with the mouse). MP-1 2026-12-17, MP-2 2026-12-18
// (owner: "Build MP-2", mockup docs/mockups/mockups-mp2.html = the panel control for control as in his three CTA videos).
// The core: the panel's settings (Transform, Wave, Motion, Flock Settings + the Puppet Settings popup), the per-frame simulator that turns
// the cursor into the object's place / turn / size / facing / motion frame, and what a recorded take becomes: transform KEYS on the
// object's own rows + ONE "Puppet Clip" for the blended motion (core/pilotRun.ts). No UI here (ui/motionPilot.tsx runs it live).
import { valueAt, type Key } from "./anim";
import type { Id, Scene } from "./types";
import { mclipsOf, mend, newMClipId, putMClips, TKO, type MClip } from "./motionClips";

export type PAx = "x" | "-x" | "y" | "-y";      // which mouse direction drives a value (CTA: X = right, Y = up)
export const PAXES: [PAx, string][] = [["x", "X"], ["-x", "-X"], ["y", "Y"], ["-y", "-Y"]];
export type PTween = "linear" | "cycle" | "noise" | "step";
export const PTWEENS: [PTween, string][] = [["linear", "Linear"], ["cycle", "Random Cyclic"], ["noise", "Noise"], ["step", "Step"]];
export type PSpace = "world" | "local";
export type PMKind = "my" | "clip" | "big" | "bvh" | "lib" | "ffd" | "anim" | "seq" | "own" | "rec";      // rec = ● a recorded motion (core/recorded.ts)      // own = the object's own keys (and its parts') at the moment it starts      // a character motion / an FFD clip / an object animation (elastic, your own) / this group's pictures
export interface PilotOpts {
  // Transform: Move = how strongly it follows the cursor on each axis (1 = with the cursor, 0 = locked); Z (nearer = bigger) by a mouse direction
  move: boolean; mx: number; my: number; mz: number; mzAx: PAx; zv?: number;      // Z: that mouse direction pushes it AWAY, as in Cartoon Animator (Y = up is further); zv = saved since that rule
  space: PSpace;
  rot: boolean; rr: number; rAx: PAx;      // Rotate: R 1 = 60 degrees over one frame height of mouse travel
  scale: boolean; sw: number; swAx: PAx; sh: number; shAx: PAx; uni: boolean;      // Scale: 1 = twice the size over one frame height
  faceOn: boolean; face: "flip" | "turn"; fwd: number; smooth: number; bend: boolean; bNeck: number; bRip: number; bRipN: number; bHump: boolean;      // bend = with Turn: the body follows the curve its front went (core/pilotBend.ts). Face Cursor: Flip = mirrored, Turn = it points along its travel (overrides Rotate); fwd = where the drawing points (0 up, 90 right, 180 down, 270 left)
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
  zv: 1, move: true, mx: 1, my: 1, mz: 0, mzAx: "y", space: "world", rot: false, rr: 3, rAx: "x", scale: false, sw: 2, swAx: "y", sh: 2, shAx: "y", uni: true,
  faceOn: false, face: "flip", fwd: 90, smooth: 3, bend: false, bNeck: 25, bRip: 0, bRipN: 1.5, bHump: false,
  wm: false, wx0: 0, wx1: 0, wy0: -2, wy1: 2, wz0: 0, wz1: 0, wlx: true, wly: true, wlz: true, wmSpace: "world", wmTween: "linear", wmLen: 12,
  wr: false, wr0: -90, wr1: 90, wlr: true, wrTween: "linear", wrLen: 32, ws: false, wsw0: 100, wsw1: 200, wsh0: 100, wsh1: 200, wsLock: true, wsTween: "linear", wsLen: 32, wMouse: false, wSpeed: 3,
  motion: false, mId: null, mName: "", mKind: "lib", inPlace: false, trig: "move", mSpeed: 3, reverse: false, click: "play",
  leader: null, members: [], delay: "uniform", delayF: 6, delayMin: 10, delayMax: 60,
};
export interface PuppetSet { lazy: number; start: "object" | "center"; blend: boolean; opt: boolean }      // opt = Transform Key Optimization (fewer keys)
export const PUPPET_DEFAULT: PuppetSet = { lazy: 20, start: "object", blend: false, opt: true };
// the sections' own settings (Reset All; a ready profile changes only its own section)
export const SECTION: Record<"transform" | "wave" | "motion" | "flock", (keyof PilotOpts)[]> = {
  transform: ["move", "mx", "my", "mz", "mzAx", "space", "rot", "rr", "rAx", "scale", "sw", "swAx", "sh", "shAx", "uni", "faceOn", "face", "smooth", "bend", "bNeck", "bRip", "bRipN", "bHump"],
  wave: ["wm", "wx0", "wx1", "wy0", "wy1", "wz0", "wz1", "wlx", "wly", "wlz", "wmSpace", "wmTween", "wmLen", "wr", "wr0", "wr1", "wlr", "wrTween", "wrLen", "ws", "wsw0", "wsw1", "wsh0", "wsh1", "wsLock", "wsTween", "wsLen", "wMouse", "wSpeed"],
  motion: ["motion", "mId", "mName", "mKind", "inPlace", "trig", "mSpeed", "reverse", "click"],
  flock: ["delay", "delayF", "delayMin", "delayMax"],
};
export function sectionOf(o: PilotOpts, sec: keyof typeof SECTION): Partial<PilotOpts> { const out: Record<string, unknown> = {}; for (const k of SECTION[sec]) out[k] = o[k]; return out as Partial<PilotOpts>; }
// settings saved by MP-1 (its own Rotate / Scale / Turn / one wave length) -> today's
const AXO: Record<PAx, PAx> = { x: "-x", "-x": "x", y: "-y", "-y": "y" };
export function upOpts(raw: unknown): PilotOpts {
  const r = (raw ?? {}) as Record<string, unknown>; if (!("moveX" in r)) return { ...PILOT_DEFAULT, ...(r as Partial<PilotOpts>), ...(r.zv ? {} : { zv: 1, mzAx: AXO[(r.mzAx as PAx) ?? "y"] ?? "-y" }) };      // (saved before: the direction was the one that brings it nearer)
  const n = (k: string, d: number) => (typeof r[k] === "number" ? (r[k] as number) : d), b = (k: string) => r[k] === true, k = n("strength", 100) / 100, len = Math.max(2, n("wLen", 24));
  return { ...PILOT_DEFAULT, move: b("moveX") || b("moveY") || b("moveZ"), mx: b("moveX") ? k : 0, my: b("moveY") ? k : 0, mz: b("moveZ") ? 1 : 0,
    faceOn: r.face === "flip" || r.face === "turn" || (b("rot") && n("rotLimit", 45) >= 180), face: b("rot") && r.face === "off" ? "turn" : "flip", fwd: b("faceLeft") ? 270 : 90,
    wm: b("wY"), wy0: Math.round(n("wY0", -20) / 1.08) / 10, wy1: Math.round(n("wY1", 20) / 1.08) / 10, wmLen: len, wr: b("wR"), wr0: n("wR0", -8), wr1: n("wR1", 8), wrLen: len,
    ws: b("wS"), wsw0: n("wS0", 95), wsw1: n("wS1", 105), wsh0: n("wS0", 95), wsh1: n("wS1", 105), wsLen: len, wMouse: b("wSpeed"),
    motion: b("motion"), mId: typeof r.mId === "string" ? r.mId : null, mName: String(r.mName ?? ""), mKind: (["lib", "ffd", "anim", "seq", "own"] as const).find((k) => k === r.mKind) ?? "lib", inPlace: r.inPlace !== false, trig: r.trig === "click" ? "click" : "move", mSpeed: n("mSpeed", 3), reverse: b("reverse"), click: r.click === "loop" ? "loop" : "play",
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
  tr("follow_fwd", "Follow_Forward Angle", "follows the cursor and points along its travel (the object's own Forward Angle says where its drawing points)", { faceOn: true, face: "turn" }),
  tr("follow_bend", "Follow_Body along the way", "it points along its travel and its body follows the same curve, from the front to the tail (a snake, a fish, a long tail)", { faceOn: true, face: "turn", smooth: 5, bend: true }),
  tr("move_depth", "Move_Depth", "left / right with the cursor; mouse down = nearer (bigger), up = further", { mx: 1, my: 0, mz: 1, mzAx: "y" }),
  tr("move_rot", "Move Rotate_X Clockwise", "follows the cursor and turns clockwise as the mouse goes right", { rot: true, rr: 3, rAx: "x" }),
  tr("move_scale", "Move Scale_X Right Enlarge", "follows the cursor and grows as the mouse goes right", { scale: true, sw: 2, swAx: "x", uni: true }),
  tr("move_rot_scale", "Move Rotate Scale_X Right Enlarge", "follows, turns and grows as the mouse goes right", { rot: true, rr: 3, rAx: "x", scale: true, sw: 2, swAx: "x", uni: true }),
  tr("rot", "Rotate", "stays where it is; the mouse's left / right turns it", { move: false, rot: true, rr: 3, rAx: "x" }),
  tr("rot_scale", "Rotate Scale_X Right Enlarge", "stays where it is; turns and grows as the mouse goes right", { move: false, rot: true, rr: 3, rAx: "x", scale: true, sw: 2, swAx: "x", uni: true }),
  tr("scale_sym", "Scale_Keep Symmetry", "stays where it is; the mouse's left / right sizes it (width and height together)", { move: false, scale: true, sw: 2, swAx: "x", uni: true }),
  // 2. Wave / 3. Motion / 4. Flock: the effects named in Reallusion's "CTA 5.2 Puppet and Path Feature Reference" (its Wave, Motion and
  // Flock Setting chapters), set up as the slides describe them
  wv("tween_linear", "Tween_Linear", "Y-axis wave: regular fluctuations", { wm: true, wy0: -2, wy1: 2, wmTween: "linear", wmLen: 12 }),
  wv("jitter", "Jitter Tween", "Random Cyclic: the amplitude is randomized - natural effects", { wm: true, wy0: -2, wy1: 2, wmTween: "cycle", wmLen: 12 }),
  wv("shake", "Shake Tween", "Noise on top of linear fluctuations - shaky movement, rapid vibrations", { wm: true, wy0: -1, wy1: 1, wmTween: "noise", wmLen: 6 }),
  wv("twitch", "Twitch Tween", "Step: alternates among the starting, high and low points - stepped movements", { wm: true, wy0: -2, wy1: 2, wmTween: "step", wmLen: 16 }),
  wv("y_wave", "Y-axis Wave", "regular fluctuations up and down", { wm: true, wx0: 0, wx1: 0, wy0: -2, wy1: 2, wmLen: 24 }),
  wv("y_vibration", "Y-axis Vibration", "high frequency, low amplitude = a vibration (a car's engine)", { wm: true, wy0: -0.3, wy1: 0.3, wmLen: 3 }),
  wv("swing", "Swing", "swings between two set angles", { wr: true, wr0: -20, wr1: 20, wrLen: 32 }),
  wv("rotate_around", "Rotate Around", "high-amplitude swings at a low frequency, with the mouse's movement: floating paths", { wr: true, wr0: -90, wr1: 90, wrLen: 64, wMouse: true, wSpeed: 3 }),
  wv("random_rotation", "Random Rotation", "random swings for natural effects", { wr: true, wr0: -25, wr1: 25, wrTween: "cycle", wrLen: 32 }),
  wv("rotate_noise", "Rotate Noise", "noise on top of the swing - rapid vibrations", { wr: true, wr0: -10, wr1: 10, wrTween: "noise", wrLen: 8 }),
  wv("stepped_rotation", "Stepped Rotation", "stepped swings", { wr: true, wr0: -15, wr1: 15, wrTween: "step", wrLen: 16 }),
  wv("breath", "Breath", "wave scale between set sizes", { ws: true, wsw0: 100, wsw1: 108, wsLen: 48 }),
  wv("pulse", "Pulse", "a quicker, bigger scale wave", { ws: true, wsw0: 100, wsw1: 120, wsLen: 12 }),
  wv("random_scale", "Random Scale", "random amplitude for naturalistic scaling", { ws: true, wsw0: 90, wsw1: 115, wsTween: "cycle", wsLen: 24 }),
  wv("noise_scale", "Noise Scale", "noise on top of the scale wave", { ws: true, wsw0: 95, wsw1: 105, wsTween: "noise", wsLen: 8 }),
  wv("stepped_scale", "Stepped Scale", "stepped scaling", { ws: true, wsw0: 90, wsw1: 110, wsTween: "step", wsLen: 16 }),
  wv("flash", "Flash", "Move and Scale Amplitude stacked", { wm: true, wy0: -1.5, wy1: 1.5, wmLen: 8, ws: true, wsw0: 80, wsw1: 120, wsLen: 8 }),
  wv("hover", "Hover", "Move and Rotate Amplitude stacked", { wm: true, wy0: -1.5, wy1: 1.5, wmLen: 32, wr: true, wr0: -5, wr1: 5, wrLen: 48 }),
  wv("x_wiggle", "X-axis Wiggle", "the width wiggles with the mouse's speed", { ws: true, wsLock: false, wsw0: 90, wsw1: 110, wsh0: 100, wsh1: 100, wsLen: 8, wMouse: true, wSpeed: 3 }),
  wv("y_wiggle", "Y-axis Wiggle", "the height wiggles with the mouse's speed", { ws: true, wsLock: false, wsw0: 100, wsw1: 100, wsh0: 90, wsh1: 110, wsLen: 8, wMouse: true, wSpeed: 3 }),
  { id: "m_click_play", folder: "3. Motion", name: "Click to Animate Opacity", note: "Click to Play: every click plays the motion (a character: Jump; an object: its opacity, Fade In)", o: { ...M0, motion: true, trig: "click", click: "play" }, motion: { kind: "lib", id: "jump", name: "Jump", objKind: "anim", objId: "el_fadein", objName: "Fade In" } },
  { id: "m_click_loop", folder: "3. Motion", name: "Flapping Wings", note: "a click starts looping the motion until the next click (an object: Flap Fast; a character: Wave)", o: { ...M0, motion: true, trig: "click", click: "loop" }, motion: { kind: "lib", id: "wave", name: "Wave", objKind: "ffd", objId: "flapFast", objName: "Flap Fast" } },
  { id: "m_speed", folder: "3. Motion", name: "Swim Speed Control", note: "Using Mouse Speed: faster mouse = faster motion (an object: Swim; a character: Walk)", o: { ...M0, motion: true, trig: "move", mSpeed: 3 }, motion: { kind: "lib", id: "walk", name: "Walk", objKind: "ffd", objId: "swim", objName: "Swim" } },
  { id: "m_reverse", folder: "3. Motion", name: "Walking in Reverse", note: "Reverse Animation: when the mouse heads the other way, so does the motion", o: { ...M0, motion: true, trig: "move", mSpeed: 3, reverse: true }, motion: { kind: "lib", id: "walk", name: "Walk", objKind: "ffd", objId: "waddle", objName: "Waddle" } },
  { id: "m_sequence", folder: "3. Motion", name: "4-Count Sprite", note: "a group's pictures one at a time while the mouse moves", o: { ...M0, motion: true, trig: "move", mSpeed: 3 }, motion: { kind: "seq", id: "seq", name: "Picture sequence" } },
  { id: "m_tires", folder: "3. Motion", name: "Rotating tires", note: "a prop motion: its parts named Tire / Wheel turn while it moves", o: { ...M0, motion: true, trig: "move", mSpeed: 3 }, motion: { kind: "anim", id: "pm_tires", name: "Rotating tires" } },
  { id: "m_flames", folder: "3. Motion", name: "Kindling flames", note: "a prop motion: its parts named Flame flicker while it moves", o: { ...M0, motion: true, trig: "move", mSpeed: 3 }, motion: { kind: "anim", id: "pm_flames", name: "Kindling flames" } },
  { id: "f_uniform", folder: "4. Flock", name: "Uniform Follow", note: "an equal delay in motion", o: { delay: "uniform", delayF: 6 } },
  { id: "f_random", folder: "4. Flock", name: "Random Follow", note: "every object has a random delay inside the range", o: { delay: "random", delayMin: 4, delayMax: 20 } },
  { id: "f_quick", folder: "4. Flock", name: "Uniform Quick Follow", note: "a short equal delay", o: { delay: "uniform", delayF: 2 } },
  { id: "f_wave", folder: "4. Flock", name: "Follow Wave", note: "wave effects are delayed along the flock too", o: { delay: "uniform", delayF: 6, wm: true, wy0: -2, wy1: 2, wmLen: 24 } },
  { id: "f_wave_rot", folder: "4. Flock", name: "Follow Wave & Rotate", note: "a delayed wave with a swing", o: { delay: "uniform", delayF: 6, wm: true, wy0: -2, wy1: 2, wmLen: 24, wr: true, wr0: -15, wr1: 15, wrLen: 24 } },
  { id: "f_wave_scale", folder: "4. Flock", name: "Follow Wave & Scale", note: "a delayed wave with a pulse", o: { delay: "uniform", delayF: 6, wm: true, wy0: -2, wy1: 2, wmLen: 24, ws: true, wsw0: 90, wsw1: 110, wsLen: 24 } },
  { id: "f_motion", folder: "4. Flock", name: "Follow Motion", note: "the leader's blend motion plays down the flock one after another", o: { delay: "uniform", delayF: 8 } },
];
export const PFOLDERS: PFolder[] = ["1. Transform", "2. Wave", "3. Motion", "4. Flock"];

// ---- the simulator: one object, one step per timeline frame ----
export interface PIn { x: number; y: number; click: boolean; wheel?: number }      // the cursor (the object's parent space), a click this frame (wheel: MP-1 takes only)
export interface PStart { x: number; y: number; rot: number; sx: number; sy: number; z?: number; view?: number; flipSx: boolean; side?: number; fwd?: number }      // flipSx = it mirrors by its size (objects); a rig turns its view instead (side = its side-view angle); z = its depth; fwd = its own Forward Angle (Cartoon Animator keeps it on the object, not in the profile)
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
export interface PEnv { fps: number; ref: number; anchor: [number, number]; motion?: PMotion | null; L?: [number, number, number, number]; pr?: number; hold?: boolean; df?: number; front?: number; lead?: number }      // lead = a body that bends is led by its neck, not by its pivot: how far the neck is ahead of the pivot (parent units); st.x / st.y are the neck's way then. front = how far the drawing reaches ahead of its pivot (world units): with Turn the string is tied to its nose, so the cursor runs in front of the beak and not on the body. df = how much of a timeline frame this step is (1 = a whole one; the live view steps with the screen, 60 times a second). ref = the frame's height (mouse travel is measured against it); cursor and anchor are in the WORLD; L = world -> parent space (2 x 2, the parent's inverse), pr = the parent's turn in the world (deg); hold = a flock follower still waiting for its delay (its wave and motion wait too)
export interface PState { s: PStart; face0: 1 | -1; wx: number | null; cx: number; cy: number; x: number; y: number; vx: number; vy: number; dir: 1 | -1; dc: number; head: number; pm: number; pr: number; ps: number; ww: number; mu: number; mw: number; mt: number; mplay: boolean; go: boolean; idle: number; n: number; ux: number; uy: number; rs: 1 | -1 }
export interface POut { x: number; y: number; z: number; rot: number; sx: number; sy: number; view?: number; dir: 1 | -1; mu: number; mk: number; mw: number }
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), DEG = 180 / Math.PI;
const h1 = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const vnoise = (x: number, seed: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f), a = h1(i + seed * 57.3), b = h1(i + 1 + seed * 57.3); return a + (b - a) * u; };
// a wave's place between "from" (0) and "to" (1) at u loops; every tween starts in the middle
export function tweenAt(t: PTween, u: number, seed = 0): number {
  if (t === "linear") { const f = u - 0.25 - Math.floor(u - 0.25); return 0.5 + 0.5 * (4 * Math.abs(f - 0.5) - 1); }      // from the middle up to "to", down to "from", back
  if (t === "step") { const k = ((Math.floor(4 * u) % 4) + 4) % 4; return [0.5, 1, 0.5, 0][k]; }      // Step (Twitch): it jumps among the start, high and low points
  if (t === "cycle") { const k = Math.floor(2 * u), f = 2 * u - k, a = k === 0 ? 0.5 : h1(k + seed * 13.7), b = h1(k + 1 + seed * 13.7), e = f * f * (3 - 2 * f); return a + (b - a) * e; }      // a new place inside the range every half loop
  return cl(0.5 + ((vnoise(u * 2.3, seed) + 0.5 * vnoise(u * 5.1, seed + 9) - 0.75) / 0.75) * 0.5 * (1 - Math.exp(-u * 6)), 0, 1);      // noise: it never repeats
}
// the mouse's travel along a direction (CTA: Y = up), in frame heights
const along = (a: PAx, dx: number, dy: number, ref: number) => (a === "x" ? dx : a === "-x" ? -dx : a === "y" ? -dy : dy) / ref;
const turnV = (x: number, y: number, deg: number): [number, number] => { const r = deg / DEG, c = Math.cos(r), q = Math.sin(r); return [x * c - y * q, x * q + y * c]; };
const toPar = (L: PEnv["L"], x: number, y: number): [number, number] => (L ? [L[0] * x + L[2] * y, L[1] * x + L[3] * y] : [x, y]);
export const facesLeft = (fwd: number) => { const a = ((fwd % 360) + 360) % 360; return a > 180 && a < 360; };
export function pilotStart(s: PStart, o: PilotOpts): PState {
  const face0: 1 | -1 = s.flipSx ? ((s.sx < 0 ? -1 : 1) * (facesLeft(s.fwd ?? o.fwd) ? -1 : 1) as 1 | -1) : (s.view ?? 0) < 0 ? -1 : 1;
  return { s, face0, wx: null, cx: 0, cy: 0, x: s.x, y: s.y, vx: 0, vy: 0, dir: face0, dc: 0, head: s.rot, pm: 0, pr: 0, ps: 0, ww: 0, mu: 0, mw: 0, mt: 0, mplay: false, go: false, idle: 99, n: 0, ux: 0, uy: 0, rs: 1 };
}
/** the string's length: Lazy Mouse 20 = 8% of the frame's height, 100 = 40% */
export const stringOf = (lazy: number, ref: number) => cl(lazy, 0, 100) * 0.004 * ref;
export function pilotStep(st: PState, o: PilotOpts, set: PuppetSet, inp: PIn, env: PEnv): POut {
  const s = st.s, fps = env.fps, dt = (env.df ?? 1) / fps, ref = env.ref, fwd = s.fwd ?? o.fwd;
  // Lazy Mouse = a string between the cursor and the object, as in Cartoon Animator ("a distance offset between the cursor and the actual
  // offsets"; measured in Reallusion's own clips: the gap is the same at any speed). The object stands while the string is slack and is
  // pulled straight at the cursor when it is tight, so its way is smooth and its head points at the cursor. SOFT = the string gives a little.
  const df = env.df ?? 1, ez = (k: number) => (df === 1 ? k : 1 - Math.pow(1 - k, df)), T: [number, number] = [inp.x - env.anchor[0], inp.y - env.anchor[1]], R = stringOf(set.lazy, ref) + (o.move && o.faceOn && o.face === "turn" ? (env.front ?? 0) * Math.min(1, set.lazy / 5) : 0), px = st.x, py = st.y, pcx = st.cx, pcy = st.cy;
  const lag = (cl(set.lazy, 0, 100) / 100) * 0.35, soft = lag > 1e-4 ? 1 - Math.exp(-dt / lag) : 1, fx = o.move && o.mx > 0, fy = o.move && o.my > 0;      // only the axes it moves on hang on the string (a car on its road: left and right); on the others the mouse is only softened (turn, size, Z)
  { const hx = T[0] - st.cx, hy = T[1] - st.cy, d = Math.hypot(fx ? hx : 0, fy ? hy : 0), a = d > R ? (R > 0 ? (1 - R / d) * (1 - Math.exp((-dt * 60) / (3 * Math.min(1, Math.max(0.05, set.lazy / 20))))) : 1) : 0; st.cx += hx * (fx ? a : soft); st.cy += hy * (fy ? a : soft); }
  const pull: [number, number] = [!o.move || fx ? T[0] - st.cx : 0, !o.move || fy ? T[1] - st.cy : 0], pl = Math.hypot(...pull);      // where the cursor is, seen from the object
  // Move: X / Y strengths along the screen (World) or along the object's own facing in the world (Local); then into its parent's space
  let ox = o.move ? st.cx * o.mx : 0, oy = o.move ? st.cy * o.my : 0;
  if (o.move && o.space === "local") [ox, oy] = turnV(ox, oy, (env.pr ?? 0) + s.rot + (fwd - 90));      // Local: the mouse's right = the object's own forward (its turn + Forward Angle): objects aimed outward fly outward
  const [pox, poy] = toPar(env.L, ox, oy); st.x = s.x + pox; st.y = s.y + poy;
  const dx = st.x - px, dy = st.y - py, wdx = st.cx - pcx, wdy = st.cy - pcy, wd = Math.hypot(wdx, wdy); st.ux += (wdx / df - st.ux) * ez(0.5); st.uy += (wdy / df - st.uy) * ez(0.5);      // the mouse's own speed: it drives the waves, the motion and the facing also when Move is off
  st.vx += (dx / df - st.vx) * ez(0.5); st.vy += (dy / df - st.vy) * ez(0.5);
  const sp = Math.hypot(st.vx, st.vy) * fps, slow = ref * 0.04;      // units a second
  const ms = Math.hypot(st.ux, st.uy) * fps; st.idle = (wd / df) * fps > slow ? 0 : st.idle + df; st.n++;
  // Face Cursor. Flip: to the side the cursor is on (on a string: seen from the object, before it is pulled there; else the way it travels), a
  // short moment the same way before it turns - no jitter
  const strung = (fx || fy) && R > ref * 0.012;
  if (o.faceOn && o.face === "flip") { const v = strung && fx ? pull[0] : o.move ? st.ux * fps : Math.abs(T[0]) > ref * 0.02 ? T[0] : 0, lim = strung && fx ? R * 0.3 : o.move ? slow : 0, want = v > lim ? 1 : v < -lim ? -1 : 0; if (want && want !== st.dir) { st.dc += df; if (st.dc >= 2) { st.dir = want as 1 | -1; st.dc = 0; } } else st.dc = 0; }
  // Turn (Override Rotation): it points at the cursor (Smoothness = how gently it comes round); glued to the cursor, along its travel. It keeps
  // its heading while it stands and the cursor is close over it
  const turn = o.faceOn && o.face === "turn";
  const goes = o.move && (o.mx > 0 || o.my > 0), near = goes ? R * 0.3 : ref * 0.02;
  if (turn) { let H: [number, number] | null = null, w = 1;
    if (goes ? strung : pl > 0 || Math.hypot(...T) > near) { const q: [number, number] = goes ? [pull[0] * o.mx, pull[1] * o.my] : T, d = goes ? pl : Math.hypot(...T); if (d > near) { H = toPar(env.L, ...(o.space === "local" && goes ? turnV(q[0], q[1], (env.pr ?? 0) + s.rot + (fwd - 90)) : q)); w = cl((d - near) / Math.max(1e-6, goes ? R * 0.4 : ref * 0.03), 0, 1); } }
    else if ((goes ? sp : ms) > slow) H = goes ? [st.vx, st.vy] : toPar(env.L, st.ux, st.uy);
    if (H) { let h = Math.atan2(H[1], H[0]) * DEG - (fwd - 90); while (h - st.head > 180) h -= 360; while (h - st.head < -180) h += 360; st.head += (h - st.head) * ez(1 / (1 + 0.35 * Math.max(0, o.smooth))) * w; } }
  // Rotate / Scale / Move Z: an amount and the mouse direction that drives it
  const rAxis = o.rot && !turn ? o.rr * 60 * along(o.rAx, st.cx, st.cy, ref) : 0;
  const zm = o.move && o.mz ? -o.mz * along(o.mzAx, st.cx, st.cy, 1) : 0;      // Move Z: depth, a multiplier of the mouse's travel like X and Y (Z 1.0 = one unit nearer per pixel)
  const sxF = o.scale ? Math.pow(2, o.sw * along(o.swAx, st.cx, st.cy, ref)) : 1, syF = o.scale ? (o.uni ? sxF : Math.pow(2, o.sh * along(o.shAx, st.cx, st.cy, ref))) : 1;
  // Wave on top (it eases in over the first frames; Use Mouse Movement: it runs with the mouse's speed)
  const run = env.hold ? 0 : o.wMouse ? cl((ms / (ref * 0.5)) * (Math.max(0, o.wSpeed) / 3), 0, 4) : 1; if (!env.hold) st.ww = Math.min(1, st.ww + df / 8);
  st.pm += (run * df) / Math.max(2, o.wmLen); st.pr += (run * df) / Math.max(2, o.wrLen); st.ps += (run * df) / Math.max(2, o.wsLen);
  const wav = (a0: number, a1: number, t: PTween, ph: number, seed: number, rest: number) => rest + (a0 + (a1 - a0) * tweenAt(t, ph, seed) - rest) * st.ww;
  const U = ref / 100; let wxo = 0, wyo = 0, wz = 0, wr = 0, wsx = 1, wsy = 1;
  if (o.wm) { wxo = wav(o.wx0, o.wx1, o.wmTween, st.pm, 1, 0) * U; wyo = -wav(o.wy0, o.wy1, o.wmTween, st.pm, 2, 0) * U; wz = wav(o.wz0, o.wz1, o.wmTween, st.pm, 3, 0) * U; }      // Y up = positive; Z = depth
  if (o.wr) wr = wav(o.wr0, o.wr1, o.wrTween, st.pr, 4, 0);
  if (o.ws) { wsx = wav(o.wsw0, o.wsw1, o.wsTween, st.ps, 5, 100) / 100; wsy = o.wsLock ? wsx : wav(o.wsh0, o.wsh1, o.wsTween, st.ps, 6, 100) / 100; }
  const rot = (turn ? st.head : s.rot + rAxis) + wr;
  if (o.wm && o.wmSpace === "local") [wxo, wyo] = turnV(wxo, wyo, rot);      // along its own turned axes (with Turn the wave turns with it)
  else if (o.wm) [wxo, wyo] = toPar(env.L, wxo, wyo);      // World: along the screen, whatever its parent
  // Motion: its own frame follows the mouse's travel (Speed 3 = the feet keep up with the ground) or plays on a click
  let mk = 0, mu = 0; const M = o.motion && !env.hold ? env.motion : null;
  if (M) {
    const rate = Math.max(0.1, o.mSpeed) / 3, L = Math.max(1, M.len);
    if (o.trig === "move") {
      const ground = M.travel > 1e-3, moves = o.move && (o.mx > 0 || o.my > 0), dist = !moves ? wd : o.my > 0 ? Math.hypot(dx, dy) : Math.abs(dx);      // (Move off: the mouse's own travel plays it)
      let sg = 1; if (ground) { sg = moves && !(o.faceOn && o.face === "flip") && Math.abs(dx) > 1e-6 ? (dx * st.face0 >= 0 ? 1 : -1) : 1; if (o.reverse) sg = -sg; }      // a walk against its facing (no Flip) steps backward
      else if (o.reverse) { if (wd > 1e-6) st.rs = (Math.abs(wdx) > Math.abs(wdy) * 0.3 ? wdx * st.face0 : -wdy) >= 0 ? 1 : -1; sg = st.rs; }      // Reverse Animation: forward along its facing (or up), backward the other way
      const step = ground ? timeAt(M, Math.max(0, travelAt(M, Math.abs(st.mu)) + dist * rate)) - Math.abs(st.mu) : st.idle < 3 ? rate * df : 0;      // Speed 3 = the feet keep up with the ground exactly
      const u0 = st.mu; st.mu += Math.min(step, L / 3) * sg; const active = st.idle < 3; if (active) st.go = true;
      // walking along the ground (Move X only): the body goes where the motion's own steps put it - the standing foot stays planted
      if (M.raw && ground && ((o.move && o.mx > 0 && o.my === 0) || (!moves && !o.inPlace))) { st.wx = (st.wx ?? s.x) + bodyAt(M, st.mu) - bodyAt(M, u0); }
      st.mw = M.hold ? (st.go ? 1 : 0) : st.mw + ((active ? 1 : 0) - st.mw) * ez(active ? 0.35 : 0.12);
    } else {
      if (inp.click) { st.go = true; if (o.click === "play") { st.mplay = true; st.mt = 0; } else st.mplay = !st.mplay; }
      if (st.mplay) { st.mt += rate * df; if (o.click === "play" && st.mt >= L) { st.mt = L; st.mplay = false; } }
      st.mu = o.reverse ? L - st.mt : st.mt; st.mw = st.go ? (M.hold ? 1 : st.mw + (1 - st.mw) * ez(0.6)) : 0;      // from the first click it is the motion's (a played one holds its last frame)
    }
    if (o.trig === "click" && o.click === "play") { mu = cl(st.mu, 0, L); }
    else { mk = Math.floor(st.mu / L + 1e-9); mu = st.mu - mk * L; }
  }
  const flipOn = o.faceOn && o.face === "flip", flip = s.flipSx && flipOn ? st.dir * st.face0 : 1;
  let lx = 0, ly = 0; if (env.lead && turn) { const a = (st.head + fwd - 90) / DEG, a0 = (s.rot + fwd - 90) / DEG; lx = env.lead * (Math.cos(a0) - Math.cos(a)); ly = env.lead * (Math.sin(a0) - Math.sin(a)); }
  return { x: (st.wx ?? st.x) + wxo + lx, y: st.y + wyo + ly, z: (s.z ?? 0) + zm + wz, rot, sx: s.sx * sxF * wsx * flip, sy: s.sy * syF * wsy, ...(s.flipSx || !flipOn ? {} : { view: (s.side ?? 90) * st.dir }), dir: st.dir, mu, mk, mw: M ? st.mw : 0 };
}
// the flock: how many frames each member is behind the leader (leader first = 0). Uniform = each one "frames" behind the one before;
// Random = each its own delay between min and max
export function flockDelays(n: number, how: PilotOpts["delay"], frames: number, min = Math.max(1, frames * 0.5), max = frames * 2): number[] {
  const out = [0]; let seed = 7; const lo = Math.max(0, Math.min(min, max)), hi = Math.max(min, max);
  for (let i = 1; i < n; i++) { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; out.push(how === "none" ? 0 : how === "uniform" ? i * Math.max(0, Math.round(frames)) : Math.round(lo + (hi - lo) * r)); }
  return out;
}

// ---- a take: transform keys on the object's own rows + one Puppet Clip ----
const tolOf = (q: string, p = q.slice(q.indexOf("|") + 1)) => (p === "t.x" || p === "t.y" || p === "t.z" ? 1 : p === "t.sx" || p === "t.sy" ? 0.003 : p === "opacity" ? 0.004 : 0.12);      // px / size factor / degrees
export const TRK = ["t.x", "t.y", "t.z", "t.rot", "t.sx", "t.sy", "rig.view"];      // what a take writes as keys (the Transform track)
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
// loose (a walk): Position X / Y keys only follow the path's own shape within loose units, and what the walk's steps add on top (the body
// moving by its own stride, not evenly) is returned as resid - frame by frame - for the Puppet Clip, so it still plays back exactly
// (the standing foot stays planted) with few Position keys
export function takeKeys(s: Scene, id: Id, f0: number, frames: Record<string, number>[], pre: Record<string, number>, opt: boolean, loose = 0): { scene: Scene; props: string[]; resid: Record<string, number[]> } {
  const N = frames.length, A = s.anim ?? { fps: 24, frames: 120, tracks: {} }, tr = { ...(A.tracks[id] ?? {}) }, props: string[] = [], resid: Record<string, number[]> = {};
  for (const p of TRK) {
    if (!frames.some((r) => r[p] !== undefined)) continue; const v = column(frames, p), had = !!tr[p]?.length;
    if (!had && pre[p] !== undefined && v.every((q) => Math.abs(q - pre[p]) < 1e-6)) continue;      // it never moved
    const lo = opt && loose > 0 && (p === "t.x" || p === "t.y"), k0 = thinKeys(v, opt ? (lo ? loose : tolOf(p)) : 0);
    if (lo) { const r = v.map((q, i) => Math.round((q - Number(valueAt(k0, i))) * 1e3) / 1e3); if (r.some((q) => Math.abs(q) > 1e-3)) resid[p] = r; }
    const ks = k0.map((k) => ({ ...k, f: k.f + f0 }));
    tr[p] = [...(tr[p] ?? []).filter((k) => k.f < f0 || k.f > f0 + N - 1), ...ks].sort((a, b) => a.f - b.f); props.push(p);
  }
  if (!props.length) return { scene: s, props, resid };
  return { scene: { ...s, anim: { ...A, frames: Math.max(A.frames, f0 + N), tracks: { ...A.tracks, [id]: tr } } }, props, resid };
}
// the blended motion as ONE Puppet Clip (the values the motion drove frame by frame: bones, opacity, picture...); null = nothing to keep
export function puppetClip(s: Scene, char: Id, name: string, at: number, frames: Record<string, number>[], pre: Record<string, number>, fb = false, resid: Record<string, number[]> = {}): MClip | null {
  const props = [...new Set(frames.flatMap((r) => Object.keys(r)))].filter((p) => !TRK.includes(p)), keys: Record<string, Key[]> = {}, N = frames.length; if (!N) return null;
  for (const [p, r] of Object.entries(resid)) keys[TKO + p.slice(2)] = thinKeys(r, 0.05);      // the walk's own steps on top of the Position keys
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
