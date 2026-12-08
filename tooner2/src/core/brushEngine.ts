// BR1 (TOONER2_FEATURE_PLAN.md "BR plan", mockup m16): the brush engine. A brush stroke is a shape whose geometry is the CENTRE PATH and
// whose stroke carries the brush (Stroke.brush): the recipe (Photoshop's Brush Settings) + the pen samples along the path. The raster
// workers stamp the tip along the path (dabs), so a stroke is drawn, cached, bent (FFD / bones / Bend & mesh) and exported like any shape,
// and editing its path (Edit points, Curvature pen, Liquify...) or its recipe repaints it. Everything here is deterministic (a seed per
// stroke): the same stroke gives the same dabs at every zoom.
import { geomToPaths } from "./paths";
import { sampleNodes } from "./fit";
import type { Geom, Stroke } from "./types";

// Photoshop's "Control" of a jitter: what drives it besides the random part
export type Ctl = "off" | "fade" | "pressure" | "tilt" | "wheel" | "rotation" | "direction" | "initial";
export const CTL_LABEL: Record<Ctl, string> = { off: "Off", fade: "Fade", pressure: "Pen Pressure", tilt: "Pen Tilt", wheel: "Stylus Wheel", rotation: "Rotation", direction: "Direction", initial: "Initial Direction" };
export const TIPS = ["round", "chalk", "pencil", "charcoal", "wet", "spatter", "leaf", "star", "grass", "bristle", "square", "dots", "sponge", "ring", "flat", "hair"] as const;
export type TipId = (typeof TIPS)[number];
export const TIP_LABEL: Record<TipId, string> = { round: "Round", chalk: "Chalk", pencil: "Pencil grain", charcoal: "Charcoal", wet: "Wet round", spatter: "Spatter", leaf: "Leaf", star: "Star", grass: "Grass", bristle: "Bristles", square: "Square", dots: "Dots", sponge: "Sponge", ring: "Ring", flat: "Flat nib", hair: "Hair" };

export interface ShapeDyn { on: boolean; sizeJ: number; sizeC: Ctl; minD: number; tiltScale: number; angJ: number; angC: Ctl; roundJ: number; roundC: Ctl; minRound: number; flipXJ: boolean; flipYJ: boolean }
export interface Scatter { on: boolean; scatter: number; both: boolean; scatC: Ctl; count: number; countJ: number; countC: Ctl }
export interface Transfer { on: boolean; opJ: number; opC: Ctl; minOp: number; flowJ: number; flowC: Ctl; minFlow: number }
// one brush = its tip + all sections (BR2 adds Texture, Dual Brush, Color Dynamics, Brush Pose, Noise, Wet Edges, Build-up)
export interface DabRecipe {
  tip: TipId; hardness: number; spacing: number; angle: number; roundness: number; flipX: boolean; flipY: boolean;      // Brush Tip Shape (spacing = part of the size)
  flow: number; fade: number; taper: number;      // flow per dab; Fade control length (dabs); vector only: taper ends (part of the length)
  dyn: ShapeDyn; scat: Scatter; xfer: Transfer;
}
// stored on the stroke: the recipe + the pen along the path (evenly by length, 0..1 each) + the seed
export interface BrushData { r: DabRecipe; seed: number; pr?: number[]; tl?: number[]; tw?: number[]; wh?: number[] }
export interface Dab { x: number; y: number; s: number; a: number; r: number; fx: number; fy: number; o: number }      // centre, size, angle (rad), roundness, flips (+-1), alpha

export const DYN0: ShapeDyn = { on: false, sizeJ: 0, sizeC: "pressure", minD: 0.2, tiltScale: 0, angJ: 0, angC: "off", roundJ: 0, roundC: "off", minRound: 0.25, flipXJ: false, flipYJ: false };
export const SCAT0: Scatter = { on: false, scatter: 0, both: false, scatC: "off", count: 1, countJ: 0, countC: "off" };
export const XFER0: Transfer = { on: false, opJ: 0, opC: "off", minOp: 0, flowJ: 0, flowC: "off", minFlow: 0 };
export const RECIPE0: DabRecipe = { tip: "round", hardness: 1, spacing: 0.1, angle: 0, roundness: 1, flipX: false, flipY: false, flow: 1, fade: 25, taper: 0, dyn: { ...DYN0, on: true }, scat: { ...SCAT0 }, xfer: { ...XFER0 } };
// a recipe from older / partial data (presets saved before a section existed)
export const fullRecipe = (r: Partial<DabRecipe> | undefined): DabRecipe => ({ ...RECIPE0, ...r, dyn: { ...DYN0, ...RECIPE0.dyn, ...r?.dyn }, scat: { ...SCAT0, ...r?.scat }, xfer: { ...XFER0, ...r?.xfer } });

