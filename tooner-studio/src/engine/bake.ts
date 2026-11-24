// The physics bake (11B): the physics set up on the layers in the editor (rigid bodies, colliders, impact modifiers,
// zones), worked out with the physics engine and written into ordinary keys at the rate asked for — like baking a
// simulation in Blender or 3ds Max. The keys are then edited like any others; "clear" puts the layers back as they
// were before the bake, "bake" again works it out from those.
//
//   bodies     off · dynamic (falls, is pushed) · static (never moves) · animated (follows its keys, pushes things)
//   start      a dynamic body can follow its animation until a time or until it first touches something, then fly
//   collider   auto (from the object) · box · sphere · capsule · mesh (a 3D model's own meshes, for walls and props)
//   modifiers  breakable · bouncy (a trampoline: rebound > 1) · soft · sticky — each limited to a zone if wanted
import type { Animated, HelperSpec, BakeOpts, BakeRecord, Key, PhysicsSettings, PhysModifier, PhysZone, Project, PropLayer } from "./types";
import { simulate, simplify, type Body, type Contact, type SimResult, type Track, type V3 } from "./physics";
import { helperDir, helperPos } from "./helpers";
import { joltReady, modelEulerToQuat, quatToModelEuler, simulateJolt, type FieldSpec, type SoftSpec } from "./jolt";
import { evalKeys } from "./keys";
import { jointWorld, placementOf, charTypeOf } from "./render";
import { groundOf } from "../story/terrain";
import { voronoi } from "../story/phys";
import { ragdoll, applyRagFrames, RAG_NAMES, type RagFrame } from "../story/ragdoll";
import { poseCtx } from "./posing";
import type { ParticleDef } from "./particles";

type MMod = typeof import("./models");
export interface BakeDeps { MM?: MMod | null; fx?: (name: string) => ParticleDef | null }

export const defaultBake = (p: Project): BakeOpts => ({ t0: 0, t1: Math.max(0.5, p.duration || 1), every: 1, tolerance: 0.6, channels: { pos: true, rot: true, scale: true } });
export function defaultPhysics(kind: "prop" | "model" | "character"): PhysicsSettings {
  return { body: "dynamic", mass: kind === "character" ? 60 : kind === "model" ? 20 : 1, bounce: kind === "character" ? 0.15 : 0.35, friction: 0.5, drag: 0.05, start: "start",
    collider: { shape: kind === "character" ? "capsule" : "auto" }, modifiers: [], zones: [], ...(kind === "character" ? { breaks: true, land: "ragdoll" as const } : {}) };
}
export function newModifier(kind: PhysModifier["kind"]): PhysModifier {
  if (kind === "breakable") return { kind, on: true, strength: 2, pieces: 10, keepSpeed: 0.7 };
  if (kind === "bouncy") return { kind, on: true, rebound: 1.1, squash: 0.35 };
  if (kind === "soft") return { kind, on: true, give: 0.6, wobble: 0.5 };
  if (kind === "softbody") return { kind, on: true, stiffness: 0.55, damping: 0.25, mass: 6, res: 14 };
  return { kind: "sticky", on: true };
}
export function fieldsOf(p: Project): FieldSpec[] {
  const U = p.units || 180, out: FieldSpec[] = [];
  for (const L of p.layers) {
    if (L.kind !== "prop" || !L.visible || L.helper?.kind !== "field") continue;
    const H = L.helper as Extract<HelperSpec, { kind: "field" }>;
    out.push({ id: L.id, kind: H.field, pos: helperPos(L, p, 0), dir: helperDir(L, 0, H.field === "vortex"), strength: H.strength, radius: H.radius * U * tv(L, "scale", 0, 1), falloff: H.falloff, noise: H.noise, seed: H.seed, t0: H.t0, t1: H.t1 });
  }
  return out;
}
export const newZone = (shape: PhysZone["shape"]): PhysZone => ({ id: "z" + Math.random().toString(36).slice(2, 7), shape, x: 0.5, y: 0.5, w: 0.5, h: 0.5, strength: 1, falloff: 0.1, ...(shape === "path" ? { points: [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]] as [number, number][] } : {}) });

// ---------------------------------------------------------------- zones
const insidePoly = (P: [number, number][], u: number, v: number) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi || 1e-9) + xi) c = !c; } return c; };
const distSeg = (u: number, v: number, a: [number, number], b: [number, number]) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, k = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / l2)); return Math.hypot(u - a[0] - dx * k, v - a[1] - dy * k); };
// how much a point of the object's front view (u, v: 0..1) is in a zone: 1 inside, 0 outside, a soft edge between
export function zoneWeight(z: PhysZone, u: number, v: number, mask?: ((u: number, v: number) => number) | null): number {
  let w: number;
  const f = Math.max(1e-3, z.falloff);
  if (z.shape === "circle") { const d = Math.hypot((u - z.x) / Math.max(1e-3, z.w / 2), (v - z.y) / Math.max(1e-3, z.h / 2)); w = Math.max(0, Math.min(1, (1 - d) / (f / Math.max(1e-3, Math.min(z.w, z.h) / 2)) + 0.5 * 0)); w = d <= 1 - f ? 1 : d >= 1 ? 0 : (1 - d) / f; }
  else if (z.shape === "rect") { const dx = Math.abs(u - z.x) - z.w / 2, dy = Math.abs(v - z.y) - z.h / 2, d = Math.max(dx, dy); w = d <= -f ? 1 : d >= 0 ? 0 : -d / f; }
  else if (z.shape === "path" && z.points && z.points.length >= 3) { const P = z.points, inn = insidePoly(P, u, v); let dm = Infinity; for (let i = 0; i < P.length; i++) dm = Math.min(dm, distSeg(u, v, P[i], P[(i + 1) % P.length])); w = !inn ? 0 : dm >= f ? 1 : dm / f; }
  else if (z.shape === "mask" && mask) w = mask(u, v);
  else w = 0;
  if (z.invert) w = 1 - w;
  return Math.max(0, Math.min(1, w * z.strength));
}

// ---------------------------------------------------------------- the object's box (front view) and its body
interface Obj { L: PropLayer | Animated; S: PhysicsSettings; kind: "prop" | "model" | "character"; half: V3; local?: V3; yaw?: number; posAt: (t: number) => V3; yOff: number; rotAt: (t: number) => number; scaleAt: (t: number) => number; boxes?: { c: V3; h: V3 }[] }
const tv = (l: PropLayer, k: string, t: number, d: number) => (l.tracks[k]?.length ? evalKeys(l.tracks[k], t, d) : d);

