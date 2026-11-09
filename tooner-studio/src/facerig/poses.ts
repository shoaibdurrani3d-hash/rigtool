// Poses for features you didn't draw poses for, built once at import from your
// drawing (on its dense, matched outline):
//   eyes   closed (collapses to its lid line), happy (crescent), angry (a straight
//          bevelled lid), sad, squint, wide - the eye SHAPE changes, no overlays
//   brows  angry / sad with a real elbow (a kink, not a soft bend), raise, lower
//   mouth  smile, frown, open (the jaw drops), wide, narrow - teeth and tongue follow
// A pose you drew yourself (eye_L--white__angry, brow_L__sad...) always wins.
import type { P2 } from "../vector/geom";
import type { FRPart, FRSub } from "../engine/types";
import type { VecItem } from "../rig/svg";
import { ptsOf, toPath } from "./morph";

type Pts = P2[];
const box = (all: Pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of all) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: Math.max(1, (x1 - x0) / 2), hh: Math.max(1, (y1 - y0) / 2) }; };
type Box = ReturnType<typeof box>;
const allPts = (subs: FRSub[]) => subs.flatMap((s) => s.items.flatMap((i) => i.paths.flatMap(ptsOf)));
const mapSub = (s: FRSub, f: (p: P2, closed: boolean, i: number, n: number, path: Pts) => P2): VecItem[] =>
  s.items.map((it) => ({ ...it, paths: it.paths.map((p) => { const pts = ptsOf(p); return toPath(pts.map((q, i) => f(q, p.closed, i, pts.length, pts)), p.closed); }) }));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (x: number) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };

// ---------------------------------------------------------------- eyes
function eyePose(name: string, B: Box, innerSgn: number, isWhite: boolean): ((p: P2) => P2) | null {
  const { cx, cy, hw, hh, y0, y1 } = B;
  const u = (x: number) => clamp((x - cx) / hw, -1, 1);
  const inner = (x: number) => clamp(((x - cx) / hw) * innerSgn * 0.5 + 0.5, 0, 1);   // 0 outer .. 1 inner corner
  switch (name) {
    case "closed": case "blink":
      if (!isWhite) return ([x, y]) => [cx + (x - cx) * 1.25, cy + hh * 0.15 + (y - cy) * 0.16];       // dots become a short bar
      return ([x]) => { const k = u(x); return [x, cy + hh * 0.42 - hh * 0.2 * (1 - k * k)]; };          // lids meet: a curved line
    case "happy":
      if (!isWhite) return ([x, y]) => { const k = clamp((x - cx) / hw, -1, 1); return [cx + (x - cx) * 1.3, cy - hh * 0.25 - hh * 0.35 * (1 - k * k) + (y - cy) * 0.2]; };
      return ([x, y]) => { const k = u(x), arc = cy + hh * 0.05 - hh * 0.55 * (1 - k * k); return [x, y > arc ? arc + (y - arc) * 0.12 : y]; };
    case "angry": {
      // a straight lid, low at the inner corner: everything above it is cut off (the bevel)
      const line = (x: number) => y0 + (y1 - y0) * (0.08 + 0.42 * inner(x));
      if (!isWhite) return ([x, y]) => [x, Math.max(y, line(x) + hh * 0.35)];
      return ([x, y]) => [x, Math.max(y, line(x))];
    }
    case "sad": {
      const line = (x: number) => y0 + (y1 - y0) * (0.08 + 0.36 * (1 - inner(x)));
      if (!isWhite) return ([x, y]) => [x, Math.max(y, line(x) + hh * 0.3)];
      return ([x, y]) => [x, Math.max(y, line(x))];
    }
    case "squint": {
      const low = (x: number) => { const k = u(x); return y1 - (y1 - y0) * 0.4 + hh * 0.12 * k * k; };
      return ([x, y]) => [x, Math.min(y, low(x))];
    }
    case "wide": return ([x, y]) => [cx + (x - cx) * 1.06, cy + (y - cy) * 1.18];
  }
  return null;
}
export const EYE_POSES = ["closed", "happy", "angry", "sad", "squint", "wide"];

// ---------------------------------------------------------------- brows
// offset along the brow (u: 0 inner end .. 1 outer end), piecewise linear = crisp elbow
function browOffset(name: string, u: number, H: number): number {
  const pw = (pts: [number, number][]) => { for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + (vb - va) * ((u - a) / (b - a)); } return pts[pts.length - 1][1]; };
  switch (name) {
    case "angry": return pw([[0, 0.62], [0.34, -0.06], [1, -0.32]]) * H;      // inner end dives, elbow, outer end up
    case "sad": return pw([[0, -0.5], [0.32, -0.18], [1, 0.22]]) * H;
    case "raise": return pw([[0, -0.42], [0.45, -0.55], [1, -0.4]]) * H;
    case "lower": return pw([[0, 0.25], [1, 0.18]]) * H;
  }
  return 0;
}
export const BROW_POSES = ["angry", "sad", "raise", "lower"];