// how far the dabs can reach past the centre path (local units): the raster / culling pad
export function brushPad(s: Stroke): number {
  const r = s.brush?.r; if (!r) return s.width / 2 + 1;
  const sc = r.scat.on ? r.scat.scatter : 0;
  return s.width * (0.72 + sc * 0.5) + 1;
}

// the centre path as a polyline with arc length
function flatten(g: Geom): { pts: [number, number][]; cum: number[] }[] {
  return geomToPaths(g).filter((sp) => sp.nodes.length).map((sp) => {
    const pts = sp.nodes.length === 1 ? [[sp.nodes[0].x, sp.nodes[0].y] as [number, number]] : sampleNodes(sp.nodes, sp.closed, 16) as [number, number][];
    if (sp.closed && pts.length) pts.push(pts[0]);
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum };
  });
}
const look = (a: number[] | undefined, u: number, dflt: number) => { if (!a || !a.length) return dflt; const f = Math.max(0, Math.min(1, u)) * (a.length - 1), i = Math.floor(f), t = f - i; return a[i] * (1 - t) + a[Math.min(a.length - 1, i + 1)] * t; };

// all the dabs of a stroke (local units, the stroke's own space): Brush Tip Shape + Shape Dynamics + Scattering + Transfer
export function dabsOf(g: Geom, s: Stroke, maxDabs = 30000): Dab[] {
  const b = s.brush; if (!b) return [];
  const r = b.r, size = Math.max(0.05, s.width), out: Dab[] = [];
  let seed = (b.seed | 0) || 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const lines = flatten(g), total = lines.reduce((m, l) => m + l.cum[l.cum.length - 1], 0);
  const step0 = Math.max(size * Math.max(0.01, r.spacing), total / maxDabs, 0.05);
  let along = 0, n = 0, initial: number | null = null;
  for (const L of lines) {
    const len = L.cum[L.cum.length - 1];
    if (len <= 0) { const [x, y] = L.pts[0]; out.push({ x, y, s: size, a: (r.angle * Math.PI) / 180, r: r.roundness, fx: 1, fy: 1, o: r.flow }); continue; }
    let i = 1;
    for (let d = 0; d <= len + 1e-9;) {
      while (i < L.pts.length - 1 && L.cum[i] < d) i++;
      const p0 = L.pts[i - 1], p1 = L.pts[i], seg = L.cum[i] - L.cum[i - 1] || 1, t = Math.max(0, Math.min(1, (d - L.cum[i - 1]) / seg));
      const x = p0[0] + (p1[0] - p0[0]) * t, y = p0[1] + (p1[1] - p0[1]) * t, dir = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      if (initial === null) initial = dir;
      const u = total > 0 ? (along + d) / total : 0, pr = look(b.pr, u, 1), tl = look(b.tl, u, 0), tw = look(b.tw, u, 0), wh = look(b.wh, u, 1);
      const fadeK = Math.max(0, 1 - n / Math.max(1, r.fade));
      // a Control's 0..1 value at this dab (direction / initial direction are angles, handled where used)
      const cv = (c: Ctl) => (c === "pressure" ? pr : c === "tilt" ? tl : c === "wheel" ? wh : c === "rotation" ? tw : c === "fade" ? fadeK : 1);
      let sz = size, ang = (r.angle * Math.PI) / 180, rd = r.roundness, fx = r.flipX ? -1 : 1, fy = r.flipY ? -1 : 1;
      if (r.taper > 0) { const e = Math.min(u, 1 - u) / Math.max(0.01, r.taper * 0.5); sz *= Math.max(0.05, Math.min(1, e)); }
      const D = r.dyn;
      if (D.on) {
        const k = D.sizeC === "off" || D.sizeC === "direction" || D.sizeC === "initial" ? 1 : D.minD + (1 - D.minD) * cv(D.sizeC);
        sz *= Math.max(D.minD, k * (1 - D.sizeJ * rnd()));
        if (D.tiltScale) sz *= 1 + D.tiltScale * tl;
        if (D.angC === "direction") ang += dir; else if (D.angC === "initial") ang += initial ?? 0; else if (D.angC !== "off") ang += cv(D.angC) * Math.PI * 2;
        ang += (rnd() * 2 - 1) * D.angJ * Math.PI;
        const rk = D.roundC === "off" || D.roundC === "direction" || D.roundC === "initial" ? 1 : D.minRound + (1 - D.minRound) * cv(D.roundC);
        rd *= Math.max(D.minRound, rk * (1 - D.roundJ * rnd()));
        if (D.flipXJ && rnd() < 0.5) fx = -fx;
        if (D.flipYJ && rnd() < 0.5) fy = -fy;
      }
      const S = r.scat, X = r.xfer;
      let cnt = 1; if (S.on) { const ck = S.countC === "off" || S.countC === "direction" || S.countC === "initial" ? 1 : cv(S.countC); cnt = Math.max(1, Math.round(S.count * ck * (1 - S.countJ * rnd()))); }
      for (let c = 0; c < cnt; c++) {
        let dx = 0, dy = 0;
        if (S.on && S.scatter > 0) {
          const sk = S.scatC === "off" || S.scatC === "direction" || S.scatC === "initial" ? 1 : cv(S.scatC), amt = S.scatter * sz * 0.5 * sk, nx = -Math.sin(dir), ny = Math.cos(dir), off = (rnd() * 2 - 1) * amt;
          dx = nx * off; dy = ny * off;
          if (S.both) { const o2 = (rnd() * 2 - 1) * amt; dx += Math.cos(dir) * o2; dy += Math.sin(dir) * o2; }
        }
        let o = r.flow;
        if (X.on) {
          const ok = X.opC === "off" || X.opC === "direction" || X.opC === "initial" ? 1 : X.minOp + (1 - X.minOp) * cv(X.opC), fk = X.flowC === "off" || X.flowC === "direction" || X.flowC === "initial" ? 1 : X.minFlow + (1 - X.minFlow) * cv(X.flowC);
          o *= ok * (1 - X.opJ * rnd()) * fk * (1 - X.flowJ * rnd());
        }
        out.push({ x: x + dx, y: y + dy, s: sz, a: ang, r: Math.max(0.01, rd), fx, fy, o: Math.max(0, Math.min(1, o)) });
      }
      n++;
      d += Math.max(step0 * Math.max(0.05, sz / size), 0.05);      // spacing follows the current size (as in Photoshop)
      if (out.length >= maxDabs) return out;
    }
    along += len;
  }
  return out;
}

