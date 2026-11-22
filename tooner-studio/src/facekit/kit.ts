// Face Kit at a frame: pose blend -> path keyframes -> lids (hinge rotation, close,
// padded so they never open a gap) -> look -> brow straight/curve -> marks -> draw.
import { applyLook, drawSwapShape, type Box, type FaceSwap } from "../engine/faceSwap";
import type { Ease, FaceKitLayer, FKLayerDef, FKPart, FKStyle } from "../engine/types";
import { easeU } from "../engine/keys";
import { trackAt } from "../engine/tracks";
import { addFlat, affB, alignTo, bbox, flatB, mapB, mixB, pointAt, resampleB, subdivEven, subdivideTo, traceB, type Bez, type P, type Seg } from "./bez";

// ------------------------------------------------------------ controls
const tv = (L: FaceKitLayer, k: string, t: number, d = 0) => (L.tracks[k]?.length ? trackAt(L, k, t) : d);
export const ctl = tv;

// ------------------------------------------------------------ canonical (matched) poses per layer
const CANON = new WeakMap<object, { q: number; rest: string; poses: Record<string, Bez>; ex: number }>();
export function canonical(l: FKLayerDef, part: FKPart): Record<string, Bez> {
  const c = CANON.get(l.poses), ex = Math.max(0, Math.round(l.extra || 0));
  if (c && c.q === l.quality && c.rest === part.rest && c.ex === ex) return c.poses;
  const names = Object.keys(l.poses);
  const rest0 = l.poses[part.rest] || l.poses[names[0]];
  const n = Math.max(...names.map((k) => l.poses[k].segs.length)) + ex;     // "Points": one more at a time, the shape stays
  const rest = subdivideTo(rest0, n);
  const q = l.extra !== undefined ? 1 : Math.max(1, Math.min(5, Math.round(l.quality || 1)));   // older files: resampled quality
  const out: Record<string, Bez> = {};
  for (const k of names) {
    let b = alignTo(rest, subdivideTo(l.poses[k], n));
    if (q > 1) b = resampleB(b, n * q * (b.closed ? 2 : 1));
    out[k] = b;
  }
  CANON.set(l.poses, { q: l.quality, rest: part.rest, poses: out, ex });
  return out;
}

// ------------------------------------------------------------ pose at t
export function poseAt(L: FaceKitLayer, part: FKPart, t: number, fps: number): { a: string; b: string; f: number } {
  const keys = (L.poseKeys[part.id] || []).filter((k) => part.poses.includes(k.v));
  let i = -1;
  for (let j = 0; j < keys.length; j++) if (keys[j].t <= t + 1e-6) i = j;
  if (i < 0) return { a: part.rest, b: part.rest, f: 1 };
  const k = keys[i], prev = i > 0 ? keys[i - 1].v : part.rest;
  const u = k.frames > 0 ? Math.max(0, Math.min(1, ((t - k.t) * fps) / k.frames)) : 1;
  return { a: prev, b: k.v, f: easeU(k.ease === "hold" ? "linear" : k.ease, u) };
}
// the pose blend alone (what your path edits sit on)
export function poseShape(L: FaceKitLayer, part: FKPart, l: FKLayerDef, t: number, fps: number): { s: Bez; ps: { a: string; b: string; f: number } } | null {
  const C = canonical(l, part), ps = poseAt(L, part, t, fps);
  const a = C[ps.a] || C[part.rest] || Object.values(C)[0], b = C[ps.b] || a;
  if (!a) return null;
  let out = mixB(a, b, ps.f);
  // expression sliders (fk.x.<name>): add the way that pose differs from rest, by weight
  // (several mix; above 1 exaggerates)
  const R0 = C[part.rest];
  if (R0) for (const k of Object.keys(L.tracks)) {
    if (!k.startsWith("fk.x.")) continue;
    const w = tv(L, k, t);
    if (!w) continue;
    const pose = exprPoseFor(part, k.slice(5));
    const T = pose && C[pose];
    if (!T || pose === part.rest) continue;
    const r = flatB(R0), q = flatB(T);
    out = addFlat(out, q.map((v, i) => v - r[i]), w);
  }
  return { s: out, ps };
}
// which pose of a part plays a whole-face expression (eyes / brows by name, the mouth a matching one)
export const EXPR_MOUTH: Record<string, string[]> = { angry: ["angry", "frown"], sad: ["sad", "frown"], bored: ["bored", "neutral", "rest"], happy: ["happy", "smile"], neutral: ["neutral", "rest"], surprised: ["O", "surprised"] };
export function exprPoseFor(part: FKPart, name: string): string | null {
  if (part.poses.includes(name)) return name;
  if (part.kind === "mouth") return [...(EXPR_MOUTH[name.toLowerCase()] || [])].find((q) => part.poses.includes(q)) || null;
  return null;
}
// the pose a new path key belongs to (the one mostly showing)
export const poseNow = (ps: { a: string; b: string; f: number }) => (ps.f >= 0.5 ? ps.b : ps.a);
// path keyframes: each key belongs to the pose it was made on and only shows with that pose
// (it fades out while the face blends to another pose, so expressions keep working)
function interp(keys: { t: number; d: number[]; ease?: Ease }[], t: number): number[] | null {
  if (!keys.length) return null;
  let j = -1;
  for (let i = 0; i < keys.length; i++) if (keys[i].t <= t + 1e-6) j = i;
  if (j < 0) return keys[0].d;
  if (j === keys.length - 1) return keys[j].d;
  const k0 = keys[j], k1 = keys[j + 1], u = easeU(k1.ease || "smooth", (t - k0.t) / Math.max(1e-6, k1.t - k0.t));
  return k0.d.map((v, i) => v + (k1.d[i] - v) * u);
}
export function pathOffset(l: FKLayerDef, ps: { a: string; b: string; f: number }, t: number, n: number): number[] | null {
  const pk = (l.pathKeys || []).filter((k) => k.d.length === n);
  if (!pk.length) return null;
  const groups = new Map<string, typeof pk>();
  for (const k of pk) { const g = k.pose ?? "\u0000all"; if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(k); }
  const out = new Array(n).fill(0);
  let any = false;
  for (const [g, keys] of groups) {
    const w = g === "\u0000all" ? 1 : (ps.a === g ? 1 - ps.f : 0) + (ps.b === g ? ps.f : 0);
    if (w <= 1e-6) continue;
    const d = interp(keys.sort((a, b) => a.t - b.t), t);
    if (!d) continue;
    any = true;
    for (let i = 0; i < n; i++) out[i] += d[i] * w;
  }
  return any ? out : null;
}
export function layerShape(L: FaceKitLayer, part: FKPart, l: FKLayerDef, t: number, fps: number): Bez | null {
  const P0 = poseShape(L, part, l, t, fps);
  if (!P0) return null;
  const off = pathOffset(l, P0.ps, t, 2 + P0.s.segs.length * 6);
  return off ? addFlat(P0.s, off) : P0.s;
}

