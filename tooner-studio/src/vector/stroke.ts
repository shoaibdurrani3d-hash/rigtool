// Illustrator-style appearance: multiple fills and strokes per shape.
// Strokes: weight, caps, corners + miter limit, align, dashes (+ align to
// corners), arrowheads, Width-tool points / profiles, calligraphic brush,
// gradients within or along the stroke.
import { bbox, flatten, tracePath, type Flat, type P2, type VPath } from "./geom";
import type { PaintKey, WidthKey } from "./animate";

export interface Stop { o: number; c: string }
export type Paint =
  | { type: "solid"; color: string }
  | { type: "linear" | "radial"; stops: Stop[]; angle: number; p0?: [number, number]; p1?: [number, number] };   // p0/p1: gradient tool points (0..1 of the bounds)
export interface WidthPt { u: number; l: number; r: number }        // arc-length fraction; multipliers per side
export type ArrowType = "none" | "triangle" | "open" | "circle" | "square" | "bar";
export interface ArrowHead { type: ArrowType; scale: number }
export interface Brush { type: "basic" | "calligraphic"; angle: number; roundness: number }
export interface StrokeStyle {
  kind: "stroke"; on: boolean; paint: Paint; opacity: number; width: number;
  cap: "butt" | "round" | "square"; join: "miter" | "round" | "bevel"; miter: number;
  align: "center" | "inside" | "outside";
  dash: number[]; dashOffset: number; dashAlign: boolean;
  start: ArrowHead; end: ArrowHead;
  widths: WidthPt[];                 // empty = uniform
  brush: Brush;
  gradientMode: "within" | "along";
  widthKeys?: WidthKey[];            // animated width points
  paintKeys?: PaintKey[];            // animated colour / gradient
}
export interface FillStyle { kind: "fill"; on: boolean; paint: Paint; opacity: number; rule: "nonzero" | "evenodd"; paintKeys?: PaintKey[] }
export type AppearanceItem = FillStyle | StrokeStyle;
export interface Appearance { items: AppearanceItem[] }      // painted bottom -> top

export const solid = (color: string): Paint => ({ type: "solid", color });
export function newStroke(color = "#141414", width = 8, patch: Partial<StrokeStyle> = {}): StrokeStyle {
  return {
    kind: "stroke", on: true, paint: solid(color), opacity: 1, width, cap: "round", join: "round", miter: 4, align: "center",
    dash: [], dashOffset: 0, dashAlign: false, start: { type: "none", scale: 1 }, end: { type: "none", scale: 1 },
    widths: [], brush: { type: "basic", angle: 30, roundness: 0.3 }, gradientMode: "within", ...patch
  };
}
export function newFill(color = "#ffffff", patch: Partial<FillStyle> = {}): FillStyle {
  return { kind: "fill", on: true, paint: solid(color), opacity: 1, rule: "nonzero", ...patch };
}

// Width profiles (like Illustrator's profile menu)
export const PROFILES: { name: string; pts: WidthPt[] }[] = [
  { name: "Uniform", pts: [] },
  { name: "Taper Both", pts: [{ u: 0, l: 0, r: 0 }, { u: 0.5, l: 1, r: 1 }, { u: 1, l: 0, r: 0 }] },
  { name: "Taper End", pts: [{ u: 0, l: 1, r: 1 }, { u: 1, l: 0, r: 0 }] },
  { name: "Taper Start", pts: [{ u: 0, l: 0, r: 0 }, { u: 1, l: 1, r: 1 }] },
  { name: "Bulge", pts: [{ u: 0, l: 0.35, r: 0.35 }, { u: 0.5, l: 1, r: 1 }, { u: 1, l: 0.35, r: 0.35 }] },
  { name: "Pinch", pts: [{ u: 0, l: 1, r: 1 }, { u: 0.5, l: 0.3, r: 0.3 }, { u: 1, l: 1, r: 1 }] },
  { name: "Brush", pts: [{ u: 0, l: 0.25, r: 0.25 }, { u: 0.15, l: 1, r: 1 }, { u: 0.75, l: 0.85, r: 0.85 }, { u: 1, l: 0.1, r: 0.1 }] },
  { name: "Leaf", pts: [{ u: 0, l: 0, r: 0 }, { u: 0.35, l: 1, r: 1 }, { u: 1, l: 0, r: 0 }] },
  { name: "Ink Swell", pts: [{ u: 0, l: 0.5, r: 0.5 }, { u: 0.3, l: 1.2, r: 1.2 }, { u: 0.7, l: 0.7, r: 0.7 }, { u: 1, l: 0.4, r: 0.4 }] },
  { name: "Wedge", pts: [{ u: 0, l: 0, r: 1 }, { u: 1, l: 0, r: 0 }] }
];

