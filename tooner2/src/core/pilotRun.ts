// MP-1 Motion Pilot: a piloting session on real objects - the targets (a rigged character, a free-bone character or any object; with
// Flock the leader + its followers), the motion each one blends in (a 3D motion baked once as a proxy: both sides for Flip / Turn; or an
// FFD clip for plain objects), one step per timeline frame from the cursor, the values shown live, and the take -> one clip per target.
// Pure (no UI): ui/motionPilot.tsx feeds it the mouse; examples and tests feed it a drawn path.
import type { Id, Scene } from "./types";
import { applyPose, getProp, readVal, setProp, valueAt, writeVal, type Key } from "./anim";
import { rigOf, charOf as rigCharOf } from "./rig";
import { charOf as fbCharOf } from "./freeBones";
import { affApply, affInv, worldAff, type Aff } from "./geom";
import { bakeMClip, settleClips } from "./motionClipOps";
import { mclipsOf, putMClips } from "./motionClips";
import { fbMotionKeys } from "./fbMotion";
import { M3_DEFAULT, type M3Opts, type M3Source } from "./motion3d";
import { CLIP_BY_ID, clipKeys } from "./ffdLib";
import { keysAt, type FfdKey } from "./ffd";
import { addFfdLayer, setFfdKeys } from "./ffdScene";
import { cutUnder, flockDelays, pilotStart, pilotStep, takeClip, takeName, type PilotOpts, type PIn, type PMotion, type POut, type PState, type PuppetSet } from "./pilot";

export type PKind = "rig" | "fb" | "obj";
// what the selection pilots: the character a part belongs to, else the object itself
export function pilotTarget(s: Scene, id: Id | undefined): { id: Id; kind: PKind } | null {
  if (!id || !s.nodes[id]) return null;
  const r = rigCharOf(s, id); if (r) return { id: r.id, kind: "rig" };
  const f = fbCharOf(s, id); if (f) return { id: f, kind: "fb" };
  return { id, kind: "obj" };
}
interface Prox { keys: Record<string, Key[]>; M: PMotion }
interface Tgt {
  id: Id; kind: PKind; st: PState; inv: Aff; delay: number; pre: Record<string, number>;
  prox: { C?: Prox; R?: Prox; L?: Prox }; ffd?: { keys: FfdKey[]; n: number; nx: number; ny: number; name: string; mod: string };
  frames: Record<string, number>[]; ffdFrames: number[][]; last: Record<string, number>; lastPts: number[] | null;
}
export interface PSession { o: PilotOpts; set: PuppetSet; fps: number; ref: number; tg: Tgt[]; hist: PIn[]; anchorW: [number, number]; base: Scene; n: number }
export type PSource = { kind: "lib"; src: M3Source; id: string; name: string } | { kind: "ffd"; id: string } | null;

