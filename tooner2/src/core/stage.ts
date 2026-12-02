// The 3D stage (phase C2b, TOONER2_CHARACTER_PLAN.md section 6b): a character stands on the 3D world's ground (scene.world) at (x, z) with a
// heading. Through the world camera: its feet are on the ground point, it stays upright, its size follows the distance, and its VIEW is
// the angle between the camera and its heading (walking toward the camera = front, away = back, across = side; the camera orbiting turns
// it too). Optional: snap to the drawn views (no in-betweens, with hysteresis), turn to where it walks (heading from its keyed motion).
// stageSort puts characters among the world's objects by distance, so a building in front hides them.
import type { Cam3, Id, Scene, SceneNode } from "./types";
import { rigHeight, rigOf, normView, type Rig } from "./rig";

export interface Stage { on: boolean; x: number; z: number; h: number; height?: number; face?: boolean; snap?: boolean; auto?: boolean; depth?: number }      // h: heading on the ground (deg, like the camera's yaw: 0 = toward +z / away from a camera at yaw 0); height: world units (a person ~170)
type V3 = [number, number, number];
const D = Math.PI / 180;
interface P3 { C: V3; fw: V3; r: V3; u: V3; f: number; W: number; H: number }
function cam(c: Cam3, W: number, H: number): P3 {      // the same camera as world/engine.ts
  const yw = c.yaw * D, pt = c.pitch * D, fw: V3 = [Math.sin(yw) * Math.cos(pt), -Math.sin(pt), Math.cos(yw) * Math.cos(pt)], r: V3 = [Math.cos(yw), 0, -Math.sin(yw)];
  const u: V3 = [fw[1] * r[2] - fw[2] * r[1], fw[2] * r[0] - fw[0] * r[2], fw[0] * r[1] - fw[1] * r[0]];
  return { C: [c.x, c.h, c.z], fw, r, u, f: H / 2 / Math.tan((c.fov * D) / 2), W, H };
}
const toCam = (P: P3, p: V3): V3 => { const d: V3 = [p[0] - P.C[0], p[1] - P.C[1], p[2] - P.C[2]]; return [d[0] * P.r[0] + d[1] * P.r[1] + d[2] * P.r[2], d[0] * P.u[0] + d[1] * P.u[1] + d[2] * P.u[2], d[0] * P.fw[0] + d[1] * P.fw[1] + d[2] * P.fw[2]]; };
const pt2 = (P: P3, p: V3): [number, number, number] | null => { const q = toCam(P, p); return q[2] < 5 ? null : [P.W / 2 + (P.f * q[0]) / q[2], P.H / 2 - (P.f * q[1]) / q[2], q[2]]; };
// screen point -> the ground point under it (y = 0), or null above the horizon
export function groundAt(c: Cam3, W: number, H: number, sx: number, sy: number): [number, number] | null {
  const P = cam(c, W, H), dx = (sx - W / 2) / P.f, dy = -(sy - H / 2) / P.f, d: V3 = [P.fw[0] + P.r[0] * dx + P.u[0] * dy, P.fw[1] + P.r[1] * dx + P.u[1] * dy, P.fw[2] + P.r[2] * dx + P.u[2] * dy];
  if (d[1] >= -1e-6) return null; const t = -P.C[1] / d[1]; return [P.C[0] + d[0] * t, P.C[2] + d[2] * t];
}
// the view a character shows: facing the camera = 0 (front), facing screen right = 90, away = 180, screen left = 270
export const stageView = (camYaw: number, heading: number) => normView(camYaw + 180 - heading);
const SNAP = [0, 45, 90, 135, 180, 225, 270, 315];
// snap to a drawn view, keeping the current one until the angle is clearly nearer another (no flicker at the boundary)
export function snapView(v: number, cur: number | undefined): number {
  const d = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
  if (cur !== undefined && SNAP.includes(Math.round(cur) % 360) && d(v, cur) < 22.5 + 8) return Math.round(cur) % 360;
  return SNAP.reduce((b, q) => (d(v, q) < d(v, b) ? q : b), 0);
}
export const stageOf = (r: Rig | null): Stage | null => ((r as { stage?: Stage } | null)?.stage?.on ? (r as { stage: Stage }).stage : null);
export function applyStage(s: Scene): Scene {
  const w = s.world; if (!w?.on) return s;
  let nodes: Record<Id, SceneNode> | null = null;
  const P = cam(w.cam, s.frame.w, s.frame.h);
  for (const id in s.nodes) {
    const ch = s.nodes[id], r = rigOf(ch), st = stageOf(r); if (!r || !st) continue;
    const hgt = st.height ?? 170, g = pt2(P, [st.x, 0, st.z]), top = pt2(P, [st.x, hgt, st.z]);
    let t = ch.t, view = r.view, depth = st.depth;
    if (!g || !top) { t = { ...ch.t, sx: 1e-4, sy: 1e-4 }; depth = -1; }      // behind the camera
    else {
      const sc = ((P.f / g[2]) * hgt) / rigHeight(r), rot = (Math.atan2(top[0] - g[0], -(top[1] - g[1])) * 180) / Math.PI;
      t = { x: g[0], y: g[1], rot, sx: sc, sy: sc }; depth = g[2];
      if (st.face !== false) { const v = stageView(w.cam.yaw, st.h); view = st.snap ? snapView(v, r.view) : v; }
    }
    const same = Math.abs(t.x - ch.t.x) < 1e-6 && Math.abs(t.y - ch.t.y) < 1e-6 && Math.abs(t.rot - ch.t.rot) < 1e-6 && Math.abs(t.sx - ch.t.sx) < 1e-9 && Math.abs(t.sy - ch.t.sy) < 1e-9;
    if (same && view === r.view && depth === st.depth) continue;
    nodes ??= { ...s.nodes };
    nodes[id] = { ...ch, t, extra: { ...(ch.extra as object), rig: { ...r, view, stage: { ...st, depth } } } as never };
  }
  return nodes ? { ...s, nodes } : s;
}
// draw order with the world: the world's objects (extra.wz = camera distance, set by buildWorld) and stage characters, far to near; the
// rest (sky, ground, roads, flat 2D layers) keep their places
export function stageSort<T>(s: Scene, list: T[], nodeOf: (t: T) => SceneNode): T[] {
  if (!s.world?.on) return list;
  const key = new Map<Id, number | null>();
  const keyOf = (n: SceneNode | undefined): number | null => {
    if (!n) return null; const hit = key.get(n.id); if (hit !== undefined) return hit;
    let k: number | null = null;
    const wz = (n.extra as { wz?: number } | undefined)?.wz, st = stageOf(rigOf(n));
    if (typeof wz === "number") k = wz; else if (st && typeof st.depth === "number" && st.depth > 0) k = st.depth; else k = n.parent ? keyOf(s.nodes[n.parent]) : null;
    key.set(n.id, k); return k;
  };
  const idx: number[] = [], ks: number[] = [];
  list.forEach((t, i) => { const k = keyOf(nodeOf(t)); if (k !== null) { idx.push(i); ks.push(k); } });
  if (idx.length < 2) return list;
  const order = idx.map((_, j) => j).sort((a, b) => ks[b] - ks[a] || a - b);      // far first; stable (parts of one thing keep their order)
  const out = [...list]; idx.forEach((pos, j) => { out[pos] = list[idx[order[j]]]; });
  return out;
}
