// 🎛 Puppet Stage: the cards for objects (Cartoon Animator 5.3: Prop Motion / Elastic / FFD / Flip / Transparency cards) and the idle motion
import { setSeq, seqOf, newAnim, readVal, valueAt, type Key } from "./anim";
import { addFfdLayer, setFfdKeys } from "./ffdScene";
import { CLIP_BY_ID, clipKeys } from "./ffdLib";
import type { FfdKey } from "./ffd";
import { mclipsOf, newMClipId, putMClips, type MClip } from "./motionClips";
import { settleClips } from "./motionClipOps";
import type { OAnim } from "./objAnims";
import { partsNamed } from "./pilotRun";
import type { Id, Scene } from "./types";

const val = (ks: Key[], f: number) => Number(valueAt(ks, f) ?? 0);
interface Row { id: Id; p: string; ks: Key[]; b: number }
const rowsFor = (s: Scene, id: Id, a: OAnim): Row[] => { const b = (n: Id, p: string) => { const v = readVal(s, n, p); return typeof v === "number" ? v : p === "opacity" || p === "t.sx" || p === "t.sy" ? 1 : 0; };
  return [...Object.entries(a.tr).map(([p, ks]) => ({ id, p, ks, b: b(id, p) })), ...Object.entries(a.kids ?? {}).flatMap(([nm, r]) => partsNamed(s, id, nm).flatMap((c) => Object.entries(r).map(([p, ks]) => ({ id: c, p, ks, b: b(c, p) }))))]; };