// ------------------------------------------------------------ auto blink
function rnd(seed: number) { let x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); }
export function blinkAmount(L: FaceKitLayer, t: number, fps: number): number {
  let keyed = 0;                                  // blinks placed on the timeline (added on top)
  for (const q of L.blinks || []) { const d = Math.max(2, q.frames) / fps, u = (t - q.t) / d; if (u >= 0 && u <= 1) keyed = Math.max(keyed, Math.min(1, (1 - Math.abs(u * 2 - 1)) * 1.15)); }
  return Math.max(keyed, autoBlink(L, t, fps));
}
function autoBlink(L: FaceKitLayer, t: number, fps: number): number {
  const B = L.blink;
  if (!B?.auto) return 0;
  const d = Math.max(2, B.frames) / fps;
  let at = 0.6 + rnd(B.seed) * 0.8, k = 0;
  while (at < t + d && k < 2000) {
    const shape = (t0: number) => { const u = (t - t0) / d; return u < 0 || u > 1 ? 0 : 1 - Math.abs(u * 2 - 1); };
    const v = Math.max(shape(at), rnd(B.seed + k * 7.1) < B.double ? shape(at + d + 2 / fps) : 0);
    if (v > 0) return Math.min(1, v * 1.15);
    at += Math.max(0.4, B.every + (rnd(B.seed + k * 3.7) * 2 - 1) * B.random);
    k++;
  }
  return 0;
}

