// H3 The scene camera as a camera: framing a character (wide ... close-up), saved shots (cut or glide), ready moves (push in, whip pan, dolly
// zoom, handheld...), following a target. Everything ends up as plain keys on the camera's timeline row, few of them and on smooth curves,
// so whatever a button made can be changed by hand. Nothing here is drawn: camAff (core/geom.ts) is the only place that applies a camera.
import { applyPose, CAMK, newAnim, valueAt, type Key } from "./anim";
import { affApply, affOf, geomBox, worldAff } from "./geom";
import { poseBones, rigOf, viewRig, viewSide } from "./rig";
import { subtree } from "./doc";
import type { Camera, CamShot, Id, Scene } from "./types";

export type CamProp = "x" | "y" | "zoom" | "dolly" | "roll" | "blur" | "focus";
export const CAM_PROPS: { id: CamProp; label: string; step: number; tol: number }[] = [
  { id: "x", label: "Left / right", step: 1, tol: 1 }, { id: "y", label: "Up / down", step: 1, tol: 1 }, { id: "zoom", label: "Zoom", step: 0.01, tol: 0.0015 }, { id: "dolly", label: "Dolly zoom", step: 0.01, tol: 0.003 },
  { id: "roll", label: "Tilt °", step: 0.5, tol: 0.05 }, { id: "blur", label: "Depth blur", step: 1, tol: 0.3 }, { id: "focus", label: "Sharp at", step: 0.01, tol: 0.004 }];
export type Cam = Record<CamProp, number>;
const REST: Cam = { x: 0, y: 0, zoom: 1, dolly: 0, roll: 0, blur: 0, focus: 1 }, MORE = ["dolly", "roll", "blur", "focus"] as const, more = (p: CamProp) => p !== "x" && p !== "y" && p !== "zoom", clampZ = (z: number) => Math.min(40, Math.max(0.1, z)), r3 = (v: number) => Math.round(v * 1000) / 1000;
export const camNow = (s: Scene): Cam => { const c = s.camera; return { x: c.x, y: c.y, zoom: c.zoom, dolly: c.dolly ?? 0, roll: c.roll ?? 0, blur: c.blur ?? 0, focus: c.focus ?? 1 }; };
/** a camera as it is kept: what is at rest is left out (unless it was there already, or is keyed) */
const slim = (c: Cam, had?: Camera): Camera => { const o: Camera = { x: c.x, y: c.y, zoom: c.zoom }; for (const p of MORE) if (c[p] !== REST[p] || had?.[p] !== undefined) o[p] = c[p]; if (had?.corners) o.corners = true; return o; };
export const camKeys = (s: Scene, p: CamProp): Key[] => s.anim?.tracks[CAMK]?.[p] ?? [];
/** the camera at frame f (its keys, else where it stands) */
export function camAt(s: Scene, f: number): Cam { const c = camNow(s); for (const { id } of CAM_PROPS) { const k = camKeys(s, id); if (k.length) c[id] = Number(valueAt(k, f)); } return c; }
function withKeys(s: Scene, p: CamProp, keys: Key[]): Scene {
  const A = s.anim ?? newAnim(), T: Record<string, Key[]> = { ...(A.tracks[CAMK] ?? {}) }; if (keys.length) T[p] = [...keys].sort((a, b) => a.f - b.f); else delete T[p]; const tracks: typeof A.tracks = { ...A.tracks, [CAMK]: T }; if (!Object.keys(T).length) delete tracks[CAMK];
  return { ...s, anim: { ...A, tracks } };
}
const put = (ks: Key[], k: Key) => [...ks.filter((q) => q.f !== k.f), k];
const longer = (s: Scene, f: number): Scene => (s.anim && s.anim.frames < f ? { ...s, anim: { ...s.anim, frames: f } } : s);
export const atFrame = (s: Scene, f: number): Scene => ({ ...s, camera: slim(camAt(s, f), s.camera) });

/** the camera moved by hand at frame f. auto = it becomes a key (the first one also keeps where it was at frame 0); a value that has keys
 *  is always keyed; otherwise the camera just stands somewhere else */
