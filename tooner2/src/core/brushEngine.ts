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
export type TipId = (typeof TIPS)[number] | `img:${string}`;      // img:<id> = a picture tip (BR2b: .abr sampled tips, Tip from selection) - its picture rides in DabRecipe.tipImg
export type TipImg = { id: string; data: string; w: number; h: number };      // data = PNG data URL (white + alpha), at most 128 px
export const tipLabel = (t: TipId) => (t.startsWith("img:") ? "Picture tip" : TIP_LABEL[t as (typeof TIPS)[number]]);
export const TIP_LABEL: Record<(typeof TIPS)[number], string> = { round: "Round", chalk: "Chalk", pencil: "Pencil grain", charcoal: "Charcoal", wet: "Wet round", spatter: "Spatter", leaf: "Leaf", star: "Star", grass: "Grass", bristle: "Bristles", square: "Square", dots: "Dots", sponge: "Sponge", ring: "Ring", flat: "Flat nib", hair: "Hair" };

export interface ShapeDyn { on: boolean; sizeJ: number; sizeC: Ctl; minD: number; tiltScale: number; angJ: number; angC: Ctl; roundJ: number; roundC: Ctl; minRound: number; flipXJ: boolean; flipYJ: boolean }
export interface Scatter { on: boolean; scatter: number; both: boolean; scatC: Ctl; count: number; countJ: number; countC: Ctl }
export interface Transfer { on: boolean; opJ: number; opC: Ctl; minOp: number; flowJ: number; flowC: Ctl; minFlow: number }
// BR2a: Texture (a grain in the paint), Dual Brush (a second tip masks the first), Color Dynamics, Brush Pose (pen values for a mouse)
export const GRAINS = ["canvas", "paper", "burlap", "concrete", "noise", "wood"] as const;
export type GrainId = (typeof GRAINS)[number];
export const GRAIN_LABEL: Record<GrainId, string> = { canvas: "Canvas", paper: "Paper", burlap: "Burlap", concrete: "Concrete", noise: "Noise", wood: "Wood grain" };
export const TEX_MODES = ["multiply", "subtract", "darken", "overlay", "colorDodge", "colorBurn", "linearBurn", "hardMix", "linearHeight", "height"] as const;
export type TexMode = (typeof TEX_MODES)[number];
export const MODE_LABEL: Record<TexMode, string> = { multiply: "Multiply", subtract: "Subtract", darken: "Darken", overlay: "Overlay", colorDodge: "Color Dodge", colorBurn: "Color Burn", linearBurn: "Linear Burn", hardMix: "Hard Mix", linearHeight: "Linear Height", height: "Height" };
export const DUAL_MODES: TexMode[] = ["multiply", "darken", "overlay", "colorDodge", "colorBurn", "linearBurn", "hardMix", "linearHeight"];
export interface TexSec { on: boolean; grain: GrainId; invert: boolean; scale: number; bright: number; contrast: number; each: boolean; mode: TexMode; depth: number; minDepth: number; depthJ: number; depthC: Ctl }
export interface DualSec { on: boolean; mode: TexMode; tip: TipId; size: number; spacing: number; scatter: number; both: boolean; count: number; flip: boolean }      // size = part of the main size
export interface ColorSec { on: boolean; perTip: boolean; fgbgJ: number; fgbgC: Ctl; hueJ: number; satJ: number; briJ: number; purity: number }
export interface PoseSec { on: boolean; tilt: number; tiltOn: boolean; rot: number; rotOn: boolean; pressure: number; prOn: boolean }      // *On = override a pen's own value too
// one brush = its tip + all of Photoshop's sections
export interface DabRecipe {
  tip: TipId; hardness: number; spacing: number; angle: number; roundness: number; flipX: boolean; flipY: boolean;      // Brush Tip Shape (spacing = part of the size)
  flow: number; fade: number; taper: number;      // flow per dab; Fade control length (dabs); vector only: taper ends (part of the length)
  dyn: ShapeDyn; scat: Scatter; xfer: Transfer;
  tex: TexSec; dual: DualSec; color: ColorSec; pose: PoseSec; bg: string;      // bg = the background colour (Foreground / Background jitter)
  tipImg?: TipImg;      // the picture of an img: tip
  noise: boolean; wet: boolean; build: boolean; protect: boolean;
}
// stored on the stroke: the recipe + the pen along the path (evenly by length, 0..1 each; dw = how long the pen rested: Build-up) + the seed
export interface BrushData { r: DabRecipe; seed: number; pr?: number[]; tl?: number[]; tw?: number[]; wh?: number[]; dw?: number[] }
export interface Dab { x: number; y: number; s: number; a: number; r: number; fx: number; fy: number; o: number; c?: string; dp?: number }      // centre, size, angle (rad), roundness, flips (+-1), alpha; c = its colour (Color Dynamics), dp = its texture depth (Texture Each Tip)

