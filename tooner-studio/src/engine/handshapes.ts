// Hand gestures and foot styles: the shared library's built-ins plus Tooner's
// extras, and custom shape sets imported from SVG (one named group per shape).
import { SR } from "../core/sr";
import type { Projected } from "./camera";
import type { PartItem } from "../rig/svg";
import { drawAppearance } from "../vector/stroke";
import type { P2 } from "../vector/geom";

type HandGeo = (typeof SR.HAND_GEO)[number];
type FootGeo = NonNullable<(typeof SR.FOOT_GEO)[number]>;
const FIST: HandGeo["palm"] = [[0.66, 0.62], [0, 0.42]];
const OPEN: HandGeo["palm"] = [[0.62, 0.56], [0, 0.34]];
const CREASE: [number, number][][] = [[[-0.24, 0.56], [0.06, 0.56]], [[-0.22, 0.66], [0.04, 0.66]]];

// in hand units: wrist at 0,0, fingers toward +y, thumb on +x
export const HAND_EXTRA: { name: string; geo: HandGeo }[] = [
  { name: "Rock On", geo: { palm: FIST, fingers: [[[-0.2, 0.5], [-0.36, 1.12]], [[0.16, 0.5], [0.28, 1.02]], [[0.22, 0.28], [0.52, 0.36]]], creases: CREASE } },
  { name: "OK", geo: { palm: OPEN, fingers: [[[-0.12, 0.5], [0.02, 0.78], [0.2, 0.66]], [[0.2, 0.28], [0.26, 0.56]], [[-0.02, 0.52], [-0.06, 1.08]], [[0.09, 0.52], [0.14, 1.04]], [[0.19, 0.48], [0.3, 0.92]]] } },
  { name: "Claw", geo: { palm: OPEN, fingers: [[[-0.22, 0.45], [-0.42, 0.85], [-0.3, 1.0]], [[-0.07, 0.5], [-0.14, 0.95], [0.0, 1.08]], [[0.08, 0.5], [0.12, 0.95], [0.24, 1.02]], [[0.2, 0.45], [0.38, 0.82], [0.42, 0.95]], [[0.22, 0.26], [0.55, 0.3], [0.6, 0.45]]] } },
  { name: "Spread (Wave)", geo: { palm: OPEN, fingers: [[[-0.2, 0.45], [-0.55, 0.9]], [[-0.07, 0.5], [-0.22, 1.08]], [[0.07, 0.5], [0.12, 1.1]], [[0.18, 0.45], [0.42, 0.95]], [[0.2, 0.26], [0.62, 0.18]]] } },
  { name: "Call Me", geo: { palm: FIST, fingers: [[[0.22, 0.3], [0.6, 0.2]], [[-0.22, 0.52], [-0.52, 0.9]]], creases: CREASE } },
  { name: "Finger Gun", geo: { palm: FIST, fingers: [[[-0.14, 0.6], [-0.16, 1.28]], [[0.22, 0.34], [0.5, 0.1]]], creases: [CREASE[1]] } },
  { name: "Pinch", geo: { palm: FIST, fingers: [[[-0.12, 0.56], [0.0, 0.86], [0.12, 0.92]], [[0.22, 0.3], [0.32, 0.62], [0.16, 0.9]]], creases: CREASE } },
  { name: "Flat Palm (Stop)", geo: { palm: OPEN, fingers: [[[-0.15, 0.5], [-0.17, 1.08]], [[-0.05, 0.52], [-0.06, 1.14]], [[0.05, 0.52], [0.06, 1.12]], [[0.15, 0.5], [0.17, 1.02]], [[0.22, 0.28], [0.4, 0.6]]] } },
  { name: "Three", geo: { palm: FIST, fingers: [[[-0.16, 0.6], [-0.3, 1.2]], [[0.0, 0.62], [0.04, 1.24]], [[0.13, 0.6], [0.3, 1.14]], [[0.24, 0.3], [0.06, 0.5]]] } }
];
export const HAND_POSE_NAMES = [...SR.HAND_POSES, ...HAND_EXTRA.map((h) => h.name)];
export const handGeo = (i: number): HandGeo => {
  const n = SR.HAND_GEO.length, k = Math.max(0, Math.min(n + HAND_EXTRA.length - 1, Math.round(i)));
  return k < n ? SR.HAND_GEO[k] : HAND_EXTRA[k - n].geo;
};