// ------------------------------------------------------------ the frame
export interface FKDraw { part: FKPart; layer: FKLayerDef; shape: Bez; style: FKStyle; op: number; base: Bez; mat: M; disp?: number[]; pose: string; line?: boolean }
// base = posed + your path edits; disp = what the lid padding / brow bend adds to each
// base point (so a point you drag sits on the drawn line); shape = (base + bend) through mat
// 2D affine [a b c d e f]: (x, y) -> (a x + c y + e, b x + d y + f)
export type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
export const mMul = (A: M, B: M): M => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const mT = (x: number, y: number): M => [1, 0, 0, 1, x, y];
const mRot = (c: P, deg: number): M => { if (!deg) return I; const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a); return [co, si, -si, co, c[0] - c[0] * co + c[1] * si, c[1] - c[0] * si - c[1] * co]; };
const mScale = (c: P, kx: number, ky = kx): M => [kx, 0, 0, ky, c[0] - c[0] * kx, c[1] - c[1] * ky];
export const mInv = (m: M): M => { const det = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]; };
export const mApply = (m: M, p: P): P => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export interface FKFrame { turn?: number; plate?: FaceKitLayer["plate"]; parts: { part: FKPart; draws: FKDraw[]; marks: { shape: Bez; style: FKStyle }[]; anchors: Record<string, Bez>; close?: number }[]; clip?: Bez }   // clip: the head, while it turns (features wrap round it)
// lids reach well past the eye (hidden by the clip) so rotating / closing never opens a gap
function pad(b: Bez, up: boolean, h: number, _box?: unknown): Bez {
  // measured from the lid's own working edge (the line through its two corners), so a lid
  // drawn or posed at a tilt is padded the same way as a level one
  const A = [b.start, ...b.segs.map((s) => s[2])];
  let Lc = A[0], Rc = A[0];
  for (const p of A) { if (p[0] < Lc[0]) Lc = p; if (p[0] > Rc[0]) Rc = p; }
  const len = Math.hypot(Rc[0] - Lc[0], Rc[1] - Lc[1]) || 1, d: P = [(Rc[0] - Lc[0]) / len, (Rc[1] - Lc[1]) / len];
  const n: P = up ? [d[1], -d[0]] : [-d[1], d[0]];                    // away from the working edge
  const hgt = (p: P) => (p[0] - Lc[0]) * n[0] + (p[1] - Lc[1]) * n[1];
  const span = Math.max(1, ...A.map(hgt));
  return mapB(b, (p) => {
    const a = (p[0] - Lc[0]) * d[0] + (p[1] - Lc[1]) * d[1], g = hgt(p);
    const k = Math.max(0, Math.min(1, (g / span) * 1.6 - 0.25));
    const a2 = len / 2 + (a - len / 2) * (1 + 0.45 * k), g2 = g + h * k;
    return [Lc[0] + d[0] * a2 + n[0] * g2, Lc[1] + d[1] * a2 + n[1] * g2];
  });
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// displacement a non-linear touch adds, per base point (computed on the pose alone so
// editing one point never moves the others)
function dispOf(pose: Bez, touched: Bez): number[] { const a = flatB(pose), b = flatB(touched); return a.length === b.length ? b.map((v, i) => v - a[i]) : new Array(a.length).fill(0); }
// brow bend works on an evenly split copy; per base point we take the displacement at its anchor
function browDisp(poseSub: Bez, bentSub: Bez, k: number, nBase: number): { sub: number[]; base: number[] } {
  const sub = dispOf(poseSub, bentSub), base = new Array(2 + nBase * 6).fill(0);
  const anchorSub = (j: number) => (j === 0 ? 0 : 2 + (j * k - 1) * 6 + 4);
  for (let j = 0; j <= nBase; j++) {
    const ai = anchorSub(j), bi = j === 0 ? 0 : 2 + (j - 1) * 6 + 4;
    if (ai + 1 >= sub.length) continue;
    base[bi] = sub[ai]; base[bi + 1] = sub[ai + 1];
    if (j < nBase) { base[2 + j * 6] = sub[ai]; base[2 + j * 6 + 1] = sub[ai + 1]; }          // handles ride with their anchor
    if (j > 0) { base[2 + (j - 1) * 6 + 2] = sub[ai]; base[2 + (j - 1) * 6 + 3] = sub[ai + 1]; }
  }
  return { sub, base };
}
export interface KitOpts { turn?: number; nod?: number }   // extra head turn / nod in degrees (from the character)
export function kitFrame(L: FaceKitLayer, t: number, fps: number, opt: KitOpts = {}): FKFrame {
  const flatPlate = L.plate?.shape === "flat";
  const out: FKFrame = { parts: [] };
  const lookX = tv(L, "fk.look.x", t), lookY = tv(L, "fk.look.y", t);
  const turnRaw = tv(L, "fk.head.turn", t) + (opt.turn || 0), turnDeg = ((((turnRaw + 180) % 360) + 360) % 360) - 180,      // all the way round
    backFade = clamp((Math.cos((turnDeg * Math.PI) / 180) + 0.12) / 0.3, 0, 1), nodDeg = clamp(tv(L, "fk.head.nod", t) + (opt.nod || 0), -60, 60);
  const sph = L.sphere || { on: true, flat: 0.35, auto: true };
  const blink = blinkAmount(L, t, fps);
  const headPart = L.parts.find((p) => p.kind === "head");
  const headC: P = (() => { const l = headPart?.layers[0]; const b = l && (l.poses[headPart!.rest] || Object.values(l.poses)[0]); if (!b) return [0, 0]; const B = bbox([b]); return [B.cx, B.cy]; })();
  const R = Math.max(1, L.radius);
  for (const part of L.parts) {
    if (!part.visible) continue;
    const id = "fk." + part.id + ".";
    const base: Record<string, Bez> = {};                // posed + path keyframes (what you edit)
    const pose0: Record<string, Bez> = {};               // the pose alone
    let posName = part.rest;
    for (const l of part.layers) {
      const P0 = poseShape(L, part, l, t, fps);
      if (!P0) continue;
      pose0[l.role] = P0.s; posName = poseNow(P0.ps);
      // an eye's detail lines: hidden (a point) unless a pose shows them or their own value does
      if (l.role === "lineTop" || l.role === "lineBottom") {
        const w = tv(L, id + l.role, t), C = canonical(l, part), on = C._on, r0 = C[part.rest];
        if (w && on && r0) { const a = flatB(r0), b = flatB(on); P0.s = addFlat(P0.s, b.map((v, i) => v - a[i]), w); pose0[l.role] = P0.s; }
      }
      const off = pathOffset(l, P0.ps, t, 2 + P0.s.segs.length * 6);
      base[l.role] = off ? addFlat(P0.s, off) : P0.s;
    }
    const shapes: Record<string, Bez> = { ...base };     // + non-linear touches (lid padding, brow bend)
    const disp: Record<string, number[]> = {};
    const pre: Record<string, M> = {};                   // + moves that are affine (look, lid hinge / close)
    // centres / hinges come from the pose alone, never from your path edits: dragging one point
    // must not move the pivot (that slid the whole eye the other way when it was scaled)
    const pb = (r: string) => (pose0[r] || base[r] ? bbox([pose0[r] || base[r]]) : null);
    const ball = pb("ball");
    // ---- eyes: look, lids, blink
    if (part.kind === "eye") {
      const eyeBox = ball || bbox(Object.values(pose0).length ? Object.values(pose0) : Object.values(base));
      const cor = pb("cornea");
      if (ball) {
        const mx = cor ? Math.max(0, ball.w / 2 - cor.w / 2) * 0.85 : 0, my = cor ? Math.max(0, ball.h / 2 - cor.h / 2) * 0.8 : 0;
        for (const r of ["cornea", "pupil", "shine"]) if (base[r]) pre[r] = mT(lookX * mx, lookY * my);
      } else if (cor) for (const r of ["cornea", "pupil", "shine"]) if (base[r]) pre[r] = mT(lookX * cor.w * 0.25, lookY * cor.h * 0.2);
      const close = clamp(Math.max(tv(L, id + "close", t), blink), 0, 1);
      const mode = part.blink && part.blink !== "auto" ? part.blink : base.lid && ball ? "lids" : "eye";
      if (base.lid && ball) {
        const lb = pb("lid")!, piv = (part.layers.find((q) => q.role === "lid")?.pivot) || [lb.cx, lb.y1];
        const rot = tv(L, id + "lid.rot", t), c2 = mode === "lids" ? close : 0;
        const moveDown = c2 * (ball.y1 - lb.y1 - Math.max(2, ball.h * 0.06));      // closed: the lid line rests just inside the eye
        pre.lid = mMul(mT(0, moveDown), mRot([piv[0], lb.y1], rot));
        if (base.lidShadow) pre.lidShadow = pre.lid;
        disp.lid = dispOf(pose0.lid || base.lid, pad(pose0.lid || base.lid, true, ball.h * 1.2, lb));
        shapes.lid = addFlat(base.lid, disp.lid);
      }
      if (base.lower && ball) {
        const ob = pb("lower")!, rise = tv(L, id + "lower", t), rot = tv(L, id + "lower.rot", t);
        pre.lower = mMul(mT(0, -rise * Math.max(0, ob.y0 - (ball.y0 + ball.h * 0.35))), mRot([ob.cx, ob.y0], rot));
        disp.lower = dispOf(pose0.lower || base.lower, pad(pose0.lower || base.lower, false, ball.h * 1.2, ob));
        shapes.lower = addFlat(base.lower, disp.lower);
      }
      // blink without lids: the whole eye (or just the cornea) squashes to a line
      if (close > 0 && (mode === "eye" || mode === "cornea")) {
        const k = 1 - close * 0.9;
        if (mode === "eye") { const S = mScale([eyeBox.cx, eyeBox.cy], 1, k); for (const r of Object.keys(base)) pre[r] = mMul(S, pre[r] || I); }
        else if (cor) { const S = mScale([cor.cx, cor.cy], 1, k); for (const r of ["cornea", "pupil", "shine"]) if (base[r]) pre[r] = mMul(S, pre[r] || I); }
      }
    }
    // ---- an eye's detail lines take the brow controls too (straight <-> curve, arch, peak)
    if (part.kind === "eye") for (const r of ["lineTop", "lineBottom"]) {
      if (!base[r] || !pose0[r]) continue;
      const k0 = id + r + ".", smooth = tv(L, k0 + "smooth", t, 1), curve = tv(L, k0 + "curve", t), peak = tv(L, k0 + "peak", t);
      const A = pose0[r].start, B = pose0[r].segs[pose0[r].segs.length - 1][2];
      if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 1 || (smooth === 1 && !curve && !peak)) continue;
      const k = Math.max(1, Math.ceil(8 / base[r].segs.length));
      const ps = subdivEven(pose0[r], k), bs = subdivEven(base[r], k);
      const D = browDisp(ps, browShape(ps, smooth, r === "lineBottom" ? -curve : curve, peak, part.side, A, B), k, base[r].segs.length);
      shapes[r] = addFlat(bs, D.sub); disp[r] = D.base;
    }
    // ---- brows: straight <-> drawn curve, extra arch up / down, where the peak sits
    if (part.kind === "brow") {
      const smooth = tv(L, id + "smooth", t, 1), curve = tv(L, id + "curve", t), peak = tv(L, id + "peak", t);
      const refP = pose0.browBack || pose0.browFront;                  // one frame for both strokes so they stay together
      if (refP && (smooth !== 1 || curve || peak)) {
        const A = refP.start, B = refP.segs[refP.segs.length - 1][2];
        for (const r of ["browBack", "browFront"]) if (base[r] && pose0[r]) {
          const k = Math.max(1, Math.ceil(8 / base[r].segs.length));
          const ps = subdivEven(pose0[r], k), bs = subdivEven(base[r], k);
          const D = browDisp(ps, browShape(ps, smooth, curve, peak, part.side, A, B), k, base[r].segs.length);
          shapes[r] = addFlat(bs, D.sub); disp[r] = D.base;
        }
      }
    }
    // ---- part transform: head turn on a sphere, feature size / spacing / height, then the part's own keys
    const all = bbox(Object.values(pose0).length ? Object.values(pose0) : Object.values(base));
    const pc: P = [all.cx, all.cy];
    let dx = tv(L, id + "x", t), dy = tv(L, id + "y", t), sx = 1, sy = 1, fade = 1;
    if (part.kind !== "head") {
      const fk = "fk.feat." + part.kind + ".", side = Math.sign(pc[0] - headC[0]);
      const fs = tv(L, fk + "scale", t, 1);
      sx *= fs; sy *= fs;
      dx += side * tv(L, fk + "spread", t); dy += tv(L, fk + "y", t);
      if ((turnDeg || nodDeg) && !flatPlate) {
        const depth = part.kind === "nose" ? 1.15 : 1;
        const tr = (turnDeg * Math.PI) / 180, nr = (nodDeg * Math.PI) / 180;
        const lon0 = Math.asin(clamp((pc[0] - headC[0]) / (R * depth), -0.95, 0.95)), lat0 = Math.asin(clamp((pc[1] - headC[1]) / (R * depth), -0.95, 0.95));
        const lon = lon0 + tr, lat = lat0 + nr;
        // full sphere: slide round and foreshorten; flat: slide sideways only
        const sphX = R * depth * Math.sin(lon) - (pc[0] - headC[0]), sphY = R * depth * Math.sin(lat) - (pc[1] - headC[1]);
        const sqX = Math.max(0.04, Math.cos(lon) / Math.cos(lon0)), sqY = Math.max(0.04, Math.cos(lat) / Math.cos(lat0));
        const flatX = Math.sin(tr) * R * 0.32 * depth, flatY = Math.sin(nr) * R * 0.25 * depth;
        const f = sph.on ? clamp(sph.flat, 0, 1) : 1;
        dx += sphX * (1 - f) + flatX * f; dy += sphY * (1 - f) + flatY * f;
        sx *= sqX * (1 - f) + (1 - Math.abs(Math.sin(tr)) * 0.18) * f; sy *= sqY * (1 - f) + 1 * f;
        if (sph.on && f < 1) fade = clamp((Math.cos(lon) + 0.05) / 0.25, 0, 1) * clamp((Math.cos(lat) + 0.05) / 0.25, 0, 1);
        fade = Math.min(fade, f >= 0.5 || !sph.on ? backFade : 1);          // flat faces: gone on the back of the head too
      }
    }
    if (fade <= 0.01) continue;
    const pr = tv(L, id + "rot", t), ps = tv(L, id + "scale", t, 1), psx = tv(L, id + "sx", t, 1), psy = tv(L, id + "sy", t, 1);
    const PM = mMul(mT(dx, dy), mMul(mScale(pc, ps * psx * sx, ps * psy * sy), mRot(pc, pr)));
    const partOp = clamp(tv(L, id + "op", t, 1), 0, 1);
    if (partOp <= 0.001) continue;
    const draws: FKDraw[] = [];
    const lineLips = part.kind === "mouth" && part.lips?.style === "line";
    // how open the lips are (average thickness): thin = the line shows, open = the mouth shape
    let lineA = 0, lineDraw: FKDraw | null = null;
    if (lineLips && shapes.lip) { const th = avgThickness(shapes.lip), a = R * 0.03, b = R * 0.046; lineA = clamp((b - th) / (b - a), 0, 1); }
    for (const l of part.layers) {
      const s0 = shapes[l.role];
      if (!s0 || !l.visible) continue;
      if (l.role === "lineTop" || l.role === "lineBottom") { const lb = bbox([s0]); if (lb.w < 1 && lb.h < 1) continue; }   // not showing                       // a line mouth: just the lip line
      const k = id + l.id + ".";
      const B = pb(l.role)!, c: P = l.role === "lid" ? [B.cx, B.y1] : l.role === "lower" ? [B.cx, B.y0] : [B.cx, B.cy];
      const ls = tv(L, k + "scale", t, 1);
      const LM = mMul(mT(tv(L, k + "x", t), tv(L, k + "y", t)), mMul(mScale(c, ls * tv(L, k + "sx", t, 1), ls * tv(L, k + "sy", t, 1)), mRot(c, tv(L, k + "rot", t))));
      const mat = mMul(PM, mMul(LM, pre[l.role] || I));
      let shape = affB(s0, mat);
      if (l.smooth) shape = smoothB(shape, l.smooth);
      if (l.rough) shape = roughB(shape, l.rough);
      const op = fade * partOp * clamp(tv(L, k + "op", t, 1), 0, 1);
      draws.push({ part, layer: l, shape, style: l.style, op: op * (lineLips ? 1 - lineA : 1), base: base[l.role], mat, disp: disp[l.role], pose: posName });
      // a simple line mouth: one stroke along the middle of the lips while they are (nearly) closed
      if (lineLips && l.role === "lip" && lineA > 0.01) lineDraw = { part, layer: l, shape: centreLine(shape), style: { ...l.style, fill: null, stroke: part.lips!.color || l.style.stroke || "#2d1f0f", width: part.lips!.width, cap: "round", join: "round" }, op: op * lineA, base: base[l.role], mat, disp: disp[l.role], pose: posName, line: true };
    }
    if (lineDraw) draws.push(lineDraw);
    const anchors: Record<string, Bez> = {};
    for (const d of draws) anchors[d.layer.role] = d.shape;
    // ---- lip marks
    const marks: { shape: Bez; style: FKStyle }[] = [];
    if (part.kind === "mouth" && part.marks && anchors.lip) marks.push(...lipMarks(L, part, anchors.lip, t));
    out.parts.push({ part, draws, marks, anchors, close: part.kind === "eye" ? clamp(Math.max(tv(L, id + "close", t), blink), 0, 1) : 0 });
  }
  if ((turnDeg || nodDeg) && sph.on && sph.flat < 1 && !flatPlate) { const h = out.parts.find((q) => q.part.kind === "head")?.draws[0]; if (h) out.clip = h.shape; }
  out.turn = turnDeg; out.plate = L.plate;
  return out;
}
function browShape(b: Bez, smooth: number, curve: number, peak: number, side: string, A: P, Bp: P): Bez {
  const ax = Bp[0] - A[0], ay = Bp[1] - A[1], len = Math.hypot(ax, ay) || 1;
  let nx = -ay / len, ny = ax / len;
  if (ny > 0) { nx = -nx; ny = -ny; }                                  // normal points up
  const pk = 0.5 + 0.4 * Math.max(-1, Math.min(1, peak)) * (side === "R" ? -1 : 1) * (A[0] < Bp[0] ? 1 : -1);
  return mapB(b, ([x, y]) => {
    const u = Math.max(0, Math.min(1, ((x - A[0]) * ax + (y - A[1]) * ay) / (len * len)));
    const sx = A[0] + ax * u, sy = A[1] + ay * u;                      // the same point on the straight line
    const px = sx + (x - sx) * smooth, py = sy + (y - sy) * smooth;
    const v = u < pk ? u / (2 * pk) : 0.5 + (u - pk) / (2 * (1 - pk));
    const bump = Math.sin(Math.PI * v) * curve * len * 0.28;
    return [px + nx * bump, py + ny * bump];
  });
}
// small marks pinned to the lip corners and under the lower lip
function lipMarks(L: FaceKitLayer, part: FKPart, lip: Bez, t: number): { shape: Bez; style: FKStyle }[] {
  const M = part.marks!, pts: { p: P; tan: P }[] = [];
  let p0 = lip.start;
  for (const s of lip.segs) { for (let i = 0; i < 16; i++) { const a = pointAt(p0, s, i / 16), b = pointAt(p0, s, (i + 1) / 16); pts.push({ p: a, tan: [b[0] - a[0], b[1] - a[1]] }); } p0 = s[2]; }
  if (!pts.length) return [];
  const B = bbox([lip]);
  const left = pts.reduce((m, q) => (q.p[0] < m.p[0] ? q : m)), right = pts.reduce((m, q) => (q.p[0] > m.p[0] ? q : m));
  const mid = pts.filter((q) => Math.abs(q.p[0] - B.cx) < B.w * 0.2);
  const bottom = (mid.length ? mid : pts).reduce((m, q) => (q.p[1] > m.p[1] ? q : m));
  const lipLayer = part.layers.find((l) => l.role === "lip");
  const st: FKStyle = { fill: null, stroke: lipLayer?.style.stroke || "#2d1f0f", width: (lipLayer?.style.width || 2) * M.width, cap: "round", join: "round", opacity: 1 };
  const id = "fk." + part.id + ".";
  const mark = (at: P, angDeg: number, m: typeof M.L, k: string, side: number): Bez => {
    const len = m.len * tv(L, id + k + ".scale", t, 1), a = ((angDeg + m.angle + tv(L, id + k + ".rot", t)) * Math.PI) / 180;
    const d: P = [Math.cos(a) * len, Math.sin(a) * len], n: P = [-d[1] * m.curve * 0.5 * side, d[0] * m.curve * 0.5 * side];
    const c: P = [at[0] + tv(L, id + k + ".x", t), at[1] + tv(L, id + k + ".y", t)];
    const s: P = [c[0] - d[0] / 2, c[1] - d[1] / 2], e: P = [c[0] + d[0] / 2, c[1] + d[1] / 2];
    return { start: s, closed: false, segs: [[[s[0] + d[0] / 3 + n[0], s[1] + d[1] / 3 + n[1]], [e[0] - d[0] / 3 + n[0], e[1] - d[1] / 3 + n[1]], e]] };
  };
  const out: { shape: Bez; style: FKStyle }[] = [];
  const cornerAng = (q: { tan: P }, side: number, m: typeof M.L) => {
    if (m.dir === "fixed") return 90;
    const a = (Math.atan2(q.tan[1], q.tan[0]) * 180) / Math.PI + 90;      // across the lip at the corner
    return m.dir === "flip" ? a + 180 * side : a;
  };
  if (M.L.on) out.push({ shape: mark([left.p[0] - 1, left.p[1]], cornerAng(left, 1, M.L), M.L, "markL", 1), style: st });
  if (M.R.on) out.push({ shape: mark([right.p[0] + 1, right.p[1]], cornerAng(right, -1, M.R), M.R, "markR", -1), style: st });
  if (M.B.on) out.push({ shape: mark([bottom.p[0], bottom.p[1] + Math.max(4, M.B.len * 0.6)], M.B.dir === "fixed" ? 0 : (Math.atan2(bottom.tan[1], bottom.tan[0]) * 180) / Math.PI, M.B, "markB", 1), style: st });
  return out;
}