function objOf(p: Project, L: PropLayer | Animated, MM: MMod | null | undefined, U: number): Obj | null {
  const S = (L as { physics?: PhysicsSettings }).physics;
  if (!S || S.body === "off") return null;
  const sz = S.collider.size && S.collider.size.some((q) => q > 0) ? S.collider.size.map((q) => (q * U) / 2) as V3 : null;
  if (L.kind === "character" || L.kind === "rig") {
    const A = L as Animated, top = jointWorld(A, p, 0, ["headTop", "headC", "head", "neckTop"]), pl0 = placementOf(A, p, 0);
    const tall = sz ? sz[1] * 2 : top ? Math.max(0.8 * U, pl0.y - top[1] + 0.12 * U) : 1.65 * U;
    const rad = sz ? sz[0] : Math.max(0.15 * U, Math.min(0.32 * U, tall * 0.13));      // as wide as the body for its height
    return { L, S, kind: "character", half: [rad, tall / 2, sz ? sz[2] : rad], posAt: (t) => { const q = placementOf(A, p, t); return [q.x, q.y, q.z]; }, yOff: 0, rotAt: (t) => evalKeys(A.tracks?.b, t, 0), scaleAt: () => 1 };
  }
  const P = L as PropLayer;
  if (P.kind !== "prop" || P.fx || P.cloth || P.model?.env) return null;
  const scaleAt = (t: number) => tv(P, "scale", t, 1);
  const posAt = (t: number): V3 => [tv(P, "x", t, p.width / 2), tv(P, "y", t, p.height / 2), tv(P, "z", t, P.z)];
  if (P.model) {
    const mb = MM?.meshBoxes(P.model.src, false), mu = MM?.modelUnits?.(P.model.src);
    const k = mb && mu ? P.model.size / mu.size : 1;
    const dims: V3 = mb ? [(mb.all.max[0] - mb.all.min[0]) * k / 2, (mb.all.max[1] - mb.all.min[1]) * k / 2, (mb.all.max[2] - mb.all.min[2]) * k / 2] : [P.model.size / 2, P.model.size / 2, P.model.size / 2];
    const local = sz || dims, yaw = (tv(P, "ry", 0, 0) * Math.PI) / 180, ac = Math.abs(Math.cos(yaw)), as = Math.abs(Math.sin(yaw));
    // turned: its box in the world is the turned box's extent (zones stay in its own front view: local)
    const half: V3 = [ac * local[0] + as * local[2], local[1], as * local[0] + ac * local[2]];
    // a model stands on its base point: its middle is half its height above it
    const o: Obj = { L, S, kind: "model", half, local, yaw, posAt: (t) => { const q = posAt(t), s = scaleAt(t); return [q[0], q[1] - half[1] * s, q[2]]; }, yOff: half[1], rotAt: (t) => tv(P, "rx", t, 0), scaleAt };
    if (S.collider.shape === "mesh" && mb && S.body !== "dynamic") {
      const yaw = (tv(P, "ry", 0, 0) * Math.PI) / 180, cs = Math.cos(yaw), sn = Math.sin(yaw), base = posAt(0), bmin = mb.all.min, bcx = (mb.all.min[0] + mb.all.max[0]) / 2, bcz = (mb.all.min[2] + mb.all.max[2]) / 2;
      o.boxes = mb.boxes.map((b) => {
        const cx = ((b.min[0] + b.max[0]) / 2 - bcx) * k, cy = ((b.min[1] + b.max[1]) / 2 - bmin[1]) * k, cz = ((b.min[2] + b.max[2]) / 2 - bcz) * k;
        const rx = cx * cs + cz * sn, rz = -cx * sn + cz * cs;
        const hx = (b.max[0] - b.min[0]) * k / 2, hz = (b.max[2] - b.min[2]) * k / 2, ac2 = Math.abs(cs), as2 = Math.abs(sn);
        return { c: [base[0] + rx, base[1] - cy, base[2] - rz] as V3, h: [ac2 * hx + as2 * hz, (b.max[1] - b.min[1]) * k / 2, as2 * hx + ac2 * hz] as V3 };
      });
    }
    return o;
  }
  const s0 = scaleAt(0), half: V3 = sz || [(P.w * s0) / 2, (P.h * s0) / 2, Math.max(0.04 * U, Math.min(P.w, P.h) * s0 * 0.1)];
  return { L, S, kind: "prop", half, posAt, yOff: 0, rotAt: (t) => tv(P, "rot", t, 0), scaleAt };
}
export const physObj = (p: Project, L: PropLayer | Animated, MM: MMod | null | undefined) => objOf(p, L, MM, p.units || 180);
export type PhysObj = Obj;
// the object's front view (u, v) -> a world point (the inverse of uvOf): for drawing zones on it
export function uvToWorld(o: Obj, u: number, v: number, t: number): V3 {
  if (o.kind === "model" && o.local) {
    // its own front view, turned with it: local x -> world (x cos + z sin, x sin - z cos), y down
    const c = o.posAt(t), s = o.scaleAt(t), lx = (u - 0.5) * 2 * o.local[0] * s, ly = (v - 0.5) * 2 * o.local[1] * s, lz = o.local[2] * s, cs = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0);
    return [c[0] + lx * cs + lz * sn, c[1] + ly, c[2] + lx * sn - lz * cs];
  }
  const c = o.posAt(t), s = o.kind === "prop" ? 1 : o.scaleAt(t), a = (o.kind === "prop" ? o.rotAt(t) : 0) * Math.PI / 180;
  const dx = (u - 0.5) * 2 * o.half[0] * s, dy = (v - 0.5) * 2 * o.half[1] * s;
  return [c[0] + dx * Math.cos(a) - dy * Math.sin(a), c[1] + dx * Math.sin(a) + dy * Math.cos(a), c[2] - o.half[2] * s];
}
// a world point -> the object's front view (u right, v down, 0..1 over its box)
function uvOf(o: Obj, at: V3, t: number): [number, number] {
  if (o.kind === "model" && o.local) {
    const c = o.posAt(t), s = o.scaleAt(t), dx = at[0] - c[0], dz = at[2] - c[2], cs = Math.cos(o.yaw || 0), sn = Math.sin(o.yaw || 0);
    return [(dx * cs + dz * sn) / (2 * o.local[0] * s) + 0.5, (at[1] - c[1]) / (2 * o.local[1] * s) + 0.5];
  }
  const c = o.posAt(t), s = o.kind === "prop" ? 1 : o.scaleAt(t), a = (-o.rotAt(t) * Math.PI) / 180;
  let dx = at[0] - c[0], dy = at[1] - c[1];
  if (o.kind === "prop") { const x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a); dx = x; dy = y; }
  return [dx / (2 * o.half[0] * s) + 0.5, dy / (2 * o.half[1] * s) + 0.5];
}
function modWeight(o: Obj, m: PhysModifier, at: V3, t: number, masks: Map<string, (u: number, v: number) => number>): number {
  if (!m.zone) return 1;
  const z = (o.S.zones || []).find((q) => q.id === m.zone);
  if (!z) return 1;
  const [u, v] = uvOf(o, at, t);
  return zoneWeight(z, u, v, z.mask ? masks.get(z.mask) : null);
}

