// Motion Pilot: a piloting session on real objects - the targets (a rigged character, a free-bone character or any object; with Flock the
// leader + its followers), the motion each one blends in (a 3D motion baked once as a proxy: both sides for Flip; an FFD clip; an object
// animation - elastic motion, your own saved keys, a group's picture sequence), one step per timeline frame from the cursor, the values
// shown live, and the take: transform KEYS on each target's own rows + ONE "🕹 Puppet Clip" for the blended motion (MP-2, as Cartoon
// Animator records it). Pure (no UI): ui/motionPilot.tsx feeds it the mouse; examples and tests feed it a drawn path.
import type { Id, Scene, SceneNode } from "./types";
import { applyPose, getProp, MODK, newAnim, readVal, seqApply, seqOf, setProp, setSeq, valueAt, writeVal, type Key } from "./anim";
import { posePaths } from "./mods";
import { pathModOf, pathPlace } from "./takePath";
import { rigOf, charOf as rigCharOf } from "./rig";
import { charOf as fbCharOf } from "./freeBones";
import { affInv, worldAff, type Aff } from "./geom";
import { bakeMClip, settleClips } from "./motionClipOps";
import { clipWeight, mclipsOf, mend, putMClips, type MSrc } from "./motionClips";
import { fbMotionKeys } from "./fbMotion";
import { clipFromMotion, type MyMotion } from "./myMotions";
import { M3_DEFAULT, type M3Opts, type M3Source } from "./motion3d";
import { CLIP_BY_ID, clipKeys } from "./ffdLib";
import { keysAt, parseKeys, type FfdKey } from "./ffd";
import { addFfdLayer, boxStr, setFfdKeys, setFfdP } from "./ffdScene";
import { infoOf } from "./items";
import { seqAnim, type OAnim } from "./objAnims";
import { bendOf, bendPts, bendPush, type Bend } from "./pilotBend";
import { targetBox } from "./deform";
import { cutUnder, flockDelays, pilotStart, pilotStep, puppetClip, puppetName, takeKeys, thinKeys, type PilotOpts, type PIn, type PMotion, type POut, type PState, type PuppetSet } from "./pilot";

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
  id: Id; kind: PKind; st: PState; inv: Aff; L: [number, number, number, number]; pr: number; delay: number; pre: Record<string, number>; seq?: boolean; walk?: boolean;
  path?: { mid: string; o0: [number, number]; s0: [number, number] };      // it follows a path: the pilot moves it OFF the path - the take = Path Offset keys (the offset it had + the pilot's own travel from where it started)
  prox: { C?: Prox; R?: Prox; L?: Prox }; ffd?: { keys: FfdKey[]; n: number; nx: number; ny: number; name: string; mod: string; len: number };
  frames: Record<string, number>[]; ffdFrames: number[][]; last: Record<string, number>; lastPts: number[] | null; front: number; lead?: number; moved?: Set<string>; bend?: { B: Bend; mod: string; pts: number[] | null; frames: number[][]; x: number; y: number };      // moved = what a layered take changed
}
export interface PSession { o: PilotOpts; set: PuppetSet; fps: number; ref: number; tg: Tgt[]; hist: (PIn & { t: number })[]; anchorW: [number, number]; base: Scene; n: number; t: number; name: string; f0: number }
const PO = "~po.";      // a frame's offset from its path (x / y)
export const FWD = "pilotFwd";      // the object's own Forward Angle (Cartoon Animator keeps it on the object): extra.pilotFwd
export const fwdOf = (n: SceneNode | undefined): number | undefined => { const v = (n?.extra as Record<string, unknown> | undefined)?.[FWD]; return typeof v === "number" ? v : undefined; };
export type PSource = { kind: "lib"; src: M3Source; id: string; name: string; rec?: boolean } | { kind: "ffd"; id: string } | { kind: "anim"; anim: OAnim } | { kind: "seq" } | { kind: "my"; m: MyMotion; id: string; name: string } | null;      // my = a motion of your own: a saved ★ one, or a clip of the timeline (Cartoon Animator: Collect Clip)