// width multipliers at arc fraction u (smooth interpolation between points)
export function widthAt(pts: WidthPt[], u: number): [number, number] {
  if (!pts.length) return [1, 1];
  const s = pts.slice().sort((a, b) => a.u - b.u);
  if (u <= s[0].u) return [s[0].l, s[0].r];
  const last = s[s.length - 1];
  if (u >= last.u) return [last.l, last.r];
  for (let i = 0; i < s.length - 1; i++) {
    if (u >= s[i].u && u <= s[i + 1].u) {
      const k = (u - s[i].u) / Math.max(1e-9, s[i + 1].u - s[i].u), e = k * k * (3 - 2 * k);
      return [s[i].l + (s[i + 1].l - s[i].l) * e, s[i].r + (s[i + 1].r - s[i].r) * e];
    }
  }
  return [1, 1];
}

function needsGeometry(st: StrokeStyle): boolean {
  return st.widths.length > 0 || st.brush.type === "calligraphic" || (st.gradientMode === "along" && st.paint.type !== "solid") || st.dashAlign;
}

// ------------------------------------------------------------- paints ----
export function paintStyle(ctx: CanvasRenderingContext2D, paint: Paint, box: { x0: number; y0: number; x1: number; y1: number }): string | CanvasGradient {
  if (paint.type === "solid") return paint.color;
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const stops = paint.stops.slice().sort((a, b) => a.o - b.o);
  let g: CanvasGradient;
  const W = box.x1 - box.x0, H = box.y1 - box.y0;
  if (paint.p0 && paint.p1) {
    const x0 = box.x0 + paint.p0[0] * W, y0 = box.y0 + paint.p0[1] * H, x1 = box.x0 + paint.p1[0] * W, y1 = box.y0 + paint.p1[1] * H;
    g = paint.type === "linear" ? ctx.createLinearGradient(x0, y0, x1, y1) : ctx.createRadialGradient(x0, y0, 0, x0, y0, Math.max(1, Math.hypot(x1 - x0, y1 - y0)));
  } else if (paint.type === "linear") {
    const a = (paint.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const half = Math.abs(dx) * (box.x1 - box.x0) / 2 + Math.abs(dy) * (box.y1 - box.y0) / 2 || 1;
    g = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  } else {
    g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2 || 1);
  }
  for (const s of stops) g.addColorStop(Math.max(0, Math.min(1, s.o)), s.c);
  return g;
}
function hexToRgb(c: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return [0, 0, 0];
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function colorAt(paint: Paint, u: number): string {
  if (paint.type === "solid") return paint.color;
  const s = paint.stops.slice().sort((a, b) => a.o - b.o);
  if (u <= s[0].o) return s[0].c;
  if (u >= s[s.length - 1].o) return s[s.length - 1].c;
  for (let i = 0; i < s.length - 1; i++) if (u >= s[i].o && u <= s[i + 1].o) {
    const k = (u - s[i].o) / Math.max(1e-9, s[i + 1].o - s[i].o);
    const a = hexToRgb(s[i].c), b = hexToRgb(s[i + 1].c);
    return "rgb(" + a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(",") + ")";
  }
  return s[0].c;
}

// --------------------------------------------------- stroke geometry ----
interface Run { a: number; b: number }   // sample index range between corners

function runs(f: Flat): Run[] {
  const out: Run[] = [];
  let start = 0;
  for (let i = 1; i < f.pts.length; i++) if (f.pts[i].corner || i === f.pts.length - 1) { out.push({ a: start, b: i }); start = i; }
  return out;
}
// dash intervals [d0, d1] in arc length
export function dashIntervals(f: Flat, dash: number[], offset: number, align: boolean): [number, number][] {
  if (!dash.length || dash.every((d) => d <= 0)) return [[0, f.length]];
  const pat = dash.length % 2 ? dash.concat(dash) : dash.slice();
  const plen = pat.reduce((a, b) => a + b, 0);
  const out: [number, number][] = [];
  const emit = (from: number, to: number, scale: number, off: number) => {
    let d = from - off * scale, i = 0;
    while (d < to) {
      const len = pat[i % pat.length] * scale;
      if (i % 2 === 0) { const a = Math.max(from, d), b = Math.min(to, d + len); if (b > a) out.push([a, b]); }
      d += len; i++;
      if (i > 100000) break;
    }
  };
  if (!align) { emit(0, f.length, 1, offset); return out; }
  // align to corners: each corner-to-corner run gets a whole number of patterns plus a final dash
  for (const r of runs(f)) {
    const from = f.pts[r.a].d, to = f.pts[r.b].d, L = to - from;
    const k = Math.max(1, Math.round((L - pat[0]) / plen));
    const scale = L / (k * plen + pat[0]);
    emit(from, to, scale, 0);
  }
  return out;
}

function sampleRange(f: Flat, d0: number, d1: number): { x: number; y: number; d: number }[] {
  const out: { x: number; y: number; d: number }[] = [];
  const P = f.pts;
  const at = (d: number) => {
    for (let i = 1; i < P.length; i++) if (P[i].d >= d - 1e-9 || i === P.length - 1) {
      const a = P[i - 1], b = P[i], k = Math.max(0, Math.min(1, (d - a.d) / ((b.d - a.d) || 1)));
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, d };
    }
    return { x: P[0].x, y: P[0].y, d };
  };
  out.push(at(d0));
  for (const p of P) if (p.d > d0 + 1e-6 && p.d < d1 - 1e-6) out.push({ x: p.x, y: p.y, d: p.d });
  out.push(at(d1));
  return out;
}