export function setCam(s: Scene, p: Partial<Cam>, f: number, auto: boolean): Scene {
  let out = s; const was = camAt(s, f), stand: Partial<Cam> = {};
  for (const { id } of CAM_PROPS) { let v = p[id]; if (v === undefined || !Number.isFinite(v)) continue; if (id === "zoom") v = clampZ(v); v = r3(v); const ks = camKeys(out, id);
    if (ks.length || (auto && f > 0 && Math.abs(v - was[id]) > 1e-6)) out = withKeys(out, id, put(ks.length ? ks : [{ f: 0, v: was[id], i: "auto", o: "auto" }], { ...(ks.find((k) => k.f === f) ?? { i: "auto", o: "auto" }), f, v })); else stand[id] = v; }
  return atFrame({ ...out, camera: { ...out.camera, ...stand } }, f);
}
/** a key for everything here (what it shows now) */
export function keyCam(s: Scene, f: number): Scene { const c = camAt(s, f); let out = s; for (const { id } of CAM_PROPS) if (!more(id) || c[id] !== REST[id] || camKeys(s, id).length) out = withKeys(out, id, put(camKeys(out, id), { f, v: r3(c[id]), i: "auto", o: "auto" })); return out; }
/** no camera keys between two frames (all of them: the camera goes on standing where it is now) */
export function clearCam(s: Scene, f0 = -Infinity, f1 = Infinity, f = 0): Scene { const c = camAt(s, f); let out = s; for (const { id } of CAM_PROPS) { const ks = camKeys(out, id); if (ks.length) out = withKeys(out, id, ks.filter((k) => k.f < f0 || k.f > f1)); } return atFrame({ ...out, camera: { ...slim(c), ...(s.camera.corners ? { corners: true } : {}) } }, f); }

/** one value per frame from f0 on -> as few keys as keep it within tol, on smooth curves */
export function fewKeys(vals: number[], f0: number, tol: number): Key[] {
  const n = vals.length - 1, K = (i: number): Key => ({ f: f0 + i, v: r3(vals[i]), i: "auto", o: "auto" }); if (n < 1) return [K(0)];
  if (vals.every((v) => Math.abs(v - vals[0]) <= tol * 0.5)) return [K(0), K(n)]; const at = new Set([0, n]);
  for (let guard = 0; guard < n; guard++) { const L = [...at].sort((a, b) => a - b), ks = L.map(K); let any = false;
    for (let j = 1; j < L.length; j++) { let w = tol, wi = -1; for (let i = L[j - 1] + 1; i < L[j]; i++) { const e = Math.abs(Number(valueAt(ks, f0 + i)) - vals[i]); if (e > w) { w = e; wi = i; } } if (wi >= 0) { at.add(wi); any = true; } }
    if (!any) return ks; }
  return [...at].sort((a, b) => a - b).map(K);
}
/** the camera over a stretch of frames, given for every frame: replaces the keys that were there */
function bake(s: Scene, f0: number, C: Partial<Cam>[]): Scene {
  let out = s; const f1 = f0 + C.length - 1, before = camAt(s, f0), after = camAt(s, f1);
  for (const { id, tol } of CAM_PROPS) { if (C.every((c) => c[id] === undefined)) continue; const V = C.map((c) => c[id] ?? before[id]), old = camKeys(out, id); if (more(id) && !old.length && V.every((v) => v === REST[id])) continue;
    const keep = old.filter((k) => k.f < f0 || k.f > f1), ks = [...keep, ...fewKeys(V, f0, tol)]; if (f0 > 0 && !keep.some((k) => k.f < f0)) ks.push({ f: 0, v: r3(before[id]), i: "auto", o: "hold" }); out = withKeys(out, id, ks); }
  void after; return longer(out, f1);
}

/** the whole picture again, without any camera keys */
export const resetCam = (s: Scene): Scene => ({ ...clearCam(s), camera: { x: 0, y: 0, zoom: 1 } });

// ---------------- blur by depth ----------------
/** neighbours in the drawing order that are (nearly) equally soft, to be blurred together. Something that mixes with what is under it (blend
 *  modes) stays with its neighbours if they are as soft, else it is drawn straight on the picture. At most `max` blurred pictures. */