// in foot units: ankle at 0,0, toe toward +x, ground toward +y
export const FOOT_EXTRA: { name: string; geo: FootGeo }[] = [
  { name: "Sandal", geo: { outline: [[-0.16, -0.18], [-0.22, 0.14], [0.2, 0.22], [0.7, 0.22], [0.98, 0.14], [1.04, 0.0], [0.94, -0.07], [0.82, -0.02], [0.76, -0.12], [0.6, -0.1], [0.3, -0.18]], skin: true, lines: [[[-0.26, 0.24], [1.04, 0.24]], [[0.48, -0.12], [0.6, 0.2]], [[-0.12, -0.16], [0.08, 0.18]]] } },
  { name: "Clown Shoe", geo: { outline: [[-0.25, -0.14], [-0.34, 0.24, "s"], [1.6, 0.26, "s"], [1.75, -0.1, "s"], [1.2, -0.34, "s"], [0.3, -0.3], [0.05, -0.3]], lines: [[[-0.32, 0.12], [1.62, 0.14]]] } },
  { name: "Slipper", geo: { outline: [[-0.25, -0.05], [-0.3, 0.24, "s"], [1.0, 0.24, "s"], [1.08, 0.04, "s"], [0.7, -0.16, "s"], [0.2, -0.12]] } },
  { name: "Elf Shoe", geo: { outline: [[-0.24, -0.12], [-0.3, 0.24, "s"], [0.9, 0.24, "s"], [1.35, -0.05, "s"], [1.25, -0.28], [1.12, -0.06], [0.6, -0.18], [0.05, -0.3]] } },
  { name: "Cowboy Boot", geo: { outline: [[-0.24, -0.85, "s"], [-0.28, 0.1], [-0.12, 0.1], [-0.1, 0.24], [0.0, 0.24], [0.05, 0.12], [1.0, 0.2, "s"], [1.1, 0.0], [0.8, -0.18], [0.3, -0.26], [0.24, -0.85, "s"]], lines: [[[-0.2, -0.5], [0.2, -0.45]]] } },
  { name: "Flipper", geo: { outline: [[-0.15, -0.1], [-0.2, 0.2], [1.6, 0.26, "s"], [1.78, 0.0], [1.5, -0.12], [0.3, -0.16]], lines: [[[0.6, 0.0], [1.5, 0.14]], [[0.6, -0.08], [1.55, 0.02]]] } }
];
export const FOOT_STYLE_NAMES = [...SR.FOOT_STYLES, ...FOOT_EXTRA.map((f) => f.name)];
export const footGeo = (i: number): FootGeo | null => {
  const n = SR.FOOT_STYLES.length;
  if (i < n) return SR.FOOT_GEO[i] || null;
  return FOOT_EXTRA[i - n]?.geo || null;
};

// ------------------------------------------------------------ custom sets
export interface ShapeDef { name: string; items: PartItem[]; a: P2; b: P2 }   // a = wrist / ankle, b = finger tip / toe
// size / position / turn applied to every shape of the set (fractions of the hand / foot length)
export interface ShapeAdjust { scale: number; along: number; across: number; rot: number; flip: boolean }
export interface ShapeSet { id: string; name: string; kind: "hand" | "foot"; shapes: ShapeDef[]; adj?: ShapeAdjust }
export const SHAPE_ADJ0: ShapeAdjust = { scale: 1, along: 0, across: 0, rot: 0, flip: false };

// pick the set's shape for a library gesture by name (e.g. "Fist" -> a group named "fist")
export function shapeFor(set: ShapeSet, gesture: number): ShapeDef | null {
  if (!set.shapes.length) return null;
  const names = set.kind === "hand" ? HAND_POSE_NAMES : FOOT_STYLE_NAMES;
  const want = (names[Math.round(gesture)] || "").toLowerCase().replace(/\(.*\)/, "").trim();
  const first = want.split(/\s+/)[0];
  return set.shapes.find((s) => s.name.toLowerCase() === want) || set.shapes.find((s) => first && s.name.toLowerCase().includes(first)) || set.shapes[0];
}