// a mask layer -> its filled area in another object's front view (rasterised once, 96 × 96)
function maskFn(p: Project, maskId: string, o: Obj): ((u: number, v: number) => number) | null {
  if (typeof document === "undefined") return null;
  const M = p.layers.find((l) => l.id === maskId);
  if (!M) return null;
  const N = 96, cv = document.createElement("canvas"); cv.width = N; cv.height = N;
  const x = cv.getContext("2d")!, c = o.posAt(0), W = 2 * o.half[0], H = 2 * o.half[1];
  // world (screen-plane) -> mask pixels
  x.setTransform(N / W, 0, 0, N / H, -((c[0] - W / 2) * N) / W, -((c[1] - H / 2) * N) / H);
  x.fillStyle = "#000";
  if (M.kind === "shape") {
    for (const path of M.paths) { x.beginPath(); path.nodes.forEach((n, i) => (i ? x.lineTo(M.x + n.x, M.y + n.y) : x.moveTo(M.x + n.x, M.y + n.y))); x.closePath(); x.fill(); }
  } else if (M.kind === "image") {
    const im = new Image(); im.src = M.src;
    if (im.complete) x.drawImage(im, M.x - (M.w * (M.scale || 1)) / 2, M.y - (M.h * (M.scale || 1)) / 2, M.w * (M.scale || 1), M.h * (M.scale || 1));
  } else return null;
  const d = x.getImageData(0, 0, N, N).data;
  return (u, v) => { const i = Math.max(0, Math.min(N - 1, Math.floor(u * N))), j = Math.max(0, Math.min(N - 1, Math.floor(v * N))); return d[(j * N + i) * 4 + 3] / 255; };
}

// ---------------------------------------------------------------- bake
interface Break { id: string; t: number; at: V3; vel: V3; hitter: string | null; keep: number }
const snap = (L: PropLayer | Animated) => JSON.parse(JSON.stringify(L));

export function clearBake(p: Project) {
  const B = p.bake?.last;
  if (!B) return;
  p.layers = p.layers.filter((l) => !B.made.includes(l.id)).map((l) => (B.backup[l.id] ? (JSON.parse(JSON.stringify(B.backup[l.id])) as typeof l) : l));
  if (B.backup.__camera) p.camera = JSON.parse(JSON.stringify(B.backup.__camera));
  p.bake = { ...p.bake, last: undefined };
}

