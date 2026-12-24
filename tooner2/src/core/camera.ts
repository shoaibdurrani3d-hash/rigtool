// Camera mode (Stage 7): what the 2D camera does over time. The camera itself (pan, zoom, roll, dolly, focus, blur, shake) is on the scene and
// its keys are the "cam:" tracks (core/anim.ts), so everything here only reads or writes normal, editable keys:
//   moves (zoom in / out, slide in / out, push, whip, handheld shake, dolly zoom) with strength + length, your own saved moves,
//   saved shots + the switch track ("cam:" / "shot", hold keys naming the shot on air, "" = the main camera), follow an object with damping.
import { applyPose, CAMK, newAnim, putKey, readVal, removeKeys, setKey, valueAt, type Key, type KeyFx } from "./anim";
import { affApply, CAM_DEF, camOf, geomBox, worldAff, type CamProp } from "./geom";
import { reduceKeys } from "./motion3d";
import { noise1 } from "./motion";
import type { Camera, CamFollow, CamShot, Id, Scene } from "./types";

export const CAM_LABEL: Record<CamProp, string> = { x: "Pan X", y: "Pan Y", zoom: "Zoom", roll: "Roll", dolly: "Dolly zoom", focus: "Focus depth", blur: "Depth blur", shake: "Shake", shakeSpeed: "Shake speed", shakeRoll: "Shake roll" };
export const CAM_STEP: Record<CamProp, number> = { x: 1, y: 1, zoom: 0.01, roll: 0.1, dolly: 0.01, focus: 0.01, blur: 0.5, shake: 0.5, shakeSpeed: 0.05, shakeRoll: 0.1 };
export const CAM_PROPS = Object.keys(CAM_LABEL) as CamProp[];
export const camVal = (c: Camera, p: CamProp): number => (c[p] as number | undefined) ?? CAM_DEF[p];
const LIM: Partial<Record<CamProp, [number, number]>> = { zoom: [0.05, 20], dolly: [-0.6, 3], blur: [0, 200], shake: [0, 400], shakeSpeed: [0.05, 10], focus: [0, 4] };
export const camClamp = (p: CamProp, v: number) => { const L = LIM[p]; return L ? Math.max(L[0], Math.min(L[1], v)) : v; };

// ---- the handheld shake: smooth noise, the same at the same time (preview = export); its size on screen does not grow with the zoom ----
export function camShake(c: Camera | undefined, t: number): { dx: number; dy: number; roll: number } | null {
  const a = c?.shake ?? 0, ro = c?.shakeRoll ?? 0; if (!c || (a <= 0 && !ro)) return null;
  const T = t * 1.6 * (c.shakeSpeed ?? 1), n = (k: number) => (noise1(T + k * 97.3) * 2 - 1) * 0.72 + (noise1(T * 2.7 + k * 41.9) * 2 - 1) * 0.28, z = Math.max(0.05, c.zoom);
  return { dx: (n(1) * a) / z, dy: (n(2) * a) / z, roll: n(3) * ro };
}

// ---- depth blur: neighbouring layers (draw order) with nearly the same blur are drawn and blurred together; at most 14 pictures a frame ----
// blend modes that need what is under them (multiply, overlay, water...) are drawn straight on the picture, unless that would make too many runs
export interface DofRun { a: number; b: number; r: number }
export function dofRuns(blur: number[], blends: number[], min: number, max = 14): DofRun[] {
  const make = (tol: number, direct: boolean): DofRun[] => {
    const out: (DofRun & { sum: number; n: number })[] = [];
    for (let i = 0; i < blur.length; i++) {
      const L = out[out.length - 1], special = blends[i] !== 0, r = (special && direct) || blur[i] < min ? 0 : blur[i];
      if (L && special && !direct) { L.b = i + 1; continue; }
      if (L && L.r > 0 === r > 0 && Math.abs(L.r - r) <= tol) { L.b = i + 1; L.sum += r; L.n++; L.r = L.sum / L.n; }
      else out.push({ a: i, b: i + 1, r, sum: r, n: 1 });
    }
    return out.map(({ a, b, r }) => ({ a, b, r }));
  };
  let runs: DofRun[] = [];
  for (const direct of [true, false]) for (const tol of [0.3, 0.8, 2, 5, 12, 30]) { runs = make(tol, direct); if (runs.filter((q) => q.r > 0).length <= max) return runs; }
  return make(1e9, false);
}

