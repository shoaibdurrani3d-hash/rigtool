// Character Creator C4: clothes details. Everything is made on the hidden 3D stand-in and cut to what one view sees, so the creator's
// drawing (draw.ts) and the rig's per-view drawings (toRig.ts) are the same and keep the same points in every key view (turning morphs):
//  - stripes / chest band / belt = horizontal slices of the outline (a ring round the body stays a horizontal line in every view);
//  - v-stripes, open front, neckline, collar / lapels, buttons, pockets, hood = PATCHES on the body's surface (body angle 0 = front,
//    90 = the character's left, 180 = back), cut to the half the viewer sees; a patch turned fully away folds flat onto the outline edge;
//  - skirt / dress = its own ring stack from the waist, flaring out below the hips (a part on the HIPS bone in the rig: it does not bend
//    with a leg; the legs swing under it);
//  - cuffs = a wider short tube at the end of the sleeve / trouser leg.
import { lvAt, mix, silhouettePts, surf, type Level, type Stack } from "./geom3";
import { isSkirt, type BodyParams } from "./params";
import type { StandIn } from "./standin";
import { above, below, ccw, cutLine, dense, resample, shade, sidesSmooth, slice, tubeSides, type P2 } from "./shape2";

export interface CLayer { name: string; fill: string | null; stroke: { color: string; width: number } | null; sp: P2[][]; closed: boolean }
const norm = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const SL = 36;                                   // points of one slice (stripe, band, belt)

/** a patch on a stack's surface between body angles p1 < p2 and heights yT(ph) .. yB(ph), cut to the visible half (fixed point count) */
export function patch(S: Stack, th: number, p1: number, p2: number, yT: (ph: number) => number, yB: (ph: number) => number, nU = 8, nV = 4): P2[] {
  const c = -th, rel = norm((p1 + p2) / 2 - c), h = (p2 - p1) / 2, a = cl(rel - h, -90, 90), b = cl(rel + h, -90, 90);
  const pt = (u: number, f: (ph: number) => number | null, y?: number): P2 => { const ph = norm(c + u), p = surf(S, y ?? (f(ph) as number), ph, th); return [p.x, p.y]; };
  const side = (u: number, j: number): P2 => { const ph = norm(c + u); return pt(u, () => null, mix(yT(ph), yB(ph), j / nV)); };
  const out: P2[] = [];
  for (let i = 0; i <= nU; i++) out.push(pt(mix(a, b, i / nU), yT));
  for (let j = 1; j < nV; j++) out.push(side(b, j));
  for (let i = nU; i >= 0; i--) out.push(pt(mix(a, b, i / nU), yB));
  for (let j = nV - 1; j >= 1; j--) out.push(side(a, j));
  return out;                                    // left -> right along the top, down, back along the bottom: one winding in every view
}
/** an open line on the surface at height y(ph) between body angles p1 < p2, cut to the visible half */
export function curve(S: Stack, th: number, p1: number, p2: number, y: (ph: number) => number, n = 10): P2[] {
  const c = -th, rel = norm((p1 + p2) / 2 - c), h = (p2 - p1) / 2, a = cl(rel - h, -90, 90), b = cl(rel + h, -90, 90);
  return Array.from({ length: n }, (_, i) => { const ph = norm(c + mix(a, b, i / (n - 1))), p = surf(S, y(ph), ph, th); return [p.x, p.y] as P2; });
}
/** a line down the surface at body angle ph from y1 to y2 (folds onto the outline edge when turned away) */
export function vline(S: Stack, th: number, ph: number, y1: number, y2: number, n = 6): P2[] {
  const c = -th, q = norm(c + cl(norm(ph - c), -90, 90));
  return Array.from({ length: n }, (_, i) => { const p = surf(S, mix(y1, y2, i / (n - 1)), q, th); return [p.x, p.y] as P2; });
}