export function softRuns(soft: number[], blends: number[], max = 14): { a: number; b: number; r: number }[] {
  const make = (tol: number) => { const out: { a: number; b: number; r: number; w: number }[] = [];
    for (let i = 0; i < soft.length; i++) { const L = out[out.length - 1], bl = blends[i] ?? 0, near = !!L && L.r > 0 === soft[i] > 0 && Math.abs(L.r - soft[i]) <= tol * Math.max(1, soft[i] * 0.1), r = bl >= 4 || (bl === 1 && !near) ? 0 : soft[i];
      if (L && L.r > 0 === r > 0 && (r === 0 || near)) { L.b = i + 1; L.w++; L.r += (r - L.r) / L.w; } else out.push({ a: i, b: i + 1, r, w: 1 }); }
    return out.map(({ a, b, r }) => ({ a, b, r })); };
  let L = make(1); for (const t of [2, 5, 12, 40, 1e9]) { if (L.filter((q) => q.r > 0).length <= max) break; L = make(t); } return L;
}

// ---------------- shots ----------------
/** go to a view at frame f: glide = over this many frames (0 = a cut) */
export function goShot(s: Scene, to: Partial<Cam>, f: number, glide = 0): Scene {
  let out = s; const was = camAt(s, f), end = f + Math.max(0, Math.round(glide)), prev = camAt(s, Math.max(0, f - 1));
  for (const { id } of CAM_PROPS) { const v = to[id] ?? (id === "dolly" ? 0 : undefined); if (v === undefined) continue; let ks = camKeys(out, id); if (!ks.length && Math.abs(v - was[id]) < 1e-6) continue; if (f === 0 && !glide && !ks.length) { out = { ...out, camera: { ...out.camera, [id]: v } }; continue; }
    ks = ks.filter((k) => k.f < f || k.f > end); const last = [...ks].filter((k) => k.f < f).sort((a, b) => b.f - a.f)[0];
    if (!glide) {      // a cut: what was there is held up to the frame before
      if (f > 0) { if (last && last.f < f - 1 && last.o !== "hold") ks.push({ f: f - 1, v: r3(prev[id]), i: "auto", o: "hold" }); else if (last) ks = ks.map((k) => (k === last ? { ...k, o: "hold", ho: undefined, fx: undefined } : k)); else ks.push({ f: 0, v: r3(was[id]), i: "auto", o: "hold" }); }
      ks.push({ f, v: r3(v), i: "auto", o: "auto" });
    } else { if (!last && f > 0) ks.push({ f: 0, v: r3(was[id]), i: "auto", o: "hold" }); ks.push({ f, v: r3(was[id]), i: "auto", o: "ease" }, { f: end, v: r3(v), i: "ease", o: "auto" }); }
    out = withKeys(out, id, ks); }
  return atFrame(longer(out, end), f);
}
/** a saved shot as a whole view (what it does not say is at rest) */
export const shotCam = (q: Partial<Cam>): Cam => ({ ...REST, ...Object.fromEntries(Object.keys(REST).map((k) => [k, q[k as CamProp] ?? REST[k as CamProp]])) }) as Cam;
let seq = 0;
export function addShot(s: Scene, f: number, name?: string): { scene: Scene; id: string } { const c = camAt(s, f), id = "shot" + Date.now().toString(36) + (seq++).toString(36), L = s.shots ?? []; const sh: CamShot = { id, name: name ?? "Shot " + (L.length + 1), x: r3(c.x), y: r3(c.y), zoom: r3(c.zoom), ...Object.fromEntries(MORE.filter((p) => c[p] !== REST[p]).map((p) => [p, r3(c[p])])) }; return { scene: { ...s, shots: [...L, sh] }, id }; }
export const editShot = (s: Scene, id: string, p: Partial<CamShot> | null): Scene => { const L = (s.shots ?? []).flatMap((q) => (q.id !== id ? [q] : p ? [{ ...q, ...p }] : [])); const { shots: _o, ...rest } = s; void _o; return L.length ? { ...s, shots: L } : (rest as Scene); };

