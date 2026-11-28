// Cage warp (A5): edit a Lattice modifier's grid on the canvas - drag a point and the artwork bends smoothly (Bezier cage). The modifier comes
// from its card's "Edit cage" button (or the first lattice whose object is selected); one undo step per drag.
import type { Scene } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, worldAff } from "../core/geom";
import { targetBox } from "../core/deform";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export const cage = { mod: null as string | null };
const S = () => useApp.getState();
function active(sc: Scene): Modifier | null {
  const L = (sc.mods ?? []).filter((m) => m.type === "lattice" && m.targets.length && sc.nodes[m.targets[0]]);
  return L.find((m) => m.id === cage.mod) ?? L.find((m) => m.targets.some((t) => S().selection.includes(t))) ?? L[0] ?? null;
}
function grid(sc: Scene, m: Modifier) {
  const nx = Math.max(2, Math.round(Number(m.p.nx) || 3)), ny = Math.max(2, Math.round(Number(m.p.ny) || 3)), B = targetBox(sc, m.targets[0]), w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1;
  let pts: [number, number][] = []; try { pts = JSON.parse(String(m.p.pts || "[]")); } catch { pts = []; }
  const W = worldAff(sc, sc.nodes[m.targets[0]]), Wi = affInv(W), amt = Number(m.p.amount ?? 1);
  const P = (i: number, j: number) => { const o = pts[j * nx + i] ?? [0, 0]; return affApply(W, B.x0 + (i / (nx - 1)) * w + o[0] * w * amt, B.y0 + (j / (ny - 1)) * h + o[1] * h * amt); };
  return { nx, ny, B, w, h, pts, W, Wi, P, amt };
}
export function cageTool(): ToolHandler {
  let drag: { i: number; j: number; base: Scene; id: string } | null = null, hover: Ptr | null = null;
  const write = (sc: Scene, id: string, pts: [number, number][]): Scene => ({ ...sc, mods: (sc.mods ?? []).map((q) => (q.id === id ? { ...q, p: { ...q.p, pts: JSON.stringify(pts.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000])) } } : q)) });
  return {
    down(p) {
      const sc = S().doc.scene, m = active(sc); if (!m) { S().say("Cage warp: add a Lattice modifier to an object first (Modifiers tab)"); return; }
      const g = grid(sc, m); let best: [number, number] | null = null, bd = 10 / p.zoom;
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) { const q = g.P(i, j), d = Math.hypot(q[0] - p.wx, q[1] - p.wy); if (d < bd) { bd = d; best = [i, j]; } }
      if (best) drag = { i: best[0], j: best[1], base: sc, id: m.id };
    },
    move(p) {
      hover = p; if (!drag || !p.buttons) return;
      const m = (drag.base.mods ?? []).find((q) => q.id === drag!.id)!, g = grid(drag.base, m), [lx, ly] = affApply(g.Wi, p.wx, p.wy);
      const pts: [number, number][] = Array.from({ length: g.nx * g.ny }, (_, k) => g.pts[k] ?? [0, 0]);
      pts[drag.j * g.nx + drag.i] = [(lx - (g.B.x0 + (drag.i / (g.nx - 1)) * g.w)) / g.w / (g.amt || 1), (ly - (g.B.y0 + (drag.j / (g.ny - 1)) * g.h)) / g.h / (g.amt || 1)];
      S().preview(write(drag.base, drag.id, pts));
    },
    up() { if (drag) { S().commitFrom(drag.base, "Cage warp"); drag = null; } },
    key(e) { if (e.key === "Escape" && drag) { S().preview(drag.base); drag = null; return true; } return false; },
    overlay(x, px) {
      const sc = S().doc.scene, m = active(sc); if (!m) { if (hover) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("add a Lattice modifier to an object first", hover.wx + 12 * px, hover.wy); x.restore(); } return; }
      const g = grid(sc, m); x.save(); x.strokeStyle = "#ffd27a"; x.lineWidth = 1.2 * px; x.setLineDash([5 * px, 4 * px]);
      for (let j = 0; j < g.ny; j++) { x.beginPath(); for (let i = 0; i < g.nx; i++) { const q = g.P(i, j); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
      for (let i = 0; i < g.nx; i++) { x.beginPath(); for (let j = 0; j < g.ny; j++) { const q = g.P(i, j); if (j) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
      x.setLineDash([]);
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) { const q = g.P(i, j), on = drag && drag.i === i && drag.j === j; x.fillStyle = on ? "#ffd27a" : "#ffffff"; x.fillRect(q[0] - 5 * px, q[1] - 5 * px, 10 * px, 10 * px); x.strokeStyle = "#7a5a10"; x.strokeRect(q[0] - 5 * px, q[1] - 5 * px, 10 * px, 10 * px); }
      x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffd27a"; const q0 = g.P(0, 0); x.fillText("Cage warp · " + m.name + " · drag the points", q0[0], q0[1] - 10 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag) S().preview(drag.base); drag = null; },
  };
}
