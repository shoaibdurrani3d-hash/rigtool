// The 3D-look world (Stage 3 round 5): objects placed on a ground map, drawn as flat vector art through a camera (orbit, tilt 0-90 degrees,
// looking up, turn). Buildings / tents / benches / roads are simple 3D shapes (their front, side or top shows as the camera moves); trees,
// rocks, lamps, fires and your own art are cards facing the camera (your art turns with Turntable); lakes are any shape on the ground with
// shallow-to-deep water and a true mirror reflection of everything around them. The world is rebuilt into one locked group of shapes.
import { uid } from "../core/doc";
import type { AssetId, Cam3, GroupNode, Id, Obj3, Paint, Scene, SceneNode, ShapeNode, World3 } from "../core/types";
import { ASSETS, type Item } from "../gen/assets";
import { buildVariant, defaultSpec, variantCount } from "../gen/generate";
import { themeColors } from "../gen/themes";
import { turnItem, type TurnMode } from "./turntable";

type V3 = [number, number, number]; type V2 = [number, number];
const D = Math.PI / 180, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export interface Proj { C: V3; fw: V3; r: V3; u: V3; f: number; W: number; H: number }
export function camera(c: Cam3, W: number, H: number): Proj {
  const yw = c.yaw * D, pt = c.pitch * D, fw: V3 = [Math.sin(yw) * Math.cos(pt), -Math.sin(pt), Math.cos(yw) * Math.cos(pt)], r: V3 = [Math.cos(yw), 0, -Math.sin(yw)];
  return { C: [c.x, c.h, c.z], fw, r, u: cross(fw, r), f: H / 2 / Math.tan((c.fov * D) / 2), W, H };
}
const NEAR = 5;
const toCam = (P: Proj, p: V3): V3 => { const d = sub(p, P.C); return [dot(d, P.r), dot(d, P.u), dot(d, P.fw)]; };
export const pt2 = (P: Proj, p: V3): [number, number, number] | null => { const q = toCam(P, p); return q[2] < NEAR ? null : [P.W / 2 + (P.f * q[0]) / q[2], P.H / 2 - (P.f * q[1]) / q[2], q[2]]; };
export function proj(P: Proj, pts: V3[]): V2[] | null {      // near-plane clip (Sutherland-Hodgman) then project
  const c = pts.map((p) => toCam(P, p)), out: V3[] = [];
  for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR; if (ia) out.push(a); if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); } }
  return out.length < 3 ? null : out.map((q) => [P.W / 2 + (P.f * q[0]) / q[2], P.H / 2 - (P.f * q[1]) / q[2]]);
}
// a polygon clipped to a rectangle (Sutherland-Hodgman, 4 edges)
export function clipRect(pts: V2[], x0: number, y0: number, x1: number, y1: number): V2[] {
  let out = pts;
  const edge = (inside: (p: V2) => boolean, cut: (a: V2, b: V2) => V2) => { const src = out; out = []; for (let i = 0; i < src.length; i++) { const a = src[i], b = src[(i + 1) % src.length], ia = inside(a), ib = inside(b); if (ia) out.push(a); if (ia !== ib) out.push(cut(a, b)); } };
  const atX = (x: number) => (a: V2, b: V2): V2 => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1e-9)], atY = (y: number) => (a: V2, b: V2): V2 => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1e-9), y];
  edge((p) => p[0] >= x0, atX(x0)); if (out.length) edge((p) => p[0] <= x1, atX(x1)); if (out.length) edge((p) => p[1] >= y0, atY(y0)); if (out.length) edge((p) => p[1] <= y1, atY(y1));
  return out;
}
// orbit: turn the camera around the ground point it looks at (the middle of the frame), so the scene turns in front of you
export function orbitCam(c: Cam3, W: number, H: number, dyaw: number, dpitch = 0): Cam3 {
  const P = camera(c, W, H), yr = (c.yaw * Math.PI) / 180, piv = pick(P, W / 2, H / 2) ?? [c.x + Math.sin(yr) * Math.max(800, c.h * 3), c.z + Math.cos(yr) * Math.max(800, c.h * 3)];
  const dist = Math.hypot(piv[0] - c.x, piv[1] - c.z), yaw = c.yaw + dyaw, y2 = (yaw * Math.PI) / 180;
  return { ...c, yaw, pitch: Math.max(-30, Math.min(89, c.pitch + dpitch)), x: piv[0] - Math.sin(y2) * dist, z: piv[1] - Math.cos(y2) * dist };
}
// screen point -> ground point (x, z): the ray through the pixel meets y = 0
export function pick(P: Proj, sx: number, sy: number): V2 | null {
  const d: V3 = [P.fw[0] + P.r[0] * ((sx - P.W / 2) / P.f) + P.u[0] * ((P.H / 2 - sy) / P.f), P.fw[1] + P.r[1] * ((sx - P.W / 2) / P.f) + P.u[1] * ((P.H / 2 - sy) / P.f), P.fw[2] + P.r[2] * ((sx - P.W / 2) / P.f) + P.u[2] * ((P.H / 2 - sy) / P.f)];
  if (d[1] >= -1e-6) return null; const t = -P.C[1] / d[1]; return [P.C[0] + d[0] * t, P.C[2] + d[2] * t];
}
const hex = (c: string) => { const m = /^#?([0-9a-f]{6})/i.exec(c); const v = m ? parseInt(m[1], 16) : 0x808080; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
export const mixC = (a: string, b: string, t: number) => { const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, "0")).join(""); };
const lin = (x0: number, y0: number, x1: number, y1: number, ...c: string[]): Paint => ({ type: "linear", x0, y0, x1, y1, stops: c.map((color, i) => ({ at: i / Math.max(1, c.length - 1), color })) });
interface Theme { sky: string[]; haze: string; ground: string[]; lit: string; shadow: string; glass: string; litGlass: string; road: string; curb: string; walk: string; water: string[]; mtn: string[]; night: boolean; bg: string }
export const WTHEMES: Record<World3["theme"], Theme> = {
  day: { sky: ["#4f9be0", "#9fd0f2", "#e6f4fb"], haze: "#cfe6f2", ground: ["#8cc466", "#4f9a3e"], lit: "#fff6e0", shadow: "#2a3050", glass: "#a8cde6", litGlass: "#ffe8a0", road: "#4a4d58", curb: "#e8e8e8", walk: "#c9c2b8", water: ["#86ccc8", "#4f9fc0", "#2f6fa8", "#1f4f88"], mtn: ["#8aa4c8", "#6f8fb8"], night: false, bg: "#cfe6f6" },
  golden: { sky: ["#3d5fae", "#e98f6c", "#ffd9a0"], haze: "#ffcf9e", ground: ["#a8b85a", "#5f7a34"], lit: "#ffe0b0", shadow: "#3a2840", glass: "#c0a8b8", litGlass: "#ffd890", road: "#4a4048", curb: "#e8d8c0", walk: "#c8b49a", water: ["#d8c0a0", "#7a9ab8", "#4a6a98", "#2e4a78"], mtn: ["#b98a9c", "#7a5a86"], night: false, bg: "#ffd9a0" },
  dusk: { sky: ["#3a2a7a", "#c060a0", "#ffb090"], haze: "#e0a0b8", ground: ["#5a6a5a", "#2e3a3a"], lit: "#ffd0a0", shadow: "#1a1438", glass: "#6a6aa0", litGlass: "#ffd27a", road: "#2e2c3c", curb: "#b8a8c0", walk: "#8a8098", water: ["#c08ab0", "#7a5aa0", "#4a3a80", "#2a2060"], mtn: ["#7a5a9a", "#5a4080"], night: true, bg: "#e59aa6" },
  night: { sky: ["#060b28", "#142454", "#2a4a8a"], haze: "#2a3e70", ground: ["#1f3a3a", "#0e2020"], lit: "#c0d0ff", shadow: "#020414", glass: "#2a3a60", litGlass: "#ffd27a", road: "#1c1e2a", curb: "#6a7090", walk: "#3a3e52", water: ["#2a5a7a", "#1e4468", "#123058", "#0a1e40"], mtn: ["#22345e", "#182850"], night: true, bg: "#1c3166" },
};
export const defaultWorld = (): World3 => ({ on: true, cam: { x: 0, z: -1600, h: 260, yaw: 0, pitch: 8, fov: 50 }, objs: [], theme: "day", backdrop: [{ asset: "mountains" }] });
const MESH = new Set(["building", "tent", "bench", "road", "lake", "fence"]);
export const isMesh = (k: string) => MESH.has(k);

