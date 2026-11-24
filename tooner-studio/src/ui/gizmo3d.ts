// 12A: a gizmo for 3D objects, like Blender's / 3ds Max's: arrows along the world axes (X red, Y green = up,
// Z blue = depth), rings for turning about each axis, cubes on the axes for scaling. Everything is drawn through
// the scene camera from the object's base point, so the handles point where the world axes really go.
import type { Projector, V3 } from "../engine/camera";

export type G3Mode = "move" | "rotate" | "scale";
export type G3Axis = "x" | "y" | "z" | "free";
export interface G3 { at: V3; o: { x: number; y: number }; ends: Record<"x" | "y" | "z", { x: number; y: number } | null>; rings: Record<"x" | "y" | "z", { x: number; y: number }[]>; len: number; mode: G3Mode }
const COL = { x: "#ff4d5e", y: "#5ed15e", z: "#4d8dff" } as const;
// world direction of each axis (world: x right, y down, z away; "Y" is up)
const DIR: Record<"x" | "y" | "z", V3> = { x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, 1] };

// the gizmo for an object at `at` (world px), sized to `px` screen pixels whatever the distance
export function gizmo3d(cam: Projector, at: V3, mode: G3Mode, px: number): G3 | null {
  const o = cam.project(at);
  if (!o || o.s <= 0) return null;
  const len = px / o.s;                                        // world length that shows as px on screen
  const ends = { x: null, y: null, z: null } as G3["ends"];
  for (const k of ["x", "y", "z"] as const) { const d = DIR[k], e = cam.project([at[0] + d[0] * len, at[1] + d[1] * len, at[2] + d[2] * len]); ends[k] = e ? { x: e.x, y: e.y } : null; }
  const rings = { x: [], y: [], z: [] } as G3["rings"];
  if (mode === "rotate") {
    // the circle about each axis, in the plane of the other two
    const plane: Record<"x" | "y" | "z", [V3, V3]> = { x: [DIR.y, DIR.z], y: [DIR.x, DIR.z], z: [DIR.x, DIR.y] };
    for (const k of ["x", "y", "z"] as const) {
      const [u, v] = plane[k];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2, c = Math.cos(a) * len, s = Math.sin(a) * len;
        const p = cam.project([at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s]);
        if (p) rings[k].push({ x: p.x, y: p.y });
      }
    }
  }
  return { at, o: { x: o.x, y: o.y }, ends, rings, len, mode };
}

export function drawGizmo3d(ctx: CanvasRenderingContext2D, G: G3, sc: number, active: G3Axis | null = null) {
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  const w = (a: string) => (active === a ? 4 : 2.5) / sc;
  if (G.mode === "rotate") {
    for (const k of ["x", "y", "z"] as const) {
      const r = G.rings[k]; if (r.length < 2) continue;
      ctx.strokeStyle = COL[k]; ctx.globalAlpha = active && active !== k ? 0.35 : 0.95; ctx.lineWidth = w(k);
      ctx.beginPath(); r.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    }
  } else {
    for (const k of ["x", "y", "z"] as const) {
      const e = G.ends[k]; if (!e) continue;
      ctx.strokeStyle = ctx.fillStyle = COL[k]; ctx.globalAlpha = active && active !== k ? 0.4 : 1; ctx.lineWidth = w(k);
      ctx.beginPath(); ctx.moveTo(G.o.x, G.o.y); ctx.lineTo(e.x, e.y); ctx.stroke();
      const dx = e.x - G.o.x, dy = e.y - G.o.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = 10 / sc;
      if (G.mode === "move") {
        ctx.beginPath(); ctx.moveTo(e.x + ux * h, e.y + uy * h); ctx.lineTo(e.x - uy * h * 0.55, e.y + ux * h * 0.55); ctx.lineTo(e.x + uy * h * 0.55, e.y - ux * h * 0.55); ctx.closePath(); ctx.fill();
      } else { const b = 5 / sc; ctx.fillRect(e.x - b, e.y - b, 2 * b, 2 * b); }
      ctx.font = `bold ${11 / sc}px Segoe UI, sans-serif`; ctx.fillText(k.toUpperCase(), e.x + ux * (h + 4 / sc), e.y + uy * (h + 4 / sc));
    }
  }
  ctx.globalAlpha = 1; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 / sc;
  const b = 5 / sc; ctx.fillRect(G.o.x - b, G.o.y - b, 2 * b, 2 * b); ctx.strokeRect(G.o.x - b, G.o.y - b, 2 * b, 2 * b);
  ctx.restore();
}

const segDist = (x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2));
  return Math.hypot(a.x + dx * u - x, a.y + dy * u - y);
};
export function hitGizmo3d(G: G3, x: number, y: number, sc: number): G3Axis | null {
  const tol = 8 / sc;
  if (Math.hypot(x - G.o.x, y - G.o.y) < tol) return "free";
  let best: G3Axis | null = null, bd = tol;
  for (const k of ["x", "y", "z"] as const) {
    if (G.mode === "rotate") { const r = G.rings[k]; for (let i = 1; i < r.length; i++) { const d = segDist(x, y, r[i - 1], r[i]); if (d < bd) { bd = d; best = k; } } }
    else { const e = G.ends[k]; if (!e) continue; const d = segDist(x, y, G.o, e); if (d < bd) { bd = d; best = k; } }
  }
  return best;
}

// a drag on a handle, in world terms. Move: world px along the axis (the mouse's travel along the axis on screen);
// rotate: degrees (the mouse turning about the gizmo's middle); scale: a factor (the mouse along the axis / away)
export function dragGizmo3d(G: G3, axis: G3Axis, x0: number, y0: number, x: number, y: number): number {
  if (G.mode === "rotate") {
    const a0 = Math.atan2(y0 - G.o.y, x0 - G.o.x), a1 = Math.atan2(y - G.o.y, x - G.o.x);
    let d = ((a1 - a0) * 180) / Math.PI; while (d > 180) d -= 360; while (d < -180) d += 360;
    return d;
  }
  if (axis === "free") {
    if (G.mode === "scale") return Math.max(0.05, 1 + (x - x0 - (y - y0)) / 150);
    return 0;
  }
  const e = G.ends[axis]; if (!e) return G.mode === "scale" ? 1 : 0;
  const dx = e.x - G.o.x, dy = e.y - G.o.y, L = Math.hypot(dx, dy) || 1;
  const along = ((x - x0) * dx + (y - y0) * dy) / L;            // screen px along the axis
  if (G.mode === "scale") return Math.max(0.05, 1 + along / L);
  return (along / L) * G.len;
}