export function bakePhysics(p: Project, optsIn?: Partial<BakeOpts>, deps: BakeDeps = {}): BakeRecord {
  clearBake(p);
  const opts: BakeOpts = { ...defaultBake(p), ...(p.bake?.opts || {}), ...(optsIn || {}) };
  opts.channels = { ...defaultBake(p).channels, ...(opts.channels || {}) };
  const U = p.units || 180, MM = deps.MM, fps = p.fps || 30, notes: string[] = [];
  const G = groundOf(p, MM || null);
  const objs: Obj[] = [];
  for (const L of p.layers) { const o = objOf(p, L as PropLayer | Animated, MM, U); if (o) objs.push(o); }
  const record: BakeRecord = { opts, at: Date.now(), backup: {}, made: [], notes };
  if (!objs.some((o) => o.S.body === "dynamic")) { notes.push("nothing to bake: no object has a dynamic body"); p.bake = { opts, last: record }; return record; }
  for (const o of objs) record.backup[o.L.id] = snap(o.L);
  record.backup.__camera = JSON.parse(JSON.stringify(p.camera));
  const masks = new Map<string, (u: number, v: number) => number>();
  for (const o of objs) for (const z of o.S.zones || []) if (z.shape === "mask" && z.mask && !masks.has(z.mask)) { const f = maskFn(p, z.mask, o); if (f) masks.set(z.mask, f); }
  const byId = new Map(objs.map((o) => [o.L.id, o]));
  const mods = (o: Obj, k: PhysModifier["kind"]) => o.S.modifiers.filter((m) => m.on && m.kind === k);

  // the bodies
  const useJolt = opts.solver !== "classic" && joltReady();
  const bodiesFor = (breaks: Break[]): Body[] => {
    const out: Body[] = [];
    // 12B collider objects: invisible solids placed in the scene (static, or following their keys)
    for (const L of p.layers) {
      if (L.kind !== "prop" || !L.visible || L.helper?.kind !== "collider") continue;
      const H = L.helper, sc = tv(L, "scale", 0, 1), h: V3 = [H.size[0] * U * sc / 2, H.size[1] * U * sc / 2, H.size[2] * U * sc / 2];
      const shape: Body["shape"] = H.shape === "sphere" ? { type: "sphere", r: h[0] } : H.shape === "capsule" ? { type: "capsule", r: h[0], h: h[1] * 2 } : H.shape === "plane" ? { type: "box", h: [h[0], Math.max(2, 0.01 * U), h[2]] } : { type: "box", h };
      const at = (t: number): V3 => { const q = helperPos(L, p, t); return H.shape === "capsule" ? [q[0], q[1] + h[1], q[2]] : q; };
      const q0 = modelEulerToQuat(tv(L, "rx", 0, 0), tv(L, "ry", 0, 0), tv(L, "rot", 0, 0));
      out.push({ id: L.id, name: L.name, kind: H.animated ? "kinematic" : "static", shape, mass: 1e4, bounce: H.bounce, friction: H.friction, pos: at(opts.t0), vel: [0, 0, 0], q0, ...(H.animated ? { path: at } : {}) });
    }
    for (const o of objs) {
      const S = o.S, br = breaks.find((b) => b.id === o.L.id), id = o.L.id;
      const react = (at: V3, t: number) => {
        const st = mods(o, "sticky").find((m) => modWeight(o, m, at, t, masks) > 0.5);
        if (st) return { sticky: true };
        const bo = mods(o, "bouncy")[0], so = mods(o, "soft")[0];
        const wb = bo ? modWeight(o, bo, at, t, masks) : 0, ws = so ? modWeight(o, so, at, t, masks) : 0;
        if (!wb && !ws) return null;
        return { ...(wb ? { rebound: S.bounce + ((bo as { rebound: number }).rebound - S.bounce) * wb } : {}), ...(ws ? { soft: (so as { give: number }).give * ws } : {}) };
      };
      const hasReact = mods(o, "sticky").length || mods(o, "bouncy").length || mods(o, "soft").length;
      const shape: Body["shape"] = o.kind === "character" || S.collider.shape === "capsule" ? { type: "capsule", r: o.half[0], h: o.half[1] * 2 } : S.collider.shape === "sphere" ? { type: "sphere", r: Math.max(...o.half) } : { type: "box", h: o.half };
      const common = { name: o.L.name, mass: S.mass, bounce: S.bounce, friction: S.friction, drag: S.drag, ...(hasReact ? { react } : {}), ...(br ? { t1: br.t - 1.5 / 240 } : {}) };       // (contact times are rounded: gone a step before it)
      // a character's capsule stands on its feet; boxes and spheres are placed by their middle
      const at = (t: number): V3 => o.posAt(t);
      if (S.body === "static" || (S.body !== "dynamic" && S.body !== "animated")) {
        if (useJolt && mods(o, "softbody").length) {
          // its top is a soft sheet (Jolt): only the parts under the top stay solid (a trampoline's legs and frame)
          const top = o.posAt(opts.t0)[1] - o.half[1] * (o.kind === "model" ? o.scaleAt(opts.t0) : 1);
          if (o.boxes) o.boxes.forEach((b, i) => { if (b.c[1] - b.h[1] > top + 0.08 * U) out.push({ id: `${id}#${i}`, kind: "static", shape: { type: "box", h: b.h }, pos: b.c, vel: [0, 0, 0], ...common }); });
        } else if (o.boxes) o.boxes.forEach((b, i) => out.push({ id: `${id}#${i}`, kind: "static", shape: { type: "box", h: b.h }, pos: b.c, vel: [0, 0, 0], ...common }));
        else out.push({ id, kind: "static", shape, pos: at(opts.t0), vel: [0, 0, 0], ...common });
      } else if (S.body === "animated") out.push({ id, kind: "kinematic", shape, pos: at(opts.t0), vel: [0, 0, 0], path: at, ...common });
      else {
        const v0 = S.vel0 ? [S.vel0[0] * U, -S.vel0[1] * U, S.vel0[2] * U] as V3 : undefined;
        const b: Body = { id, kind: "dynamic", shape, pos: at(opts.t0), vel: [0, 0, 0], spin: 0, ...common };
        if (useJolt) {
          // Jolt: a 3D model is its own box, turned as it is, and turns freely; flat things turn in the picture
          if (o.kind === "model" && o.local && S.collider.shape !== "sphere") { const s0 = o.scaleAt(opts.t0); b.shape = { type: "box", h: [o.local[0] * s0, o.local[1] * s0, o.local[2] * s0] }; }
          if (o.kind === "model") { const L2 = o.L as PropLayer; b.q0 = modelEulerToQuat(tv(L2, "rx", opts.t0, 0), tv(L2, "ry", opts.t0, 0), tv(L2, "rot", opts.t0, 0)); b.dof = "all"; } else b.dof = "plane";
          // 12C: a character goes limp limb by limb as physics takes over: every part collides (Jolt ragdoll)
          if (o.kind === "character" && o.S.land !== "feet") {
            const A = o.L as Animated;
            const at = (t: number) => { const J: Record<string, V3> = {}; for (const n of RAG_NAMES) { const q = jointWorld(A, p, t, [n]); if (q) J[n] = q; } return J; };
            const j0 = at(opts.t0), hd = j0.headC && j0.neckTop ? Math.hypot(j0.headC[0] - j0.neckTop[0], j0.headC[1] - j0.neckTop[1], j0.headC[2] - j0.neckTop[2]) : o.half[0];
            b.rag = { at, thick: { torso: o.half[0] * 0.8, limb: Math.max(0.025 * U, o.half[0] * 0.3), head: Math.max(0.06 * U, hd * 0.9) } };
          }
        }
        if (S.start === "start") { b.vel = v0 || [0, 0, 0]; }
        else { b.follow = at; b.kick = v0; if (S.start === "time") b.freeAt = S.t0 ?? opts.t0; else b.freeOnContact = true; }
        const hb = breaks.filter((q) => q.hitter === id);
        if (hb.length) b.kicks = hb.map((q) => ({ t: q.t - 1.5 / 240, mul: q.keep }));
        out.push(b);
      }
    }
    return out;
  };
  // shards of what broke
  interface Shard { L: PropLayer; B: Body; yOff: number }
  const shardsFor = (breaks: Break[]): Shard[] => {
    const out: Shard[] = [];
    for (const b of breaks) {
      const o = byId.get(b.id)!, L = o.L as PropLayer, m = mods(o, "breakable")[0] as { pieces: number; zone?: string } | undefined;
      const pieces = Math.max(3, Math.min(30, m?.pieces ?? 10));
      let seed = L.name.length * 7.13 + pieces;
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const sc = o.scaleAt(b.t), it = L.items?.find((q) => q.kind === "image");
      const cells = L.model || !it ? null : voronoi(L.w, L.h, pieces, rnd);
      const seedN = Math.round(L.name.length * 7 + pieces);
      const frac = L.model && MM ? MM.fracture(L.model.src, pieces, seedN) : null;
      const mu = L.model ? MM?.modelUnits?.(L.model.src) : null, mk = L.model && mu ? L.model.size / mu.size : 1;
      const yaw = L.model ? (tv(L, "ry", b.t, 0) * Math.PI) / 180 : 0, base = [tv(L, "x", b.t, 0), tv(L, "y", b.t, p.groundY), tv(L, "z", b.t, L.z)] as V3;
      const count = cells ? cells.length : frac ? frac.centers.length : pieces;
      for (let i = 0; i < count; i++) {
        let pos: V3, size: number, clip: [number, number][] | undefined, cx = 0, cy = 0;
        if (cells) {
          const cl = cells[i]; cx = cl.reduce((s, q) => s + q[0], 0) / cl.length; cy = cl.reduce((s, q) => s + q[1], 0) / cl.length;
          clip = cl.map(([x, y]) => [x - cx + L.w / 2, y - cy + L.h / 2] as [number, number]);
          const a = (-o.rotAt(b.t) * Math.PI) / 180 * -1, ox = (cx - L.w / 2) * sc, oy = (cy - L.h / 2) * sc;
          const c0 = o.posAt(b.t); pos = [c0[0] + ox * Math.cos(a) - oy * Math.sin(a), c0[1] + ox * Math.sin(a) + oy * Math.cos(a), c0[2]];
          size = Math.sqrt(Math.abs(cl.reduce((s, [x, y], k) => { const [x2, y2] = cl[(k + 1) % cl.length]; return s + x * y2 - x2 * y; }, 0)) / 2) * sc;
        } else if (frac) {
          const [px, py, pz] = frac.centers[i], x3 = px * mk, z3 = pz * mk, rx = x3 * Math.cos(yaw) + z3 * Math.sin(yaw), rz = -x3 * Math.sin(yaw) + z3 * Math.cos(yaw);
          pos = [base[0] + rx, base[1] - py * mk, base[2] - rz]; size = frac.sizes[i] * mk;
        } else { const c0 = o.posAt(b.t); size = Math.max(...o.half) * 0.5; pos = [c0[0] + (rnd() - 0.5) * size, c0[1] + (rnd() - 0.5) * size, c0[2]]; }
        // inside the zone (or no zone): it flies; outside: it stays where it was (the rest of the window)
        const z = m?.zone ? (o.S.zones || []).find((q) => q.id === m.zone) : null;
        const inZone = !z || zoneWeight(z, ...uvOf(o, pos, b.t), z.mask ? masks.get(z.mask) : null) > 0.5;
        const off: V3 = [pos[0] - b.at[0], pos[1] - b.at[1], pos[2] - b.at[2]], n = Math.hypot(...off) || 1, burst = (1 + rnd() * 2) * U;
        const vel: V3 = [b.vel[0] * 0.6 + (off[0] / n) * burst, b.vel[1] * 0.4 - (1 + rnd() * 1.5) * U, b.vel[2] * 0.6 + (off[2] / n) * burst + (rnd() - 0.5) * U];
        const id = `${L.id}_piece${i}`;
        const S: PropLayer = { ...L, id, name: `${L.name} piece ${i + 1}`, parents: undefined, attach: undefined, physics: undefined,
          tracks: { x: [{ t: 0, v: pos[0] }], y: [{ t: 0, v: pos[1] + (L.model ? 0 : 0) }], z: [{ t: 0, v: pos[2] }], rot: [{ t: 0, v: tv(L, "rot", b.t, 0) }], ...(L.model ? { ry: [{ t: 0, v: Math.round((yaw * 180) / Math.PI) }] } : {}), scale: L.model ? [{ t: 0, v: frac ? 1 : 0.35 }] : (L.tracks.scale || [{ t: 0, v: 1 }]), opacity: [{ t: 0, v: 0, ease: "hold" }, { t: b.t, v: 1, ease: "hold" }] },
          ...(L.model && frac ? { model: { ...L.model, piece: { n: pieces, seed: seedN, i } } } : {}),
          items: it && cells ? [{ ...it, m: [1, 0, 0, 1, -(cx - L.w / 2), -(cy - L.h / 2)] as [number, number, number, number, number, number] }] : L.items, ...(clip ? { clip } : {}), trackAnim: undefined };
        // (Jolt, a 3D object's piece: a thin slab like the thing it broke from, tumbling freely: it lands flat)
        const slab = useJolt && !!frac;
        const B: Body = inZone ? { id, name: S.name, kind: "dynamic", shape: slab ? { type: "box", h: [Math.max(3, size * 0.4), Math.max(3, size * 0.4), Math.max(2, Math.min(size * 0.12, 0.02 * U))] } : { type: "sphere", r: Math.max(4, size * 0.35) }, mass: 0.5, bounce: 0.3, friction: 0.6, drag: 0.15, pos, vel, t0: b.t, spin: (rnd() - 0.5) * 1200, group: "pieces" + L.id,
            ...(slab ? { q0: modelEulerToQuat(0, (yaw * 180) / Math.PI, 0), dof: "all" as const } : {}), ...(b.hitter ? { ignore: { id: b.hitter, until: b.t + 0.4 } } : {}) }
          : { id, name: S.name, kind: "static", shape: { type: "box", h: [size / 2, size / 2, Math.max(4, o.half[2])] }, mass: 1e4, bounce: 0.3, friction: 0.6, pos, vel: [0, 0, 0], t0: b.t, group: "pieces" + L.id };
        out.push({ L: S, B, yOff: 0 });
      }
    }
    return out;
  };
  // (pieces that stay in place are not colliders: they sit in what held the thing, a frame, a wall)
  const fields = fieldsOf(p);
  const softs: SoftSpec[] = useJolt ? objs.filter((o) => o.S.body !== "dynamic" && mods(o, "softbody").length).map((o) => {
    const m = mods(o, "softbody")[0] as { stiffness: number; damping: number; mass: number; res: number }, s0 = o.kind === "model" ? o.scaleAt(opts.t0) : 1, c = o.posAt(opts.t0), lc = o.local || o.half;
    return { id: o.L.id, top: [c[0], c[1] - o.half[1] * s0, c[2]] as V3, half: [lc[0] * s0 * 0.92, lc[2] * s0 * 0.92] as [number, number], yaw: ((o.yaw || 0) * 180) / Math.PI, stiffness: m.stiffness, damping: m.damping, mass: m.mass, res: m.res };
  }) : [];
  let softDip: Record<string, { t: number; dip: number }[]> = {};
  if (!useJolt && objs.some((o) => mods(o, "softbody").length)) notes.push("soft bodies need the Jolt solver (they act as bouncy here)");
  if (!useJolt && fields.length) notes.push("force fields need the Jolt solver");
  const run = (w: Parameters<typeof simulate>[0]): SimResult => {
    if (!useJolt) return simulate(w);
    const r = simulateJolt({ ...w, hz: opts.substeps || 120 }, { fields, softs }); softDip = r.soft; return r;
  };
  if (useJolt) notes.push("solver: Jolt");
  const world = (breaks: Break[], shards: Shard[]) => run({ gravity: 9.8 * U, groundY: p.groundY, units: U, bodies: [...bodiesFor(breaks), ...shards.filter((q) => q.B.kind === "dynamic").map((q) => q.B)], t0: opts.t0, t1: opts.t1, sample: fps / Math.max(1, opts.every), ...(G.real ? { groundAt: G.height, groundN: G.normal } : {}) });

  // breaking: each break changes what happens after it, so the world is worked out again (up to 4 times)
  let breaks: Break[] = [], shards: Shard[] = [], res = world(breaks, shards);
  for (let pass = 0; pass < 4; pass++) {
    let found: Break | null = null;
    for (const q of res.contacts) {
      for (const [a, b] of [[q.a, q.b], [q.b, q.a]]) {
        const o = byId.get(a.split("#")[0]);
        if (!o || o.kind === "character" || breaks.some((x) => x.id === o.L.id)) continue;
        const m = mods(o, "breakable")[0] as { strength: number; keepSpeed: number } | undefined;
        if (!m) continue;
        const hitter = byId.get(b.split("#")[0]);
        if (hitter?.kind === "character" && hitter.S.breaks === false) continue;          // it bounces off instead
        const w = modWeight(o, m as PhysModifier, q.at, q.t, masks);
        if (q.speed * w < m.strength * U) continue;
        if (!found || q.t < found.t) {
          const tr = res.tracks[b], k = tr?.findIndex((x) => x.t >= q.t - 1e-3) ?? -1;
          const vel = k > 0 ? tr![Math.max(0, k - 1)].vel : [q.normal[0] * q.speed, -0.3 * q.speed, q.normal[2] * q.speed] as V3;
          found = { id: o.L.id, t: q.t, at: q.at, vel, hitter: hitter ? hitter.L.id : null, keep: m.keepSpeed };
        }
      }
    }
    if (!found) break;
    breaks = [...breaks, found]; shards = shardsFor(breaks); res = world(breaks, shards);
    notes.push(`${byId.get(found.id)!.L.name} breaks at ${found.t.toFixed(2)} s`);
  }

  // keys
  const inRange = (t: number) => t >= opts.t0 - 1e-4 && t <= opts.t1 + 1e-4;
  const keysOf = (tr: Track[]) => (opts.tolerance > 0 ? simplify(tr, opts.tolerance) : tr);
  // the keys before physics takes over stay as they were (a key pinned just before it keeps their curve exact)
  const put = (list: Key<number>[] | undefined, from: number, add: { t: number; v: number }[]) => {
    const old = list || [], pre = old.filter((k) => k.t < from - 1e-4), post = old.filter((k) => k.t > opts.t1 + 1e-4);
    if (old.length && from - 1e-3 > old[0].t && old.some((k) => k.t >= from - 1e-4)) pre.push({ t: Math.round((from - 1e-3) * 10000) / 10000, v: evalKeys(old, from - 1e-3, 0), ease: "linear" });
    return [...pre, ...add.map((q) => ({ t: q.t, v: Math.round(q.v * 10) / 10, ease: "linear" as const })), ...post].sort((a, b) => a.t - b.t);
  };
  const contactsOf = (id: string) => res.contacts.filter((q) => q.a.split("#")[0] === id || q.b.split("#")[0] === id);
  for (const o of objs) {
    if (o.S.body !== "dynamic") continue;
    const id = o.L.id, tr0 = res.tracks[id] || [], from = Math.max(opts.t0, res.released?.[id] ?? (o.S.start === "start" ? opts.t0 : Infinity));
    let tr = keysOf(tr0.filter((k) => k.t >= from - 1e-4 && inRange(k.t)));
    if (!tr.length) continue;
    const RF = (res as { rag?: Record<string, { t: number; J: Record<string, V3> }[]> }).rag?.[id];
    if (o.kind === "character" && RF?.length) {
      // 12C: the ragdoll's limbs, fitted onto the character's own joints; its body where its hips are, on the ground
      const A = o.L as Animated, frames = RF.filter((f) => f.t >= from - 1e-4 && inRange(f.t));
      if (frames.length) {
        const c0 = poseCtx(A, p, from), sc = Math.max(0.05, c0.sc), pl = Math.hypot(c0.ph[0], c0.ph[2]) || 1, ax: [number, number] = [c0.ph[0] / pl, c0.ph[2] / pl];
        const hip0 = (c0.sol.pts as unknown as Record<string, [number, number]>).hip;
        const floor = (x: number, z: number) => (G.real ? G.height(x, z) : p.groundY);
        const trav = (t: number) => { const q = placementOf(A, p, t), x0 = evalKeys(A.x, t, p.width / 2), z0 = evalKeys(A.z, t, 0); return [q.x - x0, q.z - z0]; };
        const fr: RagFrame[] = frames.map((f) => { const H = f.J.hip, gy = floor(H[0], H[2]); return { t: f.t, P: Object.fromEntries(RAG_NAMES.filter((n) => f.J[n]).map((n) => { const q = f.J[n]; return [n, [hip0[0] + ((q[0] - H[0]) * ax[0] + (q[2] - H[2]) * ax[1]) / sc, (q[1] - gy) / sc]]; })) as RagFrame["P"] }; });
        const hipAt = (t: number) => { let k = 0; while (k + 1 < frames.length && frames[k + 1].t <= t + 1e-6) k++; return frames[k].J.hip; };
        const thick = { torso: (o.half[0] * 0.8) / sc, limb: Math.max(0.025 * U, o.half[0] * 0.3) / sc };
        const TH = { hip: thick.torso, chest: thick.torso, neckTop: thick.torso * 0.8, headC: thick.torso * 1.2, elbowR: thick.limb, elbowL: thick.limb, handR: thick.limb, handL: thick.limb, kneeR: thick.limb, kneeL: thick.limb, ankleR: thick.limb, ankleL: thick.limb };
        if (opts.channels.pos) {
          A.gy = put(A.gy?.length ? A.gy : [{ t: 0, v: p.groundY }], from, frames.map((f) => ({ t: f.t, v: floor(f.J.hip[0], f.J.hip[2]) })));
          A.anim = { ...(A.anim || {}), x: true, z: true };
        }
        applyRagFrames(p, A, { t: from, speed: 0 }, fr, c0, TH, sc, ax, [0, 0], (t) => { const H = hipAt(t), d = trav(t); return [H[0] - d[0], H[2] - d[1]]; });
        notes.push(`${A.name} goes limp from ${from.toFixed(2)} s: every part collides (ragdoll)`);
      }
      continue;
    }
    if (o.kind === "character") {
      const A = o.L as Animated, P = charTypeOf(A);
      // a hard landing on the ground: from there the body goes limp limb by limb (ragdoll), or lands on its feet
      const land = contactsOf(id).find((q) => (q.a === "ground" || q.b === "ground") && q.t > from && q.speed > 2.5 * U);
      if (land) tr = tr.filter((k) => k.t <= land.t + 1e-4);
      // x / z: the keys plus the walk's travel give the body's place, so the travel is taken out
      const trav = (t: number) => { const q = placementOf(A, p, t), x0 = evalKeys(A.x, t, p.width / 2), z0 = evalKeys(A.z, t, 0); return [q.x - x0, q.z - z0]; };
      if (opts.channels.pos) {
        A.x = put(A.x, from, tr.map((k) => ({ t: k.t, v: k.pos[0] - trav(k.t)[0] })));
        A.z = put(A.z, from, tr.map((k) => ({ t: k.t, v: k.pos[2] - trav(k.t)[1] })));
        A.gy = put(A.gy?.length ? A.gy : [{ t: 0, v: p.groundY }], from, tr.map((k) => ({ t: k.t, v: k.pos[1] })));
        A.anim = { ...(A.anim || {}), x: true, z: true };
      }
      if (opts.channels.rot) { const b0 = evalKeys(A.tracks?.b, from, 0); A.tracks = { ...(A.tracks || {}), b: put(A.tracks?.b, from, tr.map((k) => ({ t: k.t, v: b0 + Math.max(-120, Math.min(120, k.rot)) }))) }; }
      if (land && o.S.land !== "feet") {
        const k = tr0.find((q) => q.t >= land.t - 1e-3), v = k ? k.vel : [0, 0, 0], sp = Math.hypot(v[0], v[2]);
        const fy = land.at[1];
        if (ragdoll(p, A, { t: land.t, dir: [sp > 1 ? v[0] / sp : 1, 0, sp > 1 ? v[2] / sp : 0], speed: Math.min(5 * U, sp), up: 0.4 * U, U, gy: fy, dur: 2.4, groundAt: G.real ? G.height : undefined })) notes.push(`${A.name} lands hard at ${land.t.toFixed(2)} s and goes limp`);
      }
      void P;
      continue;
    }
    const L = o.L as PropLayer;
    if (L.model && tr[0]?.q) {
      // Jolt: the model's full turn (rx / ry / rot, kept continuous), and its base point carried round its middle
      const E = tr.map((k) => quatToModelEuler(k.q!));
      for (let i = 1; i < E.length; i++) for (const a of ["rx", "ry", "rot"] as const) { let d = E[i][a] - E[i - 1][a]; while (d > 180) { E[i][a] -= 360; d -= 360; } while (d < -180) { E[i][a] += 360; d += 360; } }
      const base = tr.map((k) => {
        const [x, y, z, w2] = k.q!, s = o.scaleAt(k.t), hy = -o.yOff * s;      // (three axes: the base is below the middle)
        // rotate (0, hy, 0) by q
        const vx = 2 * (x * y - w2 * z) * hy, vy = (1 - 2 * (x * x + z * z)) * hy, vz = 2 * (y * z + w2 * x) * hy;
        return [k.pos[0] + vx, k.pos[1] - vy, k.pos[2] - vz] as V3;
      });
      if (opts.channels.pos) { L.tracks.x = put(L.tracks.x, from, tr.map((k, i) => ({ t: k.t, v: base[i][0] }))); L.tracks.y = put(L.tracks.y, from, tr.map((k, i) => ({ t: k.t, v: base[i][1] }))); L.tracks.z = put(L.tracks.z, from, tr.map((k, i) => ({ t: k.t, v: base[i][2] }))); }
      if (opts.channels.rot) for (const a of ["rx", "ry", "rot"] as const) L.tracks[a] = put(L.tracks[a], from, tr.map((k, i) => ({ t: k.t, v: E[i][a] })));
      L.trackAnim = { ...(L.trackAnim || {}), x: true, y: true, z: true, rx: true, ry: true, rot: true };
      continue;
    }
    if (opts.channels.pos) { L.tracks.x = put(L.tracks.x, from, tr.map((k) => ({ t: k.t, v: k.pos[0] }))); L.tracks.y = put(L.tracks.y, from, tr.map((k) => ({ t: k.t, v: k.pos[1] + o.yOff * o.scaleAt(k.t) }))); L.tracks.z = put(L.tracks.z, from, tr.map((k) => ({ t: k.t, v: k.pos[2] }))); }
    if (opts.channels.rot) { const r0 = o.rotAt(from), key = L.model ? "rx" : "rot"; L.tracks[key] = put(L.tracks[key], from, tr.map((k) => ({ t: k.t, v: r0 + k.rot }))); }
    L.trackAnim = { ...(L.trackAnim || {}), x: true, y: true, z: true, rot: true };
  }
  // what broke: hidden from that moment, its pieces in the scene (flying, or staying as the rest of it), dust
  for (const b of breaks) {
    const L = byId.get(b.id)!.L as PropLayer;
    L.tracks.opacity = [...(L.tracks.opacity || [{ t: 0, v: 1, ease: "hold" as const }]).filter((k) => k.t < b.t - 1e-4), { t: b.t, v: 0, ease: "hold" }];
    const fx = deps.fx?.("Debris");
    if (fx) { const D: PropLayer = { id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: `Debris · ${L.name}`, visible: true, items: [], w: 140, h: 140, z: b.at[2], tracks: { x: [{ t: 0, v: b.at[0] }], y: [{ t: 0, v: b.at[1] }], z: [{ t: 0, v: b.at[2] }], scale: [{ t: 0, v: 1 }] }, fx: { ...fx, burst: Math.max(fx.burst, 24), rate: 0 }, start: b.t, ...(fx.blend !== "normal" ? { blend: fx.blend } : {}) } as PropLayer; p.layers.push(D); record.made.push(D.id); }
  }
  for (const s of shards) {
    if (s.B.kind === "dynamic") {
      const tr = keysOf((res.tracks[s.B.id] || []).filter((k) => inRange(k.t)));
      const E = s.L.model && tr[0]?.q ? tr.map((q) => quatToModelEuler(q.q!)) : null;
      if (E) for (let i = 1; i < E.length; i++) for (const a of ["rx", "ry", "rot"] as const) { let d = E[i][a] - E[i - 1][a]; while (d > 180) { E[i][a] -= 360; d -= 360; } while (d < -180) { E[i][a] += 360; d += 360; } }
      if (E) { s.L.tracks.rx = []; s.L.tracks.ry = []; }
      tr.forEach((q, i) => {
        s.L.tracks.x.push({ t: q.t, v: q.pos[0], ease: "linear" }); s.L.tracks.y.push({ t: q.t, v: q.pos[1], ease: "linear" }); s.L.tracks.z!.push({ t: q.t, v: q.pos[2], ease: "linear" });
        // a 3D piece: its full turn (it lies flat where it lands); a picture's piece: its turn in the picture
        if (E) { s.L.tracks.rx.push({ t: q.t, v: E[i].rx, ease: "linear" }); s.L.tracks.ry.push({ t: q.t, v: E[i].ry, ease: "linear" }); s.L.tracks.rot.push({ t: q.t, v: E[i].rot, ease: "linear" }); }
        else s.L.tracks.rot.push({ t: q.t, v: q.rot, ease: "linear" });
      });
      s.L.trackAnim = { x: true, y: true, z: true, rot: true };
    }
    p.layers.push(s.L); record.made.push(s.L.id);
  }
  // soft sheets (Jolt): the mat's dip, baked as its squash (and the bouncy squash is not added on top)
  for (const o of objs) {
    const d = softDip[o.L.id];
    if (!d?.length || o.kind === "character") continue;
    const L = o.L as PropLayer, H = 2 * o.half[1] * (o.kind === "model" ? o.scaleAt(opts.t0) : 1);
    const ks = d.filter((q) => inRange(q.t)).map((q) => ({ t: q.t, v: Math.max(0.4, 1 - Math.max(0, q.dip) / Math.max(1, H) * 0.9) }));
    const sm = keysOf(ks.map((q) => ({ t: q.t, pos: [0, q.v * 100, 0] as V3, rot: 0, vel: [0, 0, 0] as V3 }))).map((q) => ({ t: q.t, v: Math.round(q.pos[1]) / 100, ease: "linear" as const }));
    L.tracks.sy = sm; L.tracks.sx = sm.map((q) => ({ ...q, v: Math.round((1 + (1 - q.v) * 0.35) * 100) / 100 }));
    notes.push(`${L.name}: soft mat dips up to ${Math.round(Math.max(...d.map((q) => q.dip)))} px`);
  }
  // squash on bouncy things where they were hit, a wobble on soft ones
  for (const o of objs) {
    if (o.kind === "character" || softDip[o.L.id]?.length) continue;
    const L = o.L as PropLayer, bo = mods(o, "bouncy")[0] as { squash: number } | undefined, so = mods(o, "soft")[0] as { wobble: number } | undefined;
    if (!bo && !so) continue;
    const hits = contactsOf(o.L.id).filter((q) => q.a !== "ground" && q.b !== "ground" && q.speed > 1.2 * U && inRange(q.t));
    let last = -1;
    for (const q of hits) {
      if (q.t - last < 0.25) continue; last = q.t;
      const k = Math.min(1, q.speed / (6 * U));
      if (bo) {
        const a = bo.squash * k, ks: { t: number; v: number }[] = [{ t: q.t - 0.04, v: 1 }, { t: q.t + 0.04, v: 1 - a }, { t: q.t + 0.14, v: 1 + a * 0.45 }, { t: q.t + 0.24, v: 1 - a * 0.18 }, { t: q.t + 0.34, v: 1 }];
        L.tracks.sy = [...(L.tracks.sy || []).filter((x) => x.t < q.t - 0.05 || x.t > q.t + 0.35), ...ks.map((x) => ({ ...x, ease: "smooth" as const }))].sort((a, b) => a.t - b.t);
        L.tracks.sx = [...(L.tracks.sx || []).filter((x) => x.t < q.t - 0.05 || x.t > q.t + 0.35), ...ks.map((x) => ({ t: x.t, v: 1 + (1 - x.v) * 0.5, ease: "smooth" as const }))].sort((a, b) => a.t - b.t);
      }
      if (so) {
        const a = so.wobble * 8 * k, r0 = o.rotAt(q.t), key = L.model ? "rx" : "rot";
        L.tracks[key] = [...(L.tracks[key] || []).filter((x) => x.t < q.t - 0.02 || x.t > q.t + 0.6), ...[0, 0.08, 0.2, 0.32, 0.45, 0.6].map((d, i) => ({ t: q.t + d, v: r0 + (i % 2 ? 1 : -1) * a * Math.pow(0.55, i) * (i ? 1 : 0), ease: "smooth" as const }))].sort((a, b) => a.t - b.t);
      }
    }
  }
  // the shots' cameras follow where their characters went (they were framed on the motion before the bake): the
  // camera keeps all it had (lens, turn, moves) and is carried by how far each shot's characters moved, like an operator
  // following the action (a little behind it)
  if (opts.reframe !== false && p.shots?.length) {
    let moved = false;
    const K = p.camera.keys, base = p.camera.base;
    for (const sh of p.shots) {
      const who = objs.filter((o) => o.kind === "character" && o.S.body === "dynamic" && (sh.targets.length ? sh.targets.includes(o.L.id) : true));
      if (!who.length) continue;
      const at = (t: number, old: boolean): V3 => {
        const d: V3 = [0, 0, 0];
        for (const o of who) { const q = placementOf((old ? record.backup[o.L.id] : o.L) as Animated, p, t); d[0] += q.x / who.length; d[1] += q.y / who.length; d[2] += q.z / who.length; }
        return d;
      };
      const step = 1 / 15, ts: number[] = []; for (let t = sh.t0; t < sh.t1 - 1e-3; t += step) ts.push(t); ts.push(sh.t1 - 1e-3);
      if (!ts.some((t) => { const a = at(t, false), b = at(t, true); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1; })) continue;
      moved = true;
      // the framing the shot had at its start (camera target minus where they were), kept while it follows them
      const old: Record<"tx" | "ty" | "tz", Key<number>[]> = { tx: (K.tx || []) as Key<number>[], ty: (K.ty || []) as Key<number>[], tz: (K.tz || []) as Key<number>[] };
      const s0 = at(sh.t0, true), off0: V3 = [evalKeys(old.tx, sh.t0, base.tx) - s0[0], 0, evalKeys(old.tz, sh.t0, base.tz) - s0[2]];
      let f = at(sh.t0, false), fy = 0;
      const keys: { t: number; v: V3 }[] = [];
      for (const t of ts) {
        const a = at(t, false), b = at(t, true), k = 1 - Math.exp(-step / 0.12);
        f = [f[0] + (a[0] - f[0]) * k, 0, f[2] + (a[2] - f[2]) * k]; fy += ((a[1] - b[1]) * 0.6 - fy) * k;
        keys.push({ t, v: [f[0] + off0[0], evalKeys(old.ty, t, base.ty) + fy, f[2] + off0[2]] });
      }
      for (const [ax, i] of [["tx", 0], ["ty", 1], ["tz", 2]] as const) {
        const inside = (t: number) => t >= sh.t0 - 1e-4 && t <= sh.t1 + 1e-4;
        const nk = keys.map((q) => ({ t: Math.round(q.t * 1000) / 1000, v: Math.round(q.v[i] * 10) / 10, ease: "linear" as const }));
        if (nk.length) (nk[nk.length - 1] as { ease: string }).ease = "hold";
        K[ax] = [...old[ax].filter((k) => !inside(k.t)), ...nk].sort((a, b) => a.t - b.t) as Key<number>[];
      }
    }
    if (moved) notes.push("shot cameras follow the baked motion");
  }
  notes.push(`baked ${objs.filter((o) => o.S.body === "dynamic").length} bodies, ${opts.t0.toFixed(2)}–${opts.t1.toFixed(2)} s, a key every ${opts.every} frame${opts.every > 1 ? "s" : ""}${opts.tolerance > 0 ? `, simplified (${opts.tolerance})` : ""}`);
  p.bake = { opts, last: record };
  return record;
}
export type { Contact };
