// Path bands (Stage 3 round 4): roads, dirt paths, brick / cobble paths drawn with Path scatter. The drawn line is the centre; the band is thin
// far away (high on the screen, or near the horizon of the 3/4 ground) and wide toward the viewer, and every detail - dashes, edge lines, ruts,
// stones, bricks, grass at the edges - follows the direction of the path and grows with the same perspective.
import type { Paint } from "../core/types";
import type { BuildCtx, Item, Part } from "./assets";
import { fbm1, range, type R } from "./rand";

const P = (x: number, y: number) => Math.round(x * 10) / 10 + " " + Math.round(y * 10) / 10;
const polyD = (pts: [number, number][]) => (pts.length ? "M " + pts.map((q) => P(q[0], q[1])).join(" L ") + " Z" : "");
const solid = (color: string): Paint => ({ type: "solid", color });
const col = (c: string[], i: number, d: string) => c[i] ?? d;
export interface Frame { x: number; y: number; nx: number; ny: number; tx: number; ty: number; w: number; s: number }
// the centre line smoothed and resampled every few units, with the local width (perspective) and the direction at each sample
export function bandFrames(path0: [number, number][], c: BuildCtx): Frame[] {
  if (path0.length < 2) return [];
  const path: [number, number][] = [];
  for (let i = 0; i < path0.length - 1; i++) {
    const p0 = path0[Math.max(0, i - 1)], p1 = path0[i], p2 = path0[i + 1], p3 = path0[Math.min(path0.length - 1, i + 2)];
    for (let k = 0; k < 6; k++) { const t = k / 6, t2 = t * t, t3 = t2 * t; path.push([0, 1].map((d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)) as [number, number]); }
  }
  path.push(path0[path0.length - 1]);
  const near = Number(c.opts.width ?? 300), far = Number(c.opts.far ?? 0.1), g = c.opts.gh !== undefined ? { horizon: Number(c.opts.gh), far: Number(c.opts.gf ?? 0.12), h: Number(c.opts.gH ?? 1080) } : null;
  const ys = path.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), span = y1 - y0;
  const widthAt = (y: number) => g ? near * Math.min(1.6, Math.max(g.far, (y - g.horizon) / Math.max(1, g.h - g.horizon))) : near * (span < near * 0.3 ? 1 : far + (1 - far) * Math.pow((y - y0) / span, 1.15));      // lower on screen = nearer = wider
  const out: Frame[] = [], step = 4;
  let s = 0, carry = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
    for (let d = carry; d < L; d += step) { const t = d / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; out.push({ x, y, tx: (b[0] - a[0]) / L, ty: (b[1] - a[1]) / L, nx: 0, ny: 0, w: widthAt(y), s: s + d }); }
    carry = (carry - L) % step; if (carry < 0) carry += step; s += L;
  }
  const e = path[path.length - 1], pe = path[path.length - 2]; const Le = Math.hypot(e[0] - pe[0], e[1] - pe[1]) || 1; out.push({ x: e[0], y: e[1], tx: (e[0] - pe[0]) / Le, ty: (e[1] - pe[1]) / Le, nx: 0, ny: 0, w: widthAt(e[1]), s });
  for (let i = 0; i < out.length; i++) {      // smooth the direction over a few samples (no kinks), normal = tangent turned 90 degrees
    let tx = 0, ty = 0; for (let k = -3; k <= 3; k++) { const q = out[Math.max(0, Math.min(out.length - 1, i + k))]; tx += q.tx; ty += q.ty; }
    const l = Math.hypot(tx, ty) || 1; out[i].tx = tx / l; out[i].ty = ty / l; out[i].nx = -out[i].ty; out[i].ny = out[i].tx;
  }
  return out;
}
// no drawn line (a preview, a test): a short straight stretch coming toward the viewer
const lineOf = (c: BuildCtx): [number, number][] => (c.poly && c.poly.length > 1 ? c.poly : [[0, -c.size * 2], [0, 0]]);
// a point across the band: u = -0.5 (left edge) .. 0.5 (right edge) at frame f
const at = (f: Frame, u: number): [number, number] => [f.x + f.nx * f.w * u, f.y + f.ny * f.w * u];
const frameAt = (F: Frame[], s: number) => { let lo = 0, hi = F.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (F[m].s < s) lo = m; else hi = m; } return F[hi].s - s < s - F[lo].s ? F[hi] : F[lo]; };
// a strip between two lateral positions (wobble = rough edges for dirt)
function strip(F: Frame[], u0: number | ((f: Frame, i: number) => number), u1: number | ((f: Frame, i: number) => number), from = 0, to = F.length) {
  const A: [number, number][] = [], B: [number, number][] = [];
  for (let i = from; i < to; i++) { const f = F[i]; A.push(at(f, typeof u0 === "number" ? u0 : u0(f, i))); B.push(at(f, typeof u1 === "number" ? u1 : u1(f, i))); }
  return polyD([...A, ...B.reverse()]);
}
// a small quad lying on the band (a brick, a dash): s0..s1 along the path, u0..u1 across it
function quad(F: Frame[], s0: number, s1: number, u0: number, u1: number) { const a = frameAt(F, s0), b = frameAt(F, s1); return polyD([at(a, u0), at(b, u0), at(b, u1), at(a, u1)]); }

