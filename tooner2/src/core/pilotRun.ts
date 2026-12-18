// Motion Pilot: a piloting session on real objects - the targets (a rigged character, a free-bone character or any object; with Flock the
// leader + its followers), the motion each one blends in (a 3D motion baked once as a proxy: both sides for Flip; an FFD clip; an object
// animation - elastic motion, your own saved keys, a group's picture sequence), one step per timeline frame from the cursor, the values
// shown live, and the take: transform KEYS on each target's own rows + ONE "🕹 Puppet Clip" for the blended motion (MP-2, as Cartoon
// Animator records it). Pure (no UI): ui/motionPilot.tsx feeds it the mouse; examples and tests feed it a drawn path.
import type { Id, Scene } from "./types";
import { applyPose, getProp, readVal, seqApply, seqOf, setProp, setSeq, valueAt, writeVal, type Key } from "./anim";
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
import { seqAnim, type OAnim } from "./objAnims";
import { cutUnder, flockDelays, pilotStart, pilotStep, puppetClip, puppetName, takeKeys, type PilotOpts, type PIn, type PMotion, type POut, type PState, type PuppetSet } from "./pilot";

export type PKind = "rig" | "fb" | "obj";
// what the selection pilots: the character a part belongs to, else the object itself
export function pilotTarget(s: Scene, id: Id | undefined): { id: Id; kind: PKind } | null {
  if (!id || !s.nodes[id]) return null;
  const r = rigCharOf(s, id); if (r) return { id: r.id, kind: "rig" };
  const f = fbCharOf(s, id); if (f) return { id: f, kind: "fb" };
  return { id, kind: "obj" };
}
interface Prox { keys: Record<string, Key[]>; M: PMotion; rel?: boolean }      // rel = an object animation (its values are relative, core/objAnims.ts)
interface Tgt {
  id: Id; kind: PKind; st: PState; inv: Aff; delay: number; pre: Record<string, number>; seq?: boolean;
  prox: { C?: Prox; R?: Prox; L?: Prox }; ffd?: { keys: FfdKey[]; n: number; nx: number; ny: number; name: string; mod: string; len: number };
  frames: Record<string, number>[]; ffdFrames: number[][]; last: Record<string, number>; lastPts: number[] | null;
}
export interface PSession { o: PilotOpts; set: PuppetSet; fps: number; ref: number; tg: Tgt[]; hist: PIn[]; anchorW: [number, number]; base: Scene; n: number; name: string }
export type PSource = { kind: "lib"; src: M3Source; id: string; name: string } | { kind: "ffd"; id: string } | { kind: "anim"; anim: OAnim } | { kind: "seq" } | null;

