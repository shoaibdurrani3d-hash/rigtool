// Character Creator: feet and shoes of any kind (plain, sneaker, boot, sandal, bare, heel). The outline = cross-sections along the foot, projected
// (its hull); the details (sole, toe cap, laces, straps, toes, heel) are drawn on the same 3D foot, so they turn with it. Every kind has the same
// layers and points in every angle; a detail on the side turned away waits as a point (draws nothing).
import { add, hull, mix, prj, type V3 } from "./geom3";
import type { BodyParams } from "./params";
import { ccw, cutLine, resample, yBand, type P2 } from "./shape2";

const R = Math.PI / 180;
interface Foot { at: (u: number, a: number, k?: number) => V3; pr: (p: V3) => P2; lift: (u: number) => number; hgt: (u: number) => number; hw: (u: number) => number; L: number; bare: boolean }
/** the 3D foot: at(u, a) = the skin of the shoe at u along it (-0.28 heel .. 1 toe), a round it (0 outer edge at the floor, 90 the top, 180 inner edge) */
function footOf(A: V3, sd: number, th: number, P: BodyParams, hh: number): Foot {
  const S = P.shoe, kind = S.kind ?? "plain", bare = kind === "bare" || kind === "sandal", L = S.L * hh * (bare ? 0.92 : 1), sw = S.w * hh * (kind === "heel" ? 0.85 : bare ? 0.95 : 1), top = kind === "boot" ? Math.max(2.3, S.top) : bare ? Math.max(1.15, Math.min(1.4, S.top)) : S.top, h = S.h * (bare ? 0.85 : 1);
  const F: V3 = [sd * Math.sin(12 * R), 0, Math.cos(12 * R)], Sx: V3 = [Math.cos(12 * R), 0, -sd * Math.sin(12 * R)];
  const hw = (u: number) => sw * (u < 0 ? 0.8 + 0.2 * (1 + u / 0.28) : u > 0.6 ? Math.sqrt(Math.max(0.02, 1 - ((u - 0.6) / 0.42) ** 2)) : 1);
  const hgt = (u: number) => h * (u < 0.12 ? top : u < 0.45 ? mix(top, bare ? 0.85 : 1, Math.pow((u - 0.12) / 0.33, 0.7)) : mix(bare ? 0.85 : 1, bare ? 0.45 : 0.6, (u - 0.45) / 0.55));
  const lift = (u: number) => (kind === "heel" ? h * 0.6 * (1 - Math.max(0, Math.min(1, (u + 0.1) / 0.75))) ** 1.3 : 0);
  return { L, bare, hw, hgt, lift, pr: (p) => { const q = prj(p, th); return [q.x, q.y]; }, at: (u, a, k = 1) => { const t = a * R, b = lift(u); return add(add(add(A, F, u * L), Sx, hw(u) * k * Math.cos(t)), [0, -b - Math.max(0, hgt(u) * k - b) * Math.sin(t), 0]); } };
}
const US = [-0.28, -0.2, -0.05, 0.1, 0.25, 0.4, 0.55, 0.7, 0.82, 0.92, 1];
/** the shoe's outline points: cross-sections along the foot (toes turned out a little), hull */
export function shoeHull(A: V3, sd: number, th: number, P: BodyParams, hh: number): [number, number][] {
  const f = footOf(A, sd, th, P, hh), pts: P2[] = []; for (const u of US) for (let i = 0; i <= 12; i++) pts.push(f.pr(f.at(u, i * 15))); return hull(pts);
}
export interface FootLayer { name: string; fill: string | null; stroke: "line" | "thin" | null; sp: P2[][]; closed: boolean }
/** the foot's layers in one angle, bottom to top (`stroke` "line" = the outline, "thin" = a detail line) */
export function footLayers(A: V3, s: "R" | "L", th: number, P: BodyParams, hh: number): { layers: FootLayer[]; outline: P2[] } {
  const S = P.shoe, kind = S.kind ?? "plain", sd = s === "R" ? -1 : 1, f = footOf(A, sd, th, P, hh), out = ccw(resample(shoeHull(A, sd, th, P, hh), 44)), L: FootLayer[] = [], sole = kind === "bare" ? 0 : kind === "heel" ? Math.min(2, S.sole * 0.5) : S.sole;
  const c: P2 = [out.reduce((a, p) => a + p[0], 0) / out.length, out.reduce((a, p) => a + p[1], 0) / out.length], back = th > 160, gone = (sp: P2[][]) => sp.map((q) => { const m = q[q.length >> 1] ?? c; return q.map((): P2 => [m[0], m[1]]); }), on = (sp: P2[][], show: boolean) => (show ? sp : gone(sp));
  const wide = (l: P2[]) => Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) > f.hw(0.4) * 0.45;      // a lace seen end-on is not drawn
  const curve = (u: number, a0: number, a1: number, n = 8, k = 1.0) => Array.from({ length: n + 1 }, (_, i) => f.pr(f.at(u, mix(a0, a1, i / n), k)));
  if (kind === "heel") { const x = [-0.27, -0.1].flatMap((u) => [f.at(u, 0, 0.55), f.at(u, 180, 0.55)]), pts: P2[] = []; for (const q of x) { pts.push(f.pr(q)); pts.push(f.pr([q[0], 0, q[2]])); } L.push({ name: `Heel ${s}`, fill: S.soleCol, stroke: "line", sp: [ccw(resample(hull(pts), 16))], closed: true }); }
  L.push({ name: `Shoe ${s}`, fill: f.bare ? P.skin : S.col, stroke: null, sp: [out], closed: true });
  if (kind === "sneaker") { const pts: P2[] = []; for (const u of [0.7, 0.8, 0.9, 1]) for (let i = 0; i <= 12; i++) pts.push(f.pr(f.at(u, i * 15))); L.push({ name: `Toe cap ${s}`, fill: S.soleCol, stroke: "thin", sp: on([ccw(resample(hull(pts), 24))], th < 120), closed: true }); }
  if (kind === "sandal") L.push({ name: `Straps ${s}`, fill: S.col, stroke: "thin", sp: on([[0.3, 0.44], [0.62, 0.76]].map(([a, b]) => ccw([...curve(a, 8, 172), ...curve(b, 172, 8)])), true), closed: true });
  if (kind !== "bare") L.push({ name: `Sole ${s}`, fill: S.soleCol, stroke: null, sp: [kind === "heel" ? out.map((): P2 => [c[0], c[1]]) : yBand(out, -sole, 1e9)], closed: true }, { name: `Sole line ${s}`, fill: null, stroke: "thin", sp: [kind === "heel" || sole <= 0 ? [c, c] : cutLine(out, -sole)], closed: false });
  if (kind === "sneaker") L.push({ name: `Laces ${s}`, fill: null, stroke: "thin", sp: [0.26, 0.38, 0.5].flatMap((u) => { const l = curve(u, 55, 125, 5); return on([l], !back && wide(l)); }), closed: false });
  if (kind === "boot") L.push({ name: `Boot top ${s}`, fill: null, stroke: "thin", sp: [cutLine(out, -f.hgt(0) * 0.86)], closed: false });
  if (f.bare) L.push({ name: `Toes ${s}`, fill: null, stroke: "thin", sp: on([-0.55, -0.15, 0.22, 0.56].map((k) => { const kx = k * -sd, u1 = 0.99 - 0.1 * Math.max(0, -kx) - 0.06 * Math.abs(kx), a = (Math.acos(Math.max(-1, Math.min(1, k))) * 180) / Math.PI; return [0, 1, 2, 3].map((i) => f.pr(f.at(mix(0.8, u1, i / 3), mix(a, a > 90 ? Math.max(a, 150) : Math.min(a, 30), (i / 3) * 0.25)))); }), th < 110), closed: false });
  return { layers: L, outline: out };
}
