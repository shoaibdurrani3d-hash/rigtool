// Face Kit at a frame: pose blend -> path keyframes -> lids (hinge rotation, close,
// padded so they never open a gap) -> look -> brow straight/curve -> marks -> draw.
import type { FaceKitLayer, FKLayerDef, FKPart, FKStyle } from "../engine/types";
import { easeU } from "../engine/keys";
import { trackAt } from "../engine/tracks";
import { addFlat, affB, alignTo, bbox, mapB, mixB, pointAt, resampleB, subdivideTo, traceB, type Bez, type P } from "./bez";

// ------------------------------------------------------------ controls
const tv = (L: FaceKitLayer, k: string, t: number, d = 0) => (L.tracks[k]?.length ? trackAt(L, k, t) : d);
export const ctl = tv;

// ------------------------------------------------------------ canonical (matched) poses per layer
const CANON = new WeakMap<object, { q: number; rest: string; poses: Record<string, Bez> }>();
export function canonical(l: FKLayerDef, part: FKPart): Record<string, Bez> {
  const c = CANON.get(l.poses);
  if (c && c.q === l.quality && c.rest === part.rest) return c.poses;
  const names = Object.keys(l.poses);
  const rest0 = l.poses[part.rest] || l.poses[names[0]];
  const n = Math.max(...names.map((k) => l.poses[k].segs.length));
  const rest = subdivideTo(rest0, n);
  const q = Math.max(1, Math.min(5, Math.round(l.quality || 1)));
  const out: Record<string, Bez> = {};
  for (const k of names) {
    let b = alignTo(rest, subdivideTo(l.poses[k], n));
    if (q > 1) b = resampleB(b, n * q * (b.closed ? 2 : 1));
    out[k] = b;
  }
  CANON.set(l.poses, { q: l.quality, rest: part.rest, poses: out });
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
export function layerShape(L: FaceKitLayer, part: FKPart, l: FKLayerDef, t: number, fps: number): Bez | null {
  const C = canonical(l, part), ps = poseAt(L, part, t, fps);
  const a = C[ps.a] || C[part.rest], b = C[ps.b] || a;
  if (!a) return null;
  let s = mixB(a, b, ps.f);
  // path keyframes: point offsets, eased between keys
  const pk = l.pathKeys;
  if (pk?.length) {
    let j = -1;
    for (let i = 0; i < pk.length; i++) if (pk[i].t <= t + 1e-6) j = i;
    if (j < 0) s = addFlat(s, pk[0].d);
    else if (j === pk.length - 1) s = addFlat(s, pk[j].d);
    else {
      const k0 = pk[j], k1 = pk[j + 1], u = easeU(k1.ease || "smooth", (t - k0.t) / Math.max(1e-6, k1.t - k0.t));
      if (k0.d.length === k1.d.length) s = addFlat(s, k0.d.map((v, i) => v + (k1.d[i] - v) * u));
    }
  }
  return s;
}

// ------------------------------------------------------------ auto blink
function rnd(seed: number) { let x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); }
export function blinkAmount(L: FaceKitLayer, t: number, fps: number): number {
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
export interface FKDraw { part: FKPart; layer: FKLayerDef; shape: Bez; style: FKStyle; op: number; base: Bez; mat: M }
// 2D affine [a b c d e f]: (x, y) -> (a x + c y + e, b x + d y + f)
export type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
export const mMul = (A: M, B: M): M => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const mT = (x: number, y: number): M => [1, 0, 0, 1, x, y];
const mRot = (c: P, deg: number): M => { if (!deg) return I; const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a); return [co, si, -si, co, c[0] - c[0] * co + c[1] * si, c[1] - c[0] * si - c[1] * co]; };
const mScale = (c: P, kx: number, ky = kx): M => [kx, 0, 0, ky, c[0] - c[0] * kx, c[1] - c[1] * ky];
export const mInv = (m: M): M => { const det = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]; };
export const mApply = (m: M, p: P): P => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export interface FKFrame { parts: { part: FKPart; draws: FKDraw[]; marks: { shape: Bez; style: FKStyle }[]; anchors: Record<string, Bez> }[] }
// lids reach well past the eye (hidden by the clip) so rotating / closing never opens a gap
function pad(b: Bez, up: boolean, h: number): Bez {
  const B = bbox([b]), edge = up ? B.y1 : B.y0, span = Math.max(1, B.h);
  return mapB(b, ([x, y]) => {
    const w = up ? (edge - y) / span : (y - edge) / span;           // 0 at the working edge, 1 at the far side
    const k = Math.max(0, Math.min(1, w * 1.6 - 0.25));
    return [B.cx + (x - B.cx) * (1 + 0.45 * k), y + (up ? -1 : 1) * h * k];
  });
}
export function kitFrame(L: FaceKitLayer, t: number, fps: number): FKFrame {
  const out: FKFrame = { parts: [] };
  const lookX = tv(L, "fk.look.x", t), lookY = tv(L, "fk.look.y", t), turn = tv(L, "fk.head.turn", t);
  const blink = blinkAmount(L, t, fps);
  for (const part of L.parts) {
    if (!part.visible) continue;
    const id = "fk." + part.id + ".";
    const base: Record<string, Bez> = {};                // posed + path keyframes (what you edit)
    for (const l of part.layers) { const s = layerShape(L, part, l, t, fps); if (s) base[l.role] = s; }
    const shapes: Record<string, Bez> = { ...base };     // + non-linear touches (lid padding, brow bend)
    const pre: Record<string, M> = {};                   // + moves that are affine (look, lid hinge / close)
    const ball = base.ball ? bbox([base.ball]) : null;
    // ---- eyes: look, lids
    if (part.kind === "eye" && ball) {
      const cor = base.cornea ? bbox([base.cornea]) : null;
      const mx = cor ? Math.max(0, ball.w / 2 - cor.w / 2) * 0.85 : 0, my = cor ? Math.max(0, ball.h / 2 - cor.h / 2) * 0.8 : 0;
      for (const r of ["cornea", "pupil", "shine"]) if (base[r]) pre[r] = mT(lookX * mx, lookY * my);
      if (base.lid) {
        const lb = bbox([base.lid]), piv = (part.layers.find((q) => q.role === "lid")?.pivot) || [lb.cx, lb.y1];
        const close = Math.max(tv(L, id + "close", t), blink), rot = tv(L, id + "lid.rot", t);
        const moveDown = close * (ball.y1 - lb.y1 - Math.max(2, ball.h * 0.06));      // closed: the lid line rests just inside the eye
        pre.lid = mMul(mT(0, moveDown), mRot([piv[0], lb.y1], rot));
        if (base.lidShadow) pre.lidShadow = pre.lid;
        shapes.lid = pad(base.lid, true, ball.h * 1.2);
      }
      if (base.lower) {
        const ob = bbox([base.lower]), rise = tv(L, id + "lower", t), rot = tv(L, id + "lower.rot", t);
        pre.lower = mMul(mT(0, -rise * Math.max(0, ob.y0 - (ball.y0 + ball.h * 0.35))), mRot([ob.cx, ob.y0], rot));
        shapes.lower = pad(base.lower, false, ball.h * 1.2);
      }
    }
    // ---- brows: straight <-> drawn curve, extra arch up / down, where the peak sits
    if (part.kind === "brow") {
      const smooth = tv(L, id + "smooth", t, 1), curve = tv(L, id + "curve", t), peak = tv(L, id + "peak", t);
      const ref = base.browBack || base.browFront;                     // one frame for both strokes so they stay together
      if (ref && (smooth !== 1 || curve || peak)) { const A = ref.start, B = ref.segs[ref.segs.length - 1][2]; for (const r of ["browBack", "browFront"]) if (base[r]) shapes[r] = browShape(resampleB(base[r], 8), smooth, curve, peak, part.side, A, B); }
    }
    // ---- part transform (+ simple head turn), then per-layer transforms (all keyable)
    const all = bbox(Object.values(base));
    const pc: P = [all.cx, all.cy];
    const depth = part.kind === "nose" ? 1.3 : part.kind === "head" ? 0 : 1;
    const dx = tv(L, id + "x", t) + turn * L.radius * 0.32 * depth, dy = tv(L, id + "y", t), pr = tv(L, id + "rot", t), ps = tv(L, id + "scale", t, 1);
    const sx = part.kind === "head" ? 1 : 1 - Math.abs(turn) * 0.18 * (part.side === (turn > 0 ? "L" : "R") ? 1.6 : 0.6);
    const PM = mMul(mT(dx, dy), mMul(mScale(pc, ps * sx, ps), mRot(pc, pr)));
    const draws: FKDraw[] = [];
    for (const l of part.layers) {
      const s0 = shapes[l.role];
      if (!s0 || !l.visible) continue;
      const k = id + l.id + ".";
      const B = bbox([base[l.role]]), c: P = l.role === "lid" ? [B.cx, B.y1] : l.role === "lower" ? [B.cx, B.y0] : [B.cx, B.cy];
      const LM = mMul(mT(tv(L, k + "x", t), tv(L, k + "y", t)), mMul(mScale(c, tv(L, k + "scale", t, 1)), mRot(c, tv(L, k + "rot", t))));
      const mat = mMul(PM, mMul(LM, pre[l.role] || I));
      draws.push({ part, layer: l, shape: affB(s0, mat), style: l.style, op: Math.max(0, Math.min(1, tv(L, k + "op", t, 1))), base: base[l.role], mat });
    }
    const anchors: Record<string, Bez> = {};
    for (const d of draws) anchors[d.layer.role] = d.shape;
    // ---- lip marks
    const marks: { shape: Bez; style: FKStyle }[] = [];
    if (part.kind === "mouth" && part.marks && anchors.lip) marks.push(...lipMarks(L, part, anchors.lip, t));
    out.parts.push({ part, draws, marks, anchors });
  }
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
  if ((what === "fill" || what === "both") && st.fill && b.closed) { ctx.fillStyle = st.fill; ctx.fill(); }
  if ((what === "stroke" || what === "both") && st.stroke && st.width > 0) { ctx.strokeStyle = st.stroke; ctx.lineWidth = st.width; ctx.lineCap = st.cap; ctx.lineJoin = st.join; ctx.stroke(); }
  ctx.restore();
}
export function drawKit(ctx: CanvasRenderingContext2D, F: FKFrame) {
  const order = ["head", "other", "eye", "brow", "nose", "mouth"];
  for (const P of F.parts.slice().sort((a, b) => order.indexOf(a.part.kind) - order.indexOf(b.part.kind))) {
    const byRole: Record<string, FKDraw> = {};
    for (const d of P.draws) byRole[d.layer.role] = d;
    const clipChain = (d: FKDraw): Bez[] => { const out: Bez[] = []; let c = d.layer.clip, guard = 0; while (c && byRole[c] && guard++ < 5) { out.push(byRole[c].shape); c = byRole[c].layer.clip; } return out; };
    const isTarget = (d: FKDraw) => P.draws.some((q) => q.layer.clip === d.layer.role);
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
  }
}
export function kitHitPath(x: number, y: number, s: number, r: number) {
  const R = r * 1.05 * s;
  return { closed: true, nodes: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ({ x: x + a * R, y: y + b * R, ix: 0, iy: 0, ox: 0, oy: 0 })) };
}