const real = (r: Row, v: number): number => (r.p === "t.sx" || r.p === "t.sy" ? r.b * v : r.p === "opacity" ? (r.b > 0.02 ? r.b : 1) * v : r.p === "t.rot" ? r.b + v : r.p === "t.x" || r.p === "t.y" || r.p === "t.z" ? r.b + v - Number(r.ks[0].v) : v);
/** an object's motion from frame f: once, or again and again up to `loops`; back = backward. What it changed (to go back to) comes along */
export function playOn(s0: Scene, id: Id, a: OAnim, f: number, o: { loops?: number; speed?: number; back?: boolean } = {}): { scene: Scene; back: { id: Id; p: string; b: number }[]; end: number; ffd?: string } {
  const k = Math.max(0.1, o.speed ?? 1), L = Math.max(1, a.len), N = Math.max(1, o.loops ?? 1), end = Math.round(f + (L * N) / k); let s: Scene = s0.anim ? s0 : { ...s0, anim: newAnim() }; if (a.tr.seq && seqOf(s.nodes[id]) === undefined) s = setSeq(s, id, 0);
  const R = rowsFor(s, id, a), T = { ...s.anim!.tracks };
  for (const r of R) { const old = T[r.id]?.[r.p] ?? [], at = (n: number) => Math.round((f + (n * L) / k) * 100) / 100, one = (o.back ? [...r.ks].reverse().map((q) => ({ ...q, f: L - q.f, i: "ease" as const, o: q.o === "hold" ? ("hold" as const) : ("ease" as const), fx: undefined })) : r.ks), out: Key[] = [];
    for (let n = 0; n < N; n++) for (const q of one) { if (n && q.f === 0) continue; out.push({ ...q, f: Math.round(at(n) + q.f / k), v: Math.round(real(r, Number(q.v)) * 1e4) / 1e4 }); }
    const keep = old.filter((q) => q.f < f || q.f > end), had = [...keep].reverse().find((q) => q.f < f), v0 = old.length ? val(old, f) : r.b; if (f > 0 && Math.abs(Number(out[0].v) - v0) > 1e-4) keep.push({ f: f - 1, v: had ? val(old, f - 1) : v0, i: "linear", o: "hold" }); else if (!had && f > 0) keep.push({ f: 0, v: v0, i: "linear", o: "hold" });
    const seen = new Map<number, Key>(); for (const q of [...keep, ...out]) seen.set(q.f, q); T[r.id] = { ...(T[r.id] ?? {}), [r.p]: [...seen.values()].sort((x, y) => x.f - y.f) }; }
  s = { ...s, anim: { ...s.anim!, tracks: T } }; let fid: string | undefined;
  if (a.ffd) { const g = a.ffd, z = addFfdLayer(s, id, "Pad · " + a.name, { nx: g.nx, ny: g.ny, keys: "[]" }), flat = g.keys[0].pts.map(() => 0), ks: FfdKey[] = []; for (let n = 0; n < N; n++) for (const q of o.back ? [...g.keys].reverse().map((w) => ({ ...w, f: L - w.f })) : g.keys) if (!n || q.f > 0) ks.push({ ...q, f: Math.round(f + (n * L + q.f) / k) });
    fid = z.id; s = setFfdKeys(z.scene, z.id, [...(f > 0 ? [{ f: f - 1, pts: flat, c: "linear" as const }] : []), ...ks, { f: end + 1, pts: flat, c: "linear" }] as FfdKey[]); }
  return { scene: s, back: R.map((r) => ({ id: r.id, p: r.p, b: r.b })), end, ...(fid ? { ffd: fid } : {}) };
}
/** let go at frame f: what still came is taken away and it eases back to how it was */
export function endOn(s: Scene, L: { id: Id; p: string; b: number }[], f: number, end: number, ease: number, ffd?: string): Scene {
  if (f >= end) return s; const T = { ...s.anim!.tracks }; for (const r of L) { const ks = T[r.id]?.[r.p]; if (!ks) continue; const v = val(ks, f); T[r.id] = { ...T[r.id], [r.p]: [...ks.filter((q) => q.f < f || q.f > end), { f, v, i: "linear" as const, o: r.p === "seq" ? ("hold" as const) : ("ease" as const) }, { f: f + Math.max(1, ease), v: r.b, i: "ease" as const, o: "ease" as const }].sort((a, b) => a.f - b.f) }; }
  let o: Scene = { ...s, anim: { ...s.anim!, tracks: T } }; if (ffd) { const m = (o.mods ?? []).find((q) => q.id === ffd); if (m) { let ks: FfdKey[] = []; try { ks = JSON.parse(String(m.p.keys)); } catch { ks = []; } if (ks.length) o = setFfdKeys(o, ffd, [...ks.filter((q) => q.f <= f), { f: f + Math.max(1, ease), pts: ks[0].pts.map(() => 0), c: "linear" } as FfdKey]); } } return o;
}
/** an FFD clip of the library as an object motion */
export const ffdMotion = (id: string): OAnim | null => { const c = CLIP_BY_ID.get(id); return c ? { id: "ffd:" + id, name: c.name, cat: "FFD", len: c.len, tr: {}, ffd: { nx: c.nx ?? 5, ny: c.ny ?? 5, keys: clipKeys(c) } } : null; };
// ---------------- the idle motion (Cartoon Animator: the pinned card) ----------------
export const IDLE = "💤 ";
export const isIdle = (c: MClip) => c.name.startsWith(IDLE);
/** a take that stopped at `to`: the idle stops there too */
export const idleTo = (s: Scene, f: number, to: number): Scene => { const L = mclipsOf(s); return L.some((q) => isIdle(q) && q.at === f) ? putMClips(s, L.map((q) => (isIdle(q) && q.at === f ? { ...q, loop: Math.max(0.05, ((to - f) * (q.speed ?? 1)) / Math.max(1, q.len)) } : q))) : s; };
/** under everything the character does, from frame f to `to` */
export function idleFrom(s: Scene, char: Id, clip: MClip, f: number, to: number): Scene { const sp = clip.speed ?? 1, c: MClip = { ...clip, id: newMClipId(), char, name: IDLE + clip.name.replace(IDLE, ""), at: f, blendIn: 0, ex: 1, tw: undefined, loop: Math.max(0.05, ((to - f) * sp) / Math.max(1, clip.len)) }; return settleClips(putMClips(s, [c, ...mclipsOf(s).filter((q) => !(q.char === char && isIdle(q) && q.at === f))]), char); }
