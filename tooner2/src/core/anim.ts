// Animation (A1): keyframes on node properties, After Effects style. scene.anim holds the timeline (fps, length) and the tracks:
// tracks[nodeId][prop] = keys sorted by frame. A key's easing: o = how it leaves (linear / ease = slow out / hold = jump at the next key),
// i = how the next segment arrives at it (linear / ease = slow in). "Easy ease" = both ease.
// The document always holds the pose at the current frame (doc.scene values = the tracks evaluated there): tools edit what you see;
// editing an animated property writes a key at the current frame (auto-key). Moving the playhead re-poses (not an undo step).
import { sfxProp, setSfxProp } from "./shaderFx";
import { burnProp, setBurnProp } from "./fxBurn";
import { emProp, setEmProp } from "./particles";
import { applyRigs, charOf, depthNeighbours, getRigLock, getRigProp, ikChain, poseBones, rigKeyProps, rigOf, setRigLock, setRigProp, viewSide, type Rig } from "./rig";
import { FACE_KEYS, faceOf, getFaceProp, setFaceProp } from "./face";
import { setWorld } from "../world/engine";
import type { Id, Light, Scene, SceneNode } from "./types";
import { curveAt, type MCurve } from "./curves";
import { applyHolds } from "./holds";
import { fxOf, fxVal, setFx } from "./layerfx";
import { applyFollow, calloutOf } from "./callout";
import { PHYS, posePaths } from "./mods";
import { parseD, toD } from "./paths";
import { clipVals, type FClip } from "./faceClips";
import { springRigs } from "./partSpring";
import { byTime, camTurn, clipBase, clipWeight, FIX, fixKeysAt, fixReach, fixSwitch, maskKey, mclipVals, mend, type MClip } from "./motionClips";

export type Ease = "linear" | "ease" | "hold" | "auto";      // auto = one smooth curve through all the keys: no stop at the keys in between, soft at the first and the last, never past a key
// fx = an easing preset for the segment AFTER this key (overshoot, elastic, bounce, anticipate, smooth; a = amount, n = bounces / wiggles,
// d = decay). ho / hi = Bezier handles (graph editor): [time fraction of the segment, value offset] for the segment after (ho) / before (hi)
export type FxKind = "overshoot" | "elastic" | "bounce" | "anticipate" | "smooth" | "tc";      // tc = one of Cartoon Animator's 15 Transition Curves (c = which, a = its strength)
export interface KeyFx { k: FxKind; a?: number; n?: number; d?: number; c?: MCurve }
export interface Key { f: number; v: number | string; i?: "linear" | "ease" | "auto"; o?: Ease; fx?: KeyFx; ho?: [number, number]; hi?: [number, number] }
export interface LayerOpt { inF?: number; outF?: number; solo?: boolean; shy?: boolean; label?: string; mb?: boolean }
export interface Anim { fps: number; frames: number; tracks: Record<Id, Record<string, Key[]>>; layers?: Record<Id, LayerOpt>; mb?: { shutter: number; samples: number }; camStep?: number; fclips?: import("./faceClips").FClip[]; mclips?: MClip[]; gusts?: import("./scenePilot").Gust[]; shakes?: import("./scenePilot").Shake[] }      // camStep = the cameras move on ones / twos / threes (C2b)      // mb = motion blur settings for layers with LayerOpt.mb
// "geom.d" = the outline of a path shape (round 8e: liquify motion record / shape keys) - it morphs between keys with the same points
export const PROPS: { id: string; label: string; kind: "num" | "color" | "path"; step?: number }[] = [
  { id: "t.x", label: "Position X", kind: "num" }, { id: "t.y", label: "Position Y", kind: "num" }, { id: "t.z", label: "Position Z (nearer +)", kind: "num" }, { id: "t.rot", label: "Rotation", kind: "num" },
  { id: "t.sx", label: "Scale X", kind: "num", step: 0.01 }, { id: "t.sy", label: "Scale Y", kind: "num", step: 0.01 },
  { id: "opacity", label: "Opacity", kind: "num", step: 0.01 }, { id: "depth", label: "Depth", kind: "num", step: 0.01 }, { id: "fill", label: "Fill colour", kind: "color" },
  { id: "geom.d", label: "Shape (outline)", kind: "path" }, { id: "seq", label: "Picture (sequence)", kind: "num", step: 1 }, { id: "glow", label: "Lamp brightness", kind: "num", step: 0.01 },
];
// E6: a lamp drawn by the Lamp generator (its group) and how bright it is (1 = as drawn; its light, glass and light cone follow)
export const lampOf = (n: SceneNode | undefined): boolean => n?.kind === "group" && n.gen?.asset === "lamp";
export const glowOf = (n: SceneNode | undefined): number => { const g = (n?.extra as { glow?: unknown } | undefined)?.glow; return typeof g === "number" ? g : 1; };
// MP-2 picture sequence: a group that shows ONE of its layers at a time (extra.seq = which, 0 = the bottom layer; hold keys: it switches).
// The layers' visibility follows the value wherever the scene is posed (seqApply).
export const seqOf = (n: SceneNode | undefined): number | undefined => { const q = n?.kind === "group" ? (n.extra as { seq?: unknown } | undefined)?.seq : undefined; return typeof q === "number" ? q : undefined; };
export function seqApply(s: Scene, id: Id, nodes?: Record<Id, SceneNode>): Record<Id, SceneNode> | null {
  const N = nodes ?? s.nodes, g = N[id], k = seqOf(g); if (!g || g.kind !== "group" || k === undefined) return null; let out: Record<Id, SceneNode> | null = null;
  g.children.forEach((c, i) => { const ch = (out ?? N)[c]; if (ch && ch.visible !== (i === k)) { out ??= nodes ?? { ...N }; out[c] = { ...ch, visible: i === k }; } });
  return out;
}
export function setSeq(s: Scene, id: Id, k: number | null): Scene {
  const g = s.nodes[id]; if (!g || g.kind !== "group") return s;
  if (k === null) { const { seq: _q, ...rest } = (g.extra ?? {}) as Record<string, unknown>; void _q; return { ...s, nodes: { ...s.nodes, [id]: { ...g, extra: rest } } }; }
  const s1 = { ...s, nodes: { ...s.nodes, [id]: setProp(g.extra && typeof (g.extra as { seq?: unknown }).seq === "number" ? g : { ...g, extra: { ...(g.extra ?? {}), seq: -1 } }, "seq", k) } }, nn = seqApply(s1, id);
  return nn ? { ...s1, nodes: nn } : s1;
}
export const newAnim = (): Anim => ({ fps: 24, frames: 120, tracks: {} });