export const DYN0: ShapeDyn = { on: false, sizeJ: 0, sizeC: "pressure", minD: 0.2, tiltScale: 0, angJ: 0, angC: "off", roundJ: 0, roundC: "off", minRound: 0.25, flipXJ: false, flipYJ: false };
export const SCAT0: Scatter = { on: false, scatter: 0, both: false, scatC: "off", count: 1, countJ: 0, countC: "off" };
export const XFER0: Transfer = { on: false, opJ: 0, opC: "off", minOp: 0, flowJ: 0, flowC: "off", minFlow: 0 };
export const TEX0: TexSec = { on: false, grain: "canvas", invert: false, scale: 1, bright: 0, contrast: 0, each: true, mode: "multiply", depth: 0.6, minDepth: 0, depthJ: 0, depthC: "off" };
export const DUAL0: DualSec = { on: false, mode: "multiply", tip: "spatter", size: 1, spacing: 0.25, scatter: 0, both: false, count: 1, flip: false };
export const COLOR0: ColorSec = { on: false, perTip: true, fgbgJ: 0, fgbgC: "off", hueJ: 0, satJ: 0, briJ: 0, purity: 0 };
export const POSE0: PoseSec = { on: false, tilt: 0, tiltOn: false, rot: 0, rotOn: false, pressure: 1, prOn: false };
export const RECIPE0: DabRecipe = { tip: "round", hardness: 1, spacing: 0.1, angle: 0, roundness: 1, flipX: false, flipY: false, flow: 1, fade: 25, taper: 0, dyn: { ...DYN0, on: true }, scat: { ...SCAT0 }, xfer: { ...XFER0 },
  tex: { ...TEX0 }, dual: { ...DUAL0 }, color: { ...COLOR0 }, pose: { ...POSE0 }, bg: "#ffffff", noise: false, wet: false, build: false, protect: false };
// a recipe from older / partial data (presets saved before a section existed)
export const fullRecipe = (r: Partial<DabRecipe> | undefined): DabRecipe => ({ ...RECIPE0, ...r, dyn: { ...DYN0, ...RECIPE0.dyn, ...r?.dyn }, scat: { ...SCAT0, ...r?.scat }, xfer: { ...XFER0, ...r?.xfer },
  tex: { ...TEX0, ...r?.tex }, dual: { ...DUAL0, ...r?.dual }, color: { ...COLOR0, ...r?.color }, pose: { ...POSE0, ...r?.pose } });