// ------------------------------------------------------------ drawing (face units)
function paint(ctx: CanvasRenderingContext2D, b: Bez, st: FKStyle, op: number, what: "fill" | "stroke" | "both") {
  ctx.save();
  ctx.globalAlpha *= op * (st.opacity ?? 1);
  ctx.beginPath(); traceB(ctx, b);
  if ((what === "fill" || what === "both") && st.fill) { ctx.fillStyle = st.fill; ctx.fill(); }   // open paths fill too (like Illustrator)
  if ((what === "stroke" || what === "both") && st.stroke && st.width > 0) {
    if (st.profile && st.profile !== "uniform") { ctx.fillStyle = st.stroke; profileStroke(ctx, b, st.width, st.profile); }
    else { ctx.strokeStyle = st.stroke; ctx.lineWidth = st.width; ctx.lineCap = st.cap; ctx.lineJoin = st.join; ctx.stroke(); }
  }
  ctx.restore();
}
// ---- path helpers for the look of a line
function samples(b: Bez, n = 10): P[] { const out: P[] = [b.start]; let p0 = b.start; for (const s of b.segs) { for (let i = 1; i <= n; i++) out.push(pointAt(p0, s, i / n)); p0 = s[2]; } return out; }
// a stroke whose weight changes along it (taper, brush...), drawn as a filled outline
export function profileStroke(ctx: CanvasRenderingContext2D, b: Bez, width: number, profile: string) {
  const pts = samples(b), n = pts.length;
  if (n < 2) return;
  const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum[n - 1] || 1, Lf: P[] = [], Rt: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)], dx = c[0] - a[0], dy = c[1] - a[1], d = Math.hypot(dx, dy) || 1, u = cum[i] / len;
    const f = profile === "taper" ? Math.pow(Math.sin(Math.PI * u), 0.7) : profile === "start" ? 1 - u : profile === "end" ? u : profile === "pinch" ? 0.3 + 0.7 * Math.abs(2 * u - 1) : 0.3 + 0.7 * Math.abs(Math.sin(Math.atan2(dy, dx) - 0.6));
    const w = (width / 2) * Math.max(0.06, f), nx = -dy / d, ny = dx / d;
    Lf.push([pts[i][0] + nx * w, pts[i][1] + ny * w]); Rt.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  ctx.beginPath(); ctx.moveTo(Lf[0][0], Lf[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(Lf[i][0], Lf[i][1]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(Rt[i][0], Rt[i][1]);
  ctx.closePath(); ctx.fill();
}
// rounder: handles move toward the smooth direction through each point (k 0..1)
export function smoothB(b: Bez, k: number): Bez {
  const n = b.segs.length, A: P[] = [b.start, ...b.segs.map((s) => s[2])], segs = b.segs.map((s) => [s[0].slice(), s[1].slice(), s[2]] as [P, P, P]);
  const kk = Math.max(0, Math.min(1, k));
  for (let j = 0; j <= n; j++) {
    if (b.closed && j === n) continue;
    const prev = j > 0 ? A[j - 1] : b.closed ? A[n - 1] : null, next = j < n ? A[j + 1] : null;
    if (!prev || !next) continue;
    const p = A[j], dx = next[0] - prev[0], dy = next[1] - prev[1], d = Math.hypot(dx, dy) || 1, lo = Math.hypot(next[0] - p[0], next[1] - p[1]) / 3, li = Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 3;
    const out = segs[j][0], inn = segs[j > 0 ? j - 1 : n - 1][1];
    out[0] += (p[0] + (dx / d) * lo - out[0]) * kk; out[1] += (p[1] + (dy / d) * lo - out[1]) * kk;
    inn[0] += (p[0] - (dx / d) * li - inn[0]) * kk; inn[1] += (p[1] - (dy / d) * li - inn[1]) * kk;
  }
  return { start: b.start, closed: b.closed, segs };
}
// rough: a hand-drawn wobble (the same every frame, so it does not boil)
export function roughB(b: Bez, amt: number): Bez {
  const sub = subdivEven(b, 3), n = sub.segs.length;
  const h = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  const segs = sub.segs.map((s) => [s[0].slice(), s[1].slice(), s[2].slice()] as [P, P, P]);
  for (let j = 1; j <= n; j++) {
    if (j === n && (b.closed || true)) continue;                          // ends stay where they are
    const dx = h(j) * amt, dy = h(j + 57) * amt;
    segs[j - 1][2][0] += dx; segs[j - 1][2][1] += dy; segs[j - 1][1][0] += dx; segs[j - 1][1][1] += dy;
    if (j < n) { segs[j][0][0] += dx; segs[j][0][1] += dy; }
  }
  return { start: sub.start, closed: sub.closed, segs };
}
// lips as one line: the middle of the (thin) closed shape, corner to corner
function centreLine(b: Bez): Bez {
  // the outline's points, gathered in columns across the mouth: the average height of each
  // column is the middle line (works for a thin lens and for a wavy band alike)
  const pts = samples(b, 24), M = 28;
  let x0 = Infinity, x1 = -Infinity, yL = 0, yR = 0;
  for (const p of pts) { if (p[0] < x0) { x0 = p[0]; yL = p[1]; } if (p[0] > x1) { x1 = p[0]; yR = p[1]; } }
  const sum = new Array(M + 1).fill(0), cnt = new Array(M + 1).fill(0), w = Math.max(1e-6, x1 - x0);
  for (const p of pts) { const i = Math.round(((p[0] - x0) / w) * M); sum[i] += p[1]; cnt[i]++; }
  const ys: number[] = []; for (let i = 0; i <= M; i++) ys.push(cnt[i] ? sum[i] / cnt[i] : NaN);
  ys[0] = yL; ys[M] = yR;
  for (let i = 1; i < M; i++) if (isNaN(ys[i])) { let j = i + 1; while (isNaN(ys[j])) j++; ys[i] = ys[i - 1] + (ys[j] - ys[i - 1]) / (j - i + 1); }
  const mid: P[] = ys.map((y, i) => [x0 + (w * i) / M, y]);
  const segs: [P, P, P][] = []; for (let i = 1; i <= M; i++) { const p = mid[i - 1], q = mid[i]; segs.push([[p[0] + (q[0] - p[0]) / 3, p[1] + (q[1] - p[1]) / 3], [p[0] + ((q[0] - p[0]) * 2) / 3, p[1] + ((q[1] - p[1]) * 2) / 3], q]); }
  return smoothB({ start: mid[0], closed: false, segs }, 0.8);
}
function avgThickness(b: Bez): number {
  const pts = samples(b, 8); let a = 0, x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
  return Math.abs(a / 2) / Math.max(1, x1 - x0);
}
// X: shapes used as face parts (8.1) with the frame at rest (no expressions) to fit them to
export interface KitSwaps { swaps: Record<string, FaceSwap>; rest: FKFrame; t: number }
const slotKey = (p: FKPart) => (p.kind === "eye" || p.kind === "brow" ? p.kind + (p.side || "L") : p.kind);
const boxOfB = (bs: Bez[]): Box | null => { if (!bs.length) return null; const b = bbox(bs); return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }; };
// a closed shape -> its superellipse inside the same box (corner 1 = ellipse … 0 = nearly square)
export function superB(b: Bez, corner: number): Bez {
  const B = bbox([b]), a = B.w / 2, h = B.h / 2, n = 2 + (1 - Math.max(0, Math.min(1, corner))) * 10, N = 32;
  const pts: P[] = [];
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); pts.push([B.cx + a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), B.cy + h * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]); }
  const segs: [P, P, P][] = pts.map((p, i) => { const p0 = pts[(i - 1 + N) % N], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N]; return [[p[0] + (p2[0] - p0[0]) / 6, p[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p[0]) / 6, p2[1] - (p3[1] - p[1]) / 6], p2]; });
  return { start: pts[0], closed: true, segs };
}
const darker = (c: string | null, k: number) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ""); if (!m) return c || "#c9a07a"; const n = parseInt(m[1], 16); return "#" + [16, 8, 0].map((sh) => Math.round(((n >> sh) & 255) * k).toString(16).padStart(2, "0")).join(""); };
// on a rig that has its own head art the kit's head circle is only a size guide
export const withoutHead = (F: FKFrame): FKFrame => ({ ...F, parts: F.parts.filter((P) => P.part.kind !== "head") });
export function drawKit(ctx: CanvasRenderingContext2D, F0: FKFrame, X?: KitSwaps, hideHead = false) {
  let F = F0;
  if (hideHead) F = withoutHead(F);
  const pl = F.plate;
  if (pl && pl.corner < 0.999) {
    // the face layer's corners: circle -> rounded square
    F = { ...F, parts: F.parts.map((P) => (P.part.kind === "head" ? { ...P, draws: P.draws.map((d) => (d.shape.closed ? { ...d, shape: superB(d.shape, pl.corner) } : d)) } : P)) };
    if (F.clip) F.clip = superB(F.clip, pl.corner);
  }
  if (pl?.shape === "flat" && F.turn) {
    // a flat plate: it turns edge-on (foreshortened), shows its thickness, and its back from behind
    const head = F.parts.find((q) => q.part.kind === "head"), hd = head?.draws.find((d) => d.shape.closed);
    const tr = (F.turn * Math.PI) / 180, k = Math.cos(tr), sn = Math.sin(tr);
    const box = hd ? bbox([hd.shape]) : { cx: 0, w: 200 };
    const ex = (pl.extrude || 0) * box.w * 0.5 * -sn;
    ctx.save();
    if (hd && Math.abs(ex) > 0.3) {
      const steps = Math.min(24, Math.max(2, Math.round(Math.abs(ex) / 2)));
      const side = pl.side || darker(hd.style.fill, 0.72);
      for (let i = steps; i >= 1; i--) {
        const dx = (ex * i) / steps;
        ctx.save(); ctx.translate(box.cx + dx, 0); ctx.scale(Math.max(0.02, Math.abs(k)), 1); ctx.translate(-box.cx, 0);
        paint(ctx, hd.shape, { ...hd.style, fill: side, stroke: i === steps ? hd.style.stroke : null }, hd.op, i === steps ? "both" : "fill");
        ctx.restore();
      }
    }
    ctx.translate(box.cx, 0); ctx.scale(Math.max(0.02, Math.abs(k)), 1); ctx.translate(-box.cx, 0);
    const back = k < 0;
    drawKitParts(ctx, back ? { ...F, parts: F.parts.filter((q) => q.part.kind === "head") } : F, X);
    ctx.restore();
    return;
  }
  drawKitParts(ctx, F, X);
}
function drawKitParts(ctx: CanvasRenderingContext2D, F: FKFrame, X?: KitSwaps) {
  const order = ["head", "other", "eye", "brow", "nose", "mouth"];
  for (const P of F.parts.slice().sort((a, b) => order.indexOf(a.part.kind) - order.indexOf(b.part.kind))) {
    const W = X?.swaps[slotKey(P.part)];
    if (W) {
      const cur = boxOfB(P.draws.map((d) => d.shape)), restP = X!.rest.parts.find((q) => q.part.id === P.part.id), rest = restP ? boxOfB(restP.draws.map((d) => d.shape)) : cur;
      if (cur && rest) {
        const clipOn = !!F.clip;
        if (clipOn) { ctx.save(); ctx.beginPath(); traceB(ctx, F.clip!); ctx.clip(); }
        if (W.orig.a > 0.001) { ctx.save(); applyLook(ctx, cur, W.orig); drawKitPart(ctx, F, P, false); ctx.restore(); }
        drawSwapShape(ctx, W, rest, cur, P.part.side === "R" && W.f.mirror !== false, X!.t, W.shape.a > 0 && P.part.kind === "eye" ? (P.close || 0) : 0);
        if (clipOn) ctx.restore();
        continue;
      }
    }
    drawKitPart(ctx, F, P, true);
  }
}
function drawKitPart(ctx: CanvasRenderingContext2D, F: FKFrame, P: FKFrame["parts"][number], clip: boolean) {
  {
    const wrap = clip && !!F.clip && P.part.kind !== "head";
    if (wrap) { ctx.save(); ctx.beginPath(); traceB(ctx, F.clip!); ctx.clip(); }
    const byRole: Record<string, FKDraw> = {};
    for (const d of P.draws) if (!d.line) byRole[d.layer.role] = d;
    const clipChain = (d: FKDraw): Bez[] => { const out: Bez[] = []; let c = d.layer.clip, guard = 0; while (c && byRole[c] && guard++ < 5) { out.push(byRole[c].shape); c = byRole[c].layer.clip; } return out; };
    const isTarget = (d: FKDraw) => !d.line && P.draws.some((q) => q.layer.clip === d.layer.role);
    for (const d of P.draws) {
      ctx.save();
      for (const c of clipChain(d)) { ctx.beginPath(); traceB(ctx, c); ctx.clip(); }
      paint(ctx, d.shape, d.style, d.op, isTarget(d) ? "fill" : "both");
      ctx.restore();
    }
    // outlines of shapes that hold others (lid, eyeball, lips) go on top, innermost first
    for (const d of P.draws.filter(isTarget).sort((a, b) => clipChain(b).length - clipChain(a).length)) {
      ctx.save(); for (const c of clipChain(d)) { ctx.beginPath(); traceB(ctx, c); ctx.clip(); }
      paint(ctx, d.shape, d.style, d.op, "stroke"); ctx.restore();
    }
    for (const m of P.marks) paint(ctx, m.shape, m.style, 1, "stroke");
    if (wrap) ctx.restore();
  }
}
export function kitHitPath(x: number, y: number, s: number, r: number) {
  const R = r * 1.05 * s;
  return { closed: true, nodes: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ({ x: x + a * R, y: y + b * R, ix: 0, iy: 0, ox: 0, oy: 0 })) };
}
// face-unit centres of the parts (eyeL, eyeR, browL, browR, mouth, nose, centre)
export function kitAnchors(F: FKFrame): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const P of F.parts) {
    const b = boxOfB(P.draws.map((d) => d.shape));
    if (!b) continue;
    const c: [number, number] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    if (P.part.kind === "head") out.centre = c; else out[slotKey(P.part)] = c;
  }
  if (!out.centre) out.centre = [0, 0];
  return out;
}

