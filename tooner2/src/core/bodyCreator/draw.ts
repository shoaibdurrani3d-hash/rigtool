// Character Creator (C1): draws the stand-in as 2D art in one view. Each part is its own SVG group (for layers and the rig later);
// views over 180 are the mirror of 360 - view. Clothes details (C4) come from clothes.ts (the same layers the rig gets); the face and
// hair in C6, shading in C7.
import { add, cross, f1, hull, mix, nrm, prj, silhouettePts, smooth, type Pt, type V3 } from "./geom3";
import { buildStandin, type Chain, type StandIn } from "./standin";
import { viewOf, type BodyParams } from "./params";
import { cuffLayers, layerSvg, legCloth, skirtClothes, torsoClothes } from "./clothes";
import type { P2 } from "./shape2";
import { handDrawing } from "./hand2";

export interface BodyPart { name: string; bone: string; depth: number; svg: string }
export interface BodyView { view: number; flip: boolean; parts: BodyPart[]; svg: string; outline: { torso: string; head: string }; S: StandIn }
interface St { ow: number; ink: string }
const R = Math.PI / 180;
let uidN = 0;
const uid = (p: string) => `${p}${(uidN++).toString(36)}`;

/** tapered tube through screen points (ink pass under a colour pass, so joints merge); colour picked by the fraction along it */
function tube(P: Pt[], W: number[], colAt: (fr: number) => string, st: St) {
  const L = P.slice(1).map((p, i) => Math.hypot(p.x - P[i].x, p.y - P[i].y)), tot = L.reduce((a, b) => a + b, 0) || 1;
  const seg: { a: [number, number]; b: [number, number]; w: number; col: string }[] = [];
  let acc = 0;
  for (let i = 0; i < L.length; i++) {
    const k = Math.max(3, Math.ceil(L[i] / 5));
    for (let s = 0; s < k; s++) {
      const t0 = s / k, t1 = (s + 1) / k, a = P[i], b = P[i + 1];
      seg.push({ a: [mix(a.x, b.x, t0), mix(a.y, b.y, t0)], b: [mix(a.x, b.x, t1), mix(a.y, b.y, t1)], w: mix(W[i], W[i + 1], (t0 + t1) / 2), col: colAt((acc + L[i] * (t0 + t1) / 2) / tot) });
    }
    acc += L[i];
  }
  const d = (s: (typeof seg)[0]) => `M${f1(s.a[0])} ${f1(s.a[1])}L${f1(s.b[0])} ${f1(s.b[1])}`;
  return {
    ink: seg.map((s) => `<path d="${d(s)}" stroke="${st.ink}" stroke-width="${f1(s.w + 2 * st.ow)}" stroke-linecap="round"/>`).join(""),
    fill: seg.map((s) => `<path d="${d(s)}" stroke="${s.col}" stroke-width="${f1(s.w)}" stroke-linecap="round"/>`).join(""),
  };
}
/** relaxed hand at the wrist: palm outline (hull points) + finger chains in screen space (thumb forward); C3 makes rig drawings from it too */
export function handShape(W: V3, D: V3, sd: number, th: number, size: number, fingers: 4 | 5): { palm: [number, number][]; fingers: { pts: Pt[]; w: number[] }[] } {
  const pl = size * 0.55, pw = size * 0.5, fl = size * 0.5, fw = size * (fingers === 5 ? 0.15 : 0.2);
  let n = nrm([-sd * Math.cos(35 * R), 0, -Math.sin(35 * R)]), w = nrm(cross(D, n));
  if (w[2] < 0) w = [-w[0], -w[1], -w[2]];
  n = nrm(cross(w, D)); if (n[0] * sd > 0) n = [-n[0], -n[1], -n[2]];
  const K = add(W, D, pl), corners = [add(add(W, w, pw * 0.38), D, 0.04 * size), add(add(W, w, -pw * 0.38), D, 0.04 * size), add(K, w, pw * 0.5), add(K, w, -pw * 0.5)];
  const pts: [number, number][] = [];
  for (const q of corners) for (const k of [-1, 1]) { const p = prj(add(q, n, k * size * 0.11), th); pts.push([p.x, p.y]); }
  const m = fingers === 5 ? 4 : 3, F: V3[][] = [];
  for (let i = 0; i < m; i++) {
    const b = add(K, w, pw * (0.4 - (0.8 * i) / (m - 1))), l = fl * (i === 0 ? 0.9 : i === m - 1 ? 0.78 : 1), d2 = nrm(add(D.map((x) => x * 0.55) as V3, n, 0.85));
    F.push([b, add(b, D, l * 0.55), add(add(b, D, l * 0.55), d2, l * 0.45)]);
  }
  const tb = add(add(W, D, pl * 0.3), w, pw * 0.5), td = nrm(add(add(w.map((x) => x * 0.7) as V3, D, 0.55), n, 0.25));
  F.push([tb, add(tb, td, fl * 0.45), add(tb, nrm(add(td, D, 0.6)), fl * 0.8)]);
  return { palm: hull(pts), fingers: F.map((f) => ({ pts: f.map((q) => prj(q, th)), w: [fw, fw * 0.95, fw * 0.8] })) };
}
/** the shoe's outline points: cross-sections along the foot (toes turned out a little), hull (C3 makes rig drawings from it too) */
export function shoeHull(A: V3, sd: number, th: number, P: BodyParams, hh: number): [number, number][] {
  const S = P.shoe, L = S.L * hh, sw = S.w * hh, F: V3 = [sd * Math.sin(12 * R), 0, Math.cos(12 * R)], Sx: V3 = [Math.cos(12 * R), 0, -sd * Math.sin(12 * R)];
  const hw = (u: number) => sw * (u < 0 ? 0.8 + 0.2 * (1 + u / 0.28) : u > 0.6 ? Math.sqrt(Math.max(0.02, 1 - ((u - 0.6) / 0.42) ** 2)) : 1);
  const hgt = (u: number) => S.h * (u < 0.12 ? S.top : u < 0.45 ? mix(S.top, 1, Math.pow((u - 0.12) / 0.33, 0.7)) : mix(1, 0.6, (u - 0.45) / 0.55));
  const pts: [number, number][] = [];
  for (const u of [-0.28, -0.2, -0.05, 0.1, 0.25, 0.4, 0.55, 0.7, 0.82, 0.92, 1]) {
    const C = add(A, F, u * L);
    for (let i = 0; i <= 12; i++) { const t = (i / 12) * Math.PI, p = prj(add(add(C, Sx, hw(u) * Math.cos(t)), [0, -hgt(u) * Math.sin(t), 0]), th); pts.push([p.x, p.y]); }
  }
  return hull(pts);
}
/** shoe: outline = hull, sole band clipped inside */
function shoe(A: V3, sd: number, th: number, P: BodyParams, hh: number, st: St) {
  const S = P.shoe;
  const d = smooth(shoeHull(A, sd, th, P, hh)), c = uid("sc");
  return `<path d="${d}" fill="${S.col}"/><clipPath id="${c}"><path d="${d}"/></clipPath><g clip-path="url(#${c})"><rect x="-9999" y="${f1(-S.sole)}" width="20000" height="60" fill="${S.soleCol}"/>` +
    `<path d="M-9999 ${f1(-S.sole)}H9999" stroke="${st.ink}" stroke-width="${f1(st.ow * 0.8)}"/></g><path d="${d}" fill="none" stroke="${st.ink}" stroke-width="${f1(st.ow)}" stroke-linejoin="round"/>`;
}