// how far the drawing reaches ahead of its pivot, the way it points
const frontOf = (s: Scene, id: Id, fwd: number, k: number, ref: number): number => { const b = targetBox(s, id), a = ((fwd - 90) * Math.PI) / 180, c = Math.cos(a), q = Math.sin(a); return Math.max(0, Math.min(ref * 0.3, (Math.max(b.x0 * c, b.x1 * c) + Math.max(b.y0 * q, b.y1 * q)) * k)); };
export const BEND_NAME = "🕹 Body along the way";
const bendLayer = (s: Scene, id: Id) => (s.mods ?? []).find((m) => m.type === "ffd" && m.name === BEND_NAME && m.targets[0] === id);
const kv = (ks: Key[] | undefined, f: number) => (ks?.length ? Number(valueAt(ks, f) ?? 0) : 0);
function proxOf(keys: Record<string, Key[]>, len: number): Prox {
  const t = keys["t.x"], tx: number[] = [0], raw: number[] = [0]; let best = 0;
  for (let f = 1; f <= len; f++) { const d = kv(t, f) - kv(t, 0); best = Math.max(best, Math.abs(d)); tx.push(best); raw.push(d); }
  return { keys, M: { len, travel: best / Math.max(1, len), tx, raw } };
}
const m3o = (proj: number): M3Opts => ({ ...M3_DEFAULT, proj, blend: 0, loops: 1, start: 0, turnWith: false, track: false, speed: 1, zOn: false });
const sourceName = (src: PSource) => (!src ? "" : src.kind === "lib" ? src.name : src.kind === "ffd" ? CLIP_BY_ID.get(src.id)?.name ?? "" : src.kind === "anim" ? src.anim.name : src.kind === "my" ? src.name : "Picture sequence");
// a session: s = the scene as shown (posed at the frame), ids = leader first; cursorW = the cursor (world) when it starts
export function startSession(s: Scene, ids: Id[], o: PilotOpts, set: PuppetSet, src: PSource, cursorW: [number, number], centerW?: [number, number], f0 = 0): PSession {
  const fps = s.anim?.fps ?? 24, ref = s.frame?.h || 1080, delays = flockDelays(ids.length, ids.length > 1 ? o.delay : "none", o.delayF, o.delayMin, o.delayMax);
  let base = s; const tg: Tgt[] = [], flip = o.faceOn && o.face === "flip";
  ids.forEach((id0, i) => {
    const t = pilotTarget(s, id0); if (!t) return; const n = s.nodes[t.id], r = rigOf(n), P = n.parent ? worldAff(s, s.nodes[n.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff);
    const kind = t.kind, view = r?.view ?? 0;
    const pm = pathModOf(s, t.id), at0 = pm ? pathPlace(s, pm, f0) : null;
    const st = pilotStart({ x: at0 ? at0[0] + Number(pm!.p.ox ?? 0) : n.t.x, y: at0 ? at0[1] + Number(pm!.p.oy ?? 0) : n.t.y, z: n.t.z ?? 0, rot: n.t.rot, sx: n.t.sx, sy: n.t.sy, view, flipSx: kind !== "rig", side: 90, fwd: fwdOf(n) }, o);
    const Pi = affInv(P), L: [number, number, number, number] = [Pi[0], Pi[1], Pi[2], Pi[3]], prd = (Math.atan2(P[1], P[0]) * 180) / Math.PI;
    const tgt: Tgt = { id: t.id, kind, st, inv: Pi, L, pr: prd, delay: delays[i] ?? 0, pre: { "t.x": n.t.x, "t.y": n.t.y, "t.z": n.t.z ?? 0, "t.rot": n.t.rot, "t.sx": n.t.sx, "t.sy": n.t.sy }, front: frontOf(s, t.id, fwdOf(n) ?? o.fwd, Math.sqrt(Math.abs(n.t.sx * n.t.sy) * Math.abs(P[0] * P[3] - P[1] * P[2])), ref), prox: {}, frames: [], ffdFrames: [], last: {}, lastPts: null, ...(pm && at0 ? { path: { mid: pm.id, o0: [Number(pm.p.ox ?? 0), Number(pm.p.oy ?? 0)], s0: [st.x, st.y] } } : {}) };
    if (kind === "rig") tgt.pre["rig.view"] = view;
    if (o.motion && src?.kind === "lib" && kind !== "obj") {
      const ref: MSrc = src.rec ? { kind: "bvh", id: src.id, name: src.name } : { kind: "lib", id: src.id, d3: true }, bake = (proj: number): Prox | undefined => {
        if (kind === "rig") { const c = bakeMClip(s, t.id, src.src, ref, { ...m3o(proj), ...(src.rec ? { travel: 1 as const } : {}) }, 0, src.name); return c ? proxOf(c.keys, c.len) : undefined; }
        const b = fbMotionKeys(s, t.id, src.src, ref, m3o(proj)); return b ? proxOf(b.keys, b.len) : undefined; };
      if (!flip) tgt.prox.C = bake(kind === "rig" ? view : 0);
      else { tgt.prox.R = bake(90); if (kind === "rig") tgt.prox.L = bake(-90); }
    }
    if (o.motion && src?.kind === "my" && kind === "rig") { const c = clipFromMotion(s, t.id, src.m, { id: src.id, name: src.name }, 0).clip; if (c) tgt.prox.C = proxOf(Object.fromEntries(Object.entries(c.keys).filter(([, ks]) => ks.every((k) => typeof k.v === "number"))), c.len); }
    if (r && o.trig === "click") for (const p of r.parts) { const w = p.holds ? infoOf(s.nodes[p.node])?.shot : undefined; if (!w) continue; for (const pr of Object.values(tgt.prox)) if (pr) { const L0 = pr.M.len, h = { i: "linear" as const, o: "hold" as const }; pr.keys["rig.it." + p.node] = [{ f: 0, v: -1, ...h }, { f: Math.round((L0 * w[0]) / 100), v: 0, ...h }, { f: Math.round((L0 * w[1]) / 100), v: -1, ...h }]; } }      // an item that is seen only for a moment of the clicked motion (the flash of a shot)
    for (const pr of Object.values(tgt.prox)) for (const p of Object.keys(pr?.keys ?? {})) {
      if (p.startsWith("t.") || p in tgt.pre) continue;
      if (p[0] === "@") { const j = p.indexOf("|"), v = readVal(s, p.slice(1, j), p.slice(j + 1)); tgt.pre[p] = typeof v === "number" ? v : p.includes("|p.s_") ? 1 : 0; }
      else { const v = getProp(n, p); if (typeof v === "number") tgt.pre[p] = v; }
    }
    const ffdOn = (keys: FfdKey[], nx: number, ny: number, name: string, len: number) => { const r2 = addFfdLayer(base, t.id, puppetName(name), { nx, ny, keys: "[]" }); base = r2.scene; tgt.ffd = { keys, n: nx * ny * 2, nx, ny, name, mod: r2.id, len }; };
    if (o.motion && src?.kind === "ffd") { const c = CLIP_BY_ID.get(src.id); if (c) ffdOn(clipKeys(c), c.nx ?? 5, c.ny ?? 5, c.name, c.len); }
    const oa = !o.motion ? null : src?.kind === "anim" ? src.anim : src?.kind === "seq" && n.kind === "group" && n.children.length > 1 ? seqAnim(n.children.length) : null;
    if (oa) {
      const keys: Record<string, Key[]> = { ...oa.tr };
      for (const [nm, rows] of Object.entries(oa.kids ?? {})) for (const cid of partsNamed(s, t.id, nm)) for (const [p, ks] of Object.entries(rows)) {      // its parts' rows (a car's tires): onto the parts of the same name
        const k = "@" + cid + "|" + p, v = readVal(s, cid, p); keys[k] = ks; tgt.pre[k] = typeof v === "number" ? v : p === "t.sx" || p === "t.sy" || p === "opacity" ? 1 : 0; }
      tgt.prox.C = { keys, M: { len: Math.max(1, oa.len), travel: 0, hold: true }, rel: true };
      if (oa.tr.opacity) tgt.pre.opacity = n.opacity; if (oa.tr.depth) tgt.pre.depth = n.depth;
      if (oa.tr.seq && n.kind === "group") { tgt.seq = true; let k = seqOf(n); if (k === undefined) { k = Math.max(0, n.children.findIndex((c) => s.nodes[c]?.visible !== false)); base = setSeq(base, t.id, k); } tgt.pre.seq = k; }
      if (oa.ffd) ffdOn(oa.ffd.keys, oa.ffd.nx, oa.ffd.ny, oa.name, Math.max(1, oa.len));
    }
    if (o.bend && o.faceOn && o.face === "turn" && kind === "obj") {      // the body along the way: its own FFD layer (one per object: a new take goes on in it)
      const B = bendOf(targetBox(s, t.id), fwdOf(n) ?? o.fwd, st.head, o.bRip > 0 ? o.bRipN : 1), old = bendLayer(base, t.id), p = { nx: B.nx, ny: B.ny, box: boxStr(B.box), arc: false };
      if (old) base = setFfdP(base, old.id, p); else base = addFfdLayer(base, t.id, BEND_NAME, { ...p, keys: "[]" }).scene; tgt.lead = leadOf(B, o.bNeck) * Math.sqrt(Math.abs(n.t.sx * n.t.sy)); tgt.front = Math.max(0, tgt.front - tgt.lead * Math.sqrt(Math.abs(P[0] * P[3] - P[1] * P[2]))); tgt.bend = { B, mod: bendLayer(base, t.id)!.id, pts: null, frames: [], x: st.x, y: st.y };
    }
    tg.push(tgt);
  });
  const vc = centerW ?? [s.frame.w / 2, s.frame.h / 2];      // Cursor start: the object = no jump; the view's centre = the object sits where the centre is
  return { o, set, fps, ref, tg, hist: [], anchorW: set.start === "center" ? vc : cursorW, base, n: 0, t: 0, name: o.motion ? sourceName(src) : "", f0 };
}
// the parts of an object with a given name (a car's "Tire" = Tire front, Tire back...): its descendants whose name starts with it
export function partsNamed(s: Scene, id: Id, name: string): Id[] {
  const out: Id[] = [], key = name.toLowerCase(), eat = (q: Id) => { const n = s.nodes[q]; if (!n) return; if (q !== id && n.name.toLowerCase().startsWith(key)) { out.push(q); return; } if (n.kind === "group") n.children.forEach(eat); };
  eat(id); return out;
}
// Blend with current motion (multi-layer recording): what this take moves is added to the keys that are there (a fish that already swims its
// round gets smaller on a second take); a row it does not move stays as it is
const LAYER = ["t.x", "t.y", "t.z", "t.rot", "t.sx", "t.sy"];
function blendOn(S: PSession, t: Tgt, v: Record<string, number>) {
  const rows = S.base.anim?.tracks[t.id]; if (!rows) return; const f = S.f0 + Math.max(0, S.t - 1);
  for (const p of LAYER) { const ks = rows[p], b = t.pre[p]; if (!ks?.length || v[p] === undefined) continue; if (Math.abs(v[p] - b) > 1e-6) (t.moved ??= new Set()).add(p);
    const c = kv(ks, f); v[p] = p === "t.sx" || p === "t.sy" ? (Math.abs(b) > 1e-9 ? (c * v[p]) / b : v[p]) : c + v[p] - b; }
}
const SW = /^rig\.(p|x|hf|it|fd)\./;      // drawings that switch (a hand, an item's place): never half way
const motionOf = (t: Tgt, dir: number): Prox | undefined => t.prox.C ?? (dir < 0 ? t.prox.L ?? t.prox.R : t.prox.R);
// one frame: the cursor (world), a click this frame -> every target's values (kept when recording)
// the cursor at a time (a follower sees it later), with a click that fell into this step
function histAt(H: (PIn & { t: number })[], t: number, from: number): PIn {
  let b = H.length - 1; while (b > 0 && H[b - 1].t >= t) b--; const B = H[b], A = H[Math.max(0, b - 1)], w = B.t > A.t ? Math.max(0, Math.min(1, (t - A.t) / (B.t - A.t))) : 1; let click = false;
  for (let i = b; i >= 0 && H[i].t > from + 1e-9; i--) if (H[i].click && H[i].t <= t + 1e-9) click = true;
  return { x: A.x + (B.x - A.x) * w, y: A.y + (B.y - A.y) * w, click };
}
// a body that bends: its neck, when the pivot lies behind it (a snake). Else 0: the pivot is in the stiff front (a bird) and leads itself
const leadOf = (B: Bend, neck: number) => Math.max(0, B.front - (B.len * neck) / 100);
/** where an object's pivot is in the world: the cursor starts there (Cursor Start Position: Object Pivot) */
export function pivotW(s: Scene, id: Id, f: number, o?: PilotOpts): [number, number] {
  const t = pilotTarget(s, id), n = s.nodes[t?.id ?? id]; if (!n) return [0, 0]; const P = n.parent ? worldAff(s, s.nodes[n.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff), pm = pathModOf(s, n.id), a = pm ? pathPlace(s, pm, f) : null, x0 = a ? a[0] + Number(pm!.p.ox ?? 0) : n.t.x, y0 = a ? a[1] + Number(pm!.p.oy ?? 0) : n.t.y, fw = fwdOf(n) ?? o?.fwd ?? 90, L = o?.bend && o.faceOn && o.face === "turn" && t?.kind === "obj" ? leadOf(bendOf(targetBox(s, n.id), fw, 0, 1), o.bNeck) * Math.sqrt(Math.abs(n.t.sx * n.t.sy)) : 0, an = ((n.t.rot + fw - 90) * Math.PI) / 180, x = x0 + L * Math.cos(an), y = y0 + L * Math.sin(an); return [P[0] * x + P[2] * y + P[4], P[1] * x + P[3] * y + P[5]];
}
export function stepSession(S: PSession, inp: PIn, keep: boolean, df = 1): void {      // df = the part of a timeline frame this step is; what is kept is kept on whole frames
  const t0 = S.t; S.t += df; if (Math.abs(S.t - Math.round(S.t)) < 1e-6) S.t = Math.round(S.t); S.n = Math.ceil(S.t - 1e-6); S.hist.push({ ...inp, t: S.t });
  for (const t of S.tg) {
    const h = histAt(S.hist, S.t - t.delay, t0 - t.delay), pr0 = motionOf(t, t.st.dir);      // the cursor in the WORLD (World / Local and the mouse directions are the screen's)
    const env = { fps: S.fps, ref: S.ref, anchor: S.anchorW, L: t.L, pr: t.pr, df, front: t.front, lead: t.lead, hold: S.t <= t.delay, motion: pr0?.M ?? (t.ffd ? { len: t.ffd.len, travel: 0 } : null) };
    const q: POut = pilotStep(t.st, S.o, S.set, { x: h.x, y: h.y, click: h.click }, env);
    if (t.st.wx !== null) t.walk = true;
    const v: Record<string, number> = { "t.x": q.x, "t.y": q.y, "t.z": q.z, "t.rot": q.rot, "t.sx": q.sx, "t.sy": q.sy };
    if (q.view !== undefined) v["rig.view"] = q.view;
    const pr = motionOf(t, q.dir);
    if (pr && S.o.motion && pr.rel) {      // an object animation: opacity / size / turn / picture on top of the pilot's own values
      for (const [p, ks] of Object.entries(pr.keys)) {
        const mv = kv(ks, q.mu);
        if (p[0] === "@") { const pp = p.slice(p.indexOf("|") + 1), b = t.pre[p] ?? 0; v[p] = pp === "t.sx" || pp === "t.sy" ? b * (1 + (mv - 1) * q.mw) : pp === "opacity" ? b + (b * mv - b) * q.mw : pp === "t.x" || pp === "t.y" ? b + (mv - kv(ks, 0)) * q.mw : b + mv * q.mw; continue; }      // a part's row (relative)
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
        const mv = kv(ks, q.mu), b = t.pre[p] ?? mv; v[p] = SW.test(p) ? (q.mw > 0.5 ? Math.round(mv) : b) : b + (mv - b) * q.mw;
      }
      if (!S.o.inPlace && S.o.trig === "click") v["t.x"] += (kv(pr.keys["t.x"], q.mu) - kv(pr.keys["t.x"], 0)) * q.mw;      // Move in Place off: a clicked motion carries its own travel (a leap forward)
    }
    if (t.path) { const P = t.path; v[PO + "x"] = P.o0[0] + v["t.x"] - P.s0[0]; v[PO + "y"] = P.o0[1] + v["t.y"] - P.s0[1]; }      // off its path by the pilot's own travel (the path keeps carrying it)
    if (S.set.blend) blendOn(S, t, v);
    t.last = v; if (keep) t.frames.push(v);
    if (t.ffd) { const pts = keysAt(t.ffd.keys, t.ffd.n, q.mu).map((x) => x * q.mw); t.lastPts = pts; if (keep) t.ffdFrames.push(pts); }
    if (t.bend) { const b = t.bend; bendPush(b.B, Math.hypot(t.st.x - b.x, t.st.y - b.y), t.st.head); b.x = t.st.x; b.y = t.st.y; b.pts = bendPts(b.B, { neck: S.o.bNeck, rip: S.o.bRip, ripN: S.o.bRipN, hump: S.o.bHump }, Math.sqrt(Math.abs(q.sx * q.sy)), q.sx * q.sy < 0); if (keep) b.frames.push(b.pts); }
  }
}
// the scene with every target's last values on top (s = the scene posed at the frame shown)
export function showSession(S: PSession, s: Scene, f: number): Scene {
  let out = s;
  for (const t of S.tg) {
    let n = out.nodes[t.id]; if (!n) continue;
    // a pad's motion pressed during the take lies over the blended one (its place stays the pilot's)
    const L = t.kind === "rig" ? mclipsOf(s, t.id) : [], top = L.map((c, i) => ({ c, w: c.pd && f >= c.at && f < mend(c) ? clipWeight(L, i, f) : 0 })).filter((q) => q.w > 0).pop(), over = (p: string, v: number): number => { if (!top || !top.c.keys[p] || /^t\./.test(p)) return v; const o = getProp(s.nodes[t.id], p); return typeof o === "number" ? v + (o - v) * top.w : v; };
    if (t.path) { const mid = t.path.mid; out = { ...out, mods: (out.mods ?? []).map((m) => (m.id === mid ? { ...m, p: { ...m.p, ox: t.last[PO + "x"] ?? 0, oy: t.last[PO + "y"] ?? 0 } } : m)) }; }
    for (const [p, v0] of Object.entries(t.last)) { if (p.startsWith(PO)) continue; const v = over(p, v0); if (p[0] === "@") { const j = p.indexOf("|"); out = writeVal({ ...out, nodes: { ...out.nodes, [t.id]: n } }, p.slice(1, j), p.slice(j + 1), v); n = out.nodes[t.id]; } else n = setProp(n, p, v); }
    out = { ...out, nodes: { ...out.nodes, [t.id]: n } };
    if (t.seq) { const nn = seqApply(out, t.id); if (nn) out = { ...out, nodes: nn }; }
    if (t.path) out = posePaths(out, f);
    if (t.ffd && t.lastPts) out = setFfdKeys(out, t.ffd.mod, [{ f, pts: t.lastPts, c: "linear" }]);
    if (t.bend?.pts) out = setFfdKeys(out, t.bend.mod, [{ f, pts: t.bend.pts, c: "linear" }]);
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
    let fr = t.frames;
    if (t.path) {      // on a path: its travel is kept as Path Offset keys (the path's own progress keys stay), not as Position keys
      const tid = MODK + t.path.mid, A = s.anim ?? newAnim(), row = { ...(A.tracks[tid] ?? {}) };
      for (const ax of ["x", "y"] as const) { const vals = fr.map((r) => r[PO + ax] ?? 0); if (!row["p.o" + ax]?.length && vals.every((q) => Math.abs(q - vals[0]) < 1e-6)) continue;
        row["p.o" + ax] = [...(row["p.o" + ax] ?? []).filter((k) => k.f < f0 || k.f > f0 + N - 1), ...thinKeys(vals, S.set.opt ? 1 : 0).map((k) => ({ ...k, f: k.f + f0 }))].sort((a, b) => a.f - b.f); }
      s = { ...s, anim: { ...A, tracks: { ...A.tracks, [tid]: row } } };
      fr = fr.map((r) => { const { "t.x": _x, "t.y": _y, ...rest } = r; void _x; void _y; return rest; });
    }
    fr = fr.map((r) => { const o: Record<string, number> = {}; for (const k in r) if (!k.startsWith(PO)) o[k] = r[k]; return o; });
    if (S.set.blend) { const rows = s.anim?.tracks[t.id] ?? {}, still = LAYER.filter((p) => rows[p]?.length && !t.moved?.has(p)); if (still.length) fr = fr.map((r) => { const o = { ...r }; still.forEach((p) => delete o[p]); return o; }); }
    const k = takeKeys(s, t.id, f0, fr, t.pre, S.set.opt, t.walk ? S.ref * 0.01 : 0); s = k.scene; if (k.props.length || t.path) keyed.push(t.id);
    const c = puppetClip(s, t.id, puppetName(S.name), f0, fr, t.pre, t.kind === "fb", k.resid);
    if (c) { s = settleClips(putMClips(s, [...mclipsOf(s), c]), t.id); clips.push(c.id); }
    if (t.ffd && t.ffdFrames.length) { const r = addFfdLayer(s, t.id, puppetName(t.ffd.name), { nx: t.ffd.nx, ny: t.ffd.ny, keys: JSON.stringify(thinFfd(t.ffdFrames, f0)) }); s = r.scene; ffd.push(r.id); }
    const old = bendLayer(s, t.id);      // the body along the way: the same layer over its takes; a take without it straightens the body inside its own frames
    if (t.bend?.frames.length) { const b = t.bend, p = { nx: b.B.nx, ny: b.B.ny, box: boxStr(b.B.box), arc: false }, n = p.nx * p.ny * 2, rest = parseKeys(old?.p.keys).filter((k) => k.pts.length === n && (k.f < f0 || k.f > f0 + N - 1)); let id = old?.id;
      if (id) s = setFfdP(s, id, p); else { const r = addFfdLayer(s, t.id, BEND_NAME, p); s = r.scene; id = r.id; } s = setFfdKeys(s, id, [...rest, ...thinFfd(b.frames, f0)]); ffd.push(id); }
    else if (old && !S.set.blend) { const K = parseKeys(old.p.keys), z = K[0]?.pts.map(() => 0); if (z) s = setFfdKeys(s, old.id, [...K.filter((k) => k.f < f0 || k.f > f0 + N - 1), { f: f0, pts: z, c: "linear" }, { f: f0 + N - 1, pts: z, c: "linear" }]); }
  }
  if (s.anim && s.anim.frames < f0 + S.n) s = { ...s, anim: { ...s.anim, frames: f0 + S.n } };
  return { scene: s, clips, keyed, ffd };
}
// a whole take from a drawn path (examples, tests): path(i) = the cursor in world space at frame i
export function pilotPath(s: Scene, ids: Id[], o: PilotOpts, set: PuppetSet, src: PSource, f0: number, n: number, path: (i: number) => PIn): { scene: Scene; clips: string[]; keyed: Id[]; ffd: string[] } {
  const posed = applyPose(s, f0), p0 = path(0), S = startSession(posed, ids, o, set, src, [p0.x, p0.y], undefined, f0);
  for (let i = 0; i < n; i++) stepSession(S, path(i), true);
  return finishSession(S, posed, f0);
}