const kv = (ks: Key[] | undefined, f: number) => (ks?.length ? Number(valueAt(ks, f) ?? 0) : 0);
function proxOf(keys: Record<string, Key[]>, len: number): Prox {
  const t = keys["t.x"], tx: number[] = [0], raw: number[] = [0]; let best = 0;
  for (let f = 1; f <= len; f++) { const d = kv(t, f) - kv(t, 0); best = Math.max(best, Math.abs(d)); tx.push(best); raw.push(d); }
  return { keys, M: { len, travel: best / Math.max(1, len), tx, raw } };
}
const m3o = (proj: number): M3Opts => ({ ...M3_DEFAULT, proj, blend: 0, loops: 1, start: 0, turnWith: false, track: false, speed: 1, zOn: false });
const sourceName = (src: PSource) => (!src ? "" : src.kind === "lib" ? src.name : src.kind === "ffd" ? CLIP_BY_ID.get(src.id)?.name ?? "" : src.kind === "anim" ? src.anim.name : "Picture sequence");
// a session: s = the scene as shown (posed at the frame), ids = leader first; cursorW = the cursor (world) when it starts
export function startSession(s: Scene, ids: Id[], o: PilotOpts, set: PuppetSet, src: PSource, cursorW: [number, number], centerW?: [number, number]): PSession {
  const fps = s.anim?.fps ?? 24, ref = s.frame?.h || 1080, delays = flockDelays(ids.length, ids.length > 1 ? o.delay : "none", o.delayF, o.delayMin, o.delayMax);
  let base = s; const tg: Tgt[] = [], flip = o.faceOn && o.face === "flip";
  ids.forEach((id0, i) => {
    const t = pilotTarget(s, id0); if (!t) return; const n = s.nodes[t.id], r = rigOf(n), P = n.parent ? worldAff(s, s.nodes[n.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff);
    const kind = t.kind, view = r?.view ?? 0;
    const st = pilotStart({ x: n.t.x, y: n.t.y, rot: n.t.rot, sx: n.t.sx, sy: n.t.sy, view, flipSx: kind !== "rig", side: 90 }, o);
    const tgt: Tgt = { id: t.id, kind, st, inv: affInv(P), delay: delays[i] ?? 0, pre: { "t.x": n.t.x, "t.y": n.t.y, "t.rot": n.t.rot, "t.sx": n.t.sx, "t.sy": n.t.sy }, prox: {}, frames: [], ffdFrames: [], last: {}, lastPts: null };
    if (kind === "rig") tgt.pre["rig.view"] = view;
    if (o.motion && src?.kind === "lib" && kind !== "obj") {
      const ref = { kind: "lib" as const, id: src.id, d3: true }, bake = (proj: number): Prox | undefined => {
        if (kind === "rig") { const c = bakeMClip(s, t.id, src.src, ref, m3o(proj), 0, src.name); return c ? proxOf(c.keys, c.len) : undefined; }
        const b = fbMotionKeys(s, t.id, src.src, ref, m3o(proj)); return b ? proxOf(b.keys, b.len) : undefined; };
      if (!flip) tgt.prox.C = bake(kind === "rig" ? view : 0);
      else { tgt.prox.R = bake(90); if (kind === "rig") tgt.prox.L = bake(-90); }
      for (const pr of Object.values(tgt.prox)) for (const p of Object.keys(pr?.keys ?? {})) {
        if (p.startsWith("t.") || p in tgt.pre) continue;
        if (p[0] === "@") { const j = p.indexOf("|"), v = readVal(s, p.slice(1, j), p.slice(j + 1)); tgt.pre[p] = typeof v === "number" ? v : p.includes("|p.s_") ? 1 : 0; }
        else { const v = getProp(n, p); if (typeof v === "number") tgt.pre[p] = v; }
      }
    }
    const ffdOn = (keys: FfdKey[], nx: number, ny: number, name: string, len: number) => { const r2 = addFfdLayer(base, t.id, puppetName(name), { nx, ny, keys: "[]" }); base = r2.scene; tgt.ffd = { keys, n: nx * ny * 2, nx, ny, name, mod: r2.id, len }; };
    if (o.motion && src?.kind === "ffd") { const c = CLIP_BY_ID.get(src.id); if (c) ffdOn(clipKeys(c), c.nx ?? 5, c.ny ?? 5, c.name, c.len); }
    const oa = !o.motion ? null : src?.kind === "anim" ? src.anim : src?.kind === "seq" && n.kind === "group" && n.children.length > 1 ? seqAnim(n.children.length) : null;
    if (oa) {
      tgt.prox.C = { keys: oa.tr, M: { len: Math.max(1, oa.len), travel: 0, hold: true }, rel: true };
      if (oa.tr.opacity) tgt.pre.opacity = n.opacity; if (oa.tr.depth) tgt.pre.depth = n.depth;
      if (oa.tr.seq && n.kind === "group") { tgt.seq = true; let k = seqOf(n); if (k === undefined) { k = Math.max(0, n.children.findIndex((c) => s.nodes[c]?.visible !== false)); base = setSeq(base, t.id, k); } tgt.pre.seq = k; }
      if (oa.ffd) ffdOn(oa.ffd.keys, oa.ffd.nx, oa.ffd.ny, oa.name, Math.max(1, oa.len));
    }
    tg.push(tgt);
  });
  const vc = centerW ?? [s.frame.w / 2, s.frame.h / 2];      // Cursor start: the object = no jump; the view's centre = the object sits where the centre is
  return { o, set, fps, ref, tg, hist: [], anchorW: set.start === "center" ? vc : cursorW, base, n: 0, name: o.motion ? sourceName(src) : "" };
}
const motionOf = (t: Tgt, dir: number): Prox | undefined => t.prox.C ?? (dir < 0 ? t.prox.L ?? t.prox.R : t.prox.R);
// one frame: the cursor (world), a click this frame -> every target's values (kept when recording)
export function stepSession(S: PSession, inp: PIn, keep: boolean): void {
  S.hist.push(inp); S.n++;
  for (const t of S.tg) {
    const h = S.hist[Math.max(0, S.hist.length - 1 - t.delay)], c = affApply(t.inv, h.x, h.y), a = affApply(t.inv, S.anchorW[0], S.anchorW[1]);
    const pr0 = motionOf(t, t.st.dir), env = { fps: S.fps, ref: S.ref, anchor: a, motion: pr0?.M ?? (t.ffd ? { len: t.ffd.len, travel: 0 } : null) };
    const q: POut = pilotStep(t.st, S.o, S.set, { x: c[0], y: c[1], click: h.click }, env);
    const v: Record<string, number> = { "t.x": q.x, "t.y": q.y, "t.rot": q.rot, "t.sx": q.sx, "t.sy": q.sy };
    if (q.view !== undefined) v["rig.view"] = q.view;
    const pr = motionOf(t, q.dir);
    if (pr && S.o.motion && pr.rel) {      // an object animation: opacity / size / turn / picture on top of the pilot's own values
      for (const [p, ks] of Object.entries(pr.keys)) {
        const mv = kv(ks, q.mu);
        if (p === "opacity") { const b = t.pre.opacity ?? 1, full = b > 0.001 ? b : 1; v[p] = b + (full * mv - b) * q.mw; }
        else if (p === "t.sx" || p === "t.sy") v[p] *= 1 + (mv - 1) * q.mw;
        else if (p === "t.rot") v[p] += mv * q.mw;
        else if (p === "t.x" || p === "t.y") { if (!S.o.inPlace) v[p] += (mv - kv(ks, 0)) * q.mw; }
        else if (p === "seq") v[p] = q.mw > 0.5 ? Math.round(mv) : t.pre.seq ?? 0;
        else { const b = t.pre[p] ?? mv; v[p] = b + (mv - b) * q.mw; }
      }
    } else if (pr && S.o.motion) {
      for (const [p, ks] of Object.entries(pr.keys)) {
        if (p === "t.x" || p === "t.sx" || p === "t.sy" || (p === "rig.view" && q.view !== undefined)) continue;
        if (p === "t.y" || p === "t.rot") { v[p] += (kv(ks, q.mu) - kv(ks, 0)) * q.mw; continue; }      // a jump's height / a step's bob / a lean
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
    if (t.seq) { const nn = seqApply(out, t.id); if (nn) out = { ...out, nodes: nn }; }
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
// the take from frame f0 (before = the scene before it began): per target its transform keys + one Puppet Clip (a deform = an FFD layer
// "🕹 Puppet Clip · name", its keys one clip bar on the object's FFD row)
export function finishSession(S: PSession, before: Scene, f0: number): { scene: Scene; clips: string[]; keyed: Id[]; ffd: string[] } {
  let s = before; const clips: string[] = [], keyed: Id[] = [], ffd: string[] = [];
  for (const t of S.tg) {
    if (!t.frames.length) continue; const N = t.frames.length;
    if (!S.set.blend) s = cutUnder(s, t.id, f0, f0 + N);
    if (t.seq && seqOf(s.nodes[t.id]) === undefined) s = setSeq(s, t.id, t.pre.seq ?? 0);
    const k = takeKeys(s, t.id, f0, t.frames, t.pre, S.set.opt); s = k.scene; if (k.props.length) keyed.push(t.id);
    const c = puppetClip(s, t.id, puppetName(S.name), f0, t.frames, t.pre, t.kind === "fb");
    if (c) { s = settleClips(putMClips(s, [...mclipsOf(s), c]), t.id); clips.push(c.id); }
    if (t.ffd && t.ffdFrames.length) { const r = addFfdLayer(s, t.id, puppetName(t.ffd.name), { nx: t.ffd.nx, ny: t.ffd.ny, keys: JSON.stringify(thinFfd(t.ffdFrames, f0)) }); s = r.scene; ffd.push(r.id); }
  }
  if (s.anim && s.anim.frames < f0 + S.n) s = { ...s, anim: { ...s.anim, frames: f0 + S.n } };
  return { scene: s, clips, keyed, ffd };
}
// a whole take from a drawn path (examples, tests): path(i) = the cursor in world space at frame i
export function pilotPath(s: Scene, ids: Id[], o: PilotOpts, set: PuppetSet, src: PSource, f0: number, n: number, path: (i: number) => PIn): { scene: Scene; clips: string[]; keyed: Id[]; ffd: string[] } {
  const posed = applyPose(s, f0), p0 = path(0), S = startSession(posed, ids, o, set, src, [p0.x, p0.y]);
  for (let i = 0; i < n; i++) stepSession(S, path(i), true);
  return finishSession(S, posed, f0);
}