// how far the dabs can reach past the centre path (local units): the raster / culling pad
export function brushPad(s: Stroke): number {
  const r = s.brush?.r; if (!r) return s.width / 2 + 1;
  const sc = r.scat?.on ? r.scat.scatter : 0, dl = r.dual?.on ? r.dual.scatter * r.dual.size * 0.5 : 0;
  return s.width * (0.72 + Math.max(sc * 0.5, dl)) + 1;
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
  let along = 0, n = 0, initial: number | null = null, stCol: string | undefined;
  const C = r.color, T = r.tex;
  for (const L of lines) {
    const len = L.cum[L.cum.length - 1];
    if (len <= 0) { const [x, y] = L.pts[0]; out.push({ x, y, s: size, a: (r.angle * Math.PI) / 180, r: r.roundness, fx: 1, fy: 1, o: r.flow }); continue; }
    let i = 1;
    for (let d = 0; d <= len + 1e-9;) {
      while (i < L.pts.length - 1 && L.cum[i] < d) i++;
      const p0 = L.pts[i - 1], p1 = L.pts[i], seg = L.cum[i] - L.cum[i - 1] || 1, t = Math.max(0, Math.min(1, (d - L.cum[i - 1]) / seg));
      const x = p0[0] + (p1[0] - p0[0]) * t, y = p0[1] + (p1[1] - p0[1]) * t, dir = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      if (initial === null) initial = dir;
      const u = total > 0 ? (along + d) / total : 0, P = r.pose, pen = !!b.tl, po = P?.on;      // Brush Pose: a mouse stroke gets the pose's pen values; Override = a pen's too
      const pr = po && (P.prOn || !pen) ? P.pressure * look(b.pr, u, 1) ** (P.prOn ? 0 : 1) : look(b.pr, u, 1), tl = po && (P.tiltOn || !pen) ? P.tilt : look(b.tl, u, 0), tw = po && (P.rotOn || !pen) ? P.rot : look(b.tw, u, 0), wh = look(b.wh, u, 1);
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
        if (r.build && b.dw) o = Math.min(1, o * (1 + 3 * look(b.dw, u, 0)));      // Build-up: paint keeps flowing where the pen rested
        if (X.on) {
          const ok = X.opC === "off" || X.opC === "direction" || X.opC === "initial" ? 1 : X.minOp + (1 - X.minOp) * cv(X.opC), fk = X.flowC === "off" || X.flowC === "direction" || X.flowC === "initial" ? 1 : X.minFlow + (1 - X.minFlow) * cv(X.flowC);
          o *= ok * (1 - X.opJ * rnd()) * fk * (1 - X.flowJ * rnd());
        }
        const dab: Dab = { x: x + dx, y: y + dy, s: sz, a: ang, r: Math.max(0.01, rd), fx, fy, o: Math.max(0, Math.min(1, o)) };
        if (C?.on) { if (C.perTip || !stCol) stCol = dabColor(s.color, r, cv, rnd); dab.c = stCol; }
        if (T?.on && T.each) { const dk = T.depthC === "off" || T.depthC === "direction" || T.depthC === "initial" ? 1 : cv(T.depthC); dab.dp = Math.max(T.minDepth, Math.min(1, T.depth * dk * (1 - T.depthJ * rnd()))); }
        out.push(dab);
      }
      n++;
      d += Math.max(step0 * Math.max(0.05, sz / size), 0.05);      // spacing follows the current size (as in Photoshop)
      if (out.length >= maxDabs) return out;
    }
    along += len;
  }
  return out;
}

