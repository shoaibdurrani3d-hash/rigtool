// K4 (TOONER2_FEATURE_PLAN.md "K plan"; owner 2026-12-08 "add the side tool strip in all modes: particle system, Animate, Character"):
// ONE set of drawing tools for every mode's left rail, grouped as in the Character Editor's Create step - Draw · Paint · Deform - each
// tool its own button (STRIP groups, no flyout). The older duplicates are gone (Curve pen = the Curvature pen; Add / Delete anchor point
// stay as shortcuts only: the Pen and the Curvature pen add / remove points themselves).
import { makeShape } from "../core/doc";
import { createTool, curvePenTool, freehandTool, gradientTool, penTool } from "../ui/tools";
import { anchorTool, directTool } from "../ui/directTool";
import { eraserTool, paintBrushTool } from "../ui/brushTool";
import { widthTool } from "../ui/widthTool";
import { transformTool } from "../ui/transformTool";
import { liquifyTool } from "../ui/liquifyTool";
import { useApp } from "../ui/store";
import type { ToolDef } from "./registry";
export { STRIP_GROUPS } from "./registry";

const fill = () => useApp.getState().fillColor;
const box = (x0: number, y0: number, x1: number, y1: number, sq: boolean) => { let w = Math.abs(x1 - x0), h = Math.abs(y1 - y0); if (sq) w = h = Math.max(w, h); return { cx: x0 + (Math.sign(x1 - x0) || 1) * w / 2, cy: y0 + (Math.sign(y1 - y0) || 1) * h / 2, w, h }; };

// sub = the Character canvas modes they show in (none = always); hints can be swapped per mode
export function drawTools(sub?: string[], hint: Partial<Record<string, string>> = {}, keys: Partial<Record<string, string | null>> = {}): ToolDef[] {      // keys: a mode's own shortcut wins (null = none here)
  const g = (d: ToolDef): ToolDef => ({ ...d, ...(sub ? { sub } : {}), hint: hint[d.id] ?? d.hint, ...(d.id in keys ? { key: keys[d.id] ?? undefined } : {}) });
  return [
    g({ id: "direct", group: "Draw", icon: "◇", label: "Edit points", key: "D", hint: "Drag anchors / handles of a shape; Alt+click the outline adds a point, Delete removes it", handler: directTool }),
    g({ id: "pen", group: "Draw", icon: "✒", label: "Pen", key: "P", hint: "Click = corner, drag = curve; click the first point to close. On the selected shape: click its outline = add a point, an anchor = delete it (Shift = new path)", handler: penTool }),
    g({ id: "curve", group: "Draw", icon: "∿", label: "Curvature pen", key: "Shift+P", hint: "Click = smooth points (Alt = corner); double-click = end, click the first point = close. Near a point / an edge it lights up: drag a point = move it, drag an edge = a new point, double-click a point = corner / smooth", handler: curvePenTool }),
    g({ id: "freehand", group: "Draw", icon: "✎", label: "Freehand", key: "N", hint: "Draw freely (tablet pressure = width), smoothed into clean curves", handler: freehandTool }),
    g({ id: "rect", group: "Draw", icon: "▭", label: "Rectangle", key: "R", hint: "Drag to draw (Shift = square)", handler: createTool((x0, y0, x1, y1, sq) => { const b = box(x0, y0, x1, y1, sq); return b.w < 1 || b.h < 1 ? null : makeShape({ type: "rect", w: b.w, h: b.h }, b.cx, b.cy, fill()); }) }),
    g({ id: "ellipse", group: "Draw", icon: "◯", label: "Ellipse", key: "E", hint: "Drag to draw (Shift = circle)", handler: createTool((x0, y0, x1, y1, sq) => { const b = box(x0, y0, x1, y1, sq); return b.w < 1 || b.h < 1 ? null : makeShape({ type: "ellipse", rx: b.w / 2, ry: b.h / 2 }, b.cx, b.cy, fill()); }) }),
    g({ id: "polygon", group: "Draw", icon: "⬠", label: "Polygon", key: "Y", hint: "Drag from the centre", handler: createTool((x0, y0, x1, y1) => { const r = Math.hypot(x1 - x0, y1 - y0); return r < 1 ? null : makeShape({ type: "polygon", sides: 6, radius: r }, x0, y0, fill()); }, true) }),
    g({ id: "star", group: "Draw", icon: "☆", label: "Star", key: "S", hint: "Drag from the centre", handler: createTool((x0, y0, x1, y1) => { const r = Math.hypot(x1 - x0, y1 - y0); return r < 1 ? null : makeShape({ type: "polygon", sides: 5, radius: r, star: 0.45 }, x0, y0, fill(), "Star"); }, true) }),
    g({ id: "addpt", group: "Draw", hidden: true, label: "Add anchor point", key: "Shift+=", hint: "Click the outline of the selected shape to add a point", handler: anchorTool("add") }),
    g({ id: "delpt", group: "Draw", hidden: true, label: "Delete anchor point", key: "Shift+-", hint: "Click an anchor of the selected shape to remove it", handler: anchorTool("delete") }),
    g({ id: "paintbrush", group: "Paint", icon: "🖌", label: "Brush", key: "Shift+B", hint: "Paint brush strokes: Brush Settings (tip, dynamics, scattering, transfer, smoothing) + presets in the panel; [ ] = size", handler: paintBrushTool }),
    g({ id: "eraser", group: "Paint", icon: "⌫", label: "Eraser", key: "Shift+E", hint: "Erase pixels of a Paint layer (raster) with the current brush - every brush, every setting; Brush > Output: Raster paints into Paint layers", handler: eraserTool }),
    g({ id: "width", group: "Paint", icon: "⟛", label: "Width", key: "Shift+W", hint: "Press on a line and drag away from it = thicker there, toward it = thinner (it blends along the line)", handler: widthTool }),
    g({ id: "gradient", group: "Paint", icon: "◐", label: "Gradient", key: "G", hint: "Drag on the selected shape to set its gradient; drag the handles", handler: gradientTool }),
  ];
}
// Deform: free transform / warp + liquify (each mode adds its own lattice: Reshape (FFD) in Character, FFD Editor in Animate, Cage in Environment)
export function deformTools(sub?: { xform?: string[]; liquify?: string[] }): ToolDef[] {
  return [
    { id: "xform", group: "Deform", icon: "⌇", label: "Free transform / Warp", key: "Q", hint: "Box handles: scale, rotate (just outside a corner), Ctrl+corner distort, Ctrl+Shift perspective, Ctrl+edge skew; Warp (style + bend) in the panel", handler: transformTool, ...(sub?.xform ? { sub: sub.xform } : {}) },
    { id: "liquify", group: "Deform", icon: "≋", label: "Liquify", key: "Shift+Q", hint: "Brush over the selected shapes: push, twirl, pucker, bloat, smooth, crystallize, wrinkle (panel); [ ] = size", handler: liquifyTool, ...(sub?.liquify ? { sub: sub.liquify } : {}) },
  ];
}