// ---- property access ----
export function getProp(n: SceneNode, p: string): number | string | undefined {
  if (p === "rig.lock") return getRigLock(n);
  if (p === "rig.lay") { const r = rigOf(n); return r ? r.lay ?? "" : undefined; }      // 3D-8 layer keys (a hold key)      // 3D-6: which hands / feet are locked (a hold key)
  if (p.startsWith("rig.")) return getRigProp(n, p);      // a character's view + bone turns (C1)
  if (p.startsWith("em.")) return emProp(n, p);
  if (p.startsWith("bn.")) return burnProp(n, p);
  if (p.startsWith("sx.")) return sfxProp(n, p);      // a shader effect's settings      // a VFX emitter's settings (F1)
  if (p.startsWith("face.")) return getFaceProp(n, p);      // face rig sliders (C6)
  if (p === "t.z") return n.t.z ?? 0;      // every object has a depth (0 = the main plane)
  if (p.startsWith("t.")) return n.t[p.slice(2) as keyof SceneNode["t"]];
  if (p === "opacity") return n.opacity;
  if (p === "depth") return n.depth;
  if (p === "seq") return seqOf(n);
  if (p === "glow") return lampOf(n) ? glowOf(n) : undefined;      // E6: a lamp's brightness (its light + glass + cone)
  if (p === "fill") return n.kind === "shape" && n.fill?.type === "solid" ? n.fill.color : undefined;
  if (p === "geom.d") return n.kind === "shape" && n.geom.type === "path" ? n.geom.d : undefined;
  if (p === ORDER) return n.kind === "group" ? n.children.join(",") : undefined;      // P6 layer order keys: the children back -> front
  return undefined;
}
// P6 (CTA Motion Key Editor › Layer): a group's drawing order as a keyable value - its children's ids back -> front, joined by commas
// (hold keys: the order jumps at a key). Ids that are gone are skipped; children the value does not name stay on top (in front).
export const ORDER = "order";
export function orderedChildren(children: Id[], v: string): Id[] {
  const want = v.split(",").filter((id) => children.includes(id)), rest = children.filter((id) => !want.includes(id)), out = [...want, ...rest];
  return out.length === children.length && out.every((id, i) => id === children[i]) ? children : out;
}
export function setProp(n: SceneNode, p: string, v: number | string): SceneNode {
  if (p === "rig.lock") return typeof v === "string" ? setRigLock(n, v) : n;
  if (p === "rig.lay") { const r = rigOf(n); if (!r || typeof v !== "string" || (r.lay ?? "") === v) return n; return { ...n, extra: { ...(n.extra as object), rig: { ...r, lay: v || undefined } } as never }; }
  if (p.startsWith("rig.")) return typeof v === "number" ? setRigProp(n, p, v) : n;
  if (p.startsWith("em.")) return setEmProp(n, p, v);
  if (p.startsWith("bn.")) return setBurnProp(n, p, v);
  if (p.startsWith("sx.")) return setSfxProp(n, p, v);
  if (p.startsWith("face.")) return typeof v === "number" ? setFaceProp(n, p, v) : n;
  if (p.startsWith("t.")) return { ...n, t: { ...n.t, [p.slice(2)]: v as number } };
  if (p === "opacity") return { ...n, opacity: Math.max(0, Math.min(1, v as number)) };
  if (p === "depth") return { ...n, depth: v as number };
  if (p === "seq") { if (n.kind !== "group" || typeof v !== "number" || seqOf(n) === undefined) return n; const k = Math.max(0, Math.min(n.children.length - 1, Math.round(v))); return seqOf(n) === k ? n : { ...n, extra: { ...(n.extra ?? {}), seq: k } }; }
  if (p === "glow") return lampOf(n) && typeof v === "number" ? (glowOf(n) === v ? n : { ...n, extra: { ...(n.extra ?? {}), glow: Math.max(0, v) } }) : n;
  if (p === "fill" && n.kind === "shape" && typeof v === "string") return { ...n, fill: { type: "solid", color: v } };
  if (p === "geom.d" && n.kind === "shape" && n.geom.type === "path" && typeof v === "string") return n.geom.d === v ? n : { ...n, geom: { ...n.geom, d: v } };
  if (p === ORDER && n.kind === "group" && typeof v === "string" && v) { const ch = orderedChildren(n.children, v); return ch === n.children ? n : { ...n, children: ch }; }
  return n;
}

