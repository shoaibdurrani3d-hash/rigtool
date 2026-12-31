// V6 FFD on the scene: making an FFD layer on a target, writing keys, applying a library clip (its keys + the object's own moves)
import type { Id, Scene, SceneNode } from "./types";
import { affApply, affInv, affMul, geomBox, worldAff } from "./geom";
import { newMod, type Modifier } from "./mods";
import { newAnim, setKey, valueAt } from "./anim";
import { ffdLayersOf, targetBox } from "./deform";
import { charOf, rigOf, setRig } from "./rig";
import { HAIR, gridNow, gridSet } from "./partSpring";
import { parseKeys, type FfdCurve, type FfdKey } from "./ffd";
import { CLIP_BY_ID, clipKeys, clipTr, type ClipDef } from "./ffdLib";

type Box = { x0: number; y0: number; x1: number; y1: number };
// the lattice box of a target: a character's REST box (the lattice follows the character, not each pose), anything else its box now
export function restBox(s: Scene, id: Id): Box {
  const n = s.nodes[id], g = gridNow(s, id); if (g) return g; if (!rigOf(n)) return targetBox(s, id);
  return targetBox(setRig(s, id, (r) => ({ ...r, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined })), id);
}
export const boxStr = (b: Box) => [b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v * 100) / 100).join(",");
/** where a new layer's grid is: on what shows of a character (it goes with the body) or of its part (it goes with the drawing), else the box itself */
export function boxFor(s: Scene, id: Id): Partial<Modifier["p"]> {
  const r = rigOf(s.nodes[id]), g = gridNow(s, id); if (!g) return { box: boxStr(restBox(s, id)) }; if (!r) { const set = gridSet(s, id); return { box: "live", ...(set.length ? { parts: set.join(","), ...(HAIR.test(s.nodes[id].name) ? { set: "Hair" } : { boxOwn: true }) } : {}) } as Partial<Modifier["p"]>; }
  const dx = r.root?.x ?? 0, dy = r.root?.y ?? 0; return { box: "body:" + boxStr({ x0: g.x0 - dx, y0: g.y0 - dy, x1: g.x1 - dx, y1: g.y1 - dy }) };
}
// a new FFD layer on a target (the box: the target's other layers' box, so they line up)
export function addFfdLayer(s: Scene, target: Id, name: string, p: Partial<Modifier["p"]> = {}): { scene: Scene; id: string } {
  const other = ffdLayersOf(s, target)[0], m = newMod("ffd", [target]);
  m.name = name; m.p = { ...m.p, ...(p.box ? {} : other ? { box: other.p.box } : boxFor(s, target)), ...(other?.p.parts ? { parts: other.p.parts, set: other.p.set, ...(other.p.boxOwn ? { boxOwn: true } : {}) } : {}), ...p } as Modifier["p"];      // a new layer on a part set covers the whole set
  return { scene: { ...s, anim: s.anim ?? newAnim(), mods: [...(s.mods ?? []), m] }, id: m.id };      // the scene gets its timeline (its playhead drives the keys)
}
// FFD part sets: the box round the anchor part + the other parts, in the anchor's own space, at the character's rest pose
export function partSetBox(s: Scene, anchor: Id, parts: Id[]): Box {
  const ch = s.nodes[anchor]?.parent, r = ch ? s.nodes[ch] : undefined;
  const s1 = ch && rigOf(r) ? setRig(s, ch, (q) => ({ ...q, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined })) : s, A = s1.nodes[anchor];
  if (!A) return targetBox(s, anchor);
  const Ti = affInv(worldAff(s1, A, false)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (q: SceneNode | undefined) => { if (!q || q.visible === false) return; if (q.kind === "group") { q.children.forEach((c) => eat(s1.nodes[c])); return; }
    const g = geomBox(q.geom), M = affMul(Ti, worldAff(s1, q, false)); for (const [x, y] of [[g.x0, g.y0], [g.x1, g.y0], [g.x0, g.y1], [g.x1, g.y1]]) { const [u, v] = affApply(M, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); } };
  for (const id of [anchor, ...parts]) eat(s1.nodes[id]);
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : targetBox(s, anchor);
}
// make (or re-make) a part set: every FFD layer on the anchor gets the parts + the set's box; none yet = a new layer "name"
export function makePartSet(s: Scene, anchor: Id, parts: Id[], name: string): { scene: Scene; id: string } {
  parts = parts.filter((q) => q !== anchor && s.nodes[q]); const box = charOf(s, anchor) ? "live" : boxStr(partSetBox(s, anchor, parts)), on = (s.mods ?? []).filter((m) => m.type === "ffd" && m.targets[0] === anchor);
  if (!on.length) return addFfdLayer(s, anchor, name, { parts: parts.join(","), box, set: name, boxOwn: false } as Partial<Modifier["p"]>);
  return { scene: { ...s, mods: (s.mods ?? []).map((m) => (m.type === "ffd" && m.targets[0] === anchor ? { ...m, p: { ...m.p, parts: parts.join(","), box, set: name, boxOwn: false } as Modifier["p"] } : m)) }, id: on[on.length - 1].id };
}
// the set rides on another of its parts (its bone moves the lattice now): the layers move to it, the box is measured in its space
export function rideOn(s: Scene, anchor: Id, next: Id): Scene {
  const on = (s.mods ?? []).filter((m) => m.type === "ffd" && m.targets[0] === anchor); if (!on.length || anchor === next) return s;
  const all = [anchor, ...String(on[0].p.parts ?? "").split(",").filter(Boolean)], parts = all.filter((q) => q !== next), box = on[0].p.box === "live" ? "live" : boxStr(partSetBox(s, next, parts));
  return { ...s, mods: (s.mods ?? []).map((m) => (m.type === "ffd" && m.targets[0] === anchor ? { ...m, targets: [next, ...m.targets.slice(1)], p: { ...m.p, parts: parts.join(","), box } as Modifier["p"] } : m)) };
}
export const ffdMod = (s: Scene, id: string) => (s.mods ?? []).find((m) => m.id === id && m.type === "ffd");
export function setFfdP(s: Scene, id: string, patch: Partial<Modifier["p"]>): Scene {
  return { ...s, mods: (s.mods ?? []).map((m) => (m.id === id ? { ...m, p: { ...m.p, ...patch } as Modifier["p"] } : m)) };
}
export const setFfdKeys = (s: Scene, id: string, keys: FfdKey[]) => setFfdP(s, id, { keys: JSON.stringify([...keys].sort((a, b) => a.f - b.f)) });
// a key at frame f with these point moves (replaces one there; keeps its curve)
export function writeFfdKey(s: Scene, id: string, f: number, pts: number[], c?: FfdCurve): Scene {
  const m = ffdMod(s, id); if (!m) return s;
  if (f > 0 && !parseKeys(m.p.keys).length && charOf(s, m.targets[0])) { const c0 = Math.max(0, f - 6); s = setFfdKeys(s, id, [{ f: c0, pts: pts.map(() => 0) }]); return writeFfdKey(s, id, f, pts, c); }      // the first bend of an animated character comes in over 6 frames: the frames before stay as they are
  const ks = parseKeys(m.p.keys).filter((k) => k.f !== f), old = parseKeys(m.p.keys).find((k) => k.f === f);
  return setFfdKeys(s, id, [...ks, { f, pts: pts.map((v) => Math.round(v * 1e4) / 1e4), ...(c ?? old?.c ? { c: c ?? old?.c } : {}) }]);
}
// apply a library clip to a target from frame f0 (loops = times round for a looping clip): a new FFD layer holding the clip's keys, plus
// the clip's own moves of the object (offsets in box units -> its position / turn about the box centre / size / opacity keys)
export function applyClip(s0: Scene, target: Id, clipId: string, f0: number, opt: { loops?: number; intensity?: number } = {}): { scene: Scene; id: string } | null {
  const c: ClipDef | undefined = CLIP_BY_ID.get(clipId), n = s0.nodes[target]; if (!c || !n) return null;
  const loops = c.loop ? Math.max(1, Math.round(opt.loops ?? 2)) : 1, one = clipKeys(c), keys: FfdKey[] = [];
  for (let l = 0; l < loops; l++) for (const k of one) if (!(l > 0 && k.f === 0)) keys.push({ ...k, f: f0 + l * c.len + k.f, pts: [...k.pts] });
  const r = addFfdLayer(s0, target, c.name, { keys: JSON.stringify(keys), clip: c.id, intensity: opt.intensity ?? 1 }); let s = r.scene;
  const end = f0 + loops * c.len; s = { ...s, anim: s.anim ? (s.anim.frames < end ? { ...s.anim, frames: end } : s.anim) : { fps: 24, frames: Math.max(48, end), tracks: {} } };
  const T = clipTr(c); if (!T.length) return { scene: s, id: r.id };
  const b = restBox(s0, target), bw = b.x1 - b.x0, bh = b.y1 - b.y0, t = n.t, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const cur = (p: string, d: number) => { const k = s0.anim?.tracks[target]?.[p]; return k?.length ? Number(valueAt(k, f0)) : d; };
  const x0 = cur("t.x", t.x), y0 = cur("t.y", t.y), r0 = cur("t.rot", t.rot), sx0 = cur("t.sx", t.sx), sy0 = cur("t.sy", t.sy), o0 = cur("opacity", n.opacity);
  const a0 = (r0 * Math.PI) / 180, P = [x0 + (cx * sx0) * Math.cos(a0) - (cy * sy0) * Math.sin(a0), y0 + (cx * sx0) * Math.sin(a0) + (cy * sy0) * Math.cos(a0)];      // the box centre in the parent
  const used = { x: T.some((q) => q.v.x || q.v.rot), y: T.some((q) => q.v.y || q.v.rot), rot: T.some((q) => q.v.rot), s: T.some((q) => q.v.s !== 1 || q.v.sx !== 1 || q.v.sy !== 1), op: T.some((q) => q.v.op !== 1) };
  for (let l = 0; l < loops; l++) for (const { f, v } of T) {
    if (l > 0 && f === 0) continue; const F = f0 + l * c.len + f, da = (v.rot * Math.PI) / 180, ox = x0 - P[0], oy = y0 - P[1];
    const nx = P[0] + ox * Math.cos(da) - oy * Math.sin(da) + v.x * bw * Math.abs(sx0), ny = P[1] + ox * Math.sin(da) + oy * Math.cos(da) + v.y * bh * Math.abs(sy0);
    if (used.x) s = setKey(s, target, "t.x", F, nx); if (used.y) s = setKey(s, target, "t.y", F, ny); if (used.rot) s = setKey(s, target, "t.rot", F, r0 + v.rot);
    if (used.s) { s = setKey(s, target, "t.sx", F, sx0 * v.s * v.sx); s = setKey(s, target, "t.sy", F, sy0 * v.s * v.sy); }
    if (used.op) s = setKey(s, target, "opacity", F, o0 * v.op);
  }
  return { scene: s, id: r.id };
}
// CTA's FFD Clip track: a layer's keys are one clip bar (first key -> last key). Retime it: move it (dragging the bar) or change its
// speed (dragging its end). A library clip's own moves of the object (its position / turn / size / opacity keys inside the clip's span)
// go with it, so the bar and the motion stay together.
const CLIP_TR = ["t.x", "t.y", "t.rot", "t.sx", "t.sy", "opacity"];
export function ffdClipSpan(s: Scene, id: string): [number, number] | null {
  const ks = parseKeys(ffdMod(s, id)?.p.keys); return ks.length ? [ks[0].f, ks[ks.length - 1].f] : null;
}
export function retimeFfdClip(s: Scene, id: string, start: number, end: number): Scene {
  const m = ffdMod(s, id), sp = ffdClipSpan(s, id); if (!m || !sp) return s;
  const [a, b] = sp, st = Math.max(0, Math.round(start)), en = Math.max(st + (b > a ? 1 : 0), Math.round(end));
  const map = (f: number) => (b > a ? Math.round(st + ((f - a) * (en - st)) / (b - a)) : st + f - a);
  const ks: FfdKey[] = []; for (const k of parseKeys(m.p.keys)) { const f = map(k.f); const i = ks.findIndex((q) => q.f === f); if (i >= 0) ks[i] = { ...k, f }; else ks.push({ ...k, f }); }
  let out = setFfdKeys(s, id, ks); const t = m.targets[0], tr = out.anim?.tracks[t];
  if (m.p.clip && tr) { const nt = { ...tr };
    for (const p of CLIP_TR) { const kk = tr[p]; if (!kk?.length) continue; const inK = kk.filter((k) => k.f >= a && k.f <= b), outK = kk.filter((k) => !(k.f >= a && k.f <= b));
      if (!inK.length) continue; const moved = inK.map((k) => ({ ...k, f: map(k.f) })), keep = outK.filter((k) => !moved.some((q) => q.f === k.f));
      nt[p] = [...keep, ...moved].sort((x, y) => x.f - y.f); }
    out = { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [t]: nt } } }; }
  if (out.anim && out.anim.frames < en) out = { ...out, anim: { ...out.anim, frames: en } };
  return out;
}