// ---- ready moves ----
export type CamEase = "smooth" | "linear" | "in" | "out" | "over" | "bounce";
export const CAM_EASES: [CamEase, string][] = [["smooth", "Smooth"], ["linear", "Linear"], ["in", "Slow start"], ["out", "Slow end"], ["over", "Overshoot"], ["bounce", "Bounce"]];
const easeKey = (e: CamEase): { i: Key["i"]; o: Key["o"]; fx?: KeyFx } => e === "smooth" ? { i: "ease", o: "ease" } : e === "in" ? { i: "linear", o: "ease" } : e === "out" ? { i: "ease", o: "linear" } : e === "over" ? { i: "ease", o: "linear", fx: { k: "overshoot", a: 1 } } : e === "bounce" ? { i: "ease", o: "linear", fx: { k: "bounce" } } : { i: "linear", o: "linear" };
export type CamDir = "left" | "right" | "up" | "down";
const DIR: Record<CamDir, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
export type CamMoveId = "zoomin" | "zoomout" | "slidein" | "slideout" | "push" | "whip" | "hand" | "dolly";
export interface CamMoveDef { id: CamMoveId; name: string; tip: string; len: number; ease: CamEase; dir?: CamDir }
export const CAM_MOVES: CamMoveDef[] = [
  { id: "zoomin", name: "Zoom in", len: 24, ease: "smooth", tip: "Closer on the middle of the picture" },
  { id: "zoomout", name: "Zoom out", len: 24, ease: "smooth", tip: "Wider. With no room to go wider it starts close and ends on the picture you have now (the scene's edges never show)" },
  { id: "slidein", name: "Slide in", len: 24, ease: "out", dir: "right", tip: "The camera travels in the direction and stops on the picture you have now" },
  { id: "slideout", name: "Slide out", len: 24, ease: "in", dir: "right", tip: "The camera leaves the picture you have now in the direction" },
  { id: "push", name: "Push", len: 72, ease: "linear", dir: "right", tip: "A slow, steady move in with a little drift in the direction" },
  { id: "whip", name: "Whip", len: 8, ease: "over", dir: "right", tip: "A very fast pan that swings past and settles" },
  { id: "hand", name: "Handheld", len: 72, ease: "smooth", tip: "A living, hand-held camera: the Shake fades in and out" },
  { id: "dolly", name: "Dolly zoom", len: 36, ease: "smooth", tip: "The main plane keeps its size while the background grows behind it (vertigo)" },
];
export interface CamMoveOpts { strength: number; len: number; ease: CamEase; dir: CamDir }      // strength 1 = 100 %
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const grow = (s: Scene, f: number): Scene => { const A = s.anim ?? newAnim(); return s.anim && A.frames >= f ? s : { ...s, anim: { ...A, frames: Math.max(A.frames, f) } }; };
// the main camera's value at frame f (its keys, else what it is now)
export const camAtFrame = (s: Scene, p: CamProp, f: number): number => { const k = s.anim?.tracks[CAMK]?.[p]; return k?.length ? Number(valueAt(k, f)) : Number(readVal(s, CAMK, p)); };
// keys on [f0, f1] replaced by these (values at their frames, the last one ends the move)
function write(s: Scene, p: CamProp, ks: [number, number][], ease: CamEase, tail: "keep" | "hold" = "keep"): Scene {
  const f0 = ks[0][0], f1 = ks[ks.length - 1][0], old = s.anim?.tracks[CAMK]?.[p] ?? [], first = old.find((q) => q.f === f0), last = old.find((q) => q.f === f1), E = easeKey(ease);
  let out = removeKeys(s, old.filter((q) => q.f > f0 && q.f < f1).map((q) => ({ id: CAMK, p, f: q.f })));
  ks.forEach(([f, v], i) => {
    const k: Key = { f, v: r3(camClamp(p, v)), i: i ? E.i : first?.i ?? "linear", o: i < ks.length - 1 ? E.o : last && tail === "keep" ? last.o : "linear" };
    if (i < ks.length - 1 && E.fx) k.fx = E.fx; else if (i === ks.length - 1 && last?.fx) k.fx = last.fx;
    out = putKey(out, CAMK, p, k);
  });
  return out;
}
export function addMove(s0: Scene, id: CamMoveId, f: number, o: CamMoveOpts): Scene {
  const L = Math.max(2, Math.round(o.len)), f1 = f + L, k = o.strength, [ux, uy] = DIR[o.dir], W = s0.frame.w, H = s0.frame.h; let s = grow(s0, f1);
  const at = (p: CamProp) => camAtFrame(s0, p, f), z = Math.max(0.05, at("zoom")), pan = (dist: number, back: boolean) => {
    for (const [p, u, S] of [["x", ux, W], ["y", uy, H]] as [CamProp, number, number][]) { if (!u) continue; const v = at(p), d = (u * S * dist * k) / z; s = write(s, p, back ? [[f, v - d], [f1, v]] : [[f, v], [f1, v + d]], o.ease); } };
  if (id === "zoomin") s = write(s, "zoom", [[f, z], [f1, z * (1 + 0.5 * k)]], o.ease);
  else if (id === "zoomout") { const to = z / (1 + 0.5 * k); s = write(s, "zoom", to >= 0.999 ? [[f, z], [f1, to]] : [[f, z * (1 + 0.5 * k)], [f1, z]], o.ease); }
  else if (id === "slidein") pan(0.5, true);
  else if (id === "slideout") pan(0.5, false);
  else if (id === "whip") pan(0.8, false);
  else if (id === "push") { s = write(s, "zoom", [[f, z], [f1, z * (1 + 0.2 * k)]], o.ease); pan(0.05, false); }
  else if (id === "dolly") { const v = at("dolly"); s = write(s, "dolly", [[f, v], [f1, v + 0.8 * k]], o.ease); }
  else { const v = at("shake"), q = Math.max(1, Math.min(12, Math.round(L / 4))), ro = at("shakeRoll"); s = write(s, "shake", [[f, v], [f + q, v + 16 * k], [f1 - q, v + 16 * k], [f1, v]], o.ease); s = write(s, "shakeRoll", [[f, ro], [f + q, ro + 0.7 * k], [f1 - q, ro + 0.7 * k], [f1, ro]], o.ease); }
  return s;
}

