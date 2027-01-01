// 3D-4 Motion clips: the edits that need the character posed (bake a 3D motion into a clip, Align with previous, Camera Tracking keys,
// Flatten to keys, Collect clips). The clip model and its live playback: core/motionClips.ts.
import type { Id, Scene } from "./types";
import { CAMK, getProp, poseNode, removeKeys, setKey, valueAt, type Key } from "./anim";
import { rigOf } from "./rig";
import { boneMap } from "./boneMap";
import { affApply, affMul, affOf, worldAff, type Aff } from "./geom";
import { applyMotion3D, CAM3, ends, legOf, reduceKeys, type M3Opts, type M3Source } from "./motion3d";
import { ADD, FIX, MUL, byTime, mclipsOf, mclipVals, camTurn, mend, newMClipId, putMClips, removeMClip, type MClip, type MSrc } from "./motionClips";

// ---- bake: the 3D motion made ONCE on the character as it is at frame `at` (from its frame 0, no blend, one pass, speed 1) ----
export function bakeMClip(s0: Scene, charId: Id, src: M3Source, ref: MSrc, o: M3Opts, at: number, name: string): MClip | null {
  const node = s0.nodes[charId]; if (!node || !rigOf(node)) return null;
  const n = poseNode(s0, node, at), A = s0.anim ?? { fps: 24, frames: 120, tracks: {} };
  const scratch: Scene = { ...s0, nodes: { ...s0.nodes, [charId]: n }, anim: { ...A, tracks: { ...A.tracks, [charId]: {} }, mclips: [] } as typeof s0.anim };
  // a hand that another clip switched is not one you gave it: each motion brings its own hands
  { const rn = rigOf(n)!, sw = new Set(mclipsOf(s0, charId).flatMap((c) => Object.keys(c.keys).filter((q) => q.startsWith("rig.p.") && !A.tracks[charId]?.[q]?.length).map((q) => q.slice(6)))); if (sw.size && rn.sprite) scratch.nodes[charId] = { ...n, extra: { ...(n.extra as object), rig: { ...rn, sprite: Object.fromEntries(Object.entries(rn.sprite).map(([k, v]) => [k, sw.has(k) ? 0 : v])) } } } as typeof n; }
  const pkOn = !!o.pk?.length, r = applyMotion3D(scratch, charId, src, { ...o, start: 0, blend: 0, loops: pkOn ? Math.max(1, Math.round(o.loops)) : 1, track: false, speed: 1 });      // 3D-9: with projection keys every loop is baked (the keys run across the passes)
  const T = r.scene.anim?.tracks[charId] ?? {}, t = n.t, keys: Record<string, Key[]> = {}, pre: Record<string, number> = {};
  for (const [p, ks] of Object.entries(T)) {
    if (p === CAM3) continue;
    const base = p === "t.x" ? t.x : p === "t.y" ? t.y : p === "t.sx" ? t.sx : p === "t.sy" ? t.sy : 0;
    keys[p] = ks.map((k) => ({ ...k, v: ADD.has(p) ? Number(k.v) - base : MUL.has(p) ? Number(k.v) / (Math.abs(base) > 1e-9 ? base : 1) : k.v }));
    if (!ADD.has(p) && !MUL.has(p)) { const v = getProp(n, p); if (typeof v === "number") pre[p] = v; }
  }
  if (!keys["t.x"]) keys["t.x"] = [{ f: 0, v: 0, i: "linear", o: "linear" }];      // every clip can be aligned along the ground
  const full = Math.max(1, r.end);
  return { id: newMClipId(), char: charId, name, at: Math.max(0, Math.round(at)), off: 0, len: full, full, speed: Math.max(0.1, o.speed), loop: pkOn ? 1 : Math.max(1, Math.round(o.loops)), keys, pre, t0: { x: t.x, y: t.y, sx: t.sx, sy: t.sy }, src: ref, o: { ...o }, blendIn: Math.max(0, Math.round(o.blend)) || undefined, curve: "smooth", align: mclipsOf(s0, charId).some((c) => c.at < at) ? "feet" : "off" };
}
// ---- one clip alone on the character (with the first clip's place), to read where it ends / starts ----
function solo(s: Scene, c: MClip, first: MClip): Scene { return { ...s, anim: { ...s.anim!, mclips: [{ ...c, t0: first.t0, pre: first.pre, blendIn: undefined }] } as typeof s.anim }; }
const Wf = (s: Scene, id: Id, f: number): { n: ReturnType<typeof poseNode>; w: Aff } => { const n = poseNode(s, s.nodes[id], f), P = n.parent ? worldAff(s, s.nodes[n.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff); return { n, w: affMul(P, affOf(n.t)) }; };
// the ankles in world space (+ which one is lower = standing)
function feet(s: Scene, id: Id, f: number): { R?: [number, number]; L?: [number, number]; down?: "R" | "L" } {
  const { n, w } = Wf(s, id, f), r = rigOf(n)!, bm = boneMap(r), eR = bm.shR ?? bm.thR, eL = bm.shL ?? bm.thL; if (!eR || !eL) return {};
  const e = ends(r, [eR, eL]), R = e.view[eR] ? (affApply(w, e.view[eR][0], e.view[eR][1]) as [number, number]) : undefined, L = e.view[eL] ? (affApply(w, e.view[eL][0], e.view[eL][1]) as [number, number]) : undefined;
  return { R, L, down: R && L ? (R[1] >= L[1] ? "R" : "L") : R ? "R" : "L" };
}
// ---- Align with previous: each clip (in time order) starts where / facing how the clip before it ended ----
export function alignClips(s: Scene, charId: Id): Scene {
  let out = s; const order = byTime(mclipsOf(s, charId)); if (order.length < 2) return out;
  for (let i = 1; i < order.length; i++) {
    const list = byTime(mclipsOf(out, charId)), first = list[0], c = list.find((q) => q.id === order[i].id)!, prev = list.filter((q) => q.at < c.at || (q.at === c.at && list.indexOf(q) < list.indexOf(c))).pop();
    if (c.pin) continue;      // MP-1: a pilot take stays where it was piloted
    if (!prev || !c.align || c.align === "off") { if (c.ax || c.av || c.ay) out = putMClips(out, mclipsOf(out).map((q) => (q.id === c.id ? { ...q, ax: undefined, ay: undefined, av: undefined } : q))); continue; }
    const sp = solo(out, prev, first), pe = mend(prev) - 1, vEnd = Number(getProp(poseNode(sp, sp.nodes[charId], pe), "rig.view") ?? 0), vSt = Number(getProp(poseNode(sp, sp.nodes[charId], prev.at), "rig.view") ?? 0);
    const turned = (prev.av ?? 0) + (Number.isFinite(vEnd - vSt) ? vEnd - vSt : 0), av = prev.src.kind === "bvh" && prev.src.id.startsWith("rec_") ? 360 * Math.round(turned / 360) : turned;      // (a dancer or a boxer never stops exactly as he began: after a recorded motion the next one is seen from the angle you gave it)
    const c0 = { ...c, ax: 0, ay: 0, av }, sc = solo(out, c0, first);
    const xEnd = poseNode(sp, sp.nodes[charId], pe).t.x, xSt = poseNode(sc, sc.nodes[charId], c.at).t.x;
    let ax = xEnd - xSt;
    if (c.align === "feet") {
      const fp = feet(sp, charId, pe), sc2 = solo(out, { ...c0, ax }, first), fn = feet(sc2, charId, c.at), side = c.foot === "L" || c.foot === "R" ? c.foot : fp.down ?? "R";
      const a = fp[side], b = fn[side]; if (a && b) { const P = s.nodes[charId].parent ? worldAff(s, s.nodes[s.nodes[charId].parent!], false) : null, k = P ? Math.hypot(P[0], P[1]) || 1 : 1; ax += (a[0] - b[0]) / k; }
    }
    const ay = c.src.kind === "animal" ? poseNode(sp, sp.nodes[charId], pe).t.y - poseNode(sc, sc.nodes[charId], c.at).t.y : 0;      // 🐾 a bird keeps the height the move before left it at (take off, then fly)
    out = putMClips(out, mclipsOf(out).map((q) => (q.id === c.id ? { ...q, ax: Number.isFinite(ax) ? ax : 0, av, ay: Number.isFinite(ay) && Math.abs(ay) > 1e-6 ? ay : undefined } : q)));
  }
  return out;
}
// ---- Camera Tracking: the scene camera follows the character over each tracking clip (made again whenever the clips change) ----
export function retrackClips(s: Scene, charId: Id): Scene {
  let out = s; const list = mclipsOf(s, charId);
  for (const c of list) { if (!c.cam) continue; const sel: { id: Id; p: string; f: number }[] = []; for (const p of ["x", "y"]) for (const q of out.anim?.tracks[CAMK]?.[p] ?? []) if (q.f >= c.cam[0] && q.f <= c.cam[1]) sel.push({ id: CAMK, p, f: q.f }); if (sel.length) out = removeKeys(out, sel); }
  for (const c0 of list) {
    const c = { ...c0 }; if (!c.o?.track) { if (c0.cam) out = putMClips(out, mclipsOf(out).map((q) => (q.id === c.id ? { ...q, cam: undefined } : q))); continue; }
    const st = c.at, end = mend(c), fps = out.anim?.fps ?? 24, H = legOf(rigOf(out.nodes[charId])!) / 0.47, X = (f: number) => { const w = Wf(out, charId, f).w; return [w[4], w[5]]; };
    const a0 = X(st), al = c.o.smooth > 0 ? 1 - Math.exp(-1 / fps / c.o.smooth) : 1, kx = out.anim?.tracks[CAMK]?.x, ky = out.anim?.tracks[CAMK]?.y;
    const cam0 = { x: kx?.length ? Number(valueAt(kx, st)) : out.camera.x, y: ky?.length ? Number(valueAt(ky, st)) : out.camera.y };
    let cx = cam0.x, cy = cam0.y; out = setKey(out, CAMK, "x", st, cx); if (c.o.follow === "xy") out = setKey(out, CAMK, "y", st, cy);
    for (let f = st + 1; f <= end; f++) { const p = X(f), q = X(f - 1), lead = (c.o.lead / 100) * H * Math.sign(p[0] - q[0]); cx += (cam0.x + p[0] - a0[0] + lead - cx) * al; out = setKey(out, CAMK, "x", f, cx); if (c.o.follow === "xy") { cy += (cam0.y + p[1] - a0[1] - cy) * al; out = setKey(out, CAMK, "y", f, cy); } }
    out = putMClips(out, mclipsOf(out).map((q) => (q.id === c.id ? { ...q, cam: [st, end] } : q)));
  }
  return out;
}
// after any clip change: align, camera tracking, the timeline long enough
export function settleClips(s: Scene, charId: Id): Scene {
  let out = retrackClips(alignClips(s, charId), charId); const e = Math.max(0, ...mclipsOf(out, charId).map(mend));
  if (out.anim && out.anim.frames < e) out = { ...out, anim: { ...out.anim, frames: e } };
  return out;
}
// the values the character's clips give at f (incl. the 3D camera's turn) - what Flatten / Collect write
function valsAt(s: Scene, charId: Id, f: number): Record<string, number> {
  const list = mclipsOf(s, charId), v = mclipVals(list, f, s.anim?.tracks[charId]), ct = camTurn(list, f, s.anim?.tracks[charId]?.[CAM3]);
  if (ct && v["rig.view"] !== undefined) v["rig.view"] += ct; return v;
}
const dropFixes = (s: Scene, charId: Id, f0: number, f1: number): Scene => { const tr = s.anim?.tracks[charId] ?? {}, sel: { id: Id; p: string; f: number }[] = []; for (const [p, ks] of Object.entries(tr)) if (p.startsWith(FIX)) for (const k of ks) if (k.f >= f0 && k.f <= f1) sel.push({ id: charId, p, f: k.f }); return sel.length ? removeKeys(s, sel) : s; };
// ---- Flatten: the clip as plain keys on the character's rows (every frame it covers, fixes and blends included), then it goes ----
export function flattenMClip(s: Scene, id: string): Scene {
  const c = mclipsOf(s).find((q) => q.id === id); if (!c) return s;
  const e = mend(c), props = Object.keys(c.keys), rows: Record<string, number>[] = []; for (let f = c.at; f < e; f++) rows.push(valsAt(s, c.char, f));
  const where = (p: string): [Id, string] => { if (p[0] !== "@") return [c.char, p]; const i = p.indexOf("|"); return [p.slice(1, i), p.slice(i + 1)]; };      // 3D-B: a free-bone clip's props are its bones' rows
  let out = s;
  { const sel: { id: Id; p: string; f: number }[] = []; for (const p0 of props) { const [tid, p] = where(p0); for (const k of out.anim?.tracks[tid]?.[p] ?? []) if (k.f >= c.at && k.f < e) sel.push({ id: tid, p, f: k.f }); } if (sel.length) out = removeKeys(out, sel); }
  rows.forEach((v, i) => { for (const p of props) if (v[p] !== undefined) { const [tid, pp] = where(p); out = setKey(out, tid, pp, c.at + i, Math.round(v[p] * 1e4) / 1e4); } });
  out = dropFixes(removeMClip(out, id), c.char, c.at, e - 1);
  { const by = new Map<Id, string[]>(); for (const p of props) { const [tid, pp] = where(p); by.set(tid, [...(by.get(tid) ?? []), pp]); } for (const [tid, ps] of by) out = reduceKeys(out, tid, ps, c.at, e - 1, 0.02); }
  return settleClips(out, c.char);
}
// ---- Collect: every clip of the character inside [f0, f1] (with its fixes and blends) becomes ONE clip ----
export function collectMClips(s: Scene, charId: Id, f0: number, f1: number): Scene {
  const all = byTime(mclipsOf(s, charId)), inside = all.filter((c) => c.at >= f0 && mend(c) - 1 <= f1); if (!inside.length) return s;
  const at = inside[0].at, e = Math.max(...inside.map(mend)), first = all[0], tr = s.anim?.tracks[charId] ?? {}, props = [...new Set(inside.flatMap((c) => Object.keys(c.keys)))], keys: Record<string, Key[]> = {};
  for (let f = at; f <= e; f++) { const v = valsAt(s, charId, Math.min(f, e - 1));
    for (const p of props) { if (v[p] === undefined) continue; const own = tr[p]?.length ? Number(valueAt(tr[p], f)) : undefined, base = own ?? (p === "t.x" ? first.t0?.x ?? 0 : p === "t.y" ? first.t0?.y ?? 0 : p === "t.sx" ? first.t0?.sx ?? 1 : p === "t.sy" ? first.t0?.sy ?? 1 : 0);
      const val = ADD.has(p) ? v[p] - base : MUL.has(p) ? v[p] / (Math.abs(base) > 1e-9 ? base : 1) : v[p]; (keys[p] ??= []).push({ f: f - at, v: Math.round(val * 1e4) / 1e4, i: "linear", o: "linear" }); } }
  const len = e - at, c: MClip = { id: newMClipId(), char: charId, name: inside.map((q) => q.name).join(" + ") + " (collected)", at, off: 0, len, full: len, keys, pre: inside[0].pre, t0: first.t0, src: { kind: "collect" }, o: inside[0].o ? { ...inside[0].o, track: false } : undefined, align: "off", ...(inside.some((q) => q.fb) ? { fb: 1 as const } : {}) };
  let out = putMClips(s, [...mclipsOf(s).filter((q) => !inside.includes(q)), c]);
  out = dropFixes(out, charId, at, e - 1);
  out = reduceClipKeys(out, c.id);
  return settleClips(out, charId);
}
// thin a collected clip's per-frame keys (the same curve within 0.02)
function reduceClipKeys(s: Scene, id: string): Scene {
  const c = mclipsOf(s).find((q) => q.id === id); if (!c) return s;
  const tmp: Scene = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, ["~mc"]: c.keys } } }, r = reduceKeys(tmp, "~mc", Object.keys(c.keys), 0, c.len, 0.02);
  return putMClips(s, mclipsOf(s).map((q) => (q.id === id ? { ...q, keys: r.anim!.tracks["~mc"] } : q)));
}
export { mend };
// ---- Remove: the clip goes with the camera keys its Camera Tracking wrote; the others re-align ----
/** Cartoon Animator "hold Alt and drag a template onto the character": another motion takes the place of a clip. Its start, its join with the clip
 *  before (blend, curve, align), its layer settings (mask, add, weight, fade out) and its id stay; the old motion's trims, loops and speed go.
 *  make = the new clip, made for the scene without the old one */