// a track target is a node id, or "mod:<modifier id>" with props "p.<setting>" (modifier settings are keyable too)
export const MODK = "mod:";
// the scene camera is keyable too: track id "cam:" with props "x" / "y" / "zoom" (story camera moves)
export const CAMK = "cam:";
const CAM0: Record<string, number | undefined> = { dolly: 0, roll: 0, blur: 0, focus: 1 };      // camera values a scene may not have
export const SUNK = "sun:";      // the Sun & time settings (time, warmth, cloud, strength)
// lights are timeline layers too (round 7): track id "light:<light id>", props = the light's number / colour settings; FX layers
// (gradient / light layers between depth layers) key their settings on "fx:<group id>" with props "p.<setting>"
export const LITK = "light:";
export const WCAMK = "wcam:";
// E6 (scenery by the mouse): the scene wind is keyable on "wind:" (strength / direction / gustSize / gustSpeed); a scene take's gusts and
// camera shakes are marker keys on "scene:" ("gust" / "shake", value = the event's id in anim.gusts / anim.shakes): moving a marker key
// moves the event, deleting it removes the event
export const WINDK = "wind:";
export const SCK = "scene:";      // the 3D world camera (C2b): props x / z / h / yaw / pitch / fov (the world is rebuilt)
export const FXK = "fx:";
export const LIGHT_PROPS: { id: keyof Light; label: string; kind: "num" | "color"; step?: number }[] = [
  { id: "x", label: "X", kind: "num" }, { id: "y", label: "Y", kind: "num" }, { id: "intensity", label: "Intensity", kind: "num", step: 0.01 }, { id: "color", label: "Colour", kind: "color" },
  { id: "radius", label: "Range", kind: "num" }, { id: "angle", label: "Angle°", kind: "num" }, { id: "spread", label: "Spread°", kind: "num" }, { id: "inner", label: "Hotspot°", kind: "num" },
  { id: "near", label: "Near", kind: "num", step: 0.01 }, { id: "aspect", label: "Aspect", kind: "num", step: 0.01 }, { id: "rot", label: "Rotation°", kind: "num" }, { id: "w", label: "Width", kind: "num" }, { id: "h", label: "Height", kind: "num" },
  { id: "rim", label: "Rim", kind: "num", step: 0.01 }, { id: "halo", label: "Halo", kind: "num", step: 0.01 }, { id: "haloSize", label: "Halo size", kind: "num", step: 0.01 }, { id: "kelvin", label: "Kelvin", kind: "num" },
];
const LIGHT_DEF = (l: Light): Record<string, number> => ({ near: 0, aspect: 1, rot: 0, inner: l.spread, w: 400, h: 200, haloSize: 1 });      // the settings a light uses when it has none of its own
// the light settings that apply to a light type (timeline rows)
export const lightPropsFor = (l: Light) => LIGHT_PROPS.filter((q) => l.type === "sun" ? ["angle", "color", "intensity", "rim", "halo"].includes(q.id) : l.type === "point" ? !["angle", "spread", "inner", "w", "h", "rim"].includes(q.id) : l.type === "spot" ? !["w", "h", "rim"].includes(q.id) : !["spread", "inner", "rim"].includes(q.id)).filter((q) => q.id !== "kelvin" || typeof l.kelvin === "number");
export const isSpecial = (id: Id) => id.startsWith(MODK) || id === CAMK || id === SUNK || id === WCAMK || id === WINDK || id === SCK || id.startsWith(LITK) || id.startsWith(FXK);
export function readVal(s: Scene, id: Id, p: string): number | string | undefined {
  if (id === CAMK) { const v = (s.camera as unknown as Record<string, number>)[p] ?? CAM0[p]; return typeof v === "number" ? v : undefined; }
  if (id === SUNK) { const v = (s.sun as unknown as Record<string, number> | undefined)?.[p]; return typeof v === "number" ? v : undefined; }
  if (id === WCAMK) { const v = (s.world?.cam as unknown as Record<string, number> | undefined)?.[p]; return typeof v === "number" ? v : undefined; }
  if (id === WINDK) { const v = (s.wind as unknown as Record<string, number> | undefined)?.[p]; return typeof v === "number" ? v : undefined; }
  if (id === SCK) return undefined;      // event markers: nothing to pose
  if (id.startsWith(MODK)) { const m = s.mods?.find((q) => q.id === id.slice(MODK.length)), v = m?.p[p.slice(2)]; if (p === "p.sprOn" && m) return v === false || v === 0 || v === "0" ? 0 : 1;      // P4 spring on / off: 1 / 0
    return typeof v === "number" || typeof v === "string" ? v : undefined; }
  if (id.startsWith(LITK)) { const l = s.lights?.find((q) => q.id === id.slice(LITK.length)); if (!l) return undefined; const v = (l as unknown as Record<string, unknown>)[p] ?? LIGHT_DEF(l)[p]; return typeof v === "number" || (typeof v === "string" && p === "color") ? v : undefined; }
  if (id.startsWith(FXK)) { const fx = fxOf(s.nodes[id.slice(FXK.length)]), v = fx ? fxVal(fx.p, fx.kind, p.slice(2), s.frame.w, s.frame.h) : undefined; return typeof v === "number" || (typeof v === "string" && v.startsWith("#")) ? v : undefined; }
  const n = s.nodes[id]; return n ? getProp(n, p) : undefined;
}
export function writeVal(s: Scene, id: Id, p: string, v: number | string): Scene {
  if (id === CAMK) return typeof v === "number" ? { ...s, camera: { ...s.camera, [p]: v } } : s;
  if (id === SUNK) return typeof v === "number" && s.sun ? { ...s, sun: { ...s.sun, [p]: v } } : s;
  if (id === WCAMK) return typeof v === "number" && s.world ? setWorld(s, { ...s.world, cam: { ...s.world.cam, [p]: v } }) : s;
  if (id === WINDK) return typeof v === "number" ? { ...s, wind: { ...s.wind, [p]: v } } : s;
  if (id === SCK) return s;
  if (id.startsWith(MODK)) { const mid = id.slice(MODK.length); return { ...s, mods: (s.mods ?? []).map((m) => (m.id === mid ? { ...m, p: { ...m.p, [p.slice(2)]: v } } : m)) }; }
  if (id.startsWith(LITK)) { const lid = id.slice(LITK.length); return s.lights?.some((q) => q.id === lid) ? { ...s, lights: s.lights.map((q) => (q.id === lid ? { ...q, [p]: v } : q)) } : s; }
  if (id.startsWith(FXK)) return setFx(s, id.slice(FXK.length), { [p.slice(2)]: v });
  const n = s.nodes[id]; return n ? { ...s, nodes: { ...s.nodes, [id]: setProp(n, p, v) } } : s;
}
// ---- interpolation ----
const hex = (c: string): [number, number, number, number] => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim()); if (!m) return [0, 0, 0, 1]; const v = parseInt(m[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255, m[2] ? parseInt(m[2], 16) / 255 : 1]; };
const toHex = (r: number, g: number, b: number, a: number) => "#" + [r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("") + (a < 0.999 ? Math.round(a * 255).toString(16).padStart(2, "0") : "");
// cubic-bezier timing (x1, y1, x2, y2) -> eased fraction for time u
function bez(x1: number, y1: number, x2: number, y2: number, u: number): number {
  const cx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3, cy = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1, t = u; for (let k = 0; k < 30; k++) { t = (lo + hi) / 2; if (cx(t) < u) lo = t; else hi = t; }
  return cy(t);
}
// easing presets: 0 -> 1 over u, allowed to go past 1 (overshoot / elastic) or below 0 (anticipate)
export const FX_DEFAULTS: Record<FxKind, Required<Omit<KeyFx, "k" | "c">>> = { overshoot: { a: 1, n: 1, d: 0 }, elastic: { a: 1, n: 3, d: 6 }, bounce: { a: 0.5, n: 3, d: 0 }, anticipate: { a: 1, n: 1, d: 0 }, smooth: { a: 1, n: 1, d: 0 }, tc: { a: 0.5, n: 1, d: 0 } };
export function fxCurve(fx: KeyFx, u: number): number {
  const D = FX_DEFAULTS[fx.k], a = fx.a ?? D.a, n = Math.max(1, fx.n ?? D.n), d = fx.d ?? D.d;
  if (u <= 0) return 0; if (u >= 1) return 1;
  switch (fx.k) {
    case "tc": return curveAt(u, fx.c ?? "smooth", a);
    case "overshoot": { const s = 1.70158 * a, t = u - 1; return 1 + (s + 1) * t * t * t + s * t * t; }
    case "anticipate": { const s = 1.70158 * a; return u * u * ((s + 1) * u - s); }
    case "smooth": { const sm = u * u * u * (u * (u * 6 - 15) + 10); return u + (sm - u) * Math.min(2, a); }
    case "elastic": return 1 - (1 - u) * ((1 - a) + a * Math.pow(2, -d * u) * Math.cos(2 * Math.PI * n * u));
    case "bounce": {      // a drop and n bounces, each a * the speed of the one before (a = bounciness)
      const r = Math.max(0.05, Math.min(0.95, a)); let total = 1; for (let k = 1; k <= n; k++) total += 2 * Math.pow(r, k);
      let t = u * total; if (t <= 1) return t * t;      // the fall: height 1 - t^2
      t -= 1;
      for (let k = 1; k <= n; k++) { const dk = 2 * Math.pow(r, k); if (t <= dk) { const h = 2 * Math.pow(r, k) * t - t * t; return 1 - h; } t -= dk; }
      return 1;
    }
  }
}
export function easeFrac(a: Key, b: Key, u: number): number {
  if (a.o === "hold") return 0;
  if (a.fx) return fxCurve(a.fx, u);
  const out = a.o === "ease" || a.o === "auto", inn = b.i === "ease" || b.i === "auto";
  if (!out && !inn) return u;
  return bez(0.333, out ? 0 : 0.333, 0.667, inn ? 1 : 0.667, u);
}
export function valueAt(keys: Key[], f: number): number | string | undefined {
  if (!keys.length) return undefined;
  if (f <= keys[0].f) return keys[0].v;
  const L = keys[keys.length - 1]; if (f >= L.f) return L.v;
  let i = 1; while (keys[i].f < f) i++;
  if (keys[i].f === f) return keys[i].v;      // on a key = that key (a hold key before it no longer wins on its frame - F5 Lips)
  const a = keys[i - 1], b = keys[i], t = (f - a.f) / (b.f - a.f || 1);
  if (typeof a.v === "number" && typeof b.v === "number" && a.o !== "hold" && !a.fx && (a.ho || b.hi)) return bezValue(a as Key & { v: number }, b as Key & { v: number }, t);
  if (typeof a.v === "number" && typeof b.v === "number" && !a.fx && a.o !== "hold" && (a.o === "auto" || b.i === "auto")) return hermite(keys, i, t);
  const u = easeFrac(a, b, t);
  if (typeof a.v === "number" && typeof b.v === "number") return a.v + (b.v - a.v) * u;
  if (typeof a.v === "string" && typeof b.v === "string" && !a.v.startsWith("#")) return lerpPath(a.v, b.v, u);      // a shape outline
  if (typeof a.v === "string" && typeof b.v === "string") { const p = hex(a.v), q = hex(b.v); return toHex(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u, p[3] + (q[3] - p[3]) * u); }
  return u < 0.5 ? a.v : b.v;
}
/** the slope at key i of an "auto" track (value per frame): none at the ends and where the value turns back, else between its neighbours' slopes (never overshoots) */
function autoSlope(k: Key[], i: number): number {
  const a = k[i - 1], b = k[i], c = k[i + 1]; if (!a || !c || typeof a.v !== "number" || typeof c.v !== "number") return 0; const h0 = b.f - a.f, h1 = c.f - b.f, d0 = ((b.v as number) - a.v) / h0, d1 = (c.v - (b.v as number)) / h1; if (d0 * d1 <= 0) return 0;
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; return (w0 + w1) / (w0 / d0 + w1 / d1);
}
function hermite(k: Key[], i: number, t: number): number {
  const a = k[i - 1], b = k[i], h = b.f - a.f, va = a.v as number, vb = b.v as number, sec = (vb - va) / h, m0 = a.o === "auto" ? autoSlope(k, i - 1) : a.o === "ease" ? 0 : sec, m1 = b.i === "auto" ? autoSlope(k, i) : b.i === "ease" ? 0 : sec, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * vb + (t3 - t2) * h * m1;
}
// morph between two outlines: every point (and its handles) moves from a to b when both have the same sub-paths and point counts;
// otherwise the shape holds a until b's key (no morph possible)
const pathCache = new Map<string, ReturnType<typeof parseD>>();
const parsed = (d: string) => { let v = pathCache.get(d); if (!v) { v = parseD(d); if (pathCache.size > 400) pathCache.clear(); pathCache.set(d, v); } return v; };
export function lerpPath(a: string, b: string, u: number): string {
  if (u <= 0 || a === b) return a; if (u >= 1) return b;
  const A = parsed(a), B = parsed(b);
  if (A.length !== B.length || A.some((s, i) => s.nodes.length !== B[i].nodes.length || s.closed !== B[i].closed)) return a;
  const L = (x: number, y: number) => x + (y - x) * u;
  return toD(A.map((s, i) => ({ ...s, nodes: s.nodes.map((q, j) => { const r = B[i].nodes[j]; return { ...q, x: L(q.x, r.x), y: L(q.y, r.y), ix: L(q.ix, r.ix), iy: L(q.iy, r.iy), ox: L(q.ox, r.ox), oy: L(q.oy, r.oy) }; }) })));
}
// Bezier handles of a segment (graph editor): the default handle follows the key's easing (ease = flat, linear = towards the other key)
export function handlesOf(a: Key & { v: number }, b: Key & { v: number }): { ho: [number, number]; hi: [number, number] } {
  const dv = b.v - a.v;
  return { ho: a.ho ?? [1 / 3, a.o === "ease" ? 0 : dv / 3], hi: b.hi ?? [1 / 3, b.i === "ease" ? 0 : -dv / 3] };
}
// value on a segment with handles: a cubic Bezier in (time, value); time is solved for t, so the curve may overshoot in value freely
function bezValue(a: Key & { v: number }, b: Key & { v: number }, t: number): number {
  const { ho, hi } = handlesOf(a, b), x1 = Math.max(0, Math.min(1, ho[0])), x2 = 1 - Math.max(0, Math.min(1, hi[0]));
  const y0 = a.v, y1 = a.v + ho[1], y2 = b.v + hi[1], y3 = b.v;
  const cx = (s: number) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  let lo = 0, hi2 = 1, s = t; for (let k = 0; k < 32; k++) { s = (lo + hi2) / 2; if (cx(s) < t) lo = s; else hi2 = s; }
  return (1 - s) ** 3 * y0 + 3 * (1 - s) ** 2 * s * y1 + 3 * (1 - s) * s * s * y2 + s ** 3 * y3;
}
// one node posed at frame f (Stagger: an object's keyframes evaluated a few frames later)
/** the pose at f evened out with its neighbours: joints, body turn and place (the drawings, the order and the face keep their own keys) */
function evenPose(s: Scene, base: SceneNode, n: SceneNode, f: number, m: number): SceneNode {
  const r = rigOf(n)!, R = Math.max(1, Math.round(1 + 4 * m)), sg = 0.6 + 2.2 * m, near: { w: number; n: SceneNode; r: NonNullable<ReturnType<typeof rigOf>> }[] = [], end = s.anim?.frames ?? 0; let W = 1;
  for (let k = 1; k <= R; k++) { const w = Math.exp(-(k * k) / (2 * sg * sg)); if (f - k < 0 || f + k > end) break; const L = [f - k, f + k].map((g) => poseNode(s, base, g)); if (L.some((q) => !rigOf(q))) break; for (const q of L) near.push({ w, n: q, r: rigOf(q)! }); W += 2 * w; } if (!near.length) return n;
  const ang = (v: number, get: (q: (typeof near)[number]) => number | undefined) => { let d = 0; for (const q of near) { const x = (get(q) ?? 0) - v; d += q.w * (((x % 360) + 540) % 360 - 180); } return v + d / W; }, num = (v: number, get: (q: (typeof near)[number]) => number | undefined) => { let d = 0; for (const q of near) d += q.w * ((get(q) ?? v) - v); return v + d / W; };
  const all = (k: "pose" | "fw" | "vo") => { const o = r[k] as Record<string, number> | undefined; return o ? Object.fromEntries(Object.entries(o).map(([b, v]) => [b, typeof v === "number" ? ang(v, (q) => (q.r[k] as Record<string, number> | undefined)?.[b]) : v])) : o; };
  // (seen from the front the body may swing from +1 to -1 degree: the middle of that is fine; across the back it counts on)
  const rig = { ...r, pose: all("pose")!, ...(r.fw ? { fw: all("fw")! } : {}), ...(r.vo ? { vo: all("vo")! } : {}), view: ang(r.view, (q) => q.r.view), ...(r.root ? { root: { ...r.root, x: num(r.root.x ?? 0, (q) => q.r.root?.x), y: num(r.root.y ?? 0, (q) => q.r.root?.y) } } : {}) };
  return { ...n, t: { ...n.t, x: num(n.t.x, (q) => q.n.t.x), y: num(n.t.y, (q) => q.n.t.y), sx: num(n.t.sx, (q) => q.n.t.sx), sy: num(n.t.sy, (q) => q.n.t.sy), rot: ang(n.t.rot, (q) => q.n.t.rot) }, extra: { ...(n.extra as object), rig } as never } as SceneNode;
}
export function poseNode(s: Scene, n: SceneNode, f: number): SceneNode {
  const A = s.anim; if (!A) return n; const out = tracksPose(A, n, f), cl = A.mclips?.filter((c) => c.char === n.id);
  return cl?.length ? clipPose(A, n.id, cl, out, f) : out;
}
function tracksPose(A: Anim, n: SceneNode, f: number): SceneNode {
  const tr = A.tracks[n.id]; if (!tr) return n;
  let out = n; for (const p in tr) { const v = p === ORDER ? holdAt(tr[p], f) : valueAt(tr[p], f); if (v !== undefined && getProp(out, p) !== v) out = setProp(out, p, v); }
  return out;
}
// 3D-4: a character's motion clips at frame f (the keyable 3D camera turns what they show)
function clipPose(A: Anim, id: Id, cl: MClip[], n: SceneNode, f: number): SceneNode {
  const vals = mclipVals(cl, f, A.tracks[id]), ct = camTurn(cl, f, A.tracks[id]?.["rig.m3cam"]); if (ct && vals["rig.view"] !== undefined) vals["rig.view"] += ct;
  let out = n; for (const p in vals) if (getProp(out, p) !== vals[p]) out = setProp(out, p, vals[p]);
  if (cl.some((c) => c.ex && c.rb === "ik")) out = ikBlend(A, id, cl, n, out, f);
  { const r = rigOf(out), on = cl.some((c) => f >= c.at); if (r && !!r.mc !== on) { const { mc: _m, ...q } = r; void _m; out = { ...out, extra: { ...(out.extra as object), rig: on ? { ...q, mc: 1 } : q } } as never; } }      // 👟 a motion plays: feet seen from the front are turned like the motion's
  return out;
}
// Phase 0.6 "IK hands / feet" turn blend: while a clip fades, each hand / foot it moves travels in a straight line from where the motion
// under it puts it to where the clip puts it, and the arm / leg is fitted to that point (no sweep through the side)
function ikBlend(A: Anim, id: Id, cl: MClip[], n0: SceneNode, out: SceneNode, f: number): SceneNode {
  const list = byTime(cl), r0 = rigOf(out); if (!r0) return out;
  const a = viewSide(r0.view).a, put = (vals: Record<string, number>) => { let q = n0; for (const p in vals) if (getProp(q, p) !== vals[p]) q = setProp(q, p, vals[p]); return q; };
  let res = out;
  list.forEach((c, i) => {
    if (!c.ex || c.rb !== "ik") return;
    for (const b of r0.bones) {
      if (b.role !== "hand" && b.role !== "foot") continue; const ch = ikChain(r0, b.id); if (!ch) continue; const [up, lo] = ch;
      const mk = maskKey("rig.r." + up), mw = c.mask ? c.mask[mk] ?? 0 : 1, w = clipWeight(list, i, f - (c.moff?.[mk] ?? 0)) * mw;
      if (w <= 1e-3 || w >= 1 - 1e-3 || !c.keys["rig.r." + up] && !c.keys["rig.f." + up]) continue;
      const under = put(mclipVals(list.slice(0, i), f, A.tracks[id])), mine = put(mclipVals([{ ...c, mask: undefined, weight: 1, wk: undefined, blendIn: undefined, fadeOut: undefined, mode: undefined }], f, A.tracks[id]));
      const ru0 = rigOf(under), rm0 = rigOf(mine), rf = rigOf(res); if (!ru0 || !rm0 || !rf) continue;
      const chainIds = [up, lo, b.id], swap = (src: Rig): Rig => ({ ...rf, pose: { ...rf.pose, ...Object.fromEntries(chainIds.map((q) => [q, src.pose[q] ?? 0])) }, ...(rf.fw || src.fw ? { fw: { ...(rf.fw ?? {}), ...Object.fromEntries(chainIds.map((q) => [q, src.fw?.[q] ?? 0])) } } : {}) });
      const pu = poseBones(swap(ru0), a).get(b.id), pm = poseBones(swap(rm0), a).get(b.id); if (!pu || !pm) continue;      // both on the final body (only the arm / leg swapped): the shoulder is where it really is
      const tx = pu[4] + (pm[4] - pu[4]) * w, ty = pu[5] + (pm[5] - pu[5]) * w;
      // the angle blend's own arm turned by the least amounts that put its wrist on that point (the elbow bends to the same side);
      // when the point is where the wrist already is, nothing changes - so nothing jumps where the fade starts / ends
      let rr = rigOf(res)!;
      for (let it = 0; it < 3; it++) {
        const M = poseBones(rr, a), mu = M.get(up), ml = M.get(lo), mh = M.get(b.id); if (!mu || !ml || !mh) break;
        const Sx = mu[4], Sy = mu[5], Ex = ml[4], Ey = ml[5], Wx = mh[4], Wy = mh[5], L1 = Math.hypot(Ex - Sx, Ey - Sy), L2 = Math.hypot(Wx - Ex, Wy - Ey); if (L1 < 1e-6 || L2 < 1e-6) break;
        if (Math.hypot(Wx - tx, Wy - ty) < 0.05) break;
        const D = Math.max(Math.abs(L1 - L2) + 1e-3, Math.min(L1 + L2 - 1e-3, Math.hypot(tx - Sx, ty - Sy))), phi = Math.atan2(ty - Sy, tx - Sx), al = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
        const sg = Math.sign((Ex - Sx) * (Wy - Ey) - (Ey - Sy) * (Wx - Ex)) || 1, a1 = Math.atan2(Ey - Sy, Ex - Sx), a2 = Math.atan2(Wy - Ey, Wx - Ex);
        let best: Rig | null = null, bestErr = Infinity;
        for (const side of [-1, 1]) { const a1n = phi + side * al, En = [Sx + L1 * Math.cos(a1n), Sy + L1 * Math.sin(a1n)], crossN = Math.sign((En[0] - Sx) * (ty - En[1]) - (En[1] - Sy) * (tx - En[0])) || 1; if (crossN !== sg) continue;
          const a2n = Math.atan2(ty - En[1], tx - En[0]), d1 = (((a1n - a1) * 180 / Math.PI) % 360 + 540) % 360 - 180, d2 = (((a2n - a2) * 180 / Math.PI) % 360 + 540) % 360 - 180;
          for (const dir of [1, -1]) { const cand = { ...rr, pose: { ...rr.pose, [up]: (rr.pose[up] ?? 0) + dir * d1, [lo]: (rr.pose[lo] ?? 0) + dir * (d2 - d1) } }, h = poseBones(cand, a).get(b.id)!, e = Math.hypot(h[4] - tx, h[5] - ty); if (e < bestErr) { bestErr = e; best = cand; } } }
        if (!best || bestErr >= Math.hypot(Wx - tx, Wy - ty)) break;
        rr = best;
      }
      res = { ...res, extra: { ...(res.extra as object), rig: rr } } as SceneNode;
    }
  });
  return res;
}
// the value of the last key at or before f (the first key before any): a value that only ever jumps (the layer order)
export function holdAt(keys: Key[], f: number): number | string | undefined { if (!keys.length) return undefined; let v = keys[0].v; for (const k of keys) { if (k.f <= f) v = k.v; else break; } return v; }
// A2 focus solo: while any top layer is soloed, playing / scrubbing compute only the soloed layers and what they depend on (labels'
// targets, the other objects of a modifier on them, all physics bodies when one of them is physical). Special tracks (camera, 3D camera,
// FX, sun) always. Export and edits compute everything. focusMode.on = false turns the skipping off (tests / compare).
export const focusMode = { on: true };
export const focusStat = { kept: 0, total: 0 };
export function rootOf(s: Scene, id: Id): Id { let n = s.nodes[id], k = 0; while (n?.parent && s.nodes[n.parent] && k++ < 999) n = s.nodes[n.parent]; return n?.id ?? id; }
export function focusRoots(s: Scene): Set<Id> | null {
  const L = s.anim?.layers; if (!focusMode.on || !L || !s.root.some((id) => L[id]?.solo)) { focusStat.kept = focusStat.total = 0; return null; }
  const keep = new Set(s.root.filter((id) => L[id]?.solo));
  const idsIn = (m: { targets: Id[]; p: Record<string, unknown> }) => [...m.targets, ...Object.values(m.p).filter((v): v is string => typeof v === "string" && !!s.nodes[v])];
  const anyPhys = () => (s.mods ?? []).some((m) => m.on && PHYS.includes(m.type) && m.targets.some((t) => s.nodes[t] && keep.has(rootOf(s, t))));
  for (let pass = 0, grew = true; grew && pass < 20; pass++) {
    const n0 = keep.size;
    for (const id in s.nodes) { const c = calloutOf(s.nodes[id]); if (c?.target && s.nodes[c.target] && keep.has(rootOf(s, id))) keep.add(rootOf(s, c.target)); }
    const phys = anyPhys();
    for (const m of s.mods ?? []) {
      if (!m.on) continue; const ids = idsIn(m);
      if ((phys && PHYS.includes(m.type)) || ids.some((t) => s.nodes[t] && keep.has(rootOf(s, t)))) for (const t of ids) if (s.nodes[t]) keep.add(rootOf(s, t));
    }
    grew = keep.size > n0;
  }
  focusStat.kept = keep.size; focusStat.total = s.root.length;
  return keep;
}
// the scene posed at frame f (only animated properties change). keep (A2 focus): only the tracks / characters of these top layers
export function applyPose(s: Scene, f: number, keep?: Set<Id> | null): Scene {
  const A = s.anim; if (!A) return applyRigs(applyHolds(s, f));
  let nodes: Record<Id, SceneNode> | null = null, out = s;
  // stepping (C2b): a character animated on twos / threes holds each pose that many frames; the cameras have their own step
  const stepped = (k: number) => (k > 1 ? Math.floor(f / k + 1e-6) * k : f);
  const fOf = (id: Id): number => id === CAMK || id === WCAMK ? stepped(A.camStep ?? 1) : stepped(rigOf(charOf(s, id) ?? undefined)?.step ?? 1);
  const mcl = new Map<Id, MClip[]>(); for (const c of A.mclips ?? []) mcl.set(c.char, [...(mcl.get(c.char) ?? []), c]);
  for (const id in A.tracks) {
    const fi = fOf(id);
    if (isSpecial(id)) { if (nodes && (id.startsWith(FXK) || id === WCAMK)) { out = { ...out, nodes }; nodes = null; }      // FX settings / the 3D world rebuild nodes: keep the poses so far
      for (const p in A.tracks[id]) { const v = valueAt(A.tracks[id][p], fi); if (v !== undefined && readVal(out, id, p) !== v) out = writeVal(out, id, p, v); } continue; }
    const n0 = (nodes ?? out.nodes)[id]; if (!n0) continue;
    if (keep && !keep.has(rootOf(out, id))) continue;
    let n = n0;
    for (const p in A.tracks[id]) { const v = valueAt(A.tracks[id][p], fi); if (v !== undefined && getProp(n, p) !== v) n = setProp(n, p, v); }
    // turn to where it walks (3D stage): the heading follows the keyed ground motion (the last direction it moved while it stands)
    const st = rigOf(n)?.stage, tx = A.tracks[id]["rig.stage.x"], tz = A.tracks[id]["rig.stage.z"];
    if (st?.on && st.auto && (tx || tz)) {
      const at = (k: number): [number, number] => [Number(tx ? valueAt(tx, k) : st.x), Number(tz ? valueAt(tz, k) : st.z)];
      for (let k = fi; k >= Math.max(0, fi - 96); k--) { const a = at(k), b = at(k + 1); if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-3) { n = setProp(n, "rig.stage.h", (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI); break; } }
    }
    if (n !== n0) { nodes ??= { ...out.nodes }; nodes[id] = n; }
    const rn = rigOf(n); if (rn && n !== n0 && !mcl.has(id)) {      // V4: the pose a frame (step) before and after, for the layering's 2-of-3 vote (no one-frame flicker)
      const k = Math.max(1, rigOf(charOf(s, id) ?? undefined)?.step ?? 1), at = (g: number) => { let q = n0; for (const p in A.tracks[id]) if (p.startsWith("rig.")) { const v = valueAt(A.tracks[id][p], g); if (v !== undefined && getProp(q, p) !== v) q = setProp(q, p, v); } return rigOf(q)!; };
      depthNeighbours.set(rn, [at(fi - k), at(fi + k)]);
    }
  }
  // 3D-4: motion clips play on their characters (bones, view, place on the ground; fixes on top), + the pose a frame before / after
  for (const [cid, cl] of mcl) { const n0 = (nodes ?? out.nodes)[cid], orig = s.nodes[cid]; if (!n0 || !orig || (keep && !keep.has(rootOf(out, cid)))) continue;
    const fi = fOf(cid), n = clipPose(A, cid, cl, n0, fi);
    if (n !== n0) { nodes ??= { ...out.nodes }; nodes[cid] = n; }
    const rn = rigOf(n); if (rn) { const k = Math.max(1, rigOf(charOf(s, cid) ?? undefined)?.step ?? 1), at = (g: number) => rigOf(clipPose(A, cid, cl, tracksPose(A, orig, g), g))!; depthNeighbours.set(rn, [at(fi - k), at(fi + k)]); } }
  // 3D-B: a free-bone character's clips turn its bones (props "@mod:<modifier>|p.<setting>"); keys on those bone rows add on top while a
  // clip plays (fixes: their change since the first clip began); before the first clip / after the last one the rows' own keys rule
  for (const [cid, cl] of mcl) { if (!cl.some((c) => c.fb || Object.keys(c.keys).some((p) => p[0] === "@"))) continue;      // (MP-2: a prop motion's parts rows too - a car's tires)
    if (keep && !keep.has(rootOf(out, cid))) continue;
    const fi = fOf(cid), at0 = Math.min(...cl.map((c) => c.at)), end = Math.max(...cl.map(mend)); if (fi < at0) continue;
    const v = mclipVals(cl, fi, A.tracks[cid]); if (nodes) { out = { ...out, nodes }; nodes = null; }
    for (const p in v) { if (p[0] !== "@") continue; const i = p.indexOf("|"), tid = p.slice(1, i), pp = p.slice(i + 1), tr = A.tracks[tid]?.[pp];
      if (fi >= end && tr?.some((k) => k.f >= end)) continue;      // after the clips: its own keys, if it has some there
      let val = v[p]; if (tr?.length) val += Number(valueAt(tr, fi) ?? 0) - Number(valueAt(tr, at0) ?? 0);
      if (readVal(out, tid, pp) !== val) out = writeVal(out, tid, pp, val); } }
  // F6: facial clips (Face Puppet takes) drive their face values while they play (a value keyed inside a clip's range keeps its keys)
  if (A.fclips?.length) { const by = new Map<Id, FClip[]>(); for (const c of A.fclips) by.set(c.char, [...(by.get(c.char) ?? []), c]);
    for (const [cid, cl] of by) { const n0 = (nodes ?? out.nodes)[cid]; if (!n0 || (keep && !keep.has(rootOf(out, cid)))) continue; let n = n0;
      for (const [p, v] of Object.entries(clipVals(cl, fOf(cid), A.tracks[cid]))) if (getProp(n, p) !== v) n = setProp(n, p, v);
      if (n !== n0) { nodes ??= { ...out.nodes }; nodes[cid] = n; } } }
  // MP-2 picture sequences: the group's layers follow its keyed / clip-driven "seq"
  { const sq = new Set<Id>(); for (const id in A.tracks) if (A.tracks[id].seq) sq.add(id); for (const c of A.mclips ?? []) if (c.keys.seq) sq.add(c.char);
    for (const id of sq) { const nn = seqApply(out, id, nodes ?? undefined); if (nn) nodes = nn; } }
  // ✨ Smoother: a character's motion evened out (rig.smooth.motion): each frame is the middle of the frames round it
  for (const id in (A.mclips?.length || Object.keys(A.tracks).length ? nodes ?? {} : {})) { const n = nodes![id], r = rigOf(n), m = r?.smooth?.motion ?? 0; if (r && m > 0.01 && !r.step && (A.tracks[id] || mcl.has(id)) && !(keep && !keep.has(rootOf(out, id)))) nodes = { ...nodes!, [id]: evenPose(s, s.nodes[id], n, fOf(id), m) }; }
  return applyRigs(springRigs(applyHolds(applyFollow(posePaths(nodes ? { ...out, nodes } : out, f)), f), f), keep);      // objects on a converted path sit on it (MP-2); callout labels that follow a moving target; characters posed by their rigs
}
// layers hidden at frame f by their in / out points or by another layer's solo (for drawing only: the document keeps them visible)
export function viewAt(s: Scene, f: number): Scene {
  const L = s.anim?.layers; if (!L) return s;
  const solo = s.root.some((id) => L[id]?.solo);
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id of s.root) {
    const o = L[id] ?? {}, n = s.nodes[id]; if (!n || !n.visible) continue;
    const off = (solo && !o.solo) || (o.inF !== undefined && f < o.inF) || (o.outF !== undefined && f > o.outF);
    if (off) { nodes ??= { ...s.nodes }; nodes[id] = { ...n, visible: false }; }
  }
  return nodes ? { ...s, nodes } : s;
}