/** the hood lying round the back of the neck (a small ring stack behind the neck) */
export function hoodStack(P: BodyParams, S: StandIn): Stack {
  const w = Math.max(P.neck.w * S.hh * 1.3, S.torso.lv[0].hw * 1.05), y0 = S.shY - 0.26 * S.hh, y1 = S.shY + 0.1 * S.T;
  const L: [number, number, number, number][] = [[0, 0.5, 0.35, 0.45], [0.3, 0.92, 0.55, 0.85], [0.62, 1, 0.65, 1], [1, 0.86, 0.6, 0.9]];
  return { n: 2.2, lv: L.map(([t, hw, df, db]) => ({ y: mix(y0, y1, t), hw: w * hw, df: w * df, db: w * db, x0: 0, z0: -w * 0.35 })) };
}
/** skirt / dress: a ring stack from the waist (hugging the torso) flaring out below the hips down to "len" of the leg; null for pants */
export function skirtStack(P: BodyParams, S: StandIn): Stack | null {
  if (!isSkirt(P)) return null;
  // the skirt starts at the waist: the narrowest point of the torso between 40 % of the way down and the hips
  let yS = mix(S.shY, S.crY, 0.4), best = 1e9;
  for (let i = 0; i <= 16; i++) { const y = mix(S.shY + 0.4 * S.T, S.crY - 0.15 * S.T, i / 16), w = lvAt(S.torso, y).hw; if (w < best - 1e-6) { best = w; yS = y; } }
  const T = S.T, yH = S.crY - 0.12 * T, yB = S.crY - S.crY * cl(P.bottom.len, 0.05, 1) * 0.97, fl = cl(P.bottom.flare, 0, 1.5);
  const hipX = Math.abs(S.legs.R.pts[0][0]) + P.leg.w[0] * 0.62, lv: Level[] = [];
  let hw = 0, df = 0, db = 0;
  for (const y of [yS, mix(yS, yH, 0.5), yH, S.crY]) {
    const l = lvAt(S.torso, y); hw = Math.max(hw, l.hw * 1.03, y >= yH ? hipX : 0); df = Math.max(df, l.df * 1.03, y >= yH ? P.leg.w[0] * 0.62 : 0); db = Math.max(db, l.db * 1.03);
    lv.push({ y, hw, df, db, x0: 0, z0: lvAt(S.torso, Math.min(y, yH)).z0 });
  }
  const z0 = lv[lv.length - 1].z0;
  for (const t of [0.25, 0.5, 0.75, 0.95, 1]) { const k = 1 + fl * t; lv.push({ y: mix(S.crY, yB, t), hw: hw * k * (t === 1 ? 0.98 : 1), df: df * k * 1.04, db: db * k, x0: 0, z0 }); }
  return { n: 2.2, lv };
}

/** the stripes / v-stripes / band of a garment on a stack between y0 and y1 (outline = that stack's outline in this view) */
function pattern(K: Stack, out: P2[], th: number, kind: string, n: number, w: number, y0: number, y1: number, T: number): P2[][] {
  n = Math.max(1, Math.round(n)); w = cl(w, 0.05, 0.95);
  if (kind === "stripes") { const per = (y1 - y0) / n; return Array.from({ length: n }, (_, i) => { const a = y0 + per * (i + (1 - w) / 2); return resample(slice(out, a, a + per * w), SL); }); }
  if (kind === "vstripes") { const per = 360 / n; return Array.from({ length: n }, (_, i) => { const m = (i + 0.5) * per - 180; return patch(K, th, m - (per * w) / 2, m + (per * w) / 2, () => y0, () => y1, 3, 10); }); }
  if (kind === "band") { const a = Math.min(y0 + 0.3 * T, y1 - 0.02 * T); return [resample(slice(out, a, Math.min(y1, a + 0.12 * T)), SL)]; }
  if (kind === "hemband") { const h = y1 - y0; return [resample(slice(out, y1 - h * 0.16, y1 - h * 0.05), SL)]; }
  return [];
}

/** the torso's clothes in one view, bottom to top: Top, Bottom, pattern, belt, open front, neckline, buttons, pockets, strings, hem, outline, hood,
 *  collar / lapels */