// ---------------------------------------------------------------- mouth
// lower-lip points of a closed outline: the chain from the right corner back to the left
function lowerChain(pts: Pts): boolean[] {
  const n = pts.length, out = new Array(n).fill(false);
  let L = 0, R = 0;
  pts.forEach((q, i) => { if (q[0] < pts[L][0]) L = i; if (q[0] > pts[R][0]) R = i; });
  const a: number[] = [], b: number[] = [];
  for (let i = (L + 1) % n; i !== R; i = (i + 1) % n) a.push(i);
  for (let i = (R + 1) % n; i !== L; i = (i + 1) % n) b.push(i);
  const my = (ix: number[]) => (ix.length ? ix.reduce((s, i) => s + pts[i][1], 0) / ix.length : 0);
  for (const i of my(a) > my(b) + 1e-3 ? a : b) out[i] = true;
  return out;
}
function mouthPose(name: string, B: Box, x: number, y: number, lower: boolean, upper: boolean): P2 {
  const { cx, hw } = B, u = clamp((x - cx) / hw, -1.3, 1.3), prof = Math.pow(Math.max(0, 1 - Math.min(1, u * u)), 0.55);
  switch (name) {
    case "smile": return [cx + (x - cx) * 1.06, y - hw * 0.34 * (u * u - 0.3) + (lower ? hw * 0.06 * prof : 0)];
    case "frown": return [cx + (x - cx) * 0.97, y + hw * 0.3 * (u * u - 0.3) - (upper ? hw * 0.03 * prof : 0)];
    case "open": return [x, y + (lower ? hw * 1.05 * prof : upper ? -hw * 0.1 * prof : 0)];
    case "wide": return [cx + (x - cx) * 1.38, y - (upper ? hw * 0.02 * prof : 0)];
    case "narrow": return [cx + (x - cx) * 0.55, y + (lower ? hw * 0.12 * prof : upper ? -hw * 0.12 * prof : 0)];
  }
  return [x, y];
}
export const MOUTH_POSES = ["smile", "frown", "open", "wide", "narrow"];

// add missing poses to a part (its subs are already dense)
export function addPoses(P: FRPart) {
  if (P.role === "eye") {
    const white = P.sub.find((s) => s.name === "white");
    const shapeSub = white || P.sub.find((s) => s.name === "main") || P.sub[0];
    if (!shapeSub) return;
    const B = box(allPts([shapeSub]));
    const innerSgn = P.anchor[0] < 0 ? 1 : -1;                       // the inner corner points at the nose
    for (const name of EYE_POSES) {
      for (const s of P.sub) {
        if (s.keys[name]) continue;
        if (s === shapeSub) { const f = eyePose(name, B, innerSgn, !!white); if (f) s.keys[name] = mapSub(s, (p) => f(p)); continue; }
        if (s.name === "lid_top" || s.name === "lash") {
          // lids / lashes ride the top edge of the eye shape
          const f = eyePose(name, B, innerSgn, !!white);
          if (!f) continue;
          s.keys[name] = mapSub(s, ([x, y]) => { const top = f([x, B.y0])[1]; return [x, y + (top - B.y0) * (s.name === "lash" ? 1 : 1)]; });
        }
      }
    }
    if (shapeSub.keys.closed && !shapeSub.keys.blink) shapeSub.keys.blink = shapeSub.keys.closed;
    for (const s of P.sub) if (s.keys.closed && !s.keys.blink) s.keys.blink = s.keys.closed;
  } else if (P.role === "brow") {
    const B = box(allPts(P.sub)), innerRight = P.anchor[0] < 0, H = Math.max(12, B.hw * 0.7);
    for (const name of BROW_POSES) for (const s of P.sub) {
      if (s.keys[name]) continue;
      s.keys[name] = mapSub(s, ([x, y]) => { let u = (x - B.x0) / (B.x1 - B.x0 || 1); if (innerRight) u = 1 - u; return [x, y + browOffset(name, clamp(u, 0, 1), H)]; });
    }
  } else if (P.role === "mouth") {
    const ref = P.sub.find((s) => s.name === "inner") || P.sub.find((s) => s.name === "main") || P.sub.find((s) => s.name === "line") || P.sub[0];
    if (!ref) return;
    const B = box(allPts([ref]));
    for (const name of MOUTH_POSES) for (const s of P.sub) {
      if (s.keys[name]) continue;
      const role = s.name === "teeth_top" ? "upper" : s.name === "teeth_bottom" || s.name === "tongue" ? "lower" : s.name === "line" ? "upper" : "outline";
      s.keys[name] = s.items.map((it) => ({ ...it, paths: it.paths.map((p) => {
        const pts = ptsOf(p), low = role === "outline" && p.closed ? lowerChain(pts) : null;
        return toPath(pts.map(([x, y], i) => mouthPose(name, B, x, y, role === "lower" || (!!low && low[i]), role === "upper" || (!!low && !low[i]) || (role === "outline" && !p.closed))), p.closed);
      }) }));
    }
  }
}
void smooth;