// ---- your own moves: the camera's keys over a range, kept as the change from the first frame (so a move works from any picture) ----
export interface SavedMove { len: number; keys: Partial<Record<CamProp, (Omit<Key, "v"> & { v: number })[]>> }      // f = 0..len, v = the change (zoom: a factor)
export function captureMove(s: Scene, f0: number, f1: number): SavedMove | null {
  const tr = s.anim?.tracks[CAMK]; if (!tr || f1 <= f0) return null; const out: SavedMove = { len: f1 - f0, keys: {} };
  for (const p of CAM_PROPS) {
    const ks = tr[p]; if (!ks?.length) continue;
    const a = Number(valueAt(ks, f0)), rel = (v: number) => (p === "zoom" ? v / Math.max(1e-6, a) : v - a), list = ks.filter((q) => q.f >= f0 && q.f <= f1).map((q) => ({ ...q }));
    if (!list.some((q) => q.f === f0)) list.unshift({ f: f0, v: a, i: "linear", o: "linear" }); if (!list.some((q) => q.f === f1)) list.push({ f: f1, v: Number(valueAt(ks, f1)), i: "linear", o: "linear" });
    const sc = p === "zoom" ? 1 / Math.max(1e-6, a) : 1, rows = list.map((q) => ({ ...q, f: q.f - f0, v: rel(Number(q.v)), ...(q.ho ? { ho: [q.ho[0], q.ho[1] * sc] as [number, number] } : {}), ...(q.hi ? { hi: [q.hi[0], q.hi[1] * sc] as [number, number] } : {}) }));
    if (rows.some((q) => Math.abs(q.v - (p === "zoom" ? 1 : 0)) > 1e-6)) out.keys[p] = rows;
  }
  return Object.keys(out.keys).length ? out : null;
}
export function applyMove(s0: Scene, m: SavedMove, f: number, strength = 1, len = m.len): Scene {
  let s = grow(s0, f + len); const k = len / Math.max(1, m.len);
  for (const p of CAM_PROPS) {
    const rows = m.keys[p]; if (!rows?.length) continue; const a = camAtFrame(s0, p, f), val = (v: number) => (p === "zoom" ? a * Math.max(0.02, 1 + (v - 1) * strength) : a + v * strength), sc = (p === "zoom" ? a : 1) * strength;
    s = removeKeys(s, (s.anim?.tracks[CAMK]?.[p] ?? []).filter((q) => q.f >= f && q.f <= f + len).map((q) => ({ id: CAMK, p, f: q.f })));
    for (const q of rows) s = putKey(s, CAMK, p, { ...q, f: f + Math.round(q.f * k), v: r3(camClamp(p, val(q.v))), ...(q.ho ? { ho: [q.ho[0], q.ho[1] * sc] } : {}), ...(q.hi ? { hi: [q.hi[0], q.hi[1] * sc] } : {}) });
  }
  return s;
}