export function torsoClothes(P: BodyParams, S: StandIn, th: number): CLayer[] {
  const { ink, ow } = P.style, T = S.T, t = P.top, K = S.torso, line = (w: number) => (w > 0 ? { color: ink, width: w } : null), L: CLayer[] = [];
  const add = (name: string, fill: string | null, stroke: CLayer["stroke"], sp: P2[][], closed = true) => { if (sp.length) L.push({ name, fill, stroke, sp, closed }); };
  const To = ccw(dense(silhouettePts(K, th))), hemY = S.shY + t.hem * T, y0 = K.lv[0].y, dress = P.bottom.type === "dress", skirt = isSkirt(P);
  add("Top", t.col, null, [ccw(resample(above(To, hemY + 0.6), 64))]);      // only down to the hem (a colour under the Bottom would show a hairline at the shared edge)
  add("Bottom", dress ? t.col : P.bottom.col, null, [ccw(resample(below(To, hemY), 48))]);
  if (t.pattern !== "plain") add(`Top ${t.pattern}`, t.acc, null, pattern(K, To, th, t.pattern, t.patN, t.patW, y0 + 0.04 * T, dress ? S.crY : hemY, T));
  if (P.bottom.belt === "on" && !skirt) {
    const yb = hemY < S.crY - 0.1 * T ? hemY : S.shY + 0.62 * T, h = 0.055 * T;
    add("Belt", P.bottom.acc, line(ow * 0.7), [resample(slice(To, yb, yb + h), SL)]);
    add("Buckle", "#d9b44a", line(ow * 0.7), [patch(K, th, -6, 6, () => yb - h * 0.1, () => yb + h * 1.1, 3, 3)]);
  }
  const open = t.open > 0.02 && t.kind !== "tee", ow2 = 4 + t.open * 34;
  if (open) add("Open front", t.inner, line(ow * 0.8), [patch(K, th, -ow2, ow2, () => y0, () => (dress ? S.crY : hemY), 6, 10)]);
  // neckline (of the inner top when the front is open)
  const nTop = S.shY + 0.025 * T;
  if (t.neck === "v" || t.neck === "scoop") {
    const w = t.neck === "v" ? 22 : 40, dep = (t.neck === "v" ? 0.22 : 0.12) * T, f = (ph: number) => Math.pow(Math.max(0, 1 - Math.abs(ph) / w), t.neck === "v" ? 1 : 0.5);
    add("Neckline", P.skin, null, [patch(K, th, -w, w, () => y0 - 0.02 * T, (ph) => nTop + dep * f(ph), 12, 3)]);
    add("Neckline line", null, line(ow * 0.8), [curve(K, th, -w, w, (ph) => nTop + dep * f(ph), 13)], false);
  } else add("Neckline line", null, line(ow * 0.8), [curve(K, th, -34, 34, (ph) => nTop + 0.04 * T * (1 - (ph / 34) ** 2), 11)], false);
  if (t.kind === "shirt" && !open) {
    add("Placket", null, line(ow * 0.7), [vline(K, th, 0, nTop + 0.05 * T, hemY - 0.01 * T)], false);
    add("Buttons", shade(t.col, -0.4), null, [0.12, 0.3, 0.48].filter((k) => nTop + (k + 0.03) * T < hemY).map((k) => patch(K, th, -3.2, 3.2, () => nTop + k * T, () => nTop + (k + 0.025) * T, 2, 2)));
  }
  if (t.kind === "hoodie" && t.hem > 0.5) add("Pocket", shade(t.col, -0.07), line(ow * 0.8), [patch(K, th, -34, 34, () => hemY - 0.27 * T, () => hemY - 0.05 * T, 8, 3)]);
  if (t.kind === "hoodie") { const sx = open ? ow2 + 4 : 8;
    add("Strings", null, { color: t.acc, width: Math.max(1.5, ow * 1.1) }, [vline(K, th, -sx, nTop + 0.03 * T, nTop + 0.22 * T), vline(K, th, sx, nTop + 0.03 * T, nTop + 0.2 * T)], false); }
  if (t.kind === "jacket") add("Pockets", shade(t.col, -0.1), line(ow * 0.7), [-1, 1].map((s) => patch(K, th, s < 0 ? -52 : 24, s < 0 ? -24 : 52, () => hemY - 0.2 * T, () => hemY - 0.14 * T, 4, 2)));
  if (!dress && t.hem < 0.995) add("Hem", null, line(ow), [cutLine(To, hemY)], false);
  add("Torso line", null, line(ow), [To]);
  if (t.kind === "hoodie") {
    const Hk = hoodStack(P, S), hy0 = Hk.lv[0].y, hy1 = Hk.lv[Hk.lv.length - 1].y;
    add("Hood", shade(t.col, -0.08), line(ow), [patch(Hk, th, 55, 180, () => hy0, () => hy1, 10, 4), patch(Hk, th, -180, -55, () => hy0, () => hy1, 10, 4)]);
  }
  if (t.kind === "jacket" || t.neck === "collar") {
    const jk = t.kind === "jacket", dep = (jk ? 0.3 : 0.1) * T, a0 = jk ? Math.max(3, ow2 - 2) : 2, span = jk ? 34 : 26;
    const yb = (ph: number) => S.shY + T * 0.02 + dep * Math.max(0, 1 - (Math.abs(ph) - a0) / span);
    add(jk ? "Lapels" : "Collar", jk ? shade(t.col, -0.14) : shade(t.col, 0.14), line(ow * 0.8), [-1, 1].map((s) => patch(K, th, s < 0 ? -64 : a0, s < 0 ? -a0 : 64, () => S.shY - 0.035 * T, yb, 10, 3)));
  }
  return L;
}