// Turn imported SVG parts into shapes. A file with named groups ("fist", "open",
// "point"...) gives one shape per group; a single drawing (loose paths, unnamed
// groups) is ONE shape - before, every loose path became its own "shape", so only
// a piece of the hand (often just the palm) was drawn.
const GENERIC = /^((path|rect|circle|ellipse|line|polyline|polygon|image|use|text|g)\s\d+|(layer|group|g|svg|shape|object|part)[\s_-]*\d*|)$/i;
export function shapesFromParts(parts: { name: string; items: PartItem[] }[], kind: "hand" | "foot", fileName: string): ShapeDef[] {
  const usable = parts.filter((p) => p.items.length);
  const named = usable.filter((p) => !GENERIC.test(p.name.trim()));
  const mk = (name: string, items: PartItem[]): ShapeDef => ({ name, items, ...shapeAnchors(items, kind) });
  if (named.length >= 2 && named.length >= usable.length * 0.6) {
    // loose unnamed bits join the named shape that follows them (or the last one)
    const out: ShapeDef[] = [];
    let pending: PartItem[] = [];
    for (const p of usable) {
      if (GENERIC.test(p.name.trim())) { if (out.length) out[out.length - 1].items.push(...p.items); else pending.push(...p.items); continue; }
      out.push({ name: p.name, items: [...pending, ...p.items], a: [0, 0], b: [0, 1] }); pending = [];
    }
    return out.map((q) => mk(q.name, q.items));
  }
  return [mk(fileName || (kind === "hand" ? "Hand" : "Foot"), usable.flatMap((p) => p.items))];
}

// draw a custom shape so its a->b axis lies along screen points A->B (mirrored for left limbs)
export function drawShapeDef(ctx: CanvasRenderingContext2D, sh: ShapeDef, A: Projected | P2, B: Projected | P2, mirror: boolean, adj: ShapeAdjust = SHAPE_ADJ0, getImage?: (src: string) => HTMLImageElement | null) {
  const ax = "x" in A ? A.x : A[0], ay = "x" in A ? A.y : A[1], bx = "x" in B ? B.x : B[0], by = "x" in B ? B.y : B[1];
  const L = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]) || 1;
  const ux = (sh.b[0] - sh.a[0]) / L, uy = (sh.b[1] - sh.a[1]) / L;
  const ls = Math.hypot(bx - ax, by - ay) || 1e-6, sg = (mirror ? -1 : 1) * (adj.flip ? -1 : 1);
  // target axis, turned by the set's rotation; origin moved along / across it
  const r = (adj.rot * Math.PI) / 180 * (mirror ? -1 : 1);
  let dx = (bx - ax) / ls, dy = (by - ay) / ls;
  [dx, dy] = [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)];
  const vx = -dy, vy = dx, k = (ls / L) * adj.scale;
  const ox = ax + (dx * adj.along + vx * adj.across * (mirror ? -1 : 1)) * ls, oy = ay + (dy * adj.along + vy * adj.across * (mirror ? -1 : 1)) * ls;
  // art -> screen affine: art axis u -> d, its normal (times the mirror sign) -> v
  const a11 = (dx * ux - vx * uy * sg) * k, a21 = (dy * ux - vy * uy * sg) * k;
  const a12 = (dx * uy + vx * ux * sg) * k, a22 = (dy * uy + vy * ux * sg) * k;
  ctx.save();
  ctx.transform(a11, a21, a12, a22, ox - (a11 * sh.a[0] + a12 * sh.a[1]), oy - (a21 * sh.a[0] + a22 * sh.a[1]));
  for (const it of sh.items) {
    if (it.kind === "vector") drawAppearance(ctx, it.paths, it.appearance, { scale: 1 });
    else if (getImage) { const im = getImage(it.src); if (im) { ctx.save(); ctx.transform(it.m[0], it.m[1], it.m[2], it.m[3], it.m[4], it.m[5]); ctx.drawImage(im, 0, 0, it.w, it.h); ctx.restore(); } }
  }
  ctx.restore();
}
// wrist / tip of a shape from its bounds (images included)
export function shapeAnchors(items: PartItem[], kind: "hand" | "foot"): { a: P2; b: P2 } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const it of items) {
    if (it.kind === "vector") for (const p of it.paths) for (const n of p.nodes) grow(n.x, n.y);
    else for (const [u, v] of [[0, 0], [it.w, 0], [0, it.h], [it.w, it.h]]) grow(it.m[0] * u + it.m[2] * v + it.m[4], it.m[1] * u + it.m[3] * v + it.m[5]);
  }
  if (!isFinite(x0)) return { a: [0, 0], b: [0, 1] };
  // hands: drawn hanging down (wrist at the top centre); feet: toe to the right, ankle above the heel
  if (kind === "hand") return { a: [(x0 + x1) / 2, y0], b: [(x0 + x1) / 2, y1] };
  return { a: [x0 + (x1 - x0) * 0.22, y0], b: [x1, y0] };
}