// ---- editing ----
const upsert = (keys: Key[], k: Key): Key[] => { const out = keys.filter((q) => q.f !== k.f); const old = keys.find((q) => q.f === k.f); out.push(old ? { ...old, v: k.v } : k); return out.sort((a, b) => a.f - b.f); };
const withTracks = (s: Scene, id: Id, tr: Record<string, Key[]> | null): Scene => { const A = s.anim ?? newAnim(), tracks = { ...A.tracks }; if (tr && Object.keys(tr).length) tracks[id] = tr; else delete tracks[id]; return { ...s, anim: { ...A, tracks } }; };
export const isAnimated = (s: Scene, id: Id, p: string) => !!s.anim?.tracks[id]?.[p]?.length;
// the stopwatch: on = a key with the current value at frame f; off = the track goes, the property keeps its current value
// values that switch instead of blending: a hand / foot sprite (rig.p.<part>)
const holdProp = (p: string) => p.startsWith("rig.p.") || p.startsWith("rig.it.") || p.startsWith("rig.hf.") || p.startsWith("rig.x.") || p.startsWith("rig.sk.") || p.startsWith("rig.fd.") || p === "rig.lock" || p === "rig.lay" || p === "rig.fh" || p === "p.sprOn" || p === "p.path" || p === ORDER || p === "rig.lip" || p === "seq";      // F5: the Lips track (mouth shapes snap)      // + a hand / foot flip; P4 spring on / off; P6 layer order
// ... unless its sprite list morphs (drawings blend from one to the next: a hand closing)
const holds = (s: Scene, p: string) => holdProp(p) && !(p.startsWith("rig.p.") && (s.nodes[p.slice(6)]?.extra as { spr?: { morph?: boolean } } | undefined)?.spr?.morph);
export function toggleTrack(s: Scene, id: Id, p: string, f: number): Scene {
  const tr = { ...(s.anim?.tracks[id] ?? {}) };
  if (tr[p]?.length) delete tr[p]; else { const v = readVal(s, id, p); if (v === undefined) return s; tr[p] = [{ f, v, i: "linear", o: holds(s, p) ? "hold" : "linear" }]; }
  return withTracks(s, id, tr);
}
/** soft = a key you made by hand: smooth through its neighbours (Ease "auto"); a key that is there keeps its own curve */
export function setKey(s: Scene, id: Id, p: string, f: number, v?: number | string, soft = false): Scene {
  const val = v ?? readVal(s, id, p); if (val === undefined) return s;
  const tr = { ...(s.anim?.tracks[id] ?? {}) }; const e = soft && typeof val === "number" ? "auto" as const : "linear" as const; tr[p] = upsert(tr[p] ?? [], { f, v: val, i: e, o: holds(s, p) ? "hold" : e });
  return withTracks(s, id, tr);
}
export function removeKeys(s: Scene, sel: { id: Id; p: string; f: number }[]): Scene {
  let out = s;
  for (const k of sel) { const tr = { ...(out.anim?.tracks[k.id] ?? {}) }; if (!tr[k.p]) continue; tr[k.p] = tr[k.p].filter((q) => q.f !== k.f); if (!tr[k.p].length) delete tr[k.p]; out = withTracks(out, k.id, tr); }
  return out;
}
// move keys by df frames (a key landing on another one replaces it)
export function moveKeys(s: Scene, sel: { id: Id; p: string; f: number }[], df: number): Scene {
  if (!df) return s; let out = s;
  const by = new Map<string, number[]>(); for (const k of sel) { const kk = k.id + "\u0000" + k.p; by.set(kk, [...(by.get(kk) ?? []), k.f]); }
  for (const [kk, fs] of by) {
    const [id, p] = kk.split("\u0000"), keys = out.anim?.tracks[id]?.[p]; if (!keys) continue;
    const moving = keys.filter((q) => fs.includes(q.f)).map((q) => ({ ...q, f: Math.max(0, q.f + df) })), stay = keys.filter((q) => !fs.includes(q.f) && !moving.some((m) => m.f === q.f));
    const tr = { ...(out.anim!.tracks[id]) }; tr[p] = [...stay, ...moving].sort((a, b) => a.f - b.f); out = withTracks(out, id, tr);
  }
  return out;
}
// duplicate keys df frames away (Alt+drag): the originals stay, the copies land df frames later / earlier (replacing keys there)
export function dupKeys(s: Scene, sel: { id: Id; p: string; f: number }[], df: number): Scene {
  if (!df) return s; let out = s;
  for (const k of sel) { const key = s.anim?.tracks[k.id]?.[k.p]?.find((q) => q.f === k.f); if (key) out = putKey(out, k.id, k.p, { ...key, f: Math.max(0, k.f + df) }); }
  return out;
}
// key clipboard (Ctrl+C / Ctrl+V in the timeline): whole keys (value, easing, presets, handles) with their offset from the first copied key
export interface KeyClip { id: Id; p: string; df: number; key: Key }
export function copyKeys(s: Scene, sel: { id: Id; p: string; f: number }[]): KeyClip[] {
  const f0 = Math.min(...sel.map((k) => k.f)), out: KeyClip[] = [];
  for (const k of sel) { const key = s.anim?.tracks[k.id]?.[k.p]?.find((q) => q.f === k.f); if (key) out.push({ id: k.id, p: k.p, df: k.f - f0, key }); }
  return out;
}
// paste at frame f: onto the tracks they came from, or, when they all came from one layer and another layer is given, onto that layer's
// same properties (only properties it has)
export function pasteKeys(s: Scene, clip: KeyClip[], f: number, onto?: Id): { scene: Scene; keys: { id: Id; p: string; f: number }[] } {
  const ids = new Set(clip.map((c) => c.id)), retarget = onto && ids.size === 1 && !ids.has(onto) ? onto : null;
  let out = s.anim ? s : { ...s, anim: newAnim() }; const keys: { id: Id; p: string; f: number }[] = [];
  for (const c of clip) {
    const id = retarget ?? c.id; if (readVal(out, id, c.p) === undefined) continue;
    const at = Math.max(0, f + c.df); out = putKey(out, id, c.p, { ...c.key, f: at }); keys.push({ id, p: c.p, f: at });
  }
  return { scene: out, keys };
}
export function putKey(s: Scene, id: Id, p: string, k: Key): Scene { const tr = { ...(s.anim?.tracks[id] ?? {}) }; tr[p] = [...(tr[p] ?? []).filter((q) => q.f !== k.f), k].sort((a, b) => a.f - b.f); return withTracks(s, id, tr); }
// easing of the selected keys: linear, easy ease (both), ease in, ease out, hold
export function easeKeys(s: Scene, sel: { id: Id; p: string; f: number }[], how: "linear" | "ease" | "in" | "out" | "hold" | "auto"): Scene {
  let out = s;
  for (const k of sel) {
    const tr = { ...(out.anim?.tracks[k.id] ?? {}) }; if (!tr[k.p]) continue;
    tr[k.p] = tr[k.p].map((q0) => { if (q0.f !== k.f) return q0; const { fx: _f, ho: _o, hi: _i, ...q } = q0; void _f; void _o; void _i; return how === "auto" ? { ...q, i: "auto", o: "auto" } : how === "linear" ? { ...q, i: "linear", o: "linear" } : how === "ease" ? { ...q, i: "ease", o: "ease" } : how === "in" ? { ...q, i: "ease" } : how === "out" ? { ...q, o: "ease" } : { ...q, o: "hold" }; });
    out = withTracks(out, k.id, tr);
  }
  return out;
}
// an easing preset on the selected keys (the motion from each key to the next one); null = remove it
/** Cartoon Animator's Transition Curve: right-click the LATER key - it shapes the way from the key before to this key (kept on the key before,
 *  where every easing of a segment lives). null = plain again. The first key of a row has no way into it: nothing happens there */