export function replaceMClip(s: Scene, id: string, make: (without: Scene, old: MClip) => MClip | null): Scene {
  const c = mclipsOf(s).find((q) => q.id === id); if (!c) return s; const without = removeMClip(s, id), n = make(without, c); if (!n) return s;
  const keep: Partial<MClip> = { id: c.id, at: c.at, char: c.char }; for (const k of ["blendIn", "curve", "strength", "align", "foot", "ex", "fadeOut", "weight", "mode", "mask", "moff", "rb", "t0", "pre"] as const) if (c[k] !== undefined) (keep as Record<string, unknown>)[k] = c[k];
  return settleClips(putMClips(without, [...mclipsOf(without), { ...n, ...keep }]), c.char);
}
export function dropMClip(s: Scene, id: string): Scene {
  const c = mclipsOf(s).find((q) => q.id === id); if (!c) return s; let out = removeMClip(s, id);
  if (c.cam) { const sel: { id: Id; p: string; f: number }[] = []; for (const p of ["x", "y"]) for (const q of out.anim?.tracks[CAMK]?.[p] ?? []) if (q.f >= c.cam[0] && q.f <= c.cam[1]) sel.push({ id: CAMK, p, f: q.f }); if (sel.length) out = removeKeys(out, sel); }
  return settleClips(out, c.char);
}