/** the skirt / dress in one view (null for pants / shorts) */
export function skirtClothes(P: BodyParams, S: StandIn, th: number): CLayer[] | null {
  const K = skirtStack(P, S); if (!K) return null;
  const { ink, ow } = P.style, dress = P.bottom.type === "dress", col = dress ? P.top.col : P.bottom.col, line = (w: number) => (w > 0 ? { color: ink, width: w } : null);
  const Sk = ccw(sidesSmooth(silhouettePts(K, th))), ya = K.lv[0].y, yz = K.lv[K.lv.length - 1].y, L: CLayer[] = [{ name: dress ? "Dress skirt" : "Skirt", fill: col, stroke: null, sp: [Sk], closed: true }];
  const pk = dress ? P.top.pattern : P.bottom.pattern, src = dress ? P.top : P.bottom;
  if (pk !== "plain" && pk !== "band") L.push({ name: `Skirt ${pk}`, fill: src.acc, stroke: null, sp: pattern(K, Sk, th, pk, src.patN, src.patW, pk === "stripes" ? mix(ya, yz, 0.25) : ya, yz, S.T), closed: true });
  if (!dress && P.bottom.belt === "on") L.push({ name: "Waistband", fill: P.bottom.acc, stroke: line(ow * 0.7), sp: [resample(slice(Sk, ya, ya + 0.06 * S.T), SL)], closed: true });
  L.push({ name: dress ? "Dress line" : "Skirt line", fill: null, stroke: line(ow), sp: [Sk], closed: true });
  return L;
}

/** a cuff at fraction t of a sleeve / trouser leg: a flat band the width of the cloth (part of it: the limb's own outline goes round it)
 *  and a line across its top and bottom edge - no rounded patch with its own border */
export function cuffLayers(name: string, pts: P2[], W: number[], t: number, col: string, P: BodyParams): CLayer[] {
  const e = cl(t, 0.09, 1), { left, right } = tubeSides(pts, W.map((w) => w + 1), e - 0.08, e, 4), band = ccw([...left, ...right.slice().reverse()]), n = left.length - 1;
  const out: CLayer[] = [{ name, fill: col, stroke: null, sp: [band], closed: true }];
  if (P.style.ow > 0) out.push({ name: name + " edges", fill: null, stroke: { color: P.style.ink, width: P.style.ow * 0.7 }, sp: [[left[0], right[0]], [left[n], right[n]]], closed: false });
  return out;
}
/** the trouser / shorts length down the leg (0 under a skirt or dress: the legs show skin) */
export const legCloth = (P: BodyParams) => (isSkirt(P) ? 0 : P.bottom.len);
/** polygon pieces as SVG path data (for the creator's drawing) */
export const polyD = (sp: P2[][], closed: boolean) => sp.map((P) => P.map((p, i) => `${i ? "L" : "M"}${(Math.round(p[0] * 10) / 10).toString()} ${(Math.round(p[1] * 10) / 10).toString()}`).join("") + (closed ? "Z" : "")).join("");
/** a clothes layer as SVG */
export const layerSvg = (l: CLayer) => `<path d="${polyD(l.sp, l.closed)}" fill="${l.fill ?? "none"}"${l.stroke ? ` stroke="${l.stroke.color}" stroke-width="${(Math.round(l.stroke.width * 10) / 10).toString()}" stroke-linejoin="round" stroke-linecap="round"` : ""}/>`;