// ---- build: world -> shapes --------------------------------------------------------------------------------------------
interface Job { z: number; nodes: SceneNode[] }
export function buildWorld(scene: Scene): Scene {
  const w = scene.world; if (!w) return scene;
  const W = scene.frame.w, H = scene.frame.h, P = camera(w.cam, W, H), T = WTHEMES[w.theme] ?? WTHEMES.day, gid = w.group && scene.nodes[w.group] ? w.group : uid("w");
  const L = norm([-0.55, 0.75, -0.4]), all: SceneNode[] = [], children: Id[] = [];
  const shadeC = (c: string, n: V3) => { const k = dot(n, L); return k > 0 ? mixC(c, T.lit, 0.18 * k) : mixC(c, T.shadow, 0.35 * -k + 0.12); };
  const hazeC = (c: string, z: number) => mixC(c, T.haze, (z - 800) / 11000);
  const depthOf = (z: number) => Math.max(0.35, Math.min(1, 1 - z / 16000));
  const shape = (name: string, pts: V2[] | null, fill: Paint | string, o: { opacity?: number; parent?: Id; evenodd?: V2[][]; glow?: string; depth?: number } = {}): ShapeNode | null => {
    if (!pts || pts.length < 3) return null;
    if (o.parent === undefined || o.parent === gid) { pts = clipRect(pts, -40, -40, W + 40, H + 40); if (pts.length < 3) return null; }      // keep shapes within the frame (sharp + fast); cards are clipped by their own size
    let d = "M " + pts.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L ") + " Z";
    for (const h0 of o.evenodd ?? []) { const h = clipRect(h0, -40, -40, W + 40, H + 40); if (h.length > 2) d += " M " + h.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L ") + " Z"; }
    return { id: uid("s"), kind: "shape", name, parent: o.parent ?? gid, visible: true, locked: false, opacity: o.opacity ?? 1, depth: o.depth ?? 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d, ...(o.evenodd ? { evenodd: true } : {}) }, fill: typeof fill === "string" ? { type: "solid", color: fill } : fill, stroke: null, ...(o.glow ? { glow: { color: o.glow, size: 12, strength: 0.8 } } : {}) } as ShapeNode;
  };
  const push = (list: SceneNode[], n: SceneNode | null) => { if (n) list.push(n); };
  // sky + horizon
  const far = pt2(P, [P.C[0] + P.fw[0] * 1e6, 0, P.C[2] + P.fw[2] * 1e6]), hy = far ? far[1] : P.fw[1] > 0 ? H + 1e4 : -1e4;
  push(all, shape("sky", [[-20, -20], [W + 20, -20], [W + 20, H + 20], [-20, H + 20]], lin(0, Math.min(hy, H) - 520, 0, Math.min(hy, H), T.sky[0], T.sky[1], T.sky[2]), { depth: 0 }));
  // far mountains on the horizon (move with the camera's turn)
  const backdrop = (refl: boolean, parent: Id): ShapeNode[] => {
    const out: ShapeNode[] = []; if (hy < -60 || hy > H + 500 || !w.backdrop.some((b) => b.asset === "mountains")) return out;
    const off = ((w.cam.yaw * 9) % 600 + 600) % 600;
    [[160, T.mtn[0], 0], [100, T.mtn[1], 260]].forEach(([hh, c, ph]) => {
      const pts: V2[] = [[-60, hy + 2]]; for (let x = -60; x <= W + 60; x += 30) { const t = ((x + off + (ph as number)) / 600) * Math.PI * 2; const y = (hh as number) * (0.55 + 0.3 * Math.sin(t) + 0.15 * Math.sin(t * 2.7)); pts.push([x, refl ? hy + y : hy - y]); } pts.push([W + 60, hy + 2]);
      push(out as SceneNode[], shape(refl ? "mountain reflection" : "far mountains", pts, mixC(c as string, T.haze, refl ? 0.25 : 0.15), { parent, depth: 0.2, opacity: refl ? 0.55 : 1 }));
    });
    return out;
  };
  all.push(...backdrop(false, gid));
  // the ground (lakes are holes in it, so it can cover reflections that spill out of the water)
  const lakes = w.objs.filter((o) => o.kind === "lake" && (o.pts?.length ?? 0) > 2);
  const R = 80000, gq = proj(P, [[P.C[0] - R, 0, P.C[2] - R], [P.C[0] + R, 0, P.C[2] - R], [P.C[0] + R, 0, P.C[2] + R], [P.C[0] - R, 0, P.C[2] + R]]);
  const groundPaint = lin(0, Math.max(-2000, hy), 0, H, T.haze, mixC(T.ground[0], T.haze, 0.25), T.ground[1]);
  push(all, shape("ground", gq, groundPaint));
  // ground things: roads, then lakes (+ reflections + ground mask)
  const roads: SceneNode[] = [];
  for (const o of w.objs.filter((q) => q.kind === "road" && (q.pts?.length ?? 0) > 1)) roads.push(...road(o));
  const objs = w.objs.filter((o) => o.kind !== "lake" && o.kind !== "road");
  const jobsFor = (refl: boolean) => { const J: Job[] = []; for (const o of objs) { const j = object(o, refl); if (j) J.push(j); } return J.sort((a, b) => b.z - a.z); };
  if (lakes.length) {
    for (const lk of lakes) {      // depth: shallow at the shore, dark in the middle
      const pts = lk.pts!, cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
      [[1, 0], [0.84, 1], [0.62, 2], [0.36, 3]].forEach(([s, i]) => push(all, shape(i ? "lake depth" : "lake", proj(P, pts.map(([x, z]) => [cx + (x - cx) * s, 0, cz + (z - cz) * s])), (lk.colors ?? T.water)[i] ?? T.water[i])));
    }
    const rg: GroupNode = { id: uid("g"), kind: "group", name: "reflections", parent: gid, visible: true, locked: false, opacity: 0.6, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [] };
    const rnodes: SceneNode[] = [...backdrop(true, rg.id)]; for (const j of jobsFor(true)) rnodes.push(...j.nodes.map((n) => (n.parent === gid ? { ...n, parent: rg.id } : n)));
    rg.children = rnodes.filter((n) => n.parent === rg.id).map((n) => n.id);
    all.push(rg, ...rnodes);
    for (const lk of lakes) {
      const pts = lk.pts!, cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
      push(all, shape("water tint", proj(P, pts.map(([x, z]) => [x, 0, z])), (lk.colors ?? T.water)[2], { opacity: 0.22 }));
      let rip = ""; for (let i = 0; i < 30; i++) { const a = cx + Math.sin(i * 12.9 + lk.seed) * (Math.max(...pts.map((q) => q[0])) - cx) * 0.8, b = cz + Math.cos(i * 7.3 + lk.seed) * (Math.max(...pts.map((q) => q[1])) - cz) * 0.8, l = 50 + (i % 5) * 30, q = proj(P, [[a - l, 1, b], [a + l, 1, b], [a + l, 1, b + 5], [a - l, 1, b + 5]]); if (q) rip += " M " + q.map((v) => v[0].toFixed(1) + " " + v[1].toFixed(1)).join(" L ") + " Z"; }
      if (rip) all.push({ id: uid("s"), kind: "shape", name: "ripples", parent: gid, visible: true, locked: false, opacity: 0.35, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: rip.trim() }, fill: { type: "solid", color: "#ffffff" }, stroke: null } as ShapeNode);
    }
    push(all, shape("ground (around the water)", gq, groundPaint, { evenodd: lakes.map((lk) => proj(P, lk.pts!.map(([x, z]) => [x, 0, z])) ?? []) }));
    for (const lk of lakes) { const q = proj(P, lk.pts!.map(([x, z]) => [x, 0.5, z])); if (q) all.push({ id: uid("s"), kind: "shape", name: "shore line", parent: gid, visible: true, locked: false, opacity: 0.6, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: "M " + q.map((v) => v[0].toFixed(1) + " " + v[1].toFixed(1)).join(" L ") + " Z" }, fill: null, stroke: { color: "#ffffff", width: 1.6 } } as ShapeNode); }
  }
  all.push(...roads);
  for (const j of jobsFor(false)) all.push(...j.nodes.map((n) => ({ ...n, extra: { ...((n.extra as object) ?? {}), wz: j.z } }) as SceneNode));      // camera distance: characters on the 3D stage sort among them (core/stage.ts)
  // the world group (locked: edit it with the world tools)
  for (const n of all) if (n.parent === gid) children.push(n.id);
  const nodes: Record<Id, SceneNode> = {};
  for (const [id, n] of Object.entries(scene.nodes)) if (!isWorldNode(scene, n)) nodes[id] = n;
  const g: GroupNode = { id: gid, kind: "group", name: "3D world", parent: null, visible: true, locked: true, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children };
  nodes[gid] = g; for (const n of all) nodes[n.id] = n;
  const root = scene.root.includes(gid) ? scene.root : [gid, ...scene.root];
  return { ...scene, nodes, root, world: { ...w, group: gid }, frame: { ...scene.frame, bg: T.bg } };

  // ---- object builders (closures over P, T) --------------------------------------------------------------------------
  function face(pts3: V3[], color: string, oc: V3, refl: boolean, decals: { p: V3[]; c: string; glow?: boolean }[] = [], name = "wall"): { z: number; nodes: SceneNode[] } | null {
    const ps = refl ? pts3.map((p) => [p[0], -p[1], p[2]] as V3) : pts3;
    let n = norm(cross(sub(ps[1], ps[0]), sub(ps[2], ps[0])));
    const ctr = ps.reduce((a, p) => [a[0] + p[0] / ps.length, a[1] + p[1] / ps.length, a[2] + p[2] / ps.length] as V3, [0, 0, 0] as V3), occ: V3 = refl ? [oc[0], -oc[1], oc[2]] : oc;
    if (dot(n, sub(ctr, occ)) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, sub(P.C, ctr)) <= 0) return null;      // facing away: not drawn
    const z = toCam(P, ctr)[2], nn: V3 = refl ? [n[0], -n[1], n[2]] : n, out: SceneNode[] = [];
    push(out, shape(name, proj(P, ps), hazeC(shadeC(color, nn), z), { depth: depthOf(z) }));
    const groups = new Map<string, string>();      // all windows of one colour on this wall = one shape
    for (const dc of decals) { let q = proj(P, refl ? dc.p.map((p) => [p[0], -p[1], p[2]] as V3) : dc.p); if (!q) continue; q = clipRect(q, -40, -40, P.W + 40, P.H + 40); if (q.length < 3) continue; const k = dc.c + "|" + (dc.glow ? 1 : 0); groups.set(k, (groups.get(k) ?? "") + " M " + q.map((v) => v[0].toFixed(1) + " " + v[1].toFixed(1)).join(" L ") + " Z"); }
    for (const [k, d] of groups) { const [c0, gl] = k.split("|"), glow = gl === "1"; out.push({ id: uid("s"), kind: "shape", name: glow ? "lit window" : "window", parent: gid, visible: true, locked: false, opacity: 1, depth: depthOf(z), t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: d.trim() }, fill: { type: "solid", color: hazeC(c0, z) }, stroke: null, ...(glow && !refl ? { glow: { color: "#ffd27a", size: 12, strength: 0.8 } } : {}) } as ShapeNode); }
    return { z, nodes: out };
  }
  function rotY(p: V3, a: number, ox: number, oz: number): V3 { const c = Math.cos(a * D), s = Math.sin(a * D); return [ox + p[0] * c + p[2] * s, p[1], oz - p[0] * s + p[2] * c]; }
  function box(o: Obj3, refl: boolean, w0: number, d0: number, h0: number, y0: number, color: string, T3: (p: V3) => V3, name: string) {
    const oc = T3([0, y0 + h0 / 2, 0]), out: { z: number; nodes: SceneNode[] }[] = [], c = [[-w0 / 2, -d0 / 2], [w0 / 2, -d0 / 2], [w0 / 2, d0 / 2], [-w0 / 2, d0 / 2]];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; const f = face([T3([a[0], y0, a[1]]), T3([b[0], y0, b[1]]), T3([b[0], y0 + h0, b[1]]), T3([a[0], y0 + h0, a[1]])], color, oc, refl, [], name); if (f) out.push(f); }
    const tp = face(c.map(([x, z]) => T3([x, y0 + h0, z])), color, oc, refl, [], name); if (tp) out.push(tp);
    return out;
  }
  function object(o: Obj3, refl: boolean): Job | null {
    const fz = toCam(P, [o.x, 0, o.z])[2]; if (fz < NEAR) return null;
    if (o.kind === "building") return building(o, refl);
    if (o.kind === "tent") { const s = o.s, w0 = 300 * s, d0 = 380 * s, h0 = 240 * s, T3 = (p: V3) => rotY(p, o.rot, o.x, o.z), oc = T3([0, h0 / 3, 0]), col = (o.colors?.[0]) ?? "#f0a35e", A = T3([0, h0, -d0 / 2]), B = T3([0, h0, d0 / 2]), fl = T3([-w0 / 2, 0, -d0 / 2]), fr = T3([w0 / 2, 0, -d0 / 2]), bl = T3([-w0 / 2, 0, d0 / 2]), br = T3([w0 / 2, 0, d0 / 2]);
      const fs = [face([fl, bl, B, A], col, oc, refl, [], "tent"), face([br, fr, A, B], col, oc, refl, [], "tent"), face([fr, fl, A], mixC(col, "#ffffff", 0.1), oc, refl, [{ p: [T3([-w0 * 0.18, 0, -d0 / 2 - 1]), T3([w0 * 0.18, 0, -d0 / 2 - 1]), T3([0, h0 * 0.7, -d0 / 2 - 1])], c: T.night ? "#ffcf6a" : "#4a3020", glow: T.night }], "tent front"), face([bl, br, B], col, oc, refl, [], "tent")].filter(Boolean) as Job[];
      return merge(fs, o, refl); }
    if (o.kind === "bench") { const s = o.s, T3 = (p: V3) => rotY(p, o.rot, o.x, o.z), col = o.colors?.[0] ?? "#b5653a"; return merge([...box(o, refl, 160 * s, 50 * s, 8 * s, 42 * s, col, T3, "bench seat"), ...box(o, refl, 160 * s, 8 * s, 40 * s, 52 * s, col, (p) => T3([p[0], p[1], p[2] + 22 * s]), "bench back"), ...box(o, refl, 8 * s, 44 * s, 42 * s, 0, "#2c2a3a", (p) => T3([p[0] - 70 * s, p[1], p[2]]), "bench leg"), ...box(o, refl, 8 * s, 44 * s, 42 * s, 0, "#2c2a3a", (p) => T3([p[0] + 70 * s, p[1], p[2]]), "bench leg")], o, refl); }
    return card(o, refl);
  }
  function merge(fs: Job[], o: Obj3, refl: boolean): Job { fs.sort((a, b) => b.z - a.z); return { z: toCam(P, [o.x, 0, o.z])[2] - (refl ? 0 : 0), nodes: fs.flatMap((f) => f.nodes) }; }
  function building(o: Obj3, refl: boolean): Job {
    const s = o.s, wd = Number(o.opts?.w ?? 520) * s, dp = Number(o.opts?.d ?? 460) * s, h = Number(o.opts?.h ?? 600) * s, floors = Math.max(1, Math.round(h / (300 * s))), shop = o.opts?.shop === true, roof = String(o.opts?.roof ?? (h < 800 * s ? "gable" : "flat"));
    const col = o.colors?.[0] ?? "#e8c89a", roofCol = o.colors?.[1] ?? "#b4433b", T3 = (p: V3) => rotY(p, o.rot, o.x, o.z), oc = T3([0, h / 2, 0]), jobs: Job[] = [];
    const c: V2[] = [[-wd / 2, -dp / 2], [wd / 2, -dp / 2], [wd / 2, dp / 2], [-wd / 2, dp / 2]];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]), cols = Math.max(1, Math.round(len / (150 * s))), dec: { p: V3[]; c: string; glow?: boolean }[] = [];
      const at = (u: number, v: number): V3 => { const t = u / len; return T3([a[0] + (b[0] - a[0]) * t, v, a[1] + (b[1] - a[1]) * t]); };
      for (let f = 0; f < floors; f++) for (let k = 0; k < cols; k++) { if (shop && f === 0 && i === 0) continue; const u0 = (len * (k + 0.28)) / cols, u1 = (len * (k + 0.72)) / cols, v0 = (h * (f + 0.3)) / floors, v1 = (h * (f + 0.78)) / floors, lit = T.night && ((f * 7 + k * 3 + o.seed + i) % 5 < 2); dec.push({ p: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], c: lit ? T.litGlass : T.glass, glow: lit }); }
      if (i === 0) { dec.push({ p: [at(len * 0.44, 0), at(len * 0.56, 0), at(len * 0.56, Math.min(230 * s, h * 0.4)), at(len * 0.44, Math.min(230 * s, h * 0.4))], c: "#4a3428" });
        if (shop) for (const [u0, u1] of [[0.08, 0.38], [0.62, 0.92]]) dec.push({ p: [at(len * u0, 30 * s), at(len * u1, 30 * s), at(len * u1, 240 * s), at(len * u0, 240 * s)], c: T.night ? T.litGlass : "#9fd0ea", glow: T.night }); }
      const f = face([T3([a[0], 0, a[1]]), T3([b[0], 0, b[1]]), T3([b[0], h, b[1]]), T3([a[0], h, a[1]])], col, oc, refl, dec, i === 0 ? "front wall" : "wall"); if (f) jobs.push(f);
    }
    if (roof === "gable") { const rh = dp * 0.45, r1 = T3([-wd / 2 - 20 * s, h + rh, 0]), r2 = T3([wd / 2 + 20 * s, h + rh, 0]), e = (sx: number, sz: number) => T3([sx * (wd / 2 + 20 * s), h - 10 * s, sz * (dp / 2 + 30 * s)]);
      for (const f of [face([e(-1, -1), e(1, -1), r2, r1], roofCol, oc, refl, [], "roof"), face([e(1, 1), e(-1, 1), r1, r2], roofCol, oc, refl, [], "roof"), face([T3([-wd / 2, h, -dp / 2]), T3([-wd / 2, h, dp / 2]), T3([-wd / 2, h + rh, 0])], col, oc, refl, [], "gable"), face([T3([wd / 2, h, dp / 2]), T3([wd / 2, h, -dp / 2]), T3([wd / 2, h + rh, 0])], col, oc, refl, [], "gable")]) if (f) jobs.push(f); }
    else { const f = face(c.map(([x, z]) => T3([x, h, z])), mixC(col, "#888888", 0.3), oc, refl, [], "roof"); if (f) jobs.push(f); }
    if (shop) { const f = face([T3([-wd / 2 + 20 * s, 215 * s, -dp / 2 - 110 * s]), T3([wd / 2 - 20 * s, 215 * s, -dp / 2 - 110 * s]), T3([wd / 2 - 20 * s, 260 * s, -dp / 2]), T3([-wd / 2 + 20 * s, 260 * s, -dp / 2])], o.colors?.[2] ?? "#d0504a", oc, refl, [], "awning"); if (f) jobs.push(f); }
    return merge(jobs, o, refl);
  }
  // a card: a built-in item or your art, facing the camera; your art turns (Turntable) with the angle between the camera and its facing
  function card(o: Obj3, refl: boolean): Job | null {
    const asset = o.kind as AssetId, meta = ASSETS[asset]; if (!meta) return null;
    const g = pt2(P, [o.x, 0, o.z]); if (!g) return null;
    const spec = { ...defaultSpec(asset, "single", o.colors ?? (asset.startsWith("u:") ? undefined : themeColors(asset, w!.theme === "golden" ? "golden" : w!.theme === "night" ? "night" : w!.theme === "dusk" ? "dusk" : "day"))), seed: o.seed, ...(o.opts ? { opts: o.opts } : {}) };
    let item: Item = buildVariant(spec, o.seed % variantCount(spec));
    const view = (((o.rot - w!.cam.yaw) % 360) + 540) % 360 - 180, user = asset.startsWith("u:");
    if (user && Math.abs(view) > 4) item = turnItem(item, view, (o.opts?.turn as TurnMode | undefined) ?? undefined);
    else if (!user && view < -90) item = { ...item, parts: item.parts.map((p) => ({ ...p })) };
    const hItem = item.h || spec.size, top = pt2(P, [o.x, (refl ? -1 : 1) * hItem * o.s, o.z]); if (!top) return null;
    const k = (P.f / g[2]) * o.s, ux = top[0] - g[0], uy = top[1] - g[1], len = Math.hypot(ux, uy), z = g[2];
    const sy = Math.max(len, refl ? 0 : hItem * k * 0.45) / hItem, rot = (Math.atan2(ux, -uy) * 180) / Math.PI + (refl ? 180 : 0);
    const cg: GroupNode = { id: uid("g"), kind: "group", name: (meta.label ?? asset) + (refl ? " reflection" : ""), parent: gid, visible: true, locked: false, opacity: 1, depth: depthOf(z), t: { x: g[0], y: g[1], rot, sx: refl ? -k : k, sy }, children: [] };
    const nodes: SceneNode[] = [cg];
    if (!refl) { const rr = hItem * 0.32 * o.s, sh: V2[] | null = proj(P, Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return [o.x + Math.cos(a) * rr, 0.5, o.z + Math.sin(a) * rr] as V3; })); const sn = shape("shadow", sh, "#000000", { opacity: 0.25, depth: depthOf(z) }); if (sn) nodes.unshift(sn); }
    item.parts.forEach((p, i) => {
      const n: ShapeNode = { id: uid("s"), kind: "shape", name: `${meta.label} ${o.seed % 1000} · ${p.name}`, parent: cg.id, visible: true, locked: false, opacity: p.opacity ?? 1, depth: depthOf(z), t: { x: p.x ?? 0, y: p.y ?? 0, rot: 0, sx: p.s ?? 1, sy: (p.s ?? 1) * (p.sy ?? 1) }, geom: p.geom ?? { type: "path", d: p.d || "M 0 0 Z" }, fill: p.fill && z > 900 ? hazePaint(p.fill, z) : p.fill, stroke: p.stroke ? { ...p.stroke } : null, ...(p.glow && !refl ? { glow: p.glow } : {}), ...(p.blend ? { blend: p.blend } : {}), ...(p.blur ? { blur: p.blur } : {}) } as ShapeNode;
      void i; cg.children.push(n.id); nodes.push(n);
    });
    return { z, nodes };
  }
  function hazePaint(p: Paint, z: number): Paint { return p.type === "solid" ? { ...p, color: hazeC(p.color, z) } : "stops" in p ? { ...p, stops: p.stops.map((s) => ({ ...s, color: hazeC(s.color, z) })) } : p; }
  function road(o: Obj3): SceneNode[] {
    const pts = o.pts!, wd = Number(o.opts?.width ?? 720), out: SceneNode[] = [];
    const side = (off: number, y: number) => pts.map(([a, b], i) => { const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)], dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz) || 1; return [a + (dz / l) * off, y, b - (dx / l) * off] as V3; });
    const strip = (o0: number, o1: number, y: number, c: string, name: string) => { const A = side(o0, y), B = side(o1, y); for (let i = 0; i < pts.length - 1; i++) push(out, shape(name, proj(P, [A[i], A[i + 1], B[i + 1], B[i]]), c)); };
    if (o.opts?.sidewalk !== false) { strip(-wd / 2 - 300, wd / 2 + 300, 0.5, T.walk, "sidewalk"); }
    strip(-wd / 2, wd / 2, 1, T.road, "asphalt"); strip(-wd / 2, -wd / 2 + 14, 1.5, T.curb, "curb"); strip(wd / 2 - 14, wd / 2, 1.5, T.curb, "curb");
    const L0 = side(-6, 2), L1 = side(6, 2);
    for (let i = 0; i < pts.length - 1; i++) { const seg = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), n = Math.max(1, Math.round(seg / 500)); for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 0.5) / n, a = (q: V3[], t: number): V3 => [q[i][0] + (q[i + 1][0] - q[i][0]) * t, 2, q[i][2] + (q[i + 1][2] - q[i][2]) * t]; push(out, shape("centre line", proj(P, [a(L0, t0), a(L0, t1), a(L1, t1), a(L1, t0)]), "#f2c230")); } }
    if (o.opts?.crosswalk) { const c0 = pts[0], c1 = pts[1], dx = c1[0] - c0[0], dz = c1[1] - c0[1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, nx = uz, nz = -ux, at = Number(o.opts.crosswalk); for (let k = -wd / 2 + 40; k < wd / 2 - 40; k += 90) { const b: V3 = [c0[0] + ux * at + nx * k, 2, c0[1] + uz * at + nz * k]; push(out, shape("crosswalk", proj(P, [b, [b[0] + nx * 50, 2, b[2] + nz * 50], [b[0] + nx * 50 + ux * 260, 2, b[2] + nz * 50 + uz * 260], [b[0] + ux * 260, 2, b[2] + uz * 260]]), "#f4f4f0")); } }
    return out;
  }
}
export function isWorldNode(scene: Scene, n: SceneNode): boolean {
  const gid = scene.world?.group; if (!gid) return false;
  for (let p: SceneNode | undefined = n; p; p = p.parent ? scene.nodes[p.parent] : undefined) if (p.id === gid) return true;
  return false;
}
// set the world (camera, objects, theme) and rebuild its shapes
export const setWorld = (scene: Scene, w: World3): Scene => buildWorld({ ...scene, world: { ...w, group: scene.world?.group ?? w.group } });      // a new world (template) replaces the old one's shapes
export function removeWorld(scene: Scene): Scene {
  const nodes: Record<Id, SceneNode> = {}; for (const [id, n] of Object.entries(scene.nodes)) if (!isWorldNode(scene, n)) nodes[id] = n;
  return { ...scene, nodes, root: scene.root.filter((id) => id !== scene.world?.group), world: undefined };
}
export const newObj = (kind: string, x: number, z: number, extra: Partial<Obj3> = {}): Obj3 => ({ id: uid("o"), kind, x, z, rot: 0, s: 1, seed: Math.floor(Math.random() * 1e6), ...extra });
