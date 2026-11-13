// The physics guides in the viewport (11B): each body's collider as a wireframe (box, sphere, capsule, a model's
// meshes) and the zones on the selected object, drawn where they are at the playhead.
import type { Project, PropLayer, Animated, PhysicsSettings, PhysZone } from "../engine/types";
import { cameraStateAt, makeProjector, type V3 } from "../engine/camera";
import { physObj, uvToWorld, type PhysObj } from "../engine/bake";

let MM: typeof import("../engine/models") | null = null;
let asked = false;

export function drawPhysics(ctx: CanvasRenderingContext2D, p: Project, t: number, selection: string | null, sc: number) {
  const bodies = p.layers.filter((l) => { const ph = (l as { physics?: PhysicsSettings }).physics; return ph && ph.body !== "off" && (ph.collider.show || l.id === selection); });
  if (!bodies.length) return;
  if (!MM && !asked && p.layers.some((l) => l.kind === "prop" && l.model)) { asked = true; void import("../engine/models").then((m) => { MM = m; }); }
  const cam = makeProjector(cameraStateAt(p.camera, t), p.width, p.height);
  const P = (q: V3) => cam.project(q);
  ctx.save();
  ctx.lineWidth = 1.5 / sc;
  for (const L of bodies) {
    const o = physObj(p, L as PropLayer | Animated, MM);
    if (!o) continue;
    const S = o.S, col = S.body === "dynamic" ? "#4fd6c8" : S.body === "animated" ? "#ffb347" : "#9aa3b5";
    ctx.strokeStyle = col; ctx.setLineDash(L.id === selection ? [] : [6 / sc, 4 / sc]);
    const c = o.posAt(t), s = o.kind === "prop" ? 1 : o.scaleAt(t);
    const boxes: { c: V3; h: V3 }[] = o.boxes || [{ c: o.kind === "character" ? [c[0], c[1] - o.half[1], c[2]] : c, h: [o.half[0] * s, o.half[1] * s, o.half[2] * s] }];
    if (o.kind === "character" || S.collider.shape === "capsule") capsule(ctx, P, o.kind === "character" ? c : [c[0], c[1] + o.half[1] * s, c[2]], o.half[0] * s, o.half[1] * 2 * s);
    else if (S.collider.shape === "sphere") sphere(ctx, P, c, Math.max(...o.half) * s);
    else for (const b of boxes) box(ctx, P, b.c, b.h);
    if (L.id === selection) for (const z of S.zones || []) zone(ctx, P, o, z, t, sc);
  }
  ctx.restore();
}
type Pr = (q: V3) => { x: number; y: number } | null;
function line(ctx: CanvasRenderingContext2D, pts: ({ x: number; y: number } | null)[], close = false) {
  ctx.beginPath(); let started = false;
  for (const q of pts) { if (!q) { started = false; continue; } if (started) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); started = true; } }
  if (close && pts.every(Boolean)) ctx.closePath();
  ctx.stroke();
}
function box(ctx: CanvasRenderingContext2D, P: Pr, c: V3, h: V3) {
  const v = (sx: number, sy: number, sz: number): V3 => [c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]];
  for (const sz of [-1, 1]) line(ctx, [P(v(-1, -1, sz)), P(v(1, -1, sz)), P(v(1, 1, sz)), P(v(-1, 1, sz))], true);
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line(ctx, [P(v(sx, sy, -1)), P(v(sx, sy, 1))]);
}
function ring(P: Pr, c: V3, r: number, plane: "xy" | "xz" | "zy") {
  const out: ({ x: number; y: number } | null)[] = [];
  for (let i = 0; i <= 36; i++) { const a = (i / 36) * Math.PI * 2, u = Math.cos(a) * r, w = Math.sin(a) * r; out.push(P(plane === "xy" ? [c[0] + u, c[1] + w, c[2]] : plane === "xz" ? [c[0] + u, c[1], c[2] + w] : [c[0], c[1] + w, c[2] + u])); }
  return out;
}
function sphere(ctx: CanvasRenderingContext2D, P: Pr, c: V3, r: number) { for (const pl of ["xy", "xz", "zy"] as const) line(ctx, ring(P, c, r, pl)); }
function capsule(ctx: CanvasRenderingContext2D, P: Pr, base: V3, r: number, h: number) {
  const lo: V3 = [base[0], base[1] - r, base[2]], hi: V3 = [base[0], base[1] - h + r, base[2]];
  line(ctx, ring(P, lo, r, "xz")); line(ctx, ring(P, hi, r, "xz"));
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) line(ctx, [P([lo[0] + dx, lo[1], lo[2] + dz]), P([hi[0] + dx, hi[1], hi[2] + dz])]);
  line(ctx, ring(P, lo, r, "xy").slice(18)); line(ctx, ring(P, hi, r, "xy").slice(0, 19));
}
function zone(ctx: CanvasRenderingContext2D, P: Pr, o: PhysObj, z: PhysZone, t: number, sc: number) {
  const pts: [number, number][] = z.shape === "circle" ? Array.from({ length: 37 }, (_, i) => { const a = (i / 36) * Math.PI * 2; return [z.x + Math.cos(a) * z.w / 2, z.y + Math.sin(a) * z.h / 2]; })
    : z.shape === "rect" ? [[z.x - z.w / 2, z.y - z.h / 2], [z.x + z.w / 2, z.y - z.h / 2], [z.x + z.w / 2, z.y + z.h / 2], [z.x - z.w / 2, z.y + z.h / 2]]
    : z.shape === "path" ? (z.points || []) : [];
  if (pts.length < 2) return;
  ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = "#ffd640"; ctx.fillStyle = "rgba(255,214,64,0.18)"; ctx.lineWidth = 2 / sc;
  const sp = pts.map(([u, v]) => P(uvToWorld(o, u, v, t)));
  if (sp.every(Boolean)) { ctx.beginPath(); sp.forEach((q, i) => (i ? ctx.lineTo(q!.x, q!.y) : ctx.moveTo(q!.x, q!.y))); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
