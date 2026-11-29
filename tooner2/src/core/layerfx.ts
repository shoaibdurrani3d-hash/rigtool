// FX layers (owner round 6 phase 4): a gradient layer or a light (point, area, portal) placed BETWEEN two depth layers. It is an ordinary
// group (extra.fx = its kind + settings) whose shapes are rebuilt from the settings, drawn at a depth and in a stacking position between
// the layers: everything in front of it covers it, everything behind it gets the gradient / light over it (add / screen blending), and the
// camera moves it with the right parallax. Settings: gradient = angle, range (start / end %), two colours with alpha, blend; lights =
// colour, intensity, size, falloff, position; portal = a window that throws a beam (angle, length, spread).
import type { Blend, GroupNode, Id, Scene, SceneNode, ShapeNode } from "./types";
import { uid } from "./doc";
import { layerDepth } from "./layerDepth";

export type FxKind = "gradient" | "point" | "area" | "portal";
export interface FxParams { [k: string]: number | string }
export const FX_LABEL: Record<FxKind, string> = { gradient: "Gradient layer", point: "Point light", area: "Area light", portal: "Portal light" };
export const FX_ICON: Record<FxKind, string> = { gradient: "◐", point: "💡", area: "▭", portal: "🪟" };
export function fxDefaults(kind: FxKind, fw: number, fh: number): FxParams {
  switch (kind) {
    case "gradient": return { angle: 90, r0: 0, r1: 100, c0: "#ffd9a0", a0: 0, c1: "#1a2a50", a1: 0.7, blend: "normal" };
    case "point": return { x: fw * 0.5, y: fh * 0.45, radius: Math.round(fh * 0.35), color: "#ffcf80", intensity: 0.8, falloff: 0.25 };
    case "area": return { x: fw * 0.5, y: fh * 0.3, w: Math.round(fw * 0.4), h: Math.round(fh * 0.18), color: "#bfe0ff", intensity: 0.6, soft: 60 };
    case "portal": return { x: fw * 0.3, y: fh * 0.3, w: Math.round(fw * 0.12), h: Math.round(fh * 0.22), angle: 60, length: Math.round(fh * 0.8), spread: 1.6, color: "#fff1c8", intensity: 0.7 };
  }
}
export const FX_FIELDS: Record<FxKind, { k: string; label: string; type: "num" | "color" | "blend"; min?: number; max?: number; step?: number }[]> = {
  gradient: [{ k: "angle", label: "Angle°", type: "num", min: 0, max: 359 }, { k: "r0", label: "Range start %", type: "num", min: 0, max: 100 }, { k: "r1", label: "Range end %", type: "num", min: 0, max: 100 },
    { k: "c0", label: "Start colour", type: "color" }, { k: "a0", label: "Start alpha", type: "num", min: 0, max: 1, step: 0.01 }, { k: "c1", label: "End colour", type: "color" }, { k: "a1", label: "End alpha", type: "num", min: 0, max: 1, step: 0.01 }, { k: "blend", label: "Blend", type: "blend" }],
  point: [{ k: "x", label: "X", type: "num" }, { k: "y", label: "Y", type: "num" }, { k: "radius", label: "Radius", type: "num", min: 5, max: 6000 }, { k: "color", label: "Colour", type: "color" }, { k: "intensity", label: "Intensity", type: "num", min: 0, max: 2, step: 0.01 }, { k: "falloff", label: "Hot core", type: "num", min: 0, max: 0.95, step: 0.01 }],
  area: [{ k: "x", label: "X", type: "num" }, { k: "y", label: "Y", type: "num" }, { k: "w", label: "Width", type: "num", min: 5 }, { k: "h", label: "Height", type: "num", min: 5 }, { k: "color", label: "Colour", type: "color" }, { k: "intensity", label: "Intensity", type: "num", min: 0, max: 2, step: 0.01 }, { k: "soft", label: "Softness", type: "num", min: 0, max: 400 }],
  portal: [{ k: "x", label: "Window X", type: "num" }, { k: "y", label: "Window Y", type: "num" }, { k: "w", label: "Window width", type: "num", min: 5 }, { k: "h", label: "Window height", type: "num", min: 5 }, { k: "angle", label: "Beam angle°", type: "num", min: -180, max: 180 },
    { k: "length", label: "Beam length", type: "num", min: 10, max: 8000 }, { k: "spread", label: "Beam spread", type: "num", min: 1, max: 4, step: 0.05 }, { k: "color", label: "Colour", type: "color" }, { k: "intensity", label: "Intensity", type: "num", min: 0, max: 2, step: 0.01 }],
};
const n = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && isFinite(+v) ? +v : d);
const alpha = (c: string, a: number) => c.slice(0, 7) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
// the shapes of an FX layer from its settings (positions in frame space; the group sits at the origin)
export function fxShapes(kind: FxKind, p: FxParams, gid: Id, depth: number, fw: number, fh: number, ids: Id[] = []): ShapeNode[] {
  const mk = (i: number, name: string, extra: Partial<ShapeNode>): ShapeNode => ({ id: ids[i] ?? uid("s"), kind: "shape", name, parent: gid, visible: true, locked: true, opacity: 1, depth, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 10, h: 10 }, fill: null, stroke: null, ...extra } as ShapeNode);
  switch (kind) {
    case "gradient": {
      const a = (n(p.angle, 90) * Math.PI) / 180, W = fw * 3, H = fh * 3, c = Math.cos(a), s = Math.sin(a), h = Math.abs((fw / 2) * c) + Math.abs((fh / 2) * s);      // the range runs across the frame at the angle
      const r0 = Math.max(0, Math.min(100, n(p.r0))) / 100, r1 = Math.max(0, Math.min(100, n(p.r1, 100))) / 100;
      return [mk(0, "gradient", { t: { x: fw / 2, y: fh / 2, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: W, h: H }, fill: { type: "linear", x0: -c * h, y0: -s * h, x1: c * h, y1: s * h, stops: [{ at: Math.min(r0, r1), color: alpha(String(p.c0), n(p.a0)) }, { at: Math.max(r0, r1), color: alpha(String(p.c1), n(p.a1, 0.7)) }] }, ...(p.blend && p.blend !== "normal" ? { blend: p.blend as Blend } : {}) })];
    }
    case "point": {
      const R = Math.max(5, n(p.radius, 300)), I = n(p.intensity, 0.8), c = String(p.color);
      return [mk(0, "light", { t: { x: n(p.x), y: n(p.y), rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: R, ry: R }, opacity: Math.min(1, I), blend: "add", fill: { type: "radial", cx: 0, cy: 0, r: R, stops: [{ at: 0, color: alpha(c, 1) }, { at: Math.min(0.95, n(p.falloff, 0.25)), color: alpha(c, 0.75) }, { at: 1, color: alpha(c, 0) }] } })];
    }
    case "area": {
      const W = Math.max(5, n(p.w, 600)), H = Math.max(5, n(p.h, 200)), I = n(p.intensity, 0.6), soft = Math.max(0, n(p.soft, 60));
      return [mk(0, "light", { t: { x: n(p.x), y: n(p.y), rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: W, h: H, r: Math.min(W, H) * 0.2 }, opacity: Math.min(1, I), blend: "add", fill: { type: "solid", color: String(p.color) }, ...(soft > 0 ? { blur: soft } : {}) })];
    }
    case "portal": {
      const W = Math.max(5, n(p.w, 200)), H = Math.max(5, n(p.h, 240)), x = n(p.x), y = n(p.y), a = (n(p.angle, 60) * Math.PI) / 180, L = n(p.length, 800), sp = Math.max(1, n(p.spread, 1.6)), I = n(p.intensity, 0.7), c = String(p.color);
      // the beam: from the window's two sides perpendicular to the beam direction, widening by "spread" over its length
      const dx = Math.cos(a), dy = Math.sin(a), px = -dy, py = dx, half = (Math.abs(px) * W + Math.abs(py) * H) / 2;
      const q = [[x + px * half, y + py * half], [x - px * half, y - py * half], [x - px * half * sp + dx * L, y - py * half * sp + dy * L], [x + px * half * sp + dx * L, y + py * half * sp + dy * L]];
      const d = "M " + q.map((v) => v.map((u) => u.toFixed(1)).join(" ")).join(" L ") + " Z";
      return [
        mk(0, "beam", { geom: { type: "path", d }, opacity: Math.min(1, I * 0.8), blend: "add", blur: Math.max(4, W * 0.08), fill: { type: "linear", x0: x, y0: y, x1: x + dx * L, y1: y + dy * L, stops: [{ at: 0, color: alpha(c, 0.85) }, { at: 1, color: alpha(c, 0) }] } }),
        mk(1, "window", { t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: W, h: H, r: Math.min(W, H) * 0.06 }, opacity: Math.min(1, I), blend: "add", fill: { type: "solid", color: c }, blur: Math.max(2, W * 0.04) }),
      ];
    }
  }
}
export const fxOf = (nd: SceneNode | undefined): { kind: FxKind; p: FxParams } | null => { const fx = (nd?.extra as { fx?: { kind: FxKind; p: FxParams } } | undefined)?.fx; return fx && FX_LABEL[fx.kind] ? fx : null; };
// rebuild an FX layer's shapes after a settings change (keeps their ids)
export function setFx(s: Scene, gid: Id, p: Partial<FxParams>): Scene {
  const g = s.nodes[gid], fx = fxOf(g); if (!g || g.kind !== "group" || !fx) return s;
  const np = { ...fx.p, ...p } as FxParams, kids = fxShapes(fx.kind, np, gid, g.depth, s.frame.w, s.frame.h, g.children);
  const nodes = { ...s.nodes }; for (const c of g.children) delete nodes[c];
  for (const k of kids) nodes[k.id] = k;
  nodes[gid] = { ...g, children: kids.map((k) => k.id), extra: { ...(g.extra ?? {}), fx: { kind: fx.kind, p: np } } } as GroupNode;
  return { ...s, nodes };
}
// insert an FX layer next to a top-level layer: in front of it (between it and the next nearer layer) or behind it; its depth is the
// middle of the two layers' depths, its stacking place right next to the layer
export function insertFx(s: Scene, kind: FxKind, at: Id | null, side: "front" | "behind" = "front"): { scene: Scene; id: Id } {
  const fw = s.frame.w, fh = s.frame.h, id = uid("fx"), root = [...s.root];
  const i = at ? root.indexOf(at) : -1;
  let depth = 1;
  if (i >= 0) {
    const d0 = layerDepth(s, root[i]), j = side === "front" ? i + 1 : i - 1, d1 = j >= 0 && j < root.length ? layerDepth(s, root[j]) : side === "front" ? d0 + 0.2 : Math.max(0, d0 - 0.2);
    depth = Math.round(((d0 + d1) / 2) * 1000) / 1000;
  }
  const p = fxDefaults(kind, fw, fh), kids = fxShapes(kind, p, id, depth, fw, fh);
  const g: GroupNode = { id, kind: "group", name: FX_ICON[kind] + " " + FX_LABEL[kind], parent: null, visible: true, locked: false, opacity: 1, depth, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: kids.map((k) => k.id), extra: { fx: { kind, p } } };
  const nodes = { ...s.nodes, [id]: g }; for (const k of kids) nodes[k.id] = k;
  root.splice(i < 0 ? root.length : side === "front" ? i + 1 : i, 0, id);
  return { scene: { ...s, nodes, root }, id };
}