// face warp (9.5): bend every drawn point of the frame. bulge: the middle swells (fisheye, - pinches);
// taper: the top widens (- narrows); bend: the face curves sideways like a banana. R = the face radius.
export function warpFrame(F: FKFrame, R: number, w: { bulge: number; taper: number; bend: number }): FKFrame {
  if (!w.bulge && !w.taper && !w.bend) return F;
  const f = (p: P): P => {
    let [x, y] = p;
    const u = x / R, v = y / R;
    if (w.bulge) { const r2 = Math.min(1.5, u * u + v * v), k = 1 + w.bulge * Math.max(0, 1 - r2) * 0.6; x *= k; y *= k; }
    if (w.taper) x *= 1 - w.taper * 0.5 * (y / R);
    if (w.bend) x += w.bend * R * 0.35 * (y / R) * (y / R);
    return [x, y];
  };
  const wb = (b: Bez): Bez => ({ start: f(b.start), segs: b.segs.map((s) => [f(s[0]), f(s[1]), f(s[2])] as Seg), closed: b.closed });
  return {
    ...F, clip: F.clip ? wb(F.clip) : F.clip,
    parts: F.parts.map((P0) => ({ ...P0, draws: P0.draws.map((d) => ({ ...d, shape: wb(d.shape) })), marks: P0.marks.map((m) => ({ ...m, shape: wb(m.shape) })), anchors: Object.fromEntries(Object.entries(P0.anchors).map(([k, b]) => [k, wb(b)])) }))
  };
}
