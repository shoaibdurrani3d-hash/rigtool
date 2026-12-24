// Light tool (Look & Light): click empty canvas = add a point light there, drag a light's handle to move it, drag the ring = radius,
// drag the small dot of a sun / spot = its direction. Alt+click a light = delete. Handles show for every light while the tool is on.
import { affApply, affInv, camAff, camOf } from "../core/geom";
import type { Light, Scene } from "../core/types";
import { newLight } from "../gen/lightsets";
import type { Ptr, ToolHandler } from "./tools";
import { useApp } from "./store";

const S = () => useApp.getState();
type Grab = { id: string; kind: "pos" | "radius" | "dir" };
const toScreen = (sc: Scene) => camAff(camOf(sc), sc.frame.w, sc.frame.h, 1);
// where each light's handles are, in world (view) units
export function lightHandles(sc: Scene, L: Light) {
  const m = toScreen(sc), k = Math.hypot(m[0], m[1]) || 1, a = (L.angle * Math.PI) / 180;
  const p = L.type === "sun" ? [sc.frame.w * 0.5 + Math.cos(a) * sc.frame.h * 0.42, sc.frame.h * 0.5 + Math.sin(a) * sc.frame.h * 0.42] : affApply(m, L.x, L.y);
  const r = L.type === "sun" ? 0 : L.radius * k;
  const dir = L.type === "point" ? null : L.type === "sun" ? [sc.frame.w * 0.5, sc.frame.h * 0.5] : [p[0] + Math.cos(a) * Math.max(60, r * 0.35), p[1] + Math.sin(a) * Math.max(60, r * 0.35)];
  return { p: p as [number, number], r, dir: dir as [number, number] | null };
}
// distance from a light's centre in its own range metric (oval / area rectangle), for grabbing the range handle
function rangeDist(L: Light, h: ReturnType<typeof lightHandles>, wx: number, wy: number): number {
  const rr = ((L.rot ?? 0) * Math.PI) / 180, dx = wx - h.p[0], dy = wy - h.p[1], qx = Math.cos(rr) * dx + Math.sin(rr) * dy, qy = (-Math.sin(rr) * dx + Math.cos(rr) * dy) * (L.type === "area" ? 1 : Math.max(0.05, L.aspect ?? 1));
  if (L.type !== "area") return Math.hypot(qx, qy);
  const k2 = h.r / Math.max(1e-6, L.radius), w = ((L.w ?? 400) / 2) * k2, hh = ((L.h ?? 200) / 2) * k2;
  return Math.hypot(Math.max(0, Math.abs(qx) - w), Math.max(0, Math.abs(qy) - hh));
}
export function lightTool(): ToolHandler {
  let base: Scene | null = null, grab: Grab | null = null;
  const setL = (id: string, f: (L: Light) => Light) => { const s = S(), sc = s.doc.scene; s.preview({ ...sc, lights: (sc.lights ?? []).map((L) => (L.id === id ? f(L) : L)) }); };
  const hit = (p: Ptr): Grab | null => {
    const sc = S().doc.scene, tol = 9 / p.zoom;
    for (const L of [...(sc.lights ?? [])].reverse()) {
      const h = lightHandles(sc, L);
      if (h.dir && Math.hypot(p.wx - h.dir[0], p.wy - h.dir[1]) < tol && L.type === "spot") return { id: L.id, kind: "dir" };
      if (Math.hypot(p.wx - h.p[0], p.wy - h.p[1]) < tol * 1.4) return { id: L.id, kind: L.type === "sun" ? "dir" : "pos" };
      if (h.r && Math.abs(rangeDist(L, h, p.wx, p.wy) - h.r) < tol) return { id: L.id, kind: "radius" };
    }
    return null;
  };
  return {
    down(p) {
      const s = S(), sc = s.doc.scene;
      base = sc; grab = hit(p);
      if (grab && p.alt) { s.setScene({ ...sc, lights: (sc.lights ?? []).filter((L) => L.id !== grab!.id) }, "Delete light"); grab = null; base = null; return; }
      if (!grab) {      // click on empty canvas: a new point light there
        const [x, y] = affApply(affInv(toScreen(sc)), p.wx, p.wy), L = newLight("point", sc.frame.w, sc.frame.h);
        const nl = { ...L, x, y, name: "Point light " + ((sc.lights ?? []).length + 1) };
        s.preview({ ...sc, lights: [...(sc.lights ?? []), nl] }); grab = { id: nl.id, kind: "pos" };
      }
      useApp.setState({ lightSel: grab.id });
    },
    move(p) {
      if (!grab || !p.buttons) return;
      const sc = S().doc.scene, g = grab, m = toScreen(sc), k = Math.hypot(m[0], m[1]) || 1;
      setL(g.id, (L) => {
        const h = lightHandles(sc, L);
        if (g.kind === "pos") { const [x, y] = affApply(affInv(m), p.wx, p.wy); return { ...L, x, y }; }
        if (g.kind === "radius") return { ...L, radius: Math.max(20, rangeDist(L, h, p.wx, p.wy) / k) };
        const c = L.type === "sun" ? [sc.frame.w * 0.5, sc.frame.h * 0.5] : h.p;      // sun: the handle is where the light comes from; spot: where it aims
        return { ...L, angle: Math.round((Math.atan2(p.wy - c[1], p.wx - c[0]) * 180) / Math.PI) };
      });
    },
    up() { if (base) S().commitFrom(base, "Edit light"); base = null; grab = null; },
    overlay(x, px) {
      const s = S(), sc = s.doc.scene;
      for (const L of sc.lights ?? []) {
        const h = lightHandles(sc, L), sel = s.lightSel === L.id;
        x.globalAlpha = L.on ? 1 : 0.4;
        if (h.r) {      // the range: an oval (aspect) or the area's rectangle grown by the reach, turned by its rotation; dashed inner ring = full strength (near)
          const rr = ((L.rot ?? 0) * Math.PI) / 180, k2 = h.r / Math.max(1e-6, L.radius), asp = Math.max(0.05, L.aspect ?? 1);
          x.save(); x.translate(h.p[0], h.p[1]); x.rotate(rr); x.lineWidth = 1.2 * px; x.strokeStyle = sel ? "#ffd27a" : "rgba(255,255,255,0.6)";
          const shape = (R: number) => { x.beginPath(); if (L.type === "area") { const w = ((L.w ?? 400) / 2) * k2, hh = ((L.h ?? 200) / 2) * k2; x.roundRect(-w - R, -hh - R, 2 * (w + R), 2 * (hh + R), R); } else x.ellipse(0, 0, R, R / asp, 0, 0, Math.PI * 2); };
          x.setLineDash([6 * px, 5 * px]); shape(h.r); x.stroke();
          if ((L.near ?? 0) > 0.01) { x.setLineDash([2 * px, 4 * px]); shape(h.r * (L.near ?? 0)); x.stroke(); }
          if (L.type === "area") { x.setLineDash([]); x.strokeStyle = L.color; x.lineWidth = 2 * px; const w = ((L.w ?? 400) / 2) * k2, hh = ((L.h ?? 200) / 2) * k2; x.strokeRect(-w, -hh, 2 * w, 2 * hh); }
          x.restore(); x.setLineDash([]);
        }
        if (h.dir) { x.beginPath(); x.moveTo(h.p[0], h.p[1]); x.lineTo(h.dir[0], h.dir[1]); x.strokeStyle = "rgba(255,255,255,0.7)"; x.lineWidth = 1.2 * px; x.stroke(); x.beginPath(); x.arc(h.dir[0], h.dir[1], 4 * px, 0, Math.PI * 2); x.fillStyle = "#ffffff"; x.fill(); }
        x.beginPath(); x.arc(h.p[0], h.p[1], (L.type === "sun" ? 11 : 8) * px, 0, Math.PI * 2); x.fillStyle = L.color; x.fill(); x.lineWidth = (sel ? 3 : 2) * px; x.strokeStyle = sel ? "#4da3ff" : "#ffffff"; x.stroke();
        if (L.type === "sun") for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; x.beginPath(); x.moveTo(h.p[0] + Math.cos(a) * 14 * px, h.p[1] + Math.sin(a) * 14 * px); x.lineTo(h.p[0] + Math.cos(a) * 19 * px, h.p[1] + Math.sin(a) * 19 * px); x.strokeStyle = L.color; x.lineWidth = 2 * px; x.stroke(); }
        x.font = `${11 * px}px system-ui, sans-serif`; x.fillStyle = "#ffffff"; x.fillText(L.name, h.p[0] + 13 * px, h.p[1] - 10 * px);
        x.globalAlpha = 1;
      }
    },
    busy: () => true,
    cancel() { if (base) S().preview(base); base = null; grab = null; },
  };
}