const kv = (ks: Key[] | undefined, f: number) => (ks?.length ? Number(valueAt(ks, f) ?? 0) : 0);
function proxOf(keys: Record<string, Key[]>, len: number): Prox {
  const t = keys["t.x"], tx: number[] = [0], raw: number[] = [0]; let best = 0;
  for (let f = 1; f <= len; f++) { const d = kv(t, f) - kv(t, 0); best = Math.max(best, Math.abs(d)); tx.push(best); raw.push(d); }
  return { keys, M: { len, travel: best / Math.max(1, len), tx, raw } };
}
const m3o = (proj: number): M3Opts => ({ ...M3_DEFAULT, proj, blend: 0, loops: 1, start: 0, turnWith: false, track: false, speed: 1, zOn: false });
// a session: s = the scene as shown (posed at the frame), ids = leader first; cursorW = the cursor (world) when it starts
export function startSession(s: Scene, ids: Id[], o: PilotOpts, set: PuppetSet, src: PSource, cursorW: [number, number], centerW?: [number, number]): PSession {
  const fps = s.anim?.fps ?? 24, ref = s.frame?.h || 1080, delays = flockDelays(ids.length, o.flock ? o.delay : "none", o.delayF);
  let base = s; const tg: Tgt[] = [];
  ids.forEach((id0, i) => {
    const t = pilotTarget(s, id0); if (!t) return; const n = s.nodes[t.id], r = rigOf(n), P = n.parent ? worldAff(s, s.nodes[n.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff);
    const kind = t.kind, view = r?.view ?? 0;
    const st = pilotStart({ x: n.t.x, y: n.t.y, rot: n.t.rot, sx: n.t.sx, sy: n.t.sy, view, flipSx: kind !== "rig", side: 90 }, o);
    const tgt: Tgt = { id: t.id, kind, st, inv: affInv(P), delay: delays[i] ?? 0, pre: { "t.rot": n.t.rot }, prox: {}, frames: [], ffdFrames: [], last: {}, lastPts: null };
    if (kind === "rig") tgt.pre["rig.view"] = view;
    if (o.motion && src?.kind === "lib" && kind !== "obj") {
      const ref = { kind: "lib" as const, id: src.id, d3: true }, bake = (proj: number): Prox | undefined => {
        if (kind === "rig") { const c = bakeMClip(s, t.id, src.src, ref, m3o(proj), 0, src.name); return c ? proxOf(c.keys, c.len) : undefined; }
        const b = fbMotionKeys(s, t.id, src.src, ref, m3o(proj)); return b ? proxOf(b.keys, b.len) : undefined; };
      if (o.face === "off") tgt.prox.C = bake(kind === "rig" ? view : 0);
      else { tgt.prox.R = bake(90); if (kind === "rig") tgt.prox.L = bake(-90); }
      for (const pr of Object.values(tgt.prox)) for (const p of Object.keys(pr?.keys ?? {})) {
        if (p.startsWith("t.") || p in tgt.pre) continue;
        if (p[0] === "@") { const j = p.indexOf("|"), v = readVal(s, p.slice(1, j), p.slice(j + 1)); tgt.pre[p] = typeof v === "number" ? v : p.includes("|p.s_") ? 1 : 0; }
        else { const v = getProp(n, p); if (typeof v === "number") tgt.pre[p] = v; }
      }
    }
    if (o.motion && src?.kind === "ffd") { const c = CLIP_BY_ID.get(src.id); if (c) { const nx = c.nx ?? 5, ny = c.ny ?? 5, r2 = addFfdLayer(base, t.id, "🕹 " + c.name, { nx, ny, keys: "[]" }); base = r2.scene;
      tgt.ffd = { keys: clipKeys(c), n: nx * ny * 2, nx, ny, name: c.name, mod: r2.id }; } }
    tg.push(tgt);
  });
  const vc = centerW ?? [s.frame.w / 2, s.frame.h / 2];      // Cursor start: the object = no jump; the view's centre = the object sits where the centre is
  return { o, set, fps, ref, tg, hist: [], anchorW: set.start === "center" ? vc : cursorW, base, n: 0 };
}
const motionOf = (t: Tgt, dir: number): Prox | undefined => t.prox.C ?? (dir < 0 ? t.prox.L ?? t.prox.R : t.prox.R);
// one frame: the cursor (world), wheel notches so far, a click this frame -> every target's values (kept when recording)
export function stepSession(S: PSession, inp: PIn, keep: boolean): void {
  S.hist.push(inp); S.n++;
  for (const t of S.tg) {
    const h = S.hist[Math.max(0, S.hist.length - 1 - t.delay)], c = affApply(t.inv, h.x, h.y), a = affApply(t.inv, S.anchorW[0], S.anchorW[1]);
    const pr0 = motionOf(t, t.st.dir), env = { fps: S.fps, ref: S.ref, anchor: a, motion: pr0?.M ?? (t.ffd ? { len: (CLIP_BY_ID.get(S.o.mId ?? "")?.len ?? 24), travel: 0 } : null) };
    const q: POut = pilotStep(t.st, S.o, S.set, { x: c[0], y: c[1], wheel: h.wheel, click: h.click }, env);
    const v: Record<string, number> = { "t.x": q.x, "t.y": q.y, "t.rot": q.rot, "t.sx": q.sx, "t.sy": q.sy };
    if (q.view !== undefined) v["rig.view"] = q.view;
    const pr = motionOf(t, q.dir);
    if (pr && S.o.motion) {
      for (const [p, ks] of Object.entries(pr.keys)) {
        if (p === "t.x" || p === "t.sx" || p === "t.sy" || (p === "rig.view" && q.view !== undefined)) continue;
        if (p === "t.y") { v["t.y"] += (kv(ks, q.mu) - kv(ks, 0)) * q.mw; continue; }      // a jump's height / a step's bob
        const mv = kv(ks, q.mu), b = t.pre[p] ?? mv; v[p] = b + (mv - b) * q.mw;
      }
      if (!S.o.inPlace && S.o.trig === "click") v["t.x"] += (kv(pr.keys["t.x"], q.mu) - kv(pr.keys["t.x"], 0)) * q.mw;      // Move in Place off: a clicked motion carries its own travel (a leap forward)
    }
    t.last = v; if (keep) t.frames.push(v);
    if (t.ffd) { const pts = keysAt(t.ffd.keys, t.ffd.n, q.mu).map((x) => x * q.mw); t.lastPts = pts; if (keep) t.ffdFrames.push(pts); }
  }
}
// the scene with every target's last values on top (s = the scene posed at the frame shown)
export function showSession(S: PSession, s: Scene, f: number): Scene {
  let out = s;
  for (const t of S.tg) {
    let n = out.nodes[t.id]; if (!n) continue;
    for (const [p, v] of Object.entries(t.last)) { if (p[0] === "@") { const j = p.indexOf("|"); out = writeVal(out, p.slice(1, j), p.slice(j + 1), v); n = out.nodes[t.id]; } else n = setProp(n, p, v); }
    out = { ...out, nodes: { ...out.nodes, [t.id]: n } };
    if (t.ffd && t.lastPts) out = setFfdKeys(out, t.ffd.mod, [{ f, pts: t.lastPts, c: "linear" }]);
  }
  return out;
}
// thin per-frame FFD points: a key stays where the straight line between its neighbours would be off by more than tol
function thinFfd(frames: number[][], f0: number, tol = 0.004): FfdKey[] {
  if (!frames.length) return []; const keep = [0]; let a = 0;
  for (let i = 2; i < frames.length; i++) { const A = frames[a], B = frames[i]; let ok = true;
    for (let j = a + 1; j < i && ok; j++) { const u = (j - a) / (i - a); for (let k = 0; k < A.length; k++) if (Math.abs(A[k] + (B[k] - A[k]) * u - frames[j][k]) > tol) { ok = false; break; } }
    if (!ok) { keep.push(i - 1); a = i - 1; } }
  if (keep[keep.length - 1] !== frames.length - 1) keep.push(frames.length - 1);
  return keep.map((i) => ({ f: f0 + i, pts: frames[i].map((v) => Math.round(v * 1e4) / 1e4), c: "linear" as const }));
}
// the take: one clip per target from frame f0 (before = the scene before it began); FFD clips land on their own FFD layer
export function finishSession(S: PSession, before: Scene, f0: number): { scene: Scene; clips: string[] } {
  let s = before; const clips: string[] = [];
  for (const t of S.tg) {
    if (!t.frames.length) continue; const N = t.frames.length;
    if (!S.set.blend) s = cutUnder(s, t.id, f0, f0 + N);
    const c = takeClip(s, t.id, takeName(s, t.id), f0, t.frames, t.pre, S.set.opt, t.kind === "fb"); if (!c) continue;
    s = settleClips(putMClips(s, [...mclipsOf(s), c]), t.id); clips.push(c.id);
    if (t.ffd && t.ffdFrames.length) s = addFfdLayer(s, t.id, "🕹 " + t.ffd.name, { nx: t.ffd.nx, ny: t.ffd.ny, keys: JSON.stringify(thinFfd(t.ffdFrames, f0)) }).scene;
  }
  return { scene: s, clips };
}
// a whole take from a drawn path (examples, tests): path(i) = the cursor in world space at frame i
export function pilotPath(s: Scene, ids: Id[], o: PilotOpts, set: PuppetSet, src: PSource, f0: number, n: number, path: (i: number) => PIn): { scene: Scene; clips: string[] } {
  const posed = applyPose(s, f0), p0 = path(0), S = startSession(posed, ids, o, set, src, [p0.x, p0.y]);
  for (let i = 0; i < n; i++) stepSession(S, path(i), true);
  return finishSession(S, posed, f0);
}