export interface OutlineOpts { scale: number; brush: Brush; widths: WidthPt[]; width: number; cap: StrokeStyle["cap"]; join: StrokeStyle["join"]; miter: number }

function halfWidths(o: OutlineOpts, u: number, tx: number, ty: number): [number, number] {
  const [l, r] = widthAt(o.widths, u);
  let m = 1;
  if (o.brush.type === "calligraphic") {
    const a = (o.brush.angle * Math.PI) / 180;
    // nib ellipse projected on the stroke normal
    const nx = -ty, ny = tx, c = nx * Math.cos(a) + ny * Math.sin(a), s = -nx * Math.sin(a) + ny * Math.cos(a);
    m = Math.sqrt(c * c + o.brush.roundness * o.brush.roundness * s * s);
  }
  const h = (o.width * o.scale) / 2 * m;
  return [h * l, h * r];
}

// Polygons (to fill with nonzero) that form the stroke of a flattened path
export function strokePolygons(f: Flat, o: OutlineOpts, intervals: [number, number][]): P2[][] {
  const polys: P2[][] = [];
  const L = f.length || 1;
  const cornerDs = f.pts.filter((p, i) => p.corner && i > 0 && (f.closed || i < f.pts.length - 1)).map((p) => p.d);
  for (const [d0, d1] of intervals) {
    // split at corners so joins are drawn separately
    const cuts = [d0, ...cornerDs.filter((d) => d > d0 + 1e-6 && d < d1 - 1e-6), d1];
    for (let c = 0; c < cuts.length - 1; c++) {
      const pts = sampleRange(f, cuts[c], cuts[c + 1]);
      if (pts.length < 2) continue;
      const left: P2[] = [], right: P2[] = [];
      const tans: P2[] = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        return [dx / len, dy / len];
      });
      pts.forEach((p, i) => {
        const [tx, ty] = tans[i], [hl, hr] = halfWidths(o, p.d / L, tx, ty);
        left.push([p.x - ty * hl, p.y + tx * hl]);
        right.push([p.x + ty * hr, p.y - tx * hr]);
      });
      const poly: P2[] = left.slice();
      const isStart = c === 0, isEnd = c === cuts.length - 2;
      const pathStart = isStart && (d0 > 1e-6 || !f.closed), pathEnd = isEnd && (d1 < L - 1e-6 || !f.closed);
      if (pathEnd) capPoints(poly, pts[pts.length - 1], tans[tans.length - 1], halfWidths(o, d1 / L, tans[tans.length - 1][0], tans[tans.length - 1][1]), o.cap, 1);
      for (let i = right.length - 1; i >= 0; i--) poly.push(right[i]);
      if (pathStart) capPoints(poly, pts[0], tans[0], halfWidths(o, d0 / L, tans[0][0], tans[0][1]), o.cap, -1);
      polys.push(poly);
    }
    // joins at corners inside this interval
    for (const d of cornerDs) if (d > d0 + 1e-6 && d < d1 - 1e-6) { const j = joinPoly(f, d, o); if (j) polys.push(j); }
  }
  return polys;
}
function capPoints(poly: P2[], p: { x: number; y: number }, t: P2, hw: [number, number], cap: StrokeStyle["cap"], dir: 1 | -1) {
  const h = (hw[0] + hw[1]) / 2;
  if (h <= 1e-6 || cap === "butt") return;
  const [tx, ty] = [t[0] * dir, t[1] * dir];
  if (cap === "square") {
    // extend both sides past the end by half the width
    const last = poly[poly.length - 1], other: P2 = [2 * p.x - last[0], 2 * p.y - last[1]];
    poly.push([last[0] + tx * h, last[1] + ty * h], [other[0] + tx * h, other[1] + ty * h]);
    return;
  }
  // round: half circle from the current outline point, over the tip, to the other side
  const last = poly[poly.length - 1];
  const a0 = Math.atan2(last[1] - p.y, last[0] - p.x);
  const sgn = Math.cos(a0 + Math.PI / 2) * tx + Math.sin(a0 + Math.PI / 2) * ty > 0 ? 1 : -1;
  for (let k = 1; k < 12; k++) {
    const a = a0 + sgn * (k / 12) * Math.PI;
    poly.push([p.x + Math.cos(a) * h, p.y + Math.sin(a) * h]);
  }
}
function joinPoly(f: Flat, d: number, o: OutlineOpts): P2[] | null {
  const P = f.pts;
  const i = P.findIndex((p) => Math.abs(p.d - d) < 1e-6);
  if (i < 0) return null;
  const prev = P[i > 0 ? i - 1 : P.length - 2], next = P[i < P.length - 1 ? i + 1 : 1], p = P[i];
  const t0x = p.x - prev.x, t0y = p.y - prev.y, l0 = Math.hypot(t0x, t0y) || 1;
  const t1x = next.x - p.x, t1y = next.y - p.y, l1 = Math.hypot(t1x, t1y) || 1;
  const a: P2 = [t0x / l0, t0y / l0], b: P2 = [t1x / l1, t1y / l1];
  const cross = a[0] * b[1] - a[1] * b[0];
  const [hl, hr] = halfWidths(o, d / (f.length || 1), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  const side = cross > 0 ? -1 : 1, h = side > 0 ? hl : hr;   // outer side of the turn
  if (h <= 1e-6) return null;
  const na: P2 = [-a[1] * side, a[0] * side], nb: P2 = [-b[1] * side, b[0] * side];
  const pa: P2 = [p.x + na[0] * h, p.y + na[1] * h], pb: P2 = [p.x + nb[0] * h, p.y + nb[1] * h];
  const poly: P2[] = [[p.x, p.y], pa];
  if (o.join === "round") {
    let a0 = Math.atan2(na[1], na[0]), a1 = Math.atan2(nb[1], nb[0]);
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 1; k < 10; k++) { const t = a0 + (da * k) / 10; poly.push([p.x + Math.cos(t) * h, p.y + Math.sin(t) * h]); }
  } else if (o.join === "miter") {
    const cosT = a[0] * b[0] + a[1] * b[1], half = Math.acos(Math.max(-1, Math.min(1, cosT))) / 2;
    const ratio = 1 / Math.max(1e-6, Math.cos(half));
    if (ratio <= o.miter) {
      const mx = na[0] + nb[0], my = na[1] + nb[1], ml = Math.hypot(mx, my) || 1;
      poly.push([p.x + (mx / ml) * h * ratio, p.y + (my / ml) * h * ratio]);
    }
  }
  poly.push(pb);
  return poly;
}