// ---------------- framing ----------------
type B4 = [number, number, number, number];
export interface Seen { box: B4; hip: [number, number]; head: [number, number]; face: B4 | null; depth: number }
function boxOf(s: Scene, id: Id): B4 | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of subtree(s, id, [])) { const sh = s.nodes[q]; if (!sh || sh.kind !== "shape" || !sh.visible || sh.opacity === 0) continue; const m = worldAff(s, sh, false), b = geomBox(sh.geom); if (!Number.isFinite(b.x0) || b.x1 - b.x0 < 1e-6) continue; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(m, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } }
  return x1 > x0 ? [x0, y0, x1, y1] : null;
}
/** where a target is in the scene (without the camera): its box, and for a character its hips and head */
export function targetAt(s: Scene, id: Id): Seen | null {
  const n = s.nodes[id]; if (!n) return null; const B = boxOf(s, id); if (!B) return null; const [x0, y0, x1, y1] = B; const mid: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2], r = rigOf(n); let hip = mid, head = mid, face: B4 | null = null;
  if (r) { const { a, mirror } = viewSide(r.view), M = poseBones(viewRig(r), a), W = n.parent ? worldAff(s, n, false) : affOf(n.t), at = (ids: string[]): [number, number] | null => { const b = r.bones.find((q) => ids.includes(q.id) || ids.includes(q.role as string)), m = b ? M.get(b.id) : null; return m ? affApply(W, mirror ? -m[4] : m[4], m[5]) as [number, number] : null; };
    hip = at(["hips", "hip", "pelvis"]) ?? mid; head = at(["head"]) ?? [hip[0], y0 + (y1 - y0) * 0.12];
    const hb = r.bones.find((q) => q.id === "head" || (q.role as string) === "head"), part = hb ? r.parts.filter((q) => q.bone === hb.id).map((q) => boxOf(s, q.node)).filter((q): q is B4 => !!q).sort((a, b2) => (b2[2] - b2[0]) * (b2[3] - b2[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0] : null; if (part && part[3] - part[1] > (y1 - y0) * 0.05) face = part; }
  return { box: [x0, y0, x1, y1], hip, head, face, depth: n.depth || 1 };
}
export const SIZES = [{ id: "wide", n: "Wide", t: "Small in the picture, with the place around" }, { id: "full", n: "Full", t: "From head to feet" }, { id: "medium", n: "Medium", t: "From the hips up" }, { id: "close", n: "Close-up", t: "Head and shoulders" }, { id: "eyes", n: "Face", t: "Only the face" }] as const;
export type SizeId = (typeof SIZES)[number]["id"];
/** the camera that shows these targets this large (side: -1 / 0 / 1 = left third, middle, right third) */
export function frameCam(s: Scene, ids: Id[], size: SizeId, side = 0): Pick<Cam, "x" | "y" | "zoom"> | null {
  const T = ids.map((q) => targetAt(s, q)).filter((q): q is Seen => !!q); if (!T.length) return null; const { w: fw, h: fh } = s.frame;
  const X0 = Math.min(...T.map((t) => t.box[0])), X1 = Math.max(...T.map((t) => t.box[2])), Y0 = Math.min(...T.map((t) => t.box[1])), Y1 = Math.max(...T.map((t) => t.box[3])), H = Math.max(...T.map((t) => t.box[3] - t.box[1]));
  const F = T[0].face, hh = F ? F[3] - F[1] : H * 0.2, top = Math.min(...T.map((t) => t.face?.[1] ?? t.box[1])), chin = Math.max(...T.map((t) => t.face?.[3] ?? t.box[1] + H * 0.2)), hips = Math.max(...T.map((t) => t.hip[1]));      // (a head can be a fifth or half of a character: the near sizes go by the head)
  const [y0, y1, fill] = ({ wide: [Y0, Y1, 0.42], full: [Y0, Y1, 0.84], medium: [Math.min(Y0, top), Math.max(hips + H * 0.04, chin + hh * 0.7), 0.9], close: [top - hh * 0.06, chin + hh * 0.42, 0.96], eyes: [top + hh * 0.1, chin + hh * 0.04, 1] } as const)[size], near = size === "close" || size === "eyes" || size === "medium";
  const mx = T.reduce((t, q) => t + (near ? q.head[0] : q.hip[0]), 0) / T.length, cx = T.length > 1 ? (X0 + X1) / 2 : mx; let sc = (fh * fill) / Math.max(1, y1 - y0); if (T.length > 1) sc = Math.min(sc, (fw * 0.9) / Math.max(1, X1 - X0)); return aim([cx, (y0 + y1) / 2], [side * fw * 0.17, size === "full" || size === "wide" ? 0 : fh * 0.02], sc, T[0].depth, fw, fh);
}
// the camera that puts a scene point on a spot of the picture (off = from its middle) at a drawn size
function aim(p: [number, number], off: [number, number], sc: number, d: number, fw: number, fh: number) { const zoom = clampZ(1 + (sc - 1) / d), s = Math.max(0.01, 1 + (zoom - 1) * d); return { x: (p[0] - fw / 2 - off[0] / s) / d, y: (p[1] - fh / 2 - off[1] / s) / d, zoom }; }

// ---------------- moves ----------------
const ease = (u: number) => u * u * (3 - 2 * u), out3 = (u: number) => 1 - Math.pow(1 - u, 3), wob = (t: number, k: number) => Math.sin(t * 1.7 + k) * 0.55 + Math.sin(t * 3.1 + k * 2.3) * 0.3 + Math.sin(t * 5.3 + k * 4.1) * 0.15;
export interface CamMove { id: string; n: string; g: string; t: string; sec: number; f: (u: number, c: Cam, a: number, t: number) => Partial<Cam> }      // u = 0..1 of the move, c = where the camera was, a = how strong, t = seconds
export const MOVES: CamMove[] = [
  { id: "push", n: "Push in", g: "Zoom", t: "Slowly nearer: tension, a decision", sec: 2.5, f: (u, c, a) => ({ zoom: c.zoom * (1 + 0.4 * a * ease(u)) }) },
  { id: "pull", n: "Pull out", g: "Zoom", t: "Further away: alone, the end of a scene", sec: 2.5, f: (u, c, a) => ({ zoom: c.zoom / (1 + 0.45 * a * ease(u)) }) },
  { id: "crash", n: "Crash zoom", g: "Zoom", t: "Very fast nearer, a little too far and back: a shock, a joke", sec: 0.5, f: (u, c, a) => ({ zoom: c.zoom * (1 + 0.9 * a * (out3(Math.min(1, u * 1.6)) + 0.09 * Math.sin(Math.max(0, u - 0.5) * 2 * Math.PI))) }) },
  { id: "vertigo", n: "Dolly zoom", g: "Zoom", t: "The background grows behind the character, who stays the same size: fear, a sudden thought", sec: 2, f: (u, c, a) => ({ dolly: c.dolly + 0.8 * a * ease(u) }) },
  { id: "vertigoB", n: "Dolly back", g: "Zoom", t: "The background shrinks back behind the character", sec: 2, f: (u, c) => ({ dolly: c.dolly * (1 - ease(u)) }) },
  { id: "tiltL", n: "Tilt left", g: "Tilt", t: "The world leans over to the left: something is wrong, danger, a fight", sec: 1, f: (u, c, a) => ({ roll: c.roll + 10 * a * ease(u) }) },
  { id: "tiltR", n: "Tilt right", g: "Tilt", t: "The world leans over to the right", sec: 1, f: (u, c, a) => ({ roll: c.roll - 10 * a * ease(u) }) },
  { id: "level", n: "Straight again", g: "Tilt", t: "Back to level", sec: 1, f: (u, c) => ({ roll: c.roll * (1 - ease(u)) }) },
  { id: "sway", n: "Sway", g: "Tilt", t: "Slowly from side to side: on a ship, dizzy, a dream", sec: 5, f: (u, c, a, t) => ({ roll: c.roll + 5 * a * Math.min(1, u * 6, (1 - u) * 6) * Math.sin(t * 2.1) }) },
  { id: "roll", n: "Barrel roll", g: "Tilt", t: "Once all the way round: falling, magic, a joke", sec: 1.2, f: (u, c) => ({ roll: c.roll + 360 * ease(u) }) },
  { id: "soft", n: "Blur in", g: "Focus", t: "What is behind and in front goes soft: look at this person", sec: 1.2, f: (u, c, a) => ({ blur: c.blur + 26 * a * ease(u) }) },
  { id: "sharp", n: "All sharp", g: "Focus", t: "Everything sharp again", sec: 1.2, f: (u, c) => ({ blur: c.blur * (1 - ease(u)) }) },
  { id: "dazed", n: "Dazed", g: "Focus", t: "The sharp place wanders off and comes back: waking up, a hit on the head", sec: 2.5, f: (u, c, a) => { const k = Math.sin(Math.PI * u); return { blur: c.blur + 30 * a * k, focus: c.focus + 0.9 * a * k * Math.cos(u * 9) }; } },
  { id: "left", n: "Pan left", g: "Pan", t: "The picture travels to the left", sec: 2, f: (u, c, a) => ({ x: c.x - (520 * a * ease(u)) / c.zoom }) },
  { id: "right", n: "Pan right", g: "Pan", t: "The picture travels to the right", sec: 2, f: (u, c, a) => ({ x: c.x + (520 * a * ease(u)) / c.zoom }) },
  { id: "up", n: "Pan up", g: "Pan", t: "Up along a character or a house", sec: 2, f: (u, c, a) => ({ y: c.y - (320 * a * ease(u)) / c.zoom }) },
  { id: "down", n: "Pan down", g: "Pan", t: "From the sky down to the street", sec: 2, f: (u, c, a) => ({ y: c.y + (320 * a * ease(u)) / c.zoom }) },
  { id: "whipL", n: "Whip left", g: "Pan", t: "A very fast swing to the left that lands", sec: 0.6, f: (u, c, a) => ({ x: c.x - (1100 * a * (ease(Math.min(1, u * 1.5)) + 0.05 * Math.sin(Math.max(0, u - 0.6) * 2.5 * Math.PI))) / c.zoom }) },
  { id: "whipR", n: "Whip right", g: "Pan", t: "A very fast swing to the right that lands", sec: 0.6, f: (u, c, a) => ({ x: c.x + (1100 * a * (ease(Math.min(1, u * 1.5)) + 0.05 * Math.sin(Math.max(0, u - 0.6) * 2.5 * Math.PI))) / c.zoom }) },
  { id: "drift", n: "Slow drift", g: "Life", t: "Hardly moving: near things slide over far ones. Good under a talk", sec: 5, f: (u, c, a) => ({ x: c.x + (150 * a * u) / c.zoom, zoom: c.zoom * (1 + 0.05 * a * u) }) },
  { id: "hand", n: "Handheld", g: "Life", t: "As if someone holds the camera", sec: 4, f: (u, c, a, t) => { const k = Math.min(1, u * 8, (1 - u) * 8), z = (9 * a * k) / c.zoom; return { x: c.x + wob(t * 1.6, 1) * z, y: c.y + wob(t * 1.4, 5) * z * 0.8, zoom: c.zoom * (1 + wob(t, 9) * 0.006 * a * k) }; } },
  { id: "shake", n: "Hit / quake", g: "Life", t: "A hard shake that dies away", sec: 0.8, f: (u, c, a, t) => { const k = (26 * a * Math.pow(1 - u, 1.8) * Math.min(1, u * 30)) / c.zoom; return { x: c.x + Math.sin(t * 61) * k, y: c.y + Math.sin(t * 47 + 1) * k * 0.8 }; } },
];
export function applyMove(s: Scene, id: string, f0: number, frames: number, a = 1): Scene {
  const m = MOVES.find((q) => q.id === id); if (!m) return s; const n = Math.max(1, Math.round(frames)), c = camAt(s, f0), fps = s.anim?.fps ?? 24;
  return atFrame(bake(s, f0, Array.from({ length: n + 1 }, (_, i) => { const v = m.f(i / n, c, a, i / fps); return v.zoom === undefined ? v : { ...v, zoom: clampZ(v.zoom) }; })), f0);
}

// ---------------- follow ----------------
export interface FollowOpts { aim: "body" | "head"; axis: "x" | "xy"; keep: boolean; how: "smooth" | "chase"; smooth: number; lead: number; size: boolean }      // keep = it stays where it is in the picture now (off: the middle); smooth = seconds; lead = how far the camera looks ahead (0..1 of a third of the picture); size = zoom so that it stays as large as it is now
export const FOLLOW: FollowOpts = { aim: "body", axis: "x", keep: true, how: "smooth", smooth: 0.5, lead: 0, size: false };
/** the camera follows one or more targets from f0 to f1 (played frame by frame, then written as few keys) */
export function follow(s: Scene, ids: Id[], f0: number, f1: number, o: FollowOpts): Scene {
  const tops = [...new Set(ids.map((q) => { let n = s.nodes[q]; while (n?.parent && s.nodes[n.parent]) n = s.nodes[n.parent]; return n?.id; }).filter((q): q is Id => !!q))]; if (!tops.length || f1 <= f0) return s;
  const nodes = Object.fromEntries(tops.flatMap((t) => subtree(s, t, [])).map((q) => [q, s.nodes[q]])), small: Scene = { ...s, nodes, root: tops, mods: undefined, lights: undefined }, { w: fw, h: fh } = s.frame, fps = s.anim?.fps ?? 24, N = f1 - f0, step = N > 60 ? 2 : 1;
  const raw: { p: [number, number]; h: number; d: number }[] = [];
  for (let i = 0; i <= N; i += i + step > N && i < N ? N - i : step) { const q = applyPose(small, f0 + i), T = ids.map((t) => targetAt(q, t)).filter((t): t is Seen => !!t); if (!T.length) return s; const P = T.map((t) => (o.aim === "head" ? t.head : t.hip)), v = { p: [P.reduce((a, b) => a + b[0], 0) / P.length, P.reduce((a, b) => a + b[1], 0) / P.length] as [number, number], h: Math.max(...T.map((t) => Math.abs((o.aim === "head" ? t.head[1] : t.hip[1]) - t.box[3]) + 1)), d: T[0].depth }; while (raw.length < i) raw.push({ ...v, p: [(raw[raw.length - 1].p[0] + v.p[0]) / 2, (raw[raw.length - 1].p[1] + v.p[1]) / 2], h: (raw[raw.length - 1].h + v.h) / 2 }); raw.push(v); }
  const sm = (V: number[]): number[] => { const g = o.smooth * fps; if (g < 0.3) return V;
    if (o.how === "chase") { const al = 1 - Math.exp(-1 / g), z: number[] = []; let a = V[0], b = V[0]; for (const v of V) { a += (v - a) * Math.min(1, al * 2); b += (a - b) * Math.min(1, al * 2); z.push(b); } return z; }
    const R = Math.ceil(g * 2.5), W = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * g * g))); const n = V.length - 1, end = (i: number) => (i < 0 ? 2 * V[0] - V[Math.min(n, -i)] : i > n ? 2 * V[n] - V[Math.max(0, 2 * n - i)] : V[i]); return V.map((_, i) => { let t = 0, w = 0; for (let k = -R; k <= R; k++) { t += W[k + R] * end(i + k); w += W[k + R]; } return t / w; }); };
  const X = sm(raw.map((q) => q.p[0])), Y = sm(raw.map((q) => q.p[1])), H = sm(raw.map((q) => q.h)), c0 = camAt(s, f0), d = raw[0].d, s0 = 1 + (c0.zoom - 1) * d, off: [number, number] = o.keep ? [s0 * (X[0] - fw / 2 - c0.x * d), s0 * (Y[0] - fh / 2 - c0.y * d)] : [0, 0];
  const V = sm(X.map((_, i) => ((X[Math.min(N, i + 2)] - X[Math.max(0, i - 2)]) / 4) * fps)), lead = V.map((v) => Math.max(-1, Math.min(1, v / 260)) * o.lead * fw * 0.33), l0 = o.keep ? lead[0] : 0;
  return atFrame(bake(s, f0, X.map((x, i) => { const sc = o.size ? (s0 * H[0]) / Math.max(1, H[i]) : s0, c = aim([x, Y[i]], [off[0] - (lead[i] - l0), off[1]], sc, d, fw, fh); return { x: c.x, ...(o.axis === "xy" ? { y: c.y } : {}), ...(o.size ? { zoom: c.zoom } : {}) }; })), f0);
}