// ---- tips (alpha masks), drawn once per tip / hardness / pixel size; procedural tips are seeded (the same everywhere) ----
type Cv = OffscreenCanvas;
const TIPC = new Map<string, Cv>();
export function tipMask(tip: TipId, hardness: number, px: number): Cv {
  const N = Math.max(8, Math.min(256, 2 ** Math.ceil(Math.log2(Math.max(8, px))))), h = Math.round(hardness * 20) / 20, key = tip + "|" + h + "|" + N;
  const hit = TIPC.get(key); if (hit) return hit;
  const c = new OffscreenCanvas(N, N), x = c.getContext("2d")!, m = N / 2;
  let sd = 0; for (const ch of tip) sd = (sd * 31 + ch.charCodeAt(0)) % 2147483647; sd = sd || 7;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  x.fillStyle = "#fff"; x.strokeStyle = "#fff";
  const radial = (hh: number) => { const g = x.createRadialGradient(m, m, 0, m, m, m); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(Math.min(0.999, hh), "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(m, m, m, 0, Math.PI * 2); x.fill(); };
  const speck = (n: number, r0: number, r1: number, spread: number, a = 1) => { for (let i = 0; i < n; i++) { const t = rnd() * 6.283, d = Math.sqrt(rnd()) * spread; x.globalAlpha = a * (0.4 + rnd() * 0.6); x.beginPath(); x.arc(m + Math.cos(t) * d, m + Math.sin(t) * d, (r0 + rnd() * (r1 - r0)) * N / 64, 0, 7); x.fill(); } x.globalAlpha = 1; };
  switch (tip) {
    case "round": if (h >= 0.999) { x.beginPath(); x.arc(m, m, m - 0.5, 0, 7); x.fill(); } else radial(h); break;
    case "flat": x.save(); x.translate(m, m); x.scale(1, 0.2); x.beginPath(); x.arc(0, 0, m * 0.95, 0, 7); x.fill(); x.restore(); break;
    case "pencil": speck(260, 0.6, 1.4, m * 0.5); break;
    case "chalk": speck(420, 0.8, 2.2, m * 0.92, 0.85); break;
    case "charcoal": x.save(); x.translate(m, m); x.rotate(0.5); for (let i = 0; i < 110; i++) { x.globalAlpha = 0.25 + rnd() * 0.6; x.fillRect(-m * 0.9 + rnd() * m * 1.8, -m * 0.35 + rnd() * m * 0.7, (1 + rnd() * 6) * N / 64, (1 + rnd() * 2) * N / 64); } x.restore(); x.globalAlpha = 1; break;
    case "wet": { const g = x.createRadialGradient(m, m, m * 0.2, m, m, m * 0.95); g.addColorStop(0, "rgba(255,255,255,.35)"); g.addColorStop(0.82, "rgba(255,255,255,.45)"); g.addColorStop(0.92, "rgba(255,255,255,.9)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); for (let a = 0; a < 6.3; a += 0.3) { const rr = m * (0.8 + rnd() * 0.18); x.lineTo(m + Math.cos(a) * rr, m + Math.sin(a) * rr); } x.fill(); break; }
    case "spatter": speck(26, 1, 5, m * 0.95); break;
    case "leaf": x.save(); x.translate(m, m); x.beginPath(); x.moveTo(-m * 0.9, 0); x.quadraticCurveTo(0, -m * 0.6, m * 0.9, 0); x.quadraticCurveTo(0, m * 0.6, -m * 0.9, 0); x.fill(); x.globalCompositeOperation = "destination-out"; x.lineWidth = Math.max(1, N / 40); x.beginPath(); x.moveTo(-m * 0.8, 0); x.lineTo(m * 0.8, 0); x.stroke(); x.restore(); break;
    case "star": x.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? m * 0.38 : m * 0.95, a = (i * Math.PI) / 5 - Math.PI / 2; x.lineTo(m + Math.cos(a) * rr, m + Math.sin(a) * rr); } x.fill(); break;
    case "grass": x.lineCap = "round"; for (let i = 0; i < 7; i++) { const bx = m + (rnd() - 0.5) * m, hh = m * (0.8 + rnd() * 0.9); x.lineWidth = (1.5 + rnd() * 2) * N / 64; x.beginPath(); x.moveTo(bx, N - 2); x.quadraticCurveTo(bx + (rnd() - 0.5) * N / 6, N - hh * 0.6, bx + (rnd() - 0.5) * N / 3, N - hh); x.stroke(); } break;
    case "bristle": for (let i = 0; i < 34; i++) { x.globalAlpha = 0.5 + rnd() * 0.5; x.beginPath(); x.arc(m + (rnd() - 0.5) * m * 1.7, m + (rnd() - 0.5) * m * 0.6, (1 + rnd() * 2.2) * N / 64, 0, 7); x.fill(); } x.globalAlpha = 1; break;
    case "hair": x.lineCap = "round"; for (let i = 0; i < 16; i++) { x.globalAlpha = 0.5 + rnd() * 0.5; x.lineWidth = (0.6 + rnd()) * N / 64; const y = m + (rnd() - 0.5) * m * 1.6; x.beginPath(); x.moveTo(m - m * 0.2, y); x.lineTo(m + m * 0.2, y + (rnd() - 0.5) * 4); x.stroke(); } x.globalAlpha = 1; break;
    case "square": x.fillRect(m * 0.25, m * 0.25, m * 1.5, m * 1.5); break;
    case "dots": for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { x.beginPath(); x.arc(m + i * m * 0.55, m + j * m * 0.55, m * 0.18, 0, 7); x.fill(); } break;
    case "sponge": speck(60, 2, 7, m * 0.85, 0.7); break;
    case "ring": x.lineWidth = m * 0.25; x.beginPath(); x.arc(m, m, m * 0.7, 0, 7); x.stroke(); break;
  }
  TIPC.set(key, c); return c;
}
const TINT = new Map<string, Cv>();
function tinted(tip: TipId, hardness: number, px: number, color: string): Cv {
  const t = tipMask(tip, hardness, px), key = tip + "|" + Math.round(hardness * 20) + "|" + t.width + "|" + color, hit = TINT.get(key); if (hit) return hit;
  const c = new OffscreenCanvas(t.width, t.height), x = c.getContext("2d")!; x.drawImage(t, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  if (TINT.size > 200) TINT.clear(); TINT.set(key, c); return c;
}
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
// stamp the stroke into ctx (its transform maps local units to pixels; k = pixels per unit)
export function paintBrushStroke(ctx: Ctx, g: Geom, s: Stroke, k: number, dabs = dabsOf(g, s)) {
  const b = s.brush; if (!b) return;
  for (const d of dabs) {
    if (d.o <= 0.002) continue;
    const img = tinted(b.r.tip, b.r.hardness, d.s * k, s.color);
    ctx.save(); ctx.globalAlpha = d.o; ctx.translate(d.x, d.y); ctx.rotate(d.a); ctx.scale(d.fx, d.r * d.fy); ctx.drawImage(img, -d.s / 2, -d.s / 2, d.s, d.s); ctx.restore();
  }
}
