// 12B scene objects with no picture, placed like Blender's: colliders (invisible solids) and force fields (wind,
// turbulence, vortex, attract / repel, drag). They are object layers with a `helper` spec, so they have keys, timeline
// rows, selection and the 3D gizmo like everything else; the bake reads them; the viewport draws them in wireframe.
import type { V3 } from "./camera";
import type { Projector } from "./camera";
import type { HelperSpec, Project, PropLayer } from "./types";
import { evalKeys } from "./keys";

const tv = (l: PropLayer, k: string, t: number, d: number) => (l.tracks[k]?.length ? evalKeys(l.tracks[k], t, d) : d);
const D2R = Math.PI / 180;
export function helperPos(L: PropLayer, p: Project, t: number): V3 { return [tv(L, "x", t, p.width / 2), tv(L, "y", t, p.groundY - 90), tv(L, "z", t, L.z)]; }
// a world direction turned with the object (its +X, or up for a vortex): roll (z), then pitch (x), then yaw (up)
export function turned(L: PropLayer, t: number, v: V3): V3 {
  const yaw = tv(L, "ry", t, 0) * D2R, pitch = tv(L, "rx", t, 0) * D2R, roll = tv(L, "rot", t, 0) * D2R;
  v = [v[0] * Math.cos(roll) - v[1] * Math.sin(roll), v[0] * Math.sin(roll) + v[1] * Math.cos(roll), v[2]];
  v = [v[0], v[1] * Math.cos(pitch) - v[2] * Math.sin(pitch), v[1] * Math.sin(pitch) + v[2] * Math.cos(pitch)];
  return [v[0] * Math.cos(yaw) + v[2] * Math.sin(yaw), v[1], -v[0] * Math.sin(yaw) + v[2] * Math.cos(yaw)];
}
export function helperDir(L: PropLayer, t: number, up = false): V3 {
  const v = turned(L, t, up ? [0, -1, 0] : [1, 0, 0]), n = Math.hypot(...v) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

export const COLLIDER_SHAPES = ["box", "sphere", "plane", "capsule"] as const;
export const FIELD_KINDS = ["wind", "turbulence", "vortex", "point", "drag"] as const;
export const FIELD_LABEL: Record<(typeof FIELD_KINDS)[number], string> = { wind: "Wind", turbulence: "Turbulence", vortex: "Vortex", point: "Attract / repel", drag: "Drag" };
export function newHelperSpec(kind: "collider" | "field", sub: string): HelperSpec {
  if (kind === "collider") return { kind, shape: (COLLIDER_SHAPES as readonly string[]).includes(sub) ? (sub as "box") : "box", size: sub === "plane" ? [4, 0.02, 4] : sub === "capsule" ? [0.6, 1.8, 0.6] : [1, 1, 1], bounce: 0.3, friction: 0.5 };
  const f: (typeof FIELD_KINDS)[number] = (FIELD_KINDS as readonly string[]).includes(sub) ? (sub as (typeof FIELD_KINDS)[number]) : "wind";
  return { kind, field: f, strength: f === "drag" ? 1.5 : f === "point" ? 6 : f === "turbulence" ? 5 : 4, radius: f === "wind" ? 0 : 3, falloff: 0.5, noise: f === "turbulence" ? 1.5 : 0, seed: 1 };
}
// a new collider / field in front of the camera's target, a little above the ground
export function newHelper(p: Project, kind: "collider" | "field", sub: string, at?: V3): PropLayer {
  const H = newHelperSpec(kind, sub), U = p.units || 180;
  const tx = at?.[0] ?? p.camera.base.tx, tz = at?.[2] ?? p.camera.base.tz;
  const y = at?.[1] ?? (kind === "collider" ? p.groundY - (H.kind === "collider" ? (H.shape === "plane" ? 0 : H.size[1] * U / 2) : 0) : p.groundY - 1.2 * U);
  const name = kind === "collider" ? `Collider (${(H as { shape: string }).shape})` : `Field · ${FIELD_LABEL[(H as { field: (typeof FIELD_KINDS)[number] }).field]}`;
  return { id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name, visible: true, items: [], w: 10, h: 10, z: tz,
    tracks: { x: [{ t: 0, v: Math.round(tx) }], y: [{ t: 0, v: Math.round(y) }], z: [{ t: 0, v: Math.round(tz) }], rx: [{ t: 0, v: 0 }], ry: [{ t: 0, v: 0 }], rot: [{ t: 0, v: 0 }], scale: [{ t: 0, v: 1 }] }, attach: null, helper: H };
}

// ---------- drawing in the viewport (wireframe, like Blender's empties and force fields)
export interface HelperHit { id: string; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number }
const COL = { collider: "#ffb347", field: "#7fd6ff", sel: "#ffffff" };
export function drawHelpers(ctx: CanvasRenderingContext2D, p: Project, t: number, cam: Projector, sc: number, selection: string | null): HelperHit[] {
  const out: HelperHit[] = [], U = p.units || 180;
  for (const L of p.layers) {
    if (L.kind !== "prop" || !L.visible || !L.helper) continue;
    const H = L.helper, c = helperPos(L, p, t), s = tv(L, "scale", t, 1), sel = selection === L.id;
    const pts: { x: number; y: number }[] = [];
    const P = (q: V3) => { const r = cam.project(q); if (r) pts.push(r); return r; };
    const local = (v: V3): V3 => { const w = turned(L, t, v); return [c[0] + w[0], c[1] + w[1], c[2] + w[2]]; };
    const line = (a: V3, b: V3) => { const A = P(a), B = P(b); if (A && B) { ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); } };
    const ring = (r: number, axis: "x" | "y" | "z", oy = 0) => {
      let first = true;
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2, u = Math.cos(a) * r, v = Math.sin(a) * r;
        const q = local(axis === "y" ? [u, oy, v] : axis === "x" ? [0, u + oy, v] : [u, v + oy, 0]), R = P(q);
        if (!R) { first = true; continue; }
        if (first) ctx.moveTo(R.x, R.y); else ctx.lineTo(R.x, R.y); first = false;
      }
    };
    ctx.save(); ctx.lineWidth = (sel ? 2.2 : 1.4) / sc; ctx.strokeStyle = sel ? COL.sel : H.kind === "collider" ? COL.collider : COL.field; ctx.fillStyle = ctx.strokeStyle;
    ctx.setLineDash(H.kind === "collider" ? [] : [5 / sc, 4 / sc]);
    ctx.beginPath();
    if (H.kind === "collider") {
      const h: V3 = [H.size[0] * U * s / 2, H.size[1] * U * s / 2, H.size[2] * U * s / 2];
      if (H.shape === "box" || H.shape === "plane") {
        const hy = H.shape === "plane" ? 0 : h[1], k = [-1, 1];
        const v = (i: number, j: number, l: number) => local([k[i] * h[0], k[j] * hy, k[l] * h[2]]);
        for (const [a, b] of [[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]], [[0, 0, 1], [1, 0, 1]], [[0, 1, 1], [1, 1, 1]], [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]], [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]]] as [number, number, number][][]) line(v(a[0], a[1], a[2]), v(b[0], b[1], b[2]));
        if (H.shape === "plane") { line(local([-h[0], 0, -h[2]]), local([h[0], 0, h[2]])); line(local([h[0], 0, -h[2]]), local([-h[0], 0, h[2]])); }
      } else if (H.shape === "sphere") { ring(h[0], "x"); ring(h[0], "y"); ring(h[0], "z"); }
      else { const r = h[0], hh = Math.max(0, h[1] - r); ring(r, "y", -hh); ring(r, "y", hh); for (const [x, z] of [[r, 0], [-r, 0], [0, r], [0, -r]]) line(local([x, -hh, z]), local([x, hh, z])); ring(r, "z", 0); }
    } else {
      const R = H.radius * U * s, size = 0.45 * U;
      if (R > 0) { ring(R, "x"); ring(R, "y"); ring(R, "z"); }
      if (H.field === "wind") {
        for (const oy of [-0.3, 0, 0.3]) { const a = local([-size, oy * size * 2, 0]), b = local([size, oy * size * 2, 0]); line(a, b); const B = P(b), A = P(local([size * 0.7, oy * size * 2 - size * 0.18, 0])), A2 = P(local([size * 0.7, oy * size * 2 + size * 0.18, 0])); if (B && A && A2) { ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.lineTo(A2.x, A2.y); } }
      } else if (H.field === "vortex") {
        let first = true;
        for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 6, r = (size * i) / 60, q = local([Math.cos(a) * r, -(i / 60) * size * 0.8, Math.sin(a) * r]), Q = P(q); if (!Q) continue; if (first) ctx.moveTo(Q.x, Q.y); else ctx.lineTo(Q.x, Q.y); first = false; }
        line(local([0, size * 0.2, 0]), local([0, -size, 0]));
      } else if (H.field === "point") {
        ring(size * 0.25, "z");
        const k = H.strength >= 0 ? -1 : 1;           // arrows in (attract) or out (repel)
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, d: V3 = [Math.cos(a), Math.sin(a), 0]; line(local([d[0] * size * 0.4, d[1] * size * 0.4, 0]), local([d[0] * size, d[1] * size, 0])); const tip = local([d[0] * size * (k < 0 ? 0.4 : 1), d[1] * size * (k < 0 ? 0.4 : 1), 0]), T = P(tip); if (T) { ctx.moveTo(T.x + 3 / sc, T.y); ctx.arc(T.x, T.y, 3 / sc, 0, Math.PI * 2); } }
      } else if (H.field === "turbulence") {
        for (const oy of [-0.35, 0, 0.35]) { let first = true; for (let i = 0; i <= 24; i++) { const u = i / 24, q = local([(u - 0.5) * 2 * size, oy * size * 2 + Math.sin(u * Math.PI * 4 + oy * 5) * size * 0.15, 0]), Q = P(q); if (!Q) continue; if (first) ctx.moveTo(Q.x, Q.y); else ctx.lineTo(Q.x, Q.y); first = false; } }
      } else { ring(size * 0.4, "z"); line(local([-size * 0.4, 0, 0]), local([size * 0.4, 0, 0])); line(local([0, -size * 0.4, 0]), local([0, size * 0.4, 0])); }
    }
    ctx.stroke(); ctx.setLineDash([]);
    const o = cam.project(c);
    if (o) { ctx.beginPath(); ctx.arc(o.x, o.y, (sel ? 5 : 3.5) / sc, 0, Math.PI * 2); ctx.fill(); ctx.font = `${11 / sc}px Segoe UI, sans-serif`; ctx.fillText(L.name, o.x + 8 / sc, o.y - 6 / sc); }
    ctx.restore();
    if (pts.length) { const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y); out.push({ id: L.id, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), cx: o ? o.x : (Math.min(...xs) + Math.max(...xs)) / 2, cy: o ? o.y : (Math.min(...ys) + Math.max(...ys)) / 2 }); }
  }
  return out;
}