// ---- saved shots + the switch track ----
export const SHOT_COLORS = ["#3f8fd8", "#d8783f", "#58a85a", "#a868c8", "#c8a53a", "#cf5a72", "#3fa8a0", "#8a8f9c"];
const bare = (c: Camera): Camera => { const { shot: _s, ...q } = c; void _s; return q; };
export function saveShot(s: Scene, name?: string): { scene: Scene; id: Id } {
  const L = s.shots ?? [], id = "sh" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); let n = L.length + 1; while (L.some((q) => q.name === "Shot " + n)) n++;
  const sh: CamShot = { id, name: name?.trim() || "Shot " + n, color: SHOT_COLORS[L.length % SHOT_COLORS.length], cam: bare(camOf(s)) };
  return { scene: { ...s, shots: [...L, sh] }, id };
}
export const setShot = (s: Scene, id: Id, p: Partial<CamShot>): Scene => ({ ...s, shots: (s.shots ?? []).map((q) => (q.id === id ? { ...q, ...p } : q)) });
export const updateShot = (s: Scene, id: Id): Scene => setShot(s, id, { cam: bare(camOf(s)) });
// deleting a shot also takes its cuts off the switch track (the camera before it stays on)
export function deleteShot(s: Scene, id: Id): Scene {
  const ks = (s.anim?.tracks[CAMK]?.shot ?? []).filter((q) => q.v === id).map((q) => ({ id: CAMK, p: "shot", f: q.f }));
  return { ...removeKeys(s, ks), shots: (s.shots ?? []).filter((q) => q.id !== id) };
}
// ✂ cut: from frame f this shot is on air ("" = the main camera), until the next cut
export function cutTo(s: Scene, id: Id | "", f: number): Scene {
  let out = grow(s, f); const ks = out.anim?.tracks[CAMK]?.shot ?? [];
  if (f > 0 && !ks.some((q) => q.f < f)) out = putKey(out, CAMK, "shot", { f: 0, v: "", i: "linear", o: "hold" });
  return putKey(out, CAMK, "shot", { f, v: id, i: "linear", o: "hold" });
}
export interface ShotSpan { f0: number; f1: number; id: Id | "" }
export function shotSpans(s: Scene): ShotSpan[] {
  const ks = s.anim?.tracks[CAMK]?.shot ?? [], end = s.anim?.frames ?? 0;
  return ks.map((k, i) => ({ f0: i ? k.f : 0, f1: i < ks.length - 1 ? ks[i + 1].f : Math.max(end, k.f), id: s.shots?.some((q) => q.id === k.v) ? String(k.v) : "" }));
}
export const shotAt = (s: Scene): CamShot | null => { const c = camOf(s); return c === s.camera ? null : s.shots?.find((q) => q.id === s.camera.shot) ?? null; };
// ➜ move there: the main camera travels from its picture at f to the shot in len frames (normal keys on what differs)
export function moveToShot(s0: Scene, id: Id, f: number, len: number, ease: CamEase): Scene {
  const c = s0.shots?.find((q) => q.id === id)?.cam; if (!c) return s0; const f1 = f + Math.max(1, Math.round(len)); let s = grow(s0, f1);
  for (const p of CAM_PROPS) { const a = camAtFrame(s0, p, f), b = camVal(c, p); if (Math.abs(a - b) > 1e-6 || s0.anim?.tracks[CAMK]?.[p]?.length) s = write(s, p, [[f, a], [f1, b]], ease); }
  return s;
}
// an edit of the camera's values: the shot on air when there is one (its framing), else the main camera (keys follow Auto-key as everywhere)
export function editCam(s: Scene, v: Partial<Record<CamProp, number>>): Scene {
  const c: Partial<Camera> = {}; for (const p in v) c[p as CamProp] = r3(camClamp(p as CamProp, v[p as CamProp]!));
  const sh = shotAt(s); return sh ? setShot(s, sh.id, { cam: { ...sh.cam, ...c } }) : { ...s, camera: { ...s.camera, ...c } };
}