export function drawView(P: BodyParams, angle = 0): BodyView {
  const { view: th, flip } = viewOf(angle), S = buildStandin(P), st: St = P.style, parts: BodyPart[] = [];
  const pj = (c: Chain) => c.pts.map((q) => prj(q, th));
  // arms (sleeve colour up to "sleeve", skin below) with hands
  for (const s of ["R", "L"] as const) {
    const c = S.arms[s], sd = s === "R" ? -1 : 1, sl = P.top.sleeve;
    const T = tube(pj(c), c.w, (fr) => (fr < sl ? P.top.col : P.skin), st), Hd = handDrawing(P, S, s, th), d0 = (q: P2[]) => "M" + q.map((p) => f1(p[0]) + " " + f1(p[1])).join("L");
    const dd = (q: P2[]) => q.slice(1).some((p) => Math.abs(p[0] - q[0][0]) + Math.abs(p[1] - q[0][1]) > 1e-6);      // a line shrunk to a point draws nothing
    const Hn = { ink: st.ow > 0 ? `<path d="${Hd.ink.map(d0).join("")}" fill="none" stroke="${st.ink}" stroke-width="${f1(st.ow * 2)}" stroke-linejoin="round" stroke-linecap="round"/>` : "",
      fill: `<path d="${Hd.fill.map((q) => d0(q) + "Z").join("")}" fill="${P.skin}"/>` + (st.ow > 0 ? Hd.lines.filter(dd).map((l) => `<path d="${d0(l)}" fill="none" stroke="${st.ink}" stroke-width="${f1(st.ow * 0.55)}" stroke-linecap="round" stroke-linejoin="round"/>`).join("") : "") };
    void sd;
    const cf = sl > 0.08 && P.top.cuff === "on" ? cuffLayers(`Cuff ${s}`, pj(c).map((p) => [p.x, p.y] as P2), c.w, sl, P.top.acc, P).map(layerSvg).join("") : "";
    parts.push({ name: `Arm ${s}`, bone: `ua${s}`, depth: prj(c.pts[0], th).d, svg: T.ink + Hn.ink + T.fill + cf + Hn.fill });
  }
  // legs (trouser colour, loose, down to "len") with shoes
  for (const s of ["R", "L"] as const) {
    const c = S.legs[s], sd = s === "R" ? -1 : 1, bl = legCloth(P), loose = P.bottom.type === "shorts" ? 1.3 : 1.08;
    const W = c.w.map((w, i) => ([0, 0.25, 0.5, 0.66, 1][i] <= bl + 0.02 ? Math.max(w * loose, c.w[0] * (P.bottom.type === "shorts" ? 0.95 : 0.7)) : w));
    const T = tube(pj(c), W, (fr) => (fr < bl ? P.bottom.col : P.skin), st), a = c.pts[4];
    const cf = bl > 0.08 && P.bottom.cuff === "on" ? cuffLayers(`Cuff ${s}`, pj(c).map((p) => [p.x, p.y] as P2), W, bl, P.bottom.acc, P).map(layerSvg).join("") : "";
    parts.push({ name: `Leg ${s}`, bone: `th${s}`, depth: prj(c.pts[0], th).d, svg: T.ink + T.fill + cf + shoe([a[0], 0, a[2]], sd, th, P, S.hh, st) });
  }
  // neck, torso (top colour above the hem, bottom colour below), head shape
  const nk = [prj([0, S.chin - S.hh * 0.18, -S.hh * 0.08], th), prj([0, S.shY + 6, -2], th)], NT = tube(nk, [P.neck.w * S.hh, P.neck.w * S.hh * 1.05], () => P.skin, st);
  parts.push({ name: "Neck", bone: "neck", depth: -1e3, svg: NT.ink + NT.fill });
  const Td = smooth(silhouettePts(S.torso, th));
  parts.push({ name: "Torso", bone: "chest", depth: 0, svg: torsoClothes(P, S, th).map(layerSvg).join("") });
  const sk = skirtClothes(P, S, th);
  if (sk) parts.push({ name: "Skirt", bone: "hips", depth: 0, svg: sk.map(layerSvg).join("") });
  const Hd = smooth(silhouettePts(S.head, th));
  parts.push({ name: "Head", bone: "head", depth: 1e3, svg: `<path d="${Hd}" fill="${P.skin}" stroke="${st.ink}" stroke-width="${f1(st.ow)}"/>` });
  // draw order: arms behind the torso when turned away, legs under the torso, neck, torso, near arms, head
  const arm = (p: BodyPart) => p.name.startsWith("Arm"), far = parts.filter((p) => arm(p) && p.depth < -2), near = parts.filter((p) => arm(p) && p.depth >= -2);
  const legs = parts.filter((p) => p.name.startsWith("Leg")).sort((a, b) => a.depth - b.depth), get = (n: string) => parts.find((p) => p.name === n)!;
  const order = [...far, ...legs, get("Neck"), get("Torso"), ...(sk ? [get("Skirt")] : []), ...near, get("Head")];
  const svg = order.map((p) => `<g data-part="${p.name}">${p.svg}</g>`).join("");
  return { view: th, flip, parts: order, svg: flip ? `<g transform="scale(-1 1)">${svg}</g>` : svg, outline: { torso: Td, head: Hd }, S };
}