// --------------------------------------------------------- arrowheads ----
function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number, w: number, a: ArrowHead) {
  if (a.type === "none") return;
  const s = Math.max(1, w) * a.scale, L = s * 3.2, H = s * 1.9;
  const nx = -ty, ny = tx;
  ctx.beginPath();
  if (a.type === "triangle" || a.type === "open") {
    ctx.moveTo(x + tx * L * 0.3, y + ty * L * 0.3);
    ctx.lineTo(x - tx * L * 0.7 + nx * H, y - ty * L * 0.7 + ny * H);
    if (a.type === "triangle") ctx.lineTo(x - tx * L * 0.7 - nx * H, y - ty * L * 0.7 - ny * H);
    else { ctx.moveTo(x + tx * L * 0.3, y + ty * L * 0.3); ctx.lineTo(x - tx * L * 0.7 - nx * H, y - ty * L * 0.7 - ny * H); }
  } else if (a.type === "circle") ctx.arc(x, y, s * 1.4, 0, Math.PI * 2);
  else if (a.type === "square") { ctx.moveTo(x + (tx + nx) * s * 1.2, y + (ty + ny) * s * 1.2); ctx.lineTo(x + (tx - nx) * s * 1.2, y + (ty - ny) * s * 1.2); ctx.lineTo(x + (-tx - nx) * s * 1.2, y + (-ty - ny) * s * 1.2); ctx.lineTo(x + (-tx + nx) * s * 1.2, y + (-ty + ny) * s * 1.2); }
  else if (a.type === "bar") { ctx.moveTo(x + nx * H, y + ny * H); ctx.lineTo(x - nx * H, y - ny * H); }
  if (a.type === "open" || a.type === "bar") { ctx.lineWidth = Math.max(1, w); ctx.lineCap = "round"; ctx.stroke(); }
  else { ctx.closePath(); ctx.fill(); }
}