export function transitionKeys(s: Scene, sel: { id: Id; p: string; f: number }[], c: MCurve | null, strength = 0.5): Scene {
  const before: { id: Id; p: string; f: number }[] = []; for (const k of sel) { const prev = (s.anim?.tracks[k.id]?.[k.p] ?? []).filter((q) => q.f < k.f).at(-1); if (prev && !before.some((q) => q.id === k.id && q.p === k.p && q.f === prev.f)) before.push({ id: k.id, p: k.p, f: prev.f }); }
  return before.length ? fxKeys(s, before, c ? { k: "tc", c, a: strength } : null) : s;
}
/** the Transition Curve on the way into a key (null = none) */
export const transitionOf = (s: Scene, k: { id: Id; p: string; f: number }): KeyFx | null => { const prev = (s.anim?.tracks[k.id]?.[k.p] ?? []).filter((q) => q.f < k.f).at(-1); return prev?.fx?.k === "tc" ? prev.fx : null; };
export function fxKeys(s: Scene, sel: { id: Id; p: string; f: number }[], fx: KeyFx | null): Scene {
  let out = s;
  for (const k of sel) {
    const tr = { ...(out.anim?.tracks[k.id] ?? {}) }; if (!tr[k.p]) continue;
    tr[k.p] = tr[k.p].map((q0) => { if (q0.f !== k.f) return q0; const { fx: _f, ho: _o, ...q } = q0; void _f; void _o; return fx ? { ...q, o: q.o === "hold" ? "linear" : q.o, fx } : q; });
    out = withTracks(out, k.id, tr);
  }
  return out;
}
// scale the selected keys in time around a pivot frame (S in the timeline); keys landing on the same frame keep the moving one
export function scaleKeys(s: Scene, sel: { id: Id; p: string; f: number }[], pivot: number, factor: number): Scene {
  let out = s; const map = (f: number) => Math.max(0, Math.round(pivot + (f - pivot) * factor));
  const by = new Map<string, number[]>(); for (const k of sel) { const kk = k.id + "\u0000" + k.p; by.set(kk, [...(by.get(kk) ?? []), k.f]); }
  for (const [kk, fs] of by) {
    const [id, p] = kk.split("\u0000"), keys = out.anim?.tracks[id]?.[p]; if (!keys) continue;
    const moving = keys.filter((q) => fs.includes(q.f)).map((q) => ({ ...q, f: map(q.f) }));
    const dedup = new Map<number, Key>(); for (const m of moving) dedup.set(m.f, m);
    const stay = keys.filter((q) => !fs.includes(q.f) && !dedup.has(q.f));
    const tr = { ...(out.anim!.tracks[id]) }; tr[p] = [...stay, ...dedup.values()].sort((a, b) => a.f - b.f); out = withTracks(out, id, tr);
  }
  return out;
}
// auto-key: an edit changed animated properties -> keys at frame f with the new values (the edit itself stays as the pose)
// characters' Auto-key (Character > Bones and pose): on = EVERY character value that changes gets a key, animated before or not
// (soft = on by itself because the character moves: a colour and the place of the whole character are still set for every frame)
export const rigAuto = { on: false, soft: false };
export function autoKey(before: Scene, after: Scene, f: number): Scene {
  let out = after;
  // 3D-4: while a motion clip plays, a value it drives that changed becomes a FIX on top (mfix.<value> = the difference, added to the clip)
  // (when the clips themselves changed - moved, looped, removed... - the pose changed because of them: nothing is keyed on those characters)
  const routed = new Set<string>(), clipEdit = before.anim?.mclips !== after.anim?.mclips ? new Set([...(before.anim?.mclips ?? []), ...(after.anim?.mclips ?? [])].map((c) => c.char)) : null;
  const bases = new Map<Id, Record<string, number> | null>(), A00 = before.anim;
  for (const c of after.anim?.mclips ?? []) { if (clipEdit || f < c.at || f >= mend(c)) continue; const a = before.nodes[c.char], b = after.nodes[c.char]; if (!a || !b) continue;
    if (!bases.has(c.char)) bases.set(c.char, clipBase(after, c.char, f)); const base = bases.get(c.char);
    for (const p of Object.keys(c.keys)) { const k = c.char + "\u0000" + p; if (routed.has(k)) continue; routed.add(k); if (a === b) continue;
      const va = getProp(a, p), vb = getProp(b, p); if (typeof va !== "number" || typeof vb !== "number" || Math.abs(va - vb) < 1e-9 || base?.[p] === undefined) continue;
      if (p.startsWith("rig.p.")) { out = setKey(out, c.char, p, f, vb, true); continue; }      // another drawing (a hand): the drawing itself is the key - from this frame on it rules over the clip's
      { const nv = Math.round((vb - base[p]) * 1e4) / 1e4, old = A00?.tracks[c.char]?.[FIX + p]; for (const k of fixKeysAt(old, f, nv, Math.max(0, c.at), mend(c))) out = setKey(out, c.char, FIX + p, k.f, k.v, true); } } }
  const A0 = before.anim;
  // Phase 0.5 Animate: the first key of a value made after frame 0 also keys the value it had at frame 0 (it changes FROM there, Cartoon Animator style)
  const keyFirst = (s: Scene, id: Id, p: string, f: number, va: number | string | undefined, vb: number | string): Scene => (f > 0 && va !== undefined && !s.anim?.tracks[id]?.[p]?.length ? setKey(setKey(s, id, p, fixSwitch(p) && !holds(s, p) && (s.anim?.mclips ?? []).some((c) => c.char === id && f > c.at && f < mend(c)) ? Math.max(0, f - fixReach.ease) : 0, va, true), id, p, f, vb, true) : setKey(s, id, p, f, vb, true));
  const fixed = (id: Id, p: string) => routed.has(id + "\u0000" + p) || !!clipEdit?.has(id);
  if (rigAuto.on) for (const id in after.nodes) {
    const a = before.nodes[id], b = after.nodes[id]; if (!a || !b || a === b) continue; const r = rigOf(b); if (!r || !rigOf(a)) continue;
    for (const p of [...rigKeyProps(r, b), "t.x", "t.y", "t.rot", "t.sx", "t.sy"]) {      // the character's own move / turn / size too (not while the 3D stage places it)
      if (fixed(id, p) || (rigAuto.soft && p.startsWith("t."))) continue;
      const va = getProp(a, p), vb = getProp(b, p); if (typeof vb === "number" && va !== vb && Math.abs(Number(va ?? 0) - vb) > 1e-9 && !(r.stage?.on && p.startsWith("t."))) { const had = out.anim?.tracks[id]?.[p]?.some((k) => k.f > f && k.f <= f + fixReach.ease + 1); out = keyFirst(out, id, p, f, va, vb); if (fixReach.mode === "here" && !had && fixSwitch(p) && va !== undefined && (out.anim?.mclips ?? []).some((c) => c.char === id && f >= c.at && f < mend(c))) out = setKey(out, id, p, f + fixReach.ease + 1, va as number, true); }
    }
  }
  if (rigAuto.on && !rigAuto.soft) for (const id in after.nodes) {      // Phase 0.5 Animate: a shape / part of a character recoloured or faded = a key (the colour / opacity before stays at frame 0)
    const a = before.nodes[id], b = after.nodes[id]; if (!a || !b || a === b || rigOf(b) || A0?.tracks[id] || !charOf(after, id)) continue;
    for (const p of ["fill", "opacity"]) { const va = getProp(a, p), vb = getProp(b, p); if (vb !== undefined && va !== undefined && va !== vb) out = keyFirst(out, id, p, f, va, vb); }
  }
  if (rigAuto.on) for (const id in after.nodes) {      // faces: every face slider that changed
    const a = before.nodes[id], b = after.nodes[id]; if (!a || !b || a === b || !faceOf(b) || !faceOf(a)) continue;
    for (const [k] of FACE_KEYS) { const p = "face." + k, va = getProp(a, p), vb = getProp(b, p); if (typeof vb === "number" && va !== vb) out = setKey(out, id, p, f, vb); }
  }
  const A = out.anim; if (!A) return out;
  for (const id in A.tracks) {
    if (isSpecial(id)) {
      if (id === SCK) continue;
      const same = id === SUNK ? before.sun === after.sun : id === WINDK ? before.wind === after.wind : id === CAMK ? before.camera === after.camera : id.startsWith(MODK) ? before.mods === after.mods : id.startsWith(LITK) ? before.lights === after.lights : before.nodes[id.slice(FXK.length)] === after.nodes[id.slice(FXK.length)];
      if (same) continue;
      for (const p in A.tracks[id]) { const va = readVal(before, id, p), vb = readVal(after, id, p); if (vb !== undefined && va !== vb) out = setKey(out, id, p, f, vb); }
      continue;
    }
    const a = before.nodes[id], b = after.nodes[id]; if (!a || !b || a === b) continue;
    const setup = !rigAuto.on && !!charOf(after, id);      // Phase 0.5 Setup (base) on a character: a value that has keys moves ALL its keys by the change
    // (a tool that wrote its own keys in this edit - Head turn, Face Key Editor, Face puppet - is left alone: shifting would add the change twice)
    for (const p in A.tracks[id]) { if (fixed(id, p)) continue; const va = getProp(a, p), vb = getProp(b, p); if (vb === undefined || va === vb) continue;
      const own = A0?.tracks[id]?.[p] !== after.anim?.tracks[id]?.[p];
      if (setup && va !== undefined) { if (!own) out = shiftKeys(out, id, p, va, vb); } else out = setKey(out, id, p, f, vb); }
  }
  return out;
}
// Phase 0.5 (owner 2026-12-20 "Setup / Animate for real"): a Setup edit on a keyed value = the same change on every key (numbers: + the
// difference, so the motion keeps its shape and the edit shows at every frame; switches / names: the keys that held the old value)
export function shiftKeys(s: Scene, id: Id, p: string, from: number | string, to: number | string): Scene {
  const ks = s.anim?.tracks[id]?.[p]; if (!ks?.length) return s;
  const d = typeof from === "number" && typeof to === "number" ? to - from : null;
  const nk = ks.map((k) => (d !== null && typeof k.v === "number" ? { ...k, v: Math.round((k.v + d) * 1e6) / 1e6 } : k.v === from ? { ...k, v: to } : k));
  return withTracks(s, id, { ...s.anim!.tracks[id], [p]: nk });
}
// the frames that have keys (for a node, or everywhere): prev / next key navigation
export function keyFrames(s: Scene, id?: Id): number[] {
  const set = new Set<number>(); const T = s.anim?.tracks ?? {};
  for (const nid in T) { if (id && nid !== id) continue; for (const p in T[nid]) for (const k of T[nid][p]) set.add(k.f); }
  return [...set].sort((a, b) => a - b);
}