// ---- follow an object: Pan keys from its motion through a damper (no jerk at the start; 0 = glued to it) ----
const topOf = (s: Scene, id: Id): Id => { let n = s.nodes[id]; for (let i = 0; n?.parent && s.nodes[n.parent] && i < 99; i++) n = s.nodes[n.parent]; return n?.id ?? id; };
function middle(s: Scene, id: Id): [number, number] {      // the middle of the object's box (main plane coordinates, before the camera)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (q: Id) => { const n = s.nodes[q]; if (!n || !n.visible) return; if (n.kind === "group") { n.children.forEach(eat); return; } const b = geomBox(n.geom), m = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) { const p = affApply(m, x, y); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } };
  eat(id); return x1 >= x0 ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0];
}
export function followObject(s0: Scene, o: CamFollow): Scene {
  const n0 = s0.nodes[o.id], f0 = Math.max(0, Math.min(o.f0, o.f1)), f1 = Math.max(o.f0, o.f1); if (!n0 || f1 <= f0) return s0;
  const s1 = grow(s0, f1), fps = s1.anim!.fps || 24, keep = new Set([topOf(s0, o.id)]), org: [number, number][] = []; let mid: [number, number] = [0, 0], d = 1;
  for (let f = f0; f <= f1; f++) { const q = applyPose(s1, f, keep), n = q.nodes[o.id], w = worldAff(q, n, false); org.push([w[4], w[5]]); if (f === f0) { mid = middle(q, o.id); d = Math.max(0.2, n.depth || 1); } }
  const cx = s0.frame.w / 2, cy = s0.frame.h / 2, z = Math.max(0.05, camAtFrame(s0, "zoom", f0)), start = [camAtFrame(s0, "x", f0), camAtFrame(s0, "y", f0)];
  // keep the picture's composition, or bring the object to the middle; look ahead = a part of the picture's width in the direction it moves
  const off = o.center ? [(mid[0] - cx) / d - org[0][0] / d, (mid[1] - cy) / d - org[0][1] / d] : [start[0] - org[0][0] / d, start[1] - org[0][1] / d];
  const tau = (Math.max(0, Math.min(100, o.damp)) / 100) * 0.9, dt = 1 / fps; let s = s1;
  (["x", "y"] as const).forEach((p, a) => {
    if (o.ax !== "xy" && o.ax !== p) return;
    s = removeKeys(s, (s.anim?.tracks[CAMK]?.[p] ?? []).filter((q) => q.f >= f0 && q.f <= f1).map((q) => ({ id: CAMK, p, f: q.f })));
    let v = o.damp > 0 ? start[a] : org[0][a] / d + off[a], vel = 0, look = 0;
    org.forEach((q, i) => {
      if (i) {
        const sp = (q[a] - org[i - 1][a]) / dt / d, want = (o.lead / 100) * ((a ? s0.frame.h : s0.frame.w) / z) * Math.max(-1, Math.min(1, sp / 200)); look += (want - look) * (1 - Math.exp(-dt / 0.35));
        const to = q[a] / d + off[a] + look;
        if (tau <= 0) v = to; else { const w = 2 / tau, k = 8; for (let j = 0; j < k; j++) { const h = dt / k; vel += (w * w * (to - v) - 2 * w * vel) * h; v += vel * h; } }      // critically damped: no overshoot
      }
      s = setKey(s, CAMK, p, f0 + i, r3(v));
    });
  });
  return { ...reduceKeys(s, CAMK, o.ax === "xy" ? ["x", "y"] : [o.ax], f0, f1, 0.5 / z), camFollow: { ...o, f0, f1 } };
}