// ------------------------------------------------------------- drawing ---
export interface DrawOpts { scale?: number }

function clipAlign(ctx: CanvasRenderingContext2D, paths: VPath[], align: StrokeStyle["align"]) {
  if (align === "center") return 1;
  const closed = paths.filter((p) => p.closed);
  if (!closed.length) return 1;
  const clip = new Path2D();
  if (align === "outside") clip.rect(-1e6, -1e6, 2e6, 2e6);
  for (const p of closed) tracePath(clip, p);
  ctx.clip(clip, align === "outside" ? "evenodd" : "nonzero");
  return 2;   // stroke twice as wide; half of it is clipped away
}

export function drawStroke(ctx: CanvasRenderingContext2D, paths: VPath[], st: StrokeStyle, opts: DrawOpts = {}) {
  if (!st.on || st.width <= 0 || st.opacity <= 0) return;
  const scale = opts.scale ?? 1;
  const box = bbox(paths);
  ctx.save();
  ctx.globalAlpha *= st.opacity;
  const mult = clipAlign(ctx, paths, st.align);
  const color = paintStyle(ctx, st.paint, box);
  if (!needsGeometry(st)) {
    // fast path: native canvas stroke
    ctx.lineWidth = st.width * scale * mult; ctx.lineCap = st.cap === "square" ? "square" : st.cap; ctx.lineJoin = st.join; ctx.miterLimit = st.miter;
    ctx.setLineDash(st.dash.map((d) => d * scale)); ctx.lineDashOffset = st.dashOffset * scale;
    ctx.strokeStyle = color;
    ctx.beginPath(); for (const p of paths) tracePath(ctx, p); ctx.stroke();
    ctx.setLineDash([]);
  } else {
    const o: OutlineOpts = { scale: scale * mult, brush: st.brush, widths: st.widths, width: st.width, cap: st.cap, join: st.join, miter: st.miter };
    for (const p of paths) {
      const f = flatten(p, 0.3);
      if (f.pts.length < 2) continue;
      const iv = dashIntervals(f, st.dash.map((d) => d * scale), st.dashOffset * scale, st.dashAlign);
      if (st.gradientMode === "along" && st.paint.type !== "solid") {
        // paint each small piece with the colour at its position along the stroke
        const step = Math.max(2, f.length / 160);
        for (const [a, b] of iv) for (let d = a; d < b; d += step) {
          const polys = strokePolygons(f, { ...o, cap: d + step >= b ? o.cap : "butt" }, [[d, Math.min(b, d + step * 1.15)]]);
          ctx.fillStyle = colorAt(st.paint, (d + step / 2) / (f.length || 1));
          ctx.beginPath(); for (const poly of polys) polyPath(ctx, poly); ctx.fill("nonzero");
        }
      } else {
        ctx.fillStyle = color;
        ctx.beginPath(); for (const poly of strokePolygons(f, o, iv)) polyPath(ctx, poly); ctx.fill("nonzero");
      }
    }
  }
  // arrowheads (in stroke colour)
  if (st.start.type !== "none" || st.end.type !== "none") {
    ctx.fillStyle = typeof color === "string" ? color : colorAt(st.paint, 1);
    ctx.strokeStyle = ctx.fillStyle;
    for (const p of paths) {
      if (p.closed || p.nodes.length < 2) continue;
      const f = flatten(p, 0.5), P = f.pts, w = st.width * scale;
      if (st.end.type !== "none") { const a = P[P.length - 2], b = P[P.length - 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; drawArrow(ctx, b.x, b.y, (b.x - a.x) / l, (b.y - a.y) / l, w, st.end); }
      if (st.start.type !== "none") { const a = P[1], b = P[0], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; drawArrow(ctx, b.x, b.y, (b.x - a.x) / l, (b.y - a.y) / l, w, st.start); }
    }
  }
  ctx.restore();
}
function polyPath(ctx: CanvasRenderingContext2D, poly: P2[]) {
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  ctx.closePath();
}

export function drawFill(ctx: CanvasRenderingContext2D, paths: VPath[], fl: FillStyle) {
  if (!fl.on || fl.opacity <= 0) return;
  const closed = paths.filter((p) => p.nodes.length > 2);
  if (!closed.length) return;
  ctx.save();
  ctx.globalAlpha *= fl.opacity;
  ctx.fillStyle = paintStyle(ctx, fl.paint, bbox(closed));
  ctx.beginPath(); for (const p of closed) tracePath(ctx, p); ctx.fill(fl.rule);
  ctx.restore();
}

export function drawAppearance(ctx: CanvasRenderingContext2D, paths: VPath[], app: Appearance, opts: DrawOpts = {}) {
  for (const it of app.items) {
    if (it.kind === "fill") drawFill(ctx, paths, it);
    else drawStroke(ctx, paths, it, opts);
  }
}
