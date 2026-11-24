// Poses a custom rig: library pose -> 3D joints -> per-part screen transforms.
// Rigid parts follow one bone with a 2D affine (rotation + foreshortening along
// the bone, width from how the art plane faces the camera). Bend parts follow a
// smooth curve through a whole limb (true vector bending, no mesh).
import { SR, type CharType, type Pose } from "../core/sr";
import type { Projected, Projector, V3 } from "../engine/camera";
import type { RigArt, RigLayer, RigPart, RigView } from "../engine/types";
import { frontWeight, frontYaw, lerpAngle } from "../engine/skeleton3d";
import type { P2, VNode, VPath } from "../vector/geom";
import { BONE, itemPoints, waistOf, WAIST_AT } from "./bones";
import { apply3D, has3D, RIG_NAMES } from "../engine/pose3d";
import type { Mat } from "./svg";

const D2R = Math.PI / 180;
const d2 = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const avg = (...v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

// ------------------------------------------------------------ views
export const viewAngle = (a: RigArt) => a.angle ?? (a.view === "side" ? 90 : 0);
export function allViews(r: RigLayer): RigView[] {
  return [{ art: r.art, parts: r.parts, joints: r.joints }, ...(r.views || [])];
}
// the view nearest to the front measures the body (proportions, shoulder width)
function baseView(r: RigLayer): RigView {
  return allViews(r).reduce((b, v) => (viewAngle(v.art) < viewAngle(b.art) ? v : b));
}
export const asView = (r: RigLayer, v: RigView): RigLayer => (v.parts === r.parts ? r : { ...r, art: v.art, parts: v.parts, joints: v.joints });
// which drawing to show: va = direction the camera sees the character from
// (0 front, +90 its left side = a side view facing right, 180 back, <0 mirrored)
export function chooseView(r: RigLayer, va: number): RigView {
  const vs = allViews(r);
  if (vs.length === 1) return vs[0];
  const a = Math.abs(((va + 540) % 360) - 180);
  return vs.reduce((b, v) => (Math.abs(viewAngle(v.art) - a) < Math.abs(viewAngle(b.art) - a) - 1e-6 ? v : b));
}
export function groundOf(parts: RigPart[], fallback: number): number {
  let all = -Infinity;
  for (const p of parts) {
    if (p.visible === false) continue;
    let sw = 0;
    for (const it of p.items) if (it.kind === "vector") for (const a of it.appearance.items) if (a.kind === "stroke" && a.on) sw = Math.max(sw, a.width / 2);
    for (const q of itemPoints(p.items)) all = Math.max(all, q[1] + sw);
  }
  return isFinite(all) ? all : fallback;
}

export interface RigMetrics { P: CharType; sole: number; sw: number; hw: number; hand: number; groundArt: number }
const metricsCache = new WeakMap<object, RigMetrics>();
// proportions of the custom character, measured from its pivots (art units)
export function rigMetrics(rig: RigLayer): RigMetrics {
  const bv = baseView(rig);
  const r = { ...rig, art: bv.art, parts: bv.parts, joints: bv.joints };
  const key = r.joints;
  const hit = metricsCache.get(key) as (RigMetrics & { parts?: unknown; view?: string }) | undefined;
  if (hit && hit.parts === r.parts && hit.view === r.art.view + viewAngle(r.art)) return hit;
  const J = r.joints, man = SR.CHAR_TYPES.man;
  const spine = Math.max(1, d2(J.hip, J.chest));
  const P: CharType = {
    ...man, label: r.name,
    spine, neck: Math.max(0.5, d2(J.chest, J.neck)), headR: Math.max(1, d2(J.neck, J.headTop) / 2),
    ua: Math.max(1, avg(d2(J.shoulderR, J.elbowR), d2(J.shoulderL, J.elbowL))),
    la: Math.max(1, avg(d2(J.elbowR, J.wristR), d2(J.elbowL, J.wristL))),
    ul: Math.max(1, avg(d2(J.hipR, J.kneeR), d2(J.hipL, J.kneeL))),
    ll: Math.max(1, avg(d2(J.kneeR, J.ankleR), d2(J.kneeL, J.ankleL))),
    foot: 1, stroke: 0
  };
  P.foot = Math.max(P.ll * 0.2, avg(d2(J.ankleR, J.toeR), d2(J.ankleL, J.toeL)));
  // how far the art reaches below the ankles (shoe soles): keeps feet on the ground
  let low = -Infinity, all = -Infinity;
  for (const p of r.parts) {
    if (p.visible === false) continue;
    // half the thickest stroke reaches below the outline
    let sw = 0;
    for (const it of p.items) if (it.kind === "vector") for (const a of it.appearance.items) if (a.kind === "stroke" && a.on) sw = Math.max(sw, a.width / 2);
    const pts = itemPoints(p.items);
    for (const q of pts) { all = Math.max(all, q[1] + sw); if (/^(FOOT|LEG)_/.test(p.bone) || (r.skeleton && /^(foot|leg)/i.test(p.name))) low = Math.max(low, q[1] + sw); }
  }
  const ankleY = avg(J.ankleR[1], J.ankleL[1]);
  const sole = isFinite(low) ? Math.max(0, low - ankleY) : 0;
  const front = viewAngle(r.art) === 0;
  const sw = front ? Math.abs(J.shoulderL[0] - J.shoulderR[0]) / 2 : spine * 0.2;
  const hw = front ? Math.abs(J.hipL[0] - J.hipR[0]) / 2 : spine * 0.1;
  const hand = Math.max(1, avg(d2(J.wristR, J.handR), d2(J.wristL, J.handL)));
  const m: RigMetrics = { P, sole, sw, hw, hand, groundArt: isFinite(all) ? all : J.ankleR[1] };
  Object.assign(m, { parts: r.parts, view: r.art.view + viewAngle(r.art) });
  metricsCache.set(key, m);
  return m;
}

// how far a limb point may reach toward the body centre line (off = distance of its pivot from the centre): free up to 10%
// of the way in, then eased so it never gets closer than 70% of the way out (a hand never crosses the centre line)
export function easeInward(d: number, off: number): number {
  if (d <= 0) return d;
  const a = off * 0.1, m = off * 0.3;
  return d <= a ? d : a + (m - a) * Math.tanh((d - a) / (m - a));
}
export const LOWER_LEAN: number = 0.45;      // 14M: share of the library's spine lean the lower torso (hips -> waist) takes; the upper torso takes all of it
export interface RigPlace { x: number; y: number; z: number; yaw: number; scale: number; flip?: boolean }
export interface RigSkeleton { j: Record<string, V3>; forward: V3; left: V3; flat: boolean; wf: number }

// world joints for a pose (same conventions as the stick figure's solve3D, plus
// shoulder / hip offsets so the arms and legs hang where the art has them)
export function rigSkeleton(r: RigLayer, pose: Pose, place: RigPlace, flat: boolean, tv?: (k: string) => number, tracks?: Record<string, unknown[]>): RigSkeleton {
  const M = rigMetrics(r);
  const sol = SR.solve(pose, M.P, { headScale: 1, stroke: M.sole * 2 });
  const wf = flat ? 1 : Math.max(0, Math.min(1, frontWeight(pose)));
  const yawDeg = flat ? place.yaw : lerpAngle(place.yaw, frontYaw(place.yaw), wf);
  const yaw = yawDeg * D2R;
  const F: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const Lt: V3 = flat ? F : [Math.sin(yaw), 0, -Math.cos(yaw)];
  const sc = place.scale;
  const rot = (v: P2, deg: number): P2 => { const a = deg * D2R, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
  const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k];
  const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
  const norm = (v: P2): P2 => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  // 14J: two-bone spine. The library's spine value turns the whole spine as one straight line (exactly as before); a forward bend
  // (track "spine.bend", degrees) and the upper torso's small lag (pose.sl) bend it at the waist: lower bone 40 %, upper bone 100 %
  const bend = (tv && tv("spine.bend")) || 0, lag = typeof pose.sl === "number" ? pose.sl : 0;
  const pt: Record<string, P2> = { ...sol.pts };
  let upA = sol.s, waist: P2;
  {
    const sq = sol.sq || [100, 100], d = (a: number): P2 => [Math.sin(a * D2R), -Math.cos(a * D2R)];
    const W = (v: P2): P2 => rot([v[0] * (sq[0] / 100), v[1] * (sq[1] / 100)], sol.b);
    // 14M: the library's lean goes to the UPPER torso (chest, shoulders, arms, head); the lower torso (hips -> waist) takes only a smaller share
    const a1 = LOWER_LEAN * sol.s + WAIST_AT * bend, a2 = sol.s + lag + bend, L = M.P.spine;
    waist = add(sol.pts.hip, W(d(a1)), L * WAIST_AT);
    if (bend || lag || LOWER_LEAN !== 1) {
      const wOld = add(sol.pts.hip, W(d(sol.s + WAIST_AT * bend)), L * WAIST_AT), R = a2 - sol.s;      // the waist the straight spine would have
      const chest2 = bend || lag ? add(waist, W(d(a2)), L * (1 - WAIST_AT)) : add(sol.pts.chest, sub(waist, wOld));
      const mv = (q: P2): P2 => add(chest2, rot(sub(q, sol.pts.chest), R));
      for (const k of ["neckTop", "headC", "elbowR", "handR", "elbowL", "handL"]) pt[k] = mv(sol.pts[k]);
      pt.chest = chest2; upA = a2;
    }
  }
  const headTop = add(pt.neckTop, sub(pt.headC, pt.neckTop), 2);
  const hip = pt.hip;
  const src: Record<string, [P2, number, number]> = {};   // 2D point, lateral offset, offset angle
  const upAng = sol.b + upA;
  src.hip = [hip, 0, 0]; src.chest = [pt.chest, 0, 0]; src.neck = [pt.neckTop, 0, 0]; src.headTop = [headTop, 0, 0]; src.waist = [waist, 0, 0];
  src.pelvis = [add(hip, rot([0, -1], sol.b + WAIST_AT * bend), M.P.spine * 0.4), 0, 0];
  for (const s of ["R", "L"] as const) {
    const o = s === "R" ? -1 : 1;
    const wr = pt["hand" + s], el = pt["elbow" + s];
    const SW = M.sw + (r.spacing?.arms || 0), HW = M.hw + (r.spacing?.legs || 0);
    // wide-shouldered art (14G): the arms start at the art's own shoulder pivots, and the library's swing across the
    // body (a hand reaching past the centre line) is eased so it stays on its own side. Stick figures (SW = 0) are untouched.
    const ease = (p: P2, from: P2, off: number, deg: number): P2 => {
      if (off < 1e-6 || wf <= 0) return p;
      const a = deg * D2R, lat: P2 = [Math.cos(a), Math.sin(a)];
      const d = (p[0] - from[0]) * lat[0] + (p[1] - from[1]) * lat[1], inward = -o * d;
      const e = easeInward(inward, off);
      if (e === inward) return p;
      const dd = (-o * e - d) * wf;
      return [p[0] + lat[0] * dd, p[1] + lat[1] * dd];
    };
    const wr2 = ease(wr, pt.chest, SW, upAng), el2 = ease(el, pt.chest, SW, upAng);
    src["shoulder" + s] = [pt.chest, o * SW, upAng];
    src["elbow" + s] = [el2, o * SW, upAng];
    src["wrist" + s] = [wr2, o * SW, upAng];
    src["hand" + s] = [ease(add(wr, norm(sub(wr, el)), M.hand), pt.chest, SW, upAng), o * SW, upAng];
    src["hip" + s] = [hip, o * HW, sol.b];
    src["knee" + s] = [pt["knee" + s], o * HW, sol.b];
    src["ankle" + s] = [pt["ankle" + s], o * HW, sol.b];
    src["toe" + s] = [pt["toe" + s], o * HW, sol.b];
  }
  const j: Record<string, V3> = {};
  for (const k of Object.keys(src)) {
    const [[x2, y2], o, ang] = src[k];
    const a = x2 * (1 - wf), b = x2 * wf;
    let ox = 0, oy = 0, oz = 0;
    if (o) {
      // side part of the offset leaves the pose plane; front part rotates with the body in it
      const ca = Math.cos(ang * D2R), sa = Math.sin(ang * D2R);
      const lx = (1 - wf) + wf * ca;
      ox = o * lx * Lt[0]; oz = o * lx * Lt[2]; oy = o * wf * sa;
      if (flat) { ox = o * ca * F[0]; oz = o * ca * F[2]; oy = o * sa; }
    }
    j[k] = [place.x + (a * F[0] + b * Lt[0] + ox) * sc, place.y + (y2 + oy) * sc, place.z + (a * F[2] + b * Lt[2] + oz) * sc];
  }
  if (tv && has3D(tracks)) apply3D(j, [(1 - wf) * F[0] + wf * Lt[0], 0, (1 - wf) * F[2] + wf * Lt[2]], RIG_NAMES, tv, sc);
  return { j, forward: F, left: Lt, flat, wf: flat ? (frontWeight(pose) > 0.5 ? 1 : 0) : wf };
}

// ------------------------------------------------------------ transforms
export type Aff = Mat;   // screen = [a c e; b d f] * art
export const affApply = (m: Aff, x: number, y: number): P2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const affMul = (m: Aff, n: Aff): Aff => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const affScale = (m: Aff) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

// art bone A->B mapped onto screen A'->B'; k = screen px per art unit across the bone (signed)
export function boneAffine(A: P2, B: P2, As: P2, Bs: P2, k: number): Aff {
  const L = d2(A, B) || 1;
  const u: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v: P2 = [-u[1], u[0]];
  let dx = Bs[0] - As[0], dy = Bs[1] - As[1];
  let ls = Math.hypot(dx, dy);
  if (ls < 1e-6) { dx = u[0] * 1e-6; dy = u[1] * 1e-6; ls = 1e-6; }
  const us: P2 = [dx / ls, dy / ls], vs: P2 = [-us[1], us[0]];
  // M = (Bs-As)/L * u^T + k * vs * v^T
  const a = (dx / L) * u[0] + k * vs[0] * v[0], c = (dx / L) * u[1] + k * vs[0] * v[1];
  const b = (dy / L) * u[0] + k * vs[1] * v[0], d = (dy / L) * u[1] + k * vs[1] * v[1];
  return [a, b, c, d, As[0] - (a * A[0] + c * A[1]), As[1] - (b * A[0] + d * A[1])];
}

// ------------------------------------------------------------ bending
interface Chain { rest: P2[]; restLen: number[]; total: number }
function chainOf(pts: P2[]): Chain {
  const restLen = [0];
  for (let i = 1; i < pts.length; i++) restLen.push(restLen[i - 1] + d2(pts[i - 1], pts[i]));
  return { rest: pts, restLen, total: restLen[restLen.length - 1] || 1 };
}
// art point -> (arc fraction along the rest chain, signed distance from it)
export function chainParam(c: Chain, p: P2): [number, number] {
  let best = Infinity, bs = 0, bb = 0;
  const n = c.rest.length;
  for (let i = 0; i < n - 1; i++) {
    const a = c.rest[i], b = c.rest[i + 1], L = d2(a, b) || 1e-9;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    let t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
    if (i > 0) t = Math.max(0, t);
    if (i < n - 2) t = Math.min(L, t);
    const qx = a[0] + ux * t, qy = a[1] + uy * t, dd = Math.hypot(p[0] - qx, p[1] - qy);
    if (dd < best - 1e-9) { best = dd; bs = c.restLen[i] + t; bb = (p[0] - qx) * -uy + (p[1] - qy) * ux; }
  }
  return [bs / c.total, bb];
}
// a smooth posed curve through the limb, sampled by arc length
export interface Curve { pts: P2[]; cum: number[]; len: number }
function keepArmsOut(J: Record<string, Projected>, art: Record<string, P2>, fw: number) {
  if (!J.chest || !J.hip || !art.chest || !art.hip) return;
  const nrm = (v: P2): P2 => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  for (const s of ["R", "L"]) {
    const S0 = J["shoulder" + s], W0 = J["wrist" + s], aS = art["shoulder" + s], aW = art["wrist" + s];
    if (!S0 || !W0 || !aS || !aW) continue;
    const outA = Math.sign(aS[0] - art.chest[0]) || (s === "R" ? -1 : 1);
    const dA = nrm([art.hip[0] - art.chest[0], art.hip[1] - art.chest[1]]);
    const oA: P2 = [-dA[1] * Math.sign(-dA[1] * outA || 1) * Math.sign(outA), 0]; void oA;
    // angle of the arm away from the body's down axis, toward its own side (art, then screen)
    const ang = (v: P2, d: P2, out: number) => { const o: P2 = [d[1], -d[0]]; const sg = Math.sign(o[0]) === Math.sign(out) ? 1 : -1; return Math.atan2((v[0] * o[0] + v[1] * o[1]) * sg, v[0] * d[0] + v[1] * d[1]); };
    const artAng = ang([aW[0] - aS[0], aW[1] - aS[1]], dA, outA);
    if (artAng < 0.12) continue;                                   // drawn hanging straight: nothing to keep
    const d = nrm([J.hip.x - J.chest.x, J.hip.y - J.chest.y]), out = outA * (fw < 0 ? -1 : 1);
    const v: P2 = [W0.x - S0.x, W0.y - S0.y];
    if (v[0] * d[0] + v[1] * d[1] <= 0) continue;                  // raised arms are the pose's own
    const a = ang(v, d, out), want = artAng * 0.85;
    if (a >= want) continue;
    // turn elbow, wrist and hand about the shoulder, away from the body
    const o: P2 = [d[1], -d[0]], sg = Math.sign(o[0]) === Math.sign(out) ? 1 : -1;
    const sense = Math.sign(d[0] * o[1] * sg - d[1] * o[0] * sg) || 1, da = (want - a) * sense, c = Math.cos(da), si = Math.sin(da);
    for (const k of ["elbow" + s, "wrist" + s, "hand" + s]) {
      const q = J[k]; if (!q) continue;
      const x = q.x - S0.x, y = q.y - S0.y;
      J[k] = { ...q, x: S0.x + x * c - y * si, y: S0.y + x * si + y * c };
    }
  }
}
// the posed middle joint, put on the same side of the limb as in the drawing (screen space; k < 0 = drawn mirrored).
// A nearly straight drawing (less than ~4% bow) keeps the pose as it is.
export function bendLikeArt(A0: P2, A1: P2, A2: P2, P0: P2, P1: P2, P2: P2, k: number): P2 {
  const side = (a: P2, b: P2, c: P2) => (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0]);
  const La = d2(A0, A2) || 1, artSide = side(A0, A1, A2) / (La * La);
  if (Math.abs(artSide) < 0.04) return P1;
  const posed = side(P0, P1, P2);
  if (Math.sign(posed) * Math.sign(k) === Math.sign(artSide) || Math.abs(posed) < 1e-6) return P1;
  // mirror the elbow across the shoulder-wrist line
  const dx = P2[0] - P0[0], dy = P2[1] - P0[1], L2 = dx * dx + dy * dy || 1;
  const t = ((P1[0] - P0[0]) * dx + (P1[1] - P0[1]) * dy) / L2, fx = P0[0] + dx * t, fy = P0[1] + dy * t;
  return [2 * fx - P1[0], 2 * fy - P1[1]];
}
export function limbCurve(J0: P2, J1: P2, J2: P2, bend: number): Curve {
  const mx = (J0[0] + J2[0]) / 2, my = (J0[1] + J2[1]) / 2;
  const through: P2 = [2 * J1[0] - mx, 2 * J1[1] - my];
  const C: P2 = [through[0] + (J1[0] - through[0]) * bend, through[1] + (J1[1] - through[1]) * bend];
  const N = 40, pts: P2[] = [], cum: number[] = [0];
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    pts.push([u * u * J0[0] + 2 * u * t * C[0] + t * t * J2[0], u * u * J0[1] + 2 * u * t * C[1] + t * t * J2[1]]);
    if (i) cum.push(cum[i - 1] + d2(pts[i - 1], pts[i]));
  }
  return { pts, cum, len: cum[N] || 1e-6 };
}
function curveAt(cv: Curve, f: number): { p: P2; t: P2 } {
  const n = cv.pts.length - 1;
  const tan = (i: number): P2 => { const a = cv.pts[Math.max(0, i)], b = cv.pts[Math.min(n, i + 1)]; const l = d2(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  if (f <= 0) { const t = tan(0); return { p: [cv.pts[0][0] + t[0] * f * cv.len, cv.pts[0][1] + t[1] * f * cv.len], t }; }
  if (f >= 1) { const t = tan(n - 1); return { p: [cv.pts[n][0] + t[0] * (f - 1) * cv.len, cv.pts[n][1] + t[1] * (f - 1) * cv.len], t }; }
  const s = f * cv.len;
  let i = 0;
  while (i < n - 1 && cv.cum[i + 1] < s) i++;
  const seg = cv.cum[i + 1] - cv.cum[i] || 1e-9, w = (s - cv.cum[i]) / seg;
  const a = cv.pts[i], b = cv.pts[i + 1];
  // smooth tangent: blend neighbouring segment directions
  const t0 = tan(i - 1), t1 = tan(i), t2 = tan(i + 1);
  const tx = w < 0.5 ? t0[0] * (0.5 - w) + t1[0] * (0.5 + w) : t1[0] * (1.5 - w) + t2[0] * (w - 0.5);
  const ty = w < 0.5 ? t0[1] * (0.5 - w) + t1[1] * (0.5 + w) : t1[1] * (1.5 - w) + t2[1] * (w - 0.5);
  const l = Math.hypot(tx, ty) || 1;
  return { p: [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w], t: [tx / l, ty / l] };
}
export function bendMapper(rest: P2[], curve: Curve, k: number): (x: number, y: number) => P2 {
  const c = chainOf(rest);
  return (x, y) => {
    const [f, b] = chainParam(c, [x, y]);
    const q = curveAt(curve, f);
    return [q.p[0] - q.t[1] * b * k, q.p[1] + q.t[0] * b * k];
  };
}

// split long Bezier segments so bending stays smooth (cached per path)
const subCache = new WeakMap<VPath, Map<number, VPath>>();
export function subdivide(p: VPath, maxLen: number): VPath {
  let m = subCache.get(p);
  const key = Math.round(maxLen * 10);
  if (m && m.has(key)) return m.get(key)!;
  const out: VNode[] = [];
  const n = p.nodes.length, segs = p.closed ? n : n - 1;
  if (n < 2) return p;
  const first = { ...p.nodes[0] };
  out.push(first);
  for (let i = 0; i < segs; i++) {
    const a = p.nodes[i], b = p.nodes[(i + 1) % n];
    const P0: P2 = [a.x, a.y], P1: P2 = [a.x + a.ox, a.y + a.oy], P2_: P2 = [b.x + b.ix, b.y + b.iy], P3: P2 = [b.x, b.y];
    const approx = d2(P0, P1) + d2(P1, P2_) + d2(P2_, P3);
    const k = Math.max(1, Math.min(24, Math.ceil(approx / maxLen)));
    // split the cubic into k equal-parameter pieces
    let q0 = P0, q1 = P1, q2 = P2_;
    const q3 = P3;
    let prev = out[out.length - 1];
    for (let s = 0; s < k; s++) {
      const t = 1 / (k - s);
      const lerp = (A: P2, B: P2): P2 => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      const ab = lerp(q0, q1), bc = lerp(q1, q2), cd = lerp(q2, q3), abc = lerp(ab, bc), bcd = lerp(bc, cd), m0 = lerp(abc, bcd);
      prev.ox = ab[0] - q0[0]; prev.oy = ab[1] - q0[1];
      const last = s === k - 1;
      const nn: VNode = { x: m0[0], y: m0[1], ix: abc[0] - m0[0], iy: abc[1] - m0[1], ox: 0, oy: 0, smooth: last ? b.smooth : true };
      if (last && p.closed && i === segs - 1) { first.ix = abc[0] - first.x; first.iy = abc[1] - first.y; }
      else { out.push(nn); prev = nn; }
      q0 = m0; q1 = bcd; q2 = cd;
    }
  }
  const res: VPath = { closed: p.closed, nodes: out };
  if (!m) { m = new Map(); subCache.set(p, m); }
  m.set(key, res);
  return res;
}
export function mapPathFn(p: VPath, f: (x: number, y: number) => P2): VPath {
  return {
    closed: p.closed, nodes: p.nodes.map((n) => {
      const [x, y] = f(n.x, n.y), [ix, iy] = f(n.x + n.ix, n.y + n.iy), [ox, oy] = f(n.x + n.ox, n.y + n.oy);
      return { x, y, ix: ix - x, iy: iy - y, ox: ox - x, oy: oy - y, smooth: n.smooth };
    })
  };
}

// ------------------------------------------------------------ a whole frame
export interface PosedPart { part: RigPart; aff: Aff; map?: (x: number, y: number) => P2; scale: number; card?: import("../engine/cards3d").CardInfo }      // card (14P): the part is a flat card in 3D (cards3d.ts); map / aff are its projection (screen)
export interface PosedRig { parts: PosedPart[]; J: Record<string, Projected> }

export function poseRig(r: RigLayer, sk: RigSkeleton, cam: Projector, rotateFlat: boolean, scaleOf?: (bone: string) => number | [number, number]): PosedRig | null {
  const J: Record<string, Projected> = {};
  for (const k of Object.keys(sk.j)) { const p = cam.project(sk.j[k]); if (!p) return null; J[k] = p; }
  const A = r.joints;
  const art: Record<string, P2> = { ...A, waist: waistOf(A), pelvis: [A.hip[0] + (A.chest[0] - A.hip[0]) * 0.4, A.hip[1] + (A.chest[1] - A.hip[1]) * 0.4] };
  // feet: the library's rest foot is flat and points forward (front poses: the right
  // foot points to the character's right), so the art foot bone is levelled to match
  for (const s of ["R", "L"]) {
    const an = A["ankle" + s], len = Math.max(1, d2(an, A["toe" + s]));
    // (which way the toe points is the art's own: a shoe drawn pointing left stays a left-pointing shoe; forcing it
    // right mapped its heel to the front, so it pointed backwards)
    const drawn = Math.sign((A["toe" + s]?.[0] ?? an[0]) - an[0]);
    const dir = drawn || (sk.wf > 0.5 && s === "R" ? -1 : 1);
    art["toe" + s] = [an[0] + dir * len, an[1]];
  }
  // width factor: how the art plane faces the camera. The art's horizontal axis is
  // the character's left (front), forward (side), or in between for ¾ views.
  const va = viewAngle(r.art) * D2R, ca = Math.cos(va), sa = Math.sin(va);
  const ax: V3 = [ca * sk.left[0] + sa * sk.forward[0], ca * sk.left[1] + sa * sk.forward[1], ca * sk.left[2] + sa * sk.forward[2]];
  // 2.5D depth: parts with depth slide along the view's normal as the body turns
  const nrm: V3 = [ca * sk.forward[0] + sa * sk.left[0], 0, ca * sk.forward[2] + sa * sk.left[2]];
  const nx = sk.flat ? 0 : nrm[0] * cam.right[0] + nrm[2] * cam.right[2], ny = sk.flat ? 0 : nrm[0] * cam.down[0] + nrm[2] * cam.down[2];
  let fw = ax[0] * cam.right[0] + ax[1] * cam.right[1] + ax[2] * cam.right[2];
  if (sk.flat || rotateFlat) fw = fw < 0 ? -1 : 1;
  else fw = (fw < 0 ? -1 : 1) * Math.max(0.3, Math.abs(fw));
  const sc = r.scale;
  const out: PosedPart[] = [];
  const pj = (k: string): P2 => [J[k].x, J[k].y];
  // rubber-hose arms hang outside the body like the drawing: a hanging arm tucked closer to the body than ~85% of
  // its drawn angle swings out to it (a round body's arms otherwise lie across the belly)
  if (r.parts.some((q) => /^ARM_[RL]$/.test(q.bone) && q.mode === "bend")) keepArmsOut(J, art, fw);
  for (const part of r.parts) {
    if (part.visible === false) continue;
    const bd = BONE[part.bone] || BONE.TORSO;
    // a shoe drawn pointing left: its bone runs left, and turning it to point forward must mirror it (not turn it
    // over, which would put its sole on top)
    // (the sole, the art's downward side, must stay under the foot on screen: flip when the art toe and the posed toe
    // point to opposite sides, after the body's own mirror)
    let flipFoot = 1;
    if (/^ankle/.test(bd.a) && art[bd.b] && J[bd.b]) {
      const ux = art[bd.b][0] - art[bd.a][0], sx = J[bd.b].x - J[bd.a].x;
      if (Math.abs(sx) > 1e-3 && Math.abs(ux) > 1e-3 && Math.sign(ux) * Math.sign(fw) * Math.sign(sx) < 0) flipFoot = -1;
    }
    const k = J[bd.a].s * sc * fw * flipFoot;
    const dep = part.depth ? part.depth * J[bd.a].s * sc : 0;
    const shift = (m: Aff): Aff => (dep ? [m[0], m[1], m[2], m[3], m[4] + nx * dep, m[5] + ny * dep] : m);
    if (bd.chain && part.mode === "bend") {
      const [a, b, c] = bd.chain;
      // rubber-hose arms bend the way they are drawn: an arm drawn as an arc bowing outward keeps bowing outward
      // (an elbow posed to the other side would turn the drawing into an S with a kink: an "inverted elbow")
      let pb = pj(b);
      if (/^ARM/.test(part.bone)) pb = bendLikeArt(art[a], art[b], art[c], pj(a), pb, pj(c), k);
      const cv = limbCurve(pj(a), pb, pj(c), r.bend);
      const bm = bendMapper([art[a], art[b], art[c]], cv, k);
      const map = dep ? (x: number, y: number): P2 => { const q = bm(x, y); return [q[0] + nx * dep, q[1] + ny * dep]; } : bm;
      out.push({ part, aff: shift(boneAffine(art[a], art[c], pj(a), pj(c), k)), map, scale: Math.abs(k) });
    } else {
      // rigid: a chain bone used rigidly follows its first segment
      const b = bd.chain ? bd.chain[1] : bd.b;
      let aff = shift(boneAffine(art[bd.a], art[b], pj(bd.a), pj(b), k));
      const sc2 = scaleOf ? scaleOf(bd.id) : 1, [sx2, sy2] = typeof sc2 === "number" ? [sc2, sc2] : sc2;
      if (Math.abs(sx2 - 1) > 1e-4 || Math.abs(sy2 - 1) > 1e-4) { const A0 = art[bd.a]; aff = affMul(aff, [sx2, 0, 0, sy2, A0[0] * (1 - sx2), A0[1] * (1 - sy2)]); }   // about the joint (head: the neck)
      out.push({ part, aff, scale: affScale(aff) });
    }
  }
  // limbs re-layer when the other side comes nearer to the camera
  const near = (s: string) => J["shoulder" + s].depth + J["hip" + s].depth;
  const dz = near("R") - near("L");
  const vAng = viewAngle(r.art);
  const artNear = vAng > 1 && vAng < 179 ? "L" : sideOrder(r.parts);
  const nowNear = Math.abs(dz) < 1e-3 * Math.abs(near("R")) ? artNear : dz < 0 ? "R" : "L";
  if (artNear && nowNear !== artNear) return { parts: swapSides(out), J };
  return { parts: out, J };
}
function sideOrder(parts: RigPart[]): "R" | "L" | null {
  let r = 0, l = 0, nr = 0, nl = 0;
  parts.forEach((p, i) => { const s = BONE[p.bone]?.side; if (s === "R") { r += i; nr++; } else if (s === "L") { l += i; nl++; } });
  if (!nr || !nl) return null;
  return r / nr > l / nl ? "R" : "L";
}
function swapSides(list: PosedPart[]): PosedPart[] {
  const key = list.map((_, i) => i);
  const groups: Record<string, { R: number[]; L: number[] }> = {};
  list.forEach((pp, i) => {
    const bd = BONE[pp.part.bone];
    if (!bd || !bd.side) return;
    const g = (groups[bd.group] = groups[bd.group] || { R: [], L: [] });
    g[bd.side].push(i);
  });
  for (const g of Object.values(groups)) {
    const n = Math.min(g.R.length, g.L.length);
    for (let i = 0; i < n; i++) { key[g.R[i]] = g.L[i]; key[g.L[i]] = g.R[i]; }
  }
  return list.map((pp, i) => ({ pp, k: key[i], i })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.pp);
}

// rest (unposed) placement: the art exactly as drawn, standing on the ground
export function restAffine(r: RigLayer, place: RigPlace, cam: Projector): Aff | null {
  const o = cam.project([place.x, place.y, place.z]);
  const ox = cam.project([place.x + 100, place.y, place.z]), oy = cam.project([place.x, place.y + 100, place.z]);
  if (!o || !ox || !oy) return null;
  const s = (place.scale ?? r.scale) / 100;      // 14I: place.scale = layer.scale x the keyed root.scale
  const flip = (Math.cos(place.yaw * D2R) < -1e-6 && viewAngle(r.art) !== 0 && viewAngle(r.art) !== 180 ? -1 : 1) * (place.flip ? -1 : 1);
  const a = (ox.x - o.x) * s * flip, b = (ox.y - o.y) * s * flip, c = (oy.x - o.x) * s, d = (oy.y - o.y) * s;
  const ax = r.joints.hip[0], ay = groundOf(r.parts, r.joints.ankleR[1]);
  return [a, b, c, d, o.x - (a * ax + c * ay), o.y - (b * ax + d * ay)];
}