// ---- ghost frames (onion skin) ----
// copies of the animated layers (or the given ones) as they are a few frames before / after f, faint and drawn behind them (drawing only)
export interface GhostOpts { before: number; after: number; step: number; alpha: number }
export function ghostScene(s: Scene, f: number, o: GhostOpts, only?: Id[]): Scene {
  const A = s.anim; if (!A || (!o.before && !o.after)) return s;
  const animatedUnder = (id: Id): boolean => { if (A.tracks[id]) return true; const n = s.nodes[id]; return n?.kind === "group" ? n.children.some(animatedUnder) : false; };
  const roots = (only?.length ? s.root.filter((r) => only.some((id) => id === r || isUnder(s, id, r))) : s.root).filter((r) => s.nodes[r]?.visible && animatedUnder(r));
  if (!roots.length) return s;
  const nodes = { ...s.nodes }, root = [...s.root];
  const frames: [number, number][] = [];      // [frame, fade]
  for (let i = o.before; i >= 1; i--) frames.push([f - i * o.step, 1 - (i - 1) / Math.max(1, o.before)]);
  for (let i = 1; i <= o.after; i++) frames.push([f + i * o.step, 1 - (i - 1) / Math.max(1, o.after)]);
  for (const [g, fade] of frames) {
    if (g < 0 || g > A.frames) continue;
    const P = applyPose(s, g), tag = "~g" + g;
    const clone = (id: Id, parent: Id | null): Id => {
      const n = P.nodes[id], nid = id + tag, a = parent ? 1 : o.alpha * fade;
      nodes[nid] = n.kind === "group" ? { ...n, id: nid, parent, locked: true, opacity: n.opacity * a, children: n.children.filter((c) => P.nodes[c]).map((c) => clone(c, nid)) } : { ...n, id: nid, parent, locked: true, opacity: n.opacity * a };
      return nid;
    };
    for (const r of roots) { const gid = clone(r, null), at = root.indexOf(r); root.splice(at, 0, gid); }      // behind its layer
  }
  return { ...s, nodes, root };
}
function isUnder(s: Scene, id: Id, root: Id): boolean { let n = s.nodes[id]; while (n?.parent) { if (n.parent === root) return true; n = s.nodes[n.parent]; } return false; }
