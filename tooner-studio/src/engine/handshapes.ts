// Hand gestures and foot styles: the shared library's built-ins plus Tooner's
// extras, and custom shape sets imported from SVG (one named group per shape).
import { SR } from "../core/sr";
import type { Projected } from "./camera";
import type { PartItem } from "../rig/svg";
import { drawAppearance } from "../vector/stroke";
import { mapPath, type P2 } from "../vector/geom";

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
export interface ShapeSet { id: string; name: string; kind: "hand" | "foot"; shapes: ShapeDef[] }

// pick the set's shape for a library gesture by name (e.g. "Fist" -> a group named "fist")
export function shapeFor(set: ShapeSet, gesture: number): ShapeDef | null {
  if (!set.shapes.length) return null;
  const names = set.kind === "hand" ? HAND_POSE_NAMES : FOOT_STYLE_NAMES;
  const want = (names[Math.round(gesture)] || "").toLowerCase().replace(/\(.*\)/, "").trim();
  const first = want.split(/\s+/)[0];
  return set.shapes.find((s) => s.name.toLowerCase() === want) || set.shapes.find((s) => first && s.name.toLowerCase().includes(first)) || set.shapes[0];
}

// draw a custom shape so its a->b axis lies along screen points A->B (mirrored for left limbs)
export function drawShapeDef(ctx: CanvasRenderingContext2D, sh: ShapeDef, A: Projected | P2, B: Projected | P2, mirror: boolean) {
  const ax = "x" in A ? A.x : A[0], ay = "x" in A ? A.y : A[1], bx = "x" in B ? B.x : B[0], by = "x" in B ? B.y : B[1];
  const L = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]) || 1;
  const ux = (sh.b[0] - sh.a[0]) / L, uy = (sh.b[1] - sh.a[1]) / L;
  const dx = bx - ax, dy = by - ay, ls = Math.hypot(dx, dy) || 1e-6, k = ls / L;
  const vx = -dy / ls, vy = dx / ls, sg = mirror ? -1 : 1;
  const map = (x: number, y: number): P2 => {
    const px = x - sh.a[0], py = y - sh.a[1];
    const a = px * ux + py * uy, b = (px * -uy + py * ux) * sg;
    return [ax + (dx / ls) * a * k + vx * b * k, ay + (dy / ls) * a * k + vy * b * k];
  };
  for (const it of sh.items) {
    if (it.kind === "vector") drawAppearance(ctx, it.paths.map((p) => mapPath(p, map)), it.appearance, { scale: k });
  }
}
// art-space affine for a shape (used when a rig swaps its hand parts)
export function shapeAnchors(items: PartItem[], kind: "hand" | "foot"): { a: P2; b: P2 } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) if (it.kind === "vector") for (const p of it.paths) for (const n of p.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  if (!isFinite(x0)) return { a: [0, 0], b: [0, 1] };
  // hands: drawn hanging down (wrist at the top centre); feet: toe to the right, ankle above the heel
  if (kind === "hand") return { a: [(x0 + x1) / 2, y0], b: [(x0 + x1) / 2, y1] };
  return { a: [x0 + (x1 - x0) * 0.22, y0], b: [x1, y0] };
}