// ---- Color Dynamics: foreground / background mix, hue / saturation / brightness jitter, purity (colours rounded so tints cache) ----
function rgbOf(c: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (m) { const h = m[1].length === 3 ? m[1].split("").map((q) => q + q).join("") : m[1]; return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  const r = /rgba?\(([^)]+)\)/.exec(c); if (r) { const v = r[1].split(",").map((q) => parseFloat(q)); return [v[0] || 0, v[1] || 0, v[2] || 0]; }
  return [0, 0, 0];
}
function hsv([r, g, b]: [number, number, number]): [number, number, number] { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx]; }
function rgb([h, s, v]: [number, number, number]): [number, number, number] { const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
export function dabColor(fg: string, r: DabRecipe, cv: (c: Ctl) => number, rnd: () => number): string {
  const C = r.color, a = rgbOf(fg), bb = rgbOf(r.bg);
  const t = Math.max(0, Math.min(1, (C.fgbgC === "off" || C.fgbgC === "direction" || C.fgbgC === "initial" ? 0 : 1 - cv(C.fgbgC)) + C.fgbgJ * rnd()));
  let [h, s, v] = hsv([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t]);
  h = (h + (rnd() * 2 - 1) * C.hueJ * 180 + 360) % 360; s = Math.max(0, Math.min(1, s + (rnd() * 2 - 1) * C.satJ + C.purity)); v = Math.max(0, Math.min(1, v + (rnd() * 2 - 1) * C.briJ));
  const q = rgb([h, s, v]).map((x) => Math.max(0, Math.min(255, Math.round(x / 8) * 8)));
  return "#" + q.map((x) => Math.min(255, x).toString(16).padStart(2, "0")).join("");
}
// Dual Brush: the second tip's dabs along the same path (its own size / spacing / scatter / count; random flips)
export function dualDabsOf(g: Geom, s: Stroke): Dab[] {
  const b = s.brush, D = b?.r.dual; if (!b || !D?.on) return [];
  const r2 = fullRecipe({ tip: D.tip, spacing: D.spacing, hardness: 1, flow: 1, taper: b.r.taper, dyn: { ...DYN0, on: D.flip, sizeC: "off", flipXJ: D.flip, flipYJ: D.flip }, scat: { ...SCAT0, on: D.scatter > 0 || D.count > 1, scatter: D.scatter, both: D.both, count: D.count } });
  return dabsOf(g, { color: "#ffffff", width: Math.max(0.05, s.width * D.size), brush: { r: r2, seed: (b.seed | 0) + 7919 } });
}

// ---- picture tips: decoded once per thread (the raster workers load them before stamping; the renderer waits until they are ready) ----
const TIPIMG = new Map<string, ImageBitmap | null>(), TIPLOAD = new Map<string, Promise<void>>();
export const tipImgReady = (r: { tip: string; tipImg?: TipImg } | undefined) => !r || !r.tip.startsWith("img:") || TIPIMG.has(r.tip.slice(4));
export function loadTipImg(t: TipImg | undefined): Promise<void> {
  if (!t || TIPIMG.has(t.id)) return Promise.resolve();
  const hit = TIPLOAD.get(t.id); if (hit) return hit;
  const p = (async () => { try { TIPIMG.set(t.id, await createImageBitmap(await (await fetch(t.data)).blob())); } catch { TIPIMG.set(t.id, null); } })();
  TIPLOAD.set(t.id, p); return p;
}

// ---- tips (alpha masks), drawn once per tip / hardness / pixel size; procedural tips are seeded (the same everywhere) ----
type Cv = OffscreenCanvas;
const TIPC = new Map<string, Cv>();
export function tipMask(tip: TipId, hardness: number, px: number, fx: "" | "n" | "w" | "nw" = ""): Cv {      // fx: n = Noise, w = Wet Edges
  const N = Math.max(8, Math.min(256, 2 ** Math.ceil(Math.log2(Math.max(8, px))))), h = Math.round(hardness * 20) / 20, key = tip + "|" + h + "|" + N + "|" + fx;
  const hit = TIPC.get(key); if (hit) return hit;
  if (fx) { const c = tipFx(tipMask(tip, hardness, px), fx, tip + N); TIPC.set(key, c); return c; }
  if (tip.startsWith("img:")) {      // a picture tip: fitted into the square, centred (not ready yet = a round tip, not cached)
    const bm = TIPIMG.get(tip.slice(4)); if (!bm) return tipMask("round", 1, px);
    const c = new OffscreenCanvas(N, N), x = c.getContext("2d")!, k = N / Math.max(bm.width, bm.height); x.drawImage(bm, (N - bm.width * k) / 2, (N - bm.height * k) / 2, bm.width * k, bm.height * k);
    TIPC.set(key, c); return c;
  }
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
// Noise = grain in the soft part of the tip; Wet Edges = the paint gathers at the rim (the middle ~half as strong)
function tipFx(src: Cv, fx: string, sd0: string): Cv {
  const N = src.width, c = new OffscreenCanvas(N, N), x = c.getContext("2d")!;
  if (fx.includes("w")) {
    const bl = new OffscreenCanvas(N, N), bx = bl.getContext("2d")!; bx.filter = `blur(${Math.max(1, N / 10)}px)`; bx.drawImage(src, 0, 0);
    const a = src.getContext("2d")!.getImageData(0, 0, N, N), b = bx.getImageData(0, 0, N, N).data, d = a.data;
    for (let i = 3; i < d.length; i += 4) { const v = d[i] / 255, e = Math.max(0, v - (b[i] / 255) * 0.75); d[i] = Math.round(Math.min(1, v * 0.45 + e * 1.6) * 255); }
    x.putImageData(a, 0, 0);
  } else x.drawImage(src, 0, 0);
  if (fx.includes("n")) {
    let sd = 0; for (const ch of sd0) sd = (sd * 31 + ch.charCodeAt(0)) % 2147483647; sd = sd || 11;
    const im = x.getImageData(0, 0, N, N), d = im.data;
    for (let i = 3; i < d.length; i += 4) { const v = d[i]; if (v > 0 && v < 250) { sd = (sd * 16807) % 2147483647; d[i] = Math.round(v * (0.2 + 0.8 * (sd / 2147483647) ** 2)); } }
    x.putImageData(im, 0, 0);
  }
  return c;
}
const TINT = new Map<string, Cv>();
function tinted(tip: TipId, hardness: number, px: number, color: string, fx: "" | "n" | "w" | "nw" = ""): Cv {
  const t = tipMask(tip, hardness, px, fx), key = tip + "|" + Math.round(hardness * 20) + "|" + t.width + "|" + color + "|" + fx, hit = TINT.get(key); if (hit) return hit;
  const c = new OffscreenCanvas(t.width, t.height), x = c.getContext("2d")!; x.drawImage(t, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  if (TINT.size > 400) TINT.clear(); TINT.set(key, c); return c;
}
// ---- Texture: a grain tile (256 px), its brightness / contrast / invert, turned into "how much paint it takes away" for a mode + depth ----
const GRC = new Map<string, Cv>();
export function grainTile(id: GrainId): Cv {
  const hit = GRC.get(id); if (hit) return hit;
  const N = 256, c = new OffscreenCanvas(N, N), x = c.getContext("2d")!, im = x.createImageData(N, N), d = im.data;
  let sd = 0; for (const ch of id) sd = (sd * 31 + ch.charCodeAt(0)) % 2147483647; sd = sd || 13;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const vals = new Float32Array(N * N).map(() => rnd()), at = (i: number, j: number) => vals[((j + N) % N) * N + ((i + N) % N)];
  const smooth = (i: number, j: number, r: number) => { let m = 0, n = 0; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { m += at(i + a, j + b); n++; } return m / n; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let g = 0.5;
    if (id === "canvas") g = 0.5 + 0.28 * Math.sin((i / N) * Math.PI * 2 * 32) * Math.sin((j / N) * Math.PI * 2 * 32) + 0.18 * (at(i, j) - 0.5);
    else if (id === "paper") g = 0.35 + 0.6 * smooth(i, j, 1) ** 1.3;
    else if (id === "burlap") g = 0.5 + 0.35 * Math.max(Math.sin((i / N) * Math.PI * 2 * 20), Math.sin((j / N) * Math.PI * 2 * 20)) + 0.2 * (at(i, j) - 0.5);
    else if (id === "concrete") g = 0.25 + 0.75 * (smooth(i, j, 2) * 0.7 + at(i, j) * 0.3) ** 1.5;
    else if (id === "noise") g = at(i, j);
    else if (id === "wood") g = 0.5 + 0.4 * Math.sin((j / N) * Math.PI * 2 * 9 + Math.sin((i / N) * Math.PI * 2 * 2) * 1.5 + at(i, j) * 0.6);
    const k = (j * N + i) * 4, v = Math.max(0, Math.min(255, Math.round(g * 255))); d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); GRC.set(id, c); return c;
}
const GRA = new Map<string, Cv>();
// alpha tile: how much of the paint the grain takes away (drawn with destination-out); depth 0..1
function grainAlpha(T: TexSec, depth: number): Cv {
  const dq = Math.round(depth * 16) / 16, key = [T.grain, T.mode, T.invert, Math.round(T.bright * 20), Math.round(T.contrast * 20), dq].join("|"), hit = GRA.get(key); if (hit) return hit;
  const src = grainTile(T.grain), N = src.width, c = new OffscreenCanvas(N, N), x = c.getContext("2d")!, im = src.getContext("2d")!.getImageData(0, 0, N, N), d = im.data;
  const kC = 1 + T.contrast * 2;
  for (let i = 0; i < d.length; i += 4) {
    let g = d[i] / 255; g = (g - 0.5) * kC + 0.5 + T.bright * 0.5; if (T.invert) g = 1 - g; g = Math.max(0, Math.min(1, g));
    const h = 1 - g;      // the low parts of the grain take paint away
    let a: number;
    switch (T.mode) {
      case "subtract": case "linearBurn": a = Math.min(1, h * dq * 1.6); break;
      case "colorBurn": a = Math.min(1, (h * dq) ** 0.7); break;
      case "darken": a = Math.max(0, h - (1 - dq)); break;
      case "overlay": a = Math.min(1, Math.max(0, (h - 0.35) * 2) * dq); break;
      case "colorDodge": a = h * dq * 0.5; break;
      case "hardMix": case "height": a = h > 1 - dq ? 1 : 0; break;
      case "linearHeight": a = Math.max(0, Math.min(1, (h - (1 - dq)) * 4)); break;
      default: a = h * dq;
    }
    d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = Math.round(a * 255);
  }
  x.putImageData(im, 0, 0); if (GRA.size > 120) GRA.clear(); GRA.set(key, c); return c;
}
type LCtx = OffscreenCanvasRenderingContext2D;
// take the grain out of what is in L (its transform: local units -> pixels), the tile repeating every 128 x scale local units
function applyGrain(L: LCtx, T: TexSec, depth: number, box: { x0: number; y0: number; x1: number; y1: number }) {
  if (depth <= 0.001) return;
  const tile = grainAlpha(T, depth), pat = L.createPattern(tile, "repeat"); if (!pat) return;
  const u = (128 * Math.max(0.05, T.scale)) / tile.width; pat.setTransform(new DOMMatrix([u, 0, 0, u, 0, 0]));
  L.save(); L.globalCompositeOperation = "destination-out"; L.globalAlpha = 1; L.fillStyle = pat; L.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); L.restore();
}
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
const stamp = (L: Ctx, d: Dab, img: Cv) => { L.save(); L.globalAlpha = d.o; L.translate(d.x, d.y); L.rotate(d.a); L.scale(d.fx, d.r * d.fy); L.drawImage(img, -d.s / 2, -d.s / 2, d.s, d.s); L.restore(); };
// stamp the stroke into ctx (its transform maps local units to pixels; k = pixels per unit). The dabs go into their own layer first (flow
// builds up inside it), the texture / dual brush act on that layer, then it is drawn onto ctx.
export function paintBrushStroke(ctx: Ctx, g: Geom, s: Stroke, k: number, dabs = dabsOf(g, s)) {
  const b = s.brush; if (!b || !dabs.length) return;
  const r = fullRecipe(b.r), fx = ((r.noise ? "n" : "") + (r.wet ? "w" : "")) as "" | "n" | "w" | "nw";
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of dabs) { const e = d.s * 0.75; x0 = Math.min(x0, d.x - e); y0 = Math.min(y0, d.y - e); x1 = Math.max(x1, d.x + e); y1 = Math.max(y1, d.y + e); }
  const kk = Math.min(k, 4096 / Math.max(1e-6, x1 - x0), 4096 / Math.max(1e-6, y1 - y0)), W = Math.max(1, Math.ceil((x1 - x0) * kk)), H = Math.max(1, Math.ceil((y1 - y0) * kk)), box = { x0, y0, x1, y1 };
  const mk = () => { const c = new OffscreenCanvas(W, H), x = c.getContext("2d")!; x.setTransform(kk, 0, 0, kk, -x0 * kk, -y0 * kk); return { c, x }; };
  const L = mk(), T = r.tex.on ? r.tex : null;      // (Protect Texture is resolved when the stroke is made: brushTool brushData)
  const img = (d: Dab) => tinted(r.tip, r.hardness, d.s * kk, d.c ?? s.color, fx);
  if (T && T.each) {      // Texture Each Tip: dabs grouped by their depth (8 levels), each group gets the grain at its depth
    const groups = new Map<number, Dab[]>(); for (const d of dabs) { const q = Math.round((d.dp ?? T.depth) * 8) / 8; (groups.get(q) ?? groups.set(q, []).get(q)!).push(d); }
    for (const [q, ds] of groups) { const G = mk(); for (const d of ds) if (d.o > 0.002) stamp(G.x, d, img(d)); applyGrain(G.x, T, q, box); L.x.save(); L.x.setTransform(1, 0, 0, 1, 0, 0); L.x.drawImage(G.c, 0, 0); L.x.restore(); }
  } else {
    for (const d of dabs) if (d.o > 0.002) stamp(L.x, d, img(d));
    if (T) applyGrain(L.x, T, T.depth, box);
  }
  if (r.dual.on) {      // Dual Brush: the paint stays only where the second tip's dabs are (softer modes keep some everywhere)
    const D = mk(), base = r.dual.mode === "colorDodge" ? 0.5 : r.dual.mode === "overlay" ? 0.35 : r.dual.mode === "darken" ? 0.15 : 0;
    if (base) { D.x.save(); D.x.globalAlpha = base; D.x.fillStyle = "#fff"; D.x.fillRect(x0, y0, x1 - x0, y1 - y0); D.x.restore(); }
    for (const d of dualDabsOf(g, s)) stamp(D.x, d, tipMask(r.dual.tip, r.dual.mode === "hardMix" || r.dual.mode === "linearHeight" ? 1 : 0.85, d.s * kk));
    L.x.save(); L.x.setTransform(1, 0, 0, 1, 0, 0); L.x.globalCompositeOperation = "destination-in"; L.x.drawImage(D.c, 0, 0); L.x.restore();
  }
  ctx.save(); ctx.translate(x0, y0); ctx.scale(1 / kk, 1 / kk); ctx.drawImage(L.c, 0, 0); ctx.restore();
}
// Protect Texture: every brush with Texture on uses this grain (the one ticked last), so a paper look stays even
export const PROTECT: { tex: TexSec | null } = { tex: null };