export function road(r: R, c: BuildCtx): Item {
  const F = bandFrames(lineOf(c), c), parts: Part[] = []; if (F.length < 2) return { parts, h: 1 };
  const lines = c.opts.lines !== false, walk = c.opts.sidewalk === true;
  if (walk) parts.push({ name: "sidewalk", d: strip(F, -0.72, 0.72), fill: solid(col(c.colors, 5, "#c9c2b8")) });
  parts.push({ name: "curb", d: strip(F, -0.53, 0.53), fill: solid(col(c.colors, 3, "#8a8d98")) });
  parts.push({ name: "asphalt", d: strip(F, -0.5, 0.5), fill: solid(col(c.colors, 0, "#3a3d48")) });
  let cracks = ""; for (let k = 0; k < Math.round(F.length / 30); k++) { const f = F[Math.floor(r() * F.length)], u = range(r, -0.35, 0.35), L = f.w * range(r, 0.04, 0.1); cracks += " " + polyD([at(f, u), [at(f, u)[0] + f.tx * L, at(f, u)[1] + f.ty * L], [at(f, u + 0.02)[0] + f.tx * L * 0.6, at(f, u + 0.02)[1] + f.ty * L * 0.6]]); }
  if (cracks) parts.push({ name: "patches", d: cracks.trim(), fill: solid(col(c.colors, 4, "#2e3038")), opacity: 0.7 });
  if (lines) {
    parts.push({ name: "edge lines", d: strip(F, -0.44, -0.41) + " " + strip(F, 0.41, 0.44), fill: solid(col(c.colors, 1, "#f2f2ee")) });
    let dash = "", s = 0; const total = F[F.length - 1].s;      // centre dashes: length + gap scale with the local width (far = short)
    while (s < total) { const f = frameAt(F, s), L = f.w * 0.42; dash += " " + quad(F, s, Math.min(total, s + L), -0.018, 0.018); s += L * 2.1; }
    parts.push({ name: "centre line", d: dash.trim(), fill: solid(col(c.colors, 2, "#f2c230")) });
  }
  return { parts, h: 1 };
}
export function dirtPath(r: R, c: BuildCtx): Item {
  const F = bandFrames(lineOf(c), c), parts: Part[] = []; if (F.length < 2) return { parts, h: 1 };
  const sd = Math.floor(r() * 1e4), wob = (k: number) => (f: Frame, i: number) => k * (0.5 + (fbm1(i * 0.06, sd + (k > 0 ? 7 : 0), 3) - 0.5) * 0.22);      // soft uneven edges
  parts.push({ name: "path edge", d: strip(F, wob(-1.06), wob(1.06)), fill: solid(col(c.colors, 1, "#8a5f3a")), opacity: 0.55 });
  parts.push({ name: "path", d: strip(F, wob(-1), wob(1)), fill: solid(col(c.colors, 0, "#a87a4f")) });
  if (c.opts.ruts !== false) parts.push({ name: "ruts", d: strip(F, (f, i) => -0.27 + (fbm1(i * 0.09, sd + 3) - 0.5) * 0.05, (f, i) => -0.17 + (fbm1(i * 0.09, sd + 3) - 0.5) * 0.05) + " " + strip(F, (f, i) => 0.17 + (fbm1(i * 0.09, sd + 4) - 0.5) * 0.05, (f, i) => 0.27 + (fbm1(i * 0.09, sd + 4) - 0.5) * 0.05), fill: solid(col(c.colors, 2, "#6f4a2c")), opacity: 0.6 });
  // stones: lying on the path, turned with it, flatter and smaller far away
  const amt = Number(c.opts.detail ?? 1), total = F[F.length - 1].s; let st = "", sh = "";
  for (let k = 0; k < Math.round((total / 22) * amt); k++) {
    const f = frameAt(F, r() * total), u = range(r, -0.46, 0.46), [x, y] = at(f, u), rx = f.w * range(r, 0.012, 0.035), ry = rx * range(r, 0.45, 0.7), a = Math.atan2(f.ty, f.tx) + range(r, -0.6, 0.6);
    const pts: [number, number][] = []; for (let q = 0; q < 8; q++) { const t = (q / 8) * Math.PI * 2, rr = 1 + range(r, -0.15, 0.15); pts.push([x + Math.cos(a) * Math.cos(t) * rx * rr - Math.sin(a) * Math.sin(t) * ry * rr, y + Math.sin(a) * Math.cos(t) * rx * rr + Math.cos(a) * Math.sin(t) * ry * rr]); }
    st += " " + polyD(pts); sh += " " + polyD(pts.map(([px, py]) => [px + rx * 0.15, py + ry * 0.35]));
  }
  if (sh) parts.push({ name: "stone shadows", d: sh.trim(), fill: solid(col(c.colors, 4, "#4f3a2a")), opacity: 0.45 });
  if (st) parts.push({ name: "stones", d: st.trim(), fill: solid(col(c.colors, 3, "#a8a49c")) });
  if (c.opts.grass !== false) {      // grass tufts along both edges
    let gr = "";
    for (let k = 0; k < Math.round((total / 16) * amt); k++) { const f = frameAt(F, r() * total), side = r() < 0.5 ? -1 : 1, [x, y] = at(f, side * range(r, 0.47, 0.56)), h = f.w * range(r, 0.04, 0.08); for (let b = 0; b < 3; b++) { const bx = x + (b - 1) * h * 0.25, lean = range(r, -0.4, 0.4) * h; gr += " " + polyD([[bx - h * 0.08, y], [bx + lean, y - h], [bx + h * 0.08, y]]); } }
    if (gr) parts.push({ name: "edge grass", d: gr.trim(), fill: solid(col(c.colors, 5, "#5f9a3e")) });
  }
  return { parts, h: 1 };
}
export function brickPath(r: R, c: BuildCtx): Item {
  const F = bandFrames(lineOf(c), c), parts: Part[] = []; if (F.length < 2) return { parts, h: 1 };
  const cobble = c.opts.style === "cobble", across = cobble ? 9 : 5, total = F[F.length - 1].s, groups = ["", "", ""];
  parts.push({ name: "mortar", d: strip(F, -0.52, 0.52), fill: solid(col(c.colors, 3, "#6a4a3a")) });
  let s = 0, row = 0;
  while (s < total) {      // rows across the path; a row's length follows the local width, every other row is offset half a brick
    const f = frameAt(F, s), L = f.w * (cobble ? 0.1 : 0.16), gapS = L * 0.12, off = row % 2 && !cobble ? 0.5 : 0;
    for (let k = -1; k <= across; k++) {
      let u0 = -0.5 + (k + off) / across, u1 = -0.5 + (k + off + 1) / across; u0 = Math.max(-0.5, u0); u1 = Math.min(0.5, u1); if (u1 - u0 < 0.02) continue;
      const g = 0.012, d = cobble ? (() => { const m = frameAt(F, s + (L - gapS) / 2), cu = (u0 + u1) / 2, ru = (u1 - u0) / 2 - g, ra = (L - gapS) / 2, pts: [number, number][] = []; for (let q = 0; q < 10; q++) { const t = (q / 10) * Math.PI * 2, along = Math.sin(t) * ra * range(r, 0.85, 1), uu = cu + Math.cos(t) * ru * range(r, 0.85, 1); pts.push([m.x + m.tx * along + m.nx * m.w * uu, m.y + m.ty * along + m.ny * m.w * uu]); } return polyD(pts); })() : quad(F, s, s + L - gapS, u0 + g, u1 - g);      // cobbles: rounded stones
      groups[Math.floor(r() * 3)] += " " + d;
    }
    s += L; row++;
  }
  ["bricks", "bricks light", "bricks dark"].forEach((nm, i) => { if (groups[i]) parts.push({ name: nm, d: groups[i].trim(), fill: solid(col(c.colors, i === 0 ? 0 : i === 1 ? 1 : 2, "#b05a3a")) }); });
  parts.push({ name: "border", d: strip(F, -0.53, -0.47) + " " + strip(F, 0.47, 0.53), fill: solid(col(c.colors, 4, "#8a7a6a")) });
  return { parts, h: 1 };
}
