// Physics (A4): the objects in the lists of the physics modifiers (gravity, air flow, drag, spring, buoyancy, attractor, vortex, collision)
// are simulated frame by frame - deterministic, 4 sub-steps per frame - and the result is cached per scene: playback, scrubbing and export
// show the same motion. A body starts at its place at frame 0; with Spring it follows its keyframes on a spring instead (follow-through).
// The output per frame = an offset from the object's keyframed / resting place (x, y, rotation), added when drawing. Bake writes it as keys.
import type { Id, Scene, SceneNode } from "./types";
import { PHYS, type Modifier } from "./mods";
import { poseNode, newAnim, valueAt, MODK, type Key } from "./anim";
import { affApply, geomBox, worldAff } from "./geom";
import { noise1, seedOf } from "./motion";

const SUB = 4;
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
interface Body { id: Id; r: number; m: number; mods: Modifier[]; spring?: Modifier; x: number; y: number; vx: number; vy: number; a: number; va: number; ox: number; oy: number }
interface Sim { key: string; bodies: Body[]; done: number; out: Map<Id, Float32Array>; frames: number }
let cache: Sim | null = null;
const physMods = (s: Scene) => (s.mods ?? []).filter((m) => m.on && PHYS.includes(m.type) && m.targets.length);
// the size of a node (shape or group) on the page: radius of a circle that roughly fills it
function radiusOf(s: Scene, n: SceneNode): { r: number; ox: number; oy: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (q: SceneNode) => { if (q.kind === "group") { q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c])); return; } const b = geomBox(q.geom), W = worldAff(s, q, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(W, x, y); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } };
  eat(n); if (!(x1 > x0)) return { r: 20, ox: 0, oy: 0 };
  const W = n.parent && s.nodes[n.parent] ? worldAff(s, s.nodes[n.parent], false) : null, [px, py] = W ? affApply(W, n.t.x, n.t.y) : [n.t.x, n.t.y];
  return { r: Math.max(4, ((x1 - x0) + (y1 - y0)) / 4), ox: (x0 + x1) / 2 - px, oy: (y0 + y1) / 2 - py };      // ox / oy: the centre of its box from its origin
}
// what makes this simulation different from another: the physics settings, the bodies' keyframes and their still values
function keyOf(s: Scene, mods: Modifier[]): string {
  const ids = [...new Set(mods.flatMap((m) => m.targets))].filter((id) => s.nodes[id]).sort();
  const T = s.anim?.tracks ?? {};      // a keyed setting: its keys count, not the value the playhead put in the document
  return JSON.stringify([mods.map((m) => { const tr = T[MODK + m.id] ?? {}; return [m.id, m.type, Object.fromEntries(Object.entries(m.p).filter(([k]) => !tr["p." + k])), tr, m.targets]; }), s.anim?.fps ?? 24, s.frame.w, s.frame.h, ids.map((id) => { const n = s.nodes[id], tr = s.anim?.tracks[id] ?? {}; return [id, tr, tr["t.x"] ? 0 : n.t.x, tr["t.y"] ? 0 : n.t.y, tr["t.rot"] ? 0 : n.t.rot, n.t.sx, n.t.sy]; })]);
}
function start(s: Scene, mods: Modifier[], key: string): Sim {
  const ids = [...new Set(mods.flatMap((m) => m.targets))].filter((id) => s.nodes[id]);
  const bodies: Body[] = ids.map((id) => {
    const n0 = poseNode(s, s.nodes[id], 0), { r, ox, oy } = radiusOf(s, n0), my = mods.filter((m) => m.targets.includes(id)), spring = my.find((m) => m.type === "spring");
    return { id, r, m: spring ? num(spring.p.mass, 1) : Math.max(0.2, Math.min(10, (r / 50) ** 2)), mods: my, spring, x: n0.t.x, y: n0.t.y, vx: 0, vy: 0, a: n0.t.rot, va: 0, ox, oy };
  });
  return { key, bodies, done: -1, out: new Map(ids.map((id) => [id, new Float32Array(0)])), frames: 0 };
}
// a modifier's settings as they are at frame f (keyed settings follow their keys)
function settingsAt(s: Scene, m: Modifier, f: number): Modifier {
  const tr = s.anim?.tracks[MODK + m.id]; if (!tr) return m;
  const p = { ...m.p }; for (const k in tr) { const v = valueAt(tr[k], f); if (v !== undefined) p[k.slice(2)] = v; }
  return { ...m, p };
}
// one frame: forces -> velocities -> positions (sub-steps), then collisions; records the offsets for frame f
function stepFrame(s: Scene, sim: Sim, f: number) {
  const fps = s.anim?.fps ?? 24, dt = 1 / fps / SUB, B = sim.bodies;
  const rest = new Map(B.map((b) => { const n = poseNode(s, s.nodes[b.id], f); return [b.id, n.t] as const; }));
  const MP = new Map<string, Modifier>(); const at = (m: Modifier) => { let q = MP.get(m.id); if (!q) MP.set(m.id, (q = settingsAt(s, m, f))); return q; };
  if (f > 0) for (let k = 0; k < SUB; k++) {
    const t = (f - 1) / fps + (k + 1) * dt;
    for (const b of B) {
      let fx = 0, fy = 0, tq = 0;
      for (const m0 of b.mods) {
        const m = at(m0), p = m.p;
        switch (m.type) {
          case "gravity": { const a = (num(p.angle, 90) * Math.PI) / 180, g = num(p.strength, 1) * 980 * b.m; fx += Math.cos(a) * g; fy += Math.sin(a) * g; break; }
          case "air": { const a = (num(p.angle) * Math.PI) / 180, sd = seedOf(b.id), gust = 1 + num(p.gust, 0.5) * (noise1(t * num(p.gustFreq, 0.5) + b.x / 800) * 2 - 1), tu = num(p.turb, 0.3);
            const vx = Math.cos(a) * num(p.speed, 300) * gust + tu * 200 * (noise1(t * 1.7 + sd * 40) * 2 - 1), vy = Math.sin(a) * num(p.speed, 300) * gust + tu * 200 * (noise1(t * 1.3 + sd * 70) * 2 - 1);
            const k2 = num(p.push, 1.5); fx += k2 * (vx - b.vx); fy += k2 * (vy - b.vy); tq += tu * 30 * (noise1(t + sd * 9) * 2 - 1); break; }
          case "drag": fx -= num(p.linear, 1.2) * b.vx * b.m; fy -= num(p.linear, 1.2) * b.vy * b.m; tq -= num(p.angular, 2) * b.va; break;
          case "attract": case "vortex": {
            const dx = num(p.cx) - (b.x + b.ox), dy = num(p.cy) - (b.y + b.oy), d = Math.hypot(dx, dy) || 1, R = num(p.radius, 600), fall = Math.max(0, 1 - d / R);
            if (m.type === "attract") { const k2 = num(p.strength, 800) * fall * (p.mode === "repel" ? -1 : 1) * b.m; fx += (dx / d) * k2; fy += (dy / d) * k2; }
            else { const sp = num(p.spin, 900) * fall * b.m, pl = num(p.pull, 200) * fall * b.m; fx += (-dy / d) * sp + (dx / d) * pl; fy += (dx / d) * sp + (dy / d) * pl; tq += num(p.spin) * fall * 0.02; }
            break; }
          case "buoyancy": {
            const surf = num(p.surface, 700) + num(p.wave, 12) * Math.sin(t * num(p.waveSpeed, 0.6) * 6.283 + (b.x + b.ox) / 180), bottom = b.y + b.oy + b.r;
            if (bottom > surf) { const sub = Math.min(1, (bottom - surf) / (2 * b.r)); fy -= num(p.density, 1.5) * 980 * b.m * sub; fx -= num(p.resist, 3) * b.vx * b.m * sub; fy -= num(p.resist, 3) * b.vy * b.m * sub; tq -= b.va * sub * 2; }
            break; }
        }
      }
      if (b.spring) {      // a spring to where the keyframes put it (and the rotation leans into the motion)
        const sp = at(b.spring), rt = rest.get(b.id)!, k2 = num(sp.p.stiffness, 120), c = num(sp.p.damping, 6);
        fx += k2 * (rt.x - b.x) - c * b.vx; fy += k2 * (rt.y - b.y) - c * b.vy;
        const lean = num(sp.p.rot, 0.5) * Math.max(-40, Math.min(40, -b.vx * 0.04)); tq += k2 * (rt.rot + lean - b.a) - c * b.va;
      }
      b.vx += (fx / b.m) * dt; b.vy += (fy / b.m) * dt; b.va += (tq / Math.max(0.2, b.m)) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
    }
    // collisions: floor / walls, then body against body (circles)
    for (const b of B) for (const m0 of b.mods) if (m0.type === "collide") {
      const m = at(m0), e = num(m.p.bounce, 0.5), mu = num(m.p.friction, 0.4), floor = num(m.p.floor, s.frame.h), cy = b.y + b.oy, cx = b.x + b.ox;
      // the floor: a line through (pivot x, floor y) at its angle; nx / ny = its normal pointing up (out of the floor)
      const fa = (num(m.p.angle) * Math.PI) / 180, nx = Math.sin(fa), ny = -Math.cos(fa), px = num(m.p.px, s.frame.w / 2);
      const dist = (cx - px) * nx + (cy - floor) * ny;
      if (dist < b.r) {
        const pen = b.r - dist; b.x += nx * pen; b.y += ny * pen;
        const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
        const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty; b.vx -= tx * vt * mu * 0.15; b.vy -= ty * vt * mu * 0.15;
        b.va += (vt / b.r * 57.3 - b.va) * mu * 0.3;      // rolls along the floor (down a slope too)
      }
      if (m.p.walls !== false) { if (cx - b.r < 0) { b.x = b.r - b.ox; if (b.vx < 0) b.vx = -b.vx * e; } if (cx + b.r > s.frame.w) { b.x = s.frame.w - b.r - b.ox; if (b.vx > 0) b.vx = -b.vx * e; } }
    }
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], c = B[j], ca = a.mods.find((m) => m.type === "collide" && m.p.bodies !== false), cc = c.mods.find((m) => m.type === "collide" && m.p.bodies !== false); if (!ca || !cc) continue;
      const dx = c.x + c.ox - (a.x + a.ox), dy = c.y + c.oy - (a.y + a.oy), d = Math.hypot(dx, dy) || 1e-6, ov = a.r + c.r - d; if (ov <= 0) continue;
      const nx = dx / d, ny = dy / d, tm = a.m + c.m; a.x -= nx * ov * (c.m / tm); a.y -= ny * ov * (c.m / tm); c.x += nx * ov * (a.m / tm); c.y += ny * ov * (a.m / tm);
      const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (rv < 0) { const e = Math.min(num(ca.p.bounce, 0.5), num(cc.p.bounce, 0.5)), jimp = (-(1 + e) * rv) / (1 / a.m + 1 / c.m); a.vx -= (jimp / a.m) * nx; a.vy -= (jimp / a.m) * ny; c.vx += (jimp / c.m) * nx; c.vy += (jimp / c.m) * ny; }
    }
  }
  for (const b of B) {
    const rt = rest.get(b.id)!; let arr = sim.out.get(b.id)!;
    if (arr.length < (f + 1) * 3) { const na = new Float32Array(Math.max((f + 1) * 3, arr.length * 2 + 3)); na.set(arr); arr = na; sim.out.set(b.id, arr); }
    arr[f * 3] = b.x - rt.x; arr[f * 3 + 1] = b.y - rt.y; arr[f * 3 + 2] = b.a - rt.rot;
  }
  sim.done = f;
}
// the physics offsets at frame f for every simulated object (null = no physics in this scene)
export function physicsAt(s: Scene, frame: number): Map<Id, { dx: number; dy: number; drot: number }> | null {
  const mods = physMods(s); if (!mods.length) return null;
  const key = keyOf(s, mods);
  if (!cache || cache.key !== key) cache = start(s, mods, key);
  const f = Math.max(0, Math.min(Math.floor(frame), Math.max(0, s.anim?.frames ?? 240)));
  for (let k = cache.done + 1; k <= f; k++) stepFrame(s, cache, k);
  const out = new Map<Id, { dx: number; dy: number; drot: number }>();
  for (const [id, arr] of cache.out) if (arr.length >= (f + 1) * 3) out.set(id, { dx: arr[f * 3], dy: arr[f * 3 + 1], drot: arr[f * 3 + 2] });
  return out;
}
export const resetPhysics = () => { cache = null; };
export const physicsDone = () => cache?.done ?? -1;
// Bake: the simulation written as keyframes (position + rotation, every `every` frames) and the physics modifiers switched off
export function bakePhysics(s: Scene, every = 1): Scene {
  const mods = physMods(s); if (!mods.length) return s;
  const frames = s.anim?.frames ?? 120, ids = [...new Set(mods.flatMap((m) => m.targets))].filter((id) => s.nodes[id]);
  physicsAt(s, frames);
  const A = s.anim ?? newAnim(), tracks = { ...A.tracks };
  for (const id of ids) {
    const tr = { ...(tracks[id] ?? {}) }, kx: Key[] = [], ky: Key[] = [], kr: Key[] = [];
    for (let f = 0; f <= frames; f += Math.max(1, every)) { const o = physicsAt(s, f)!.get(id); if (!o) continue; const n = poseNode(s, s.nodes[id], f); kx.push({ f, v: Math.round((n.t.x + o.dx) * 100) / 100, i: "linear", o: "linear" }); ky.push({ f, v: Math.round((n.t.y + o.dy) * 100) / 100, i: "linear", o: "linear" }); kr.push({ f, v: Math.round((n.t.rot + o.drot) * 100) / 100, i: "linear", o: "linear" }); }
    tr["t.x"] = kx; tr["t.y"] = ky; tr["t.rot"] = kr; tracks[id] = tr;
  }
  return { ...s, anim: { ...A, tracks }, mods: (s.mods ?? []).map((m) => (PHYS.includes(m.type) ? { ...m, on: false } : m)) };
}
// canvas guides: floors, water lines, attractor / vortex centres (dashed, while the timeline is open)
export function drawPhysicsGuides(x: CanvasRenderingContext2D, px: number, s: Scene) {
  const mods = physMods(s); if (!mods.length) return;
  x.save(); x.setLineDash([8 * px, 6 * px]); x.lineWidth = 1.5 * px; x.font = `${11 * px}px system-ui, sans-serif`;
  for (const m of mods) {
    if (m.type === "collide") { const y = num(m.p.floor, s.frame.h), a = (num(m.p.angle) * Math.PI) / 180, pvx = num(m.p.px, s.frame.w / 2), L = s.frame.w + 2000, dx = Math.cos(a) * L, dy = Math.sin(a) * L; x.strokeStyle = "#ffb04d"; x.beginPath(); x.moveTo(pvx - dx, y - dy); x.lineTo(pvx + dx, y + dy); x.stroke(); x.fillStyle = "#ffb04d"; x.fillText("floor · " + m.name, 8 * px, y - 6 * px + Math.tan(a) * (8 * px - pvx)); }
    if (m.type === "buoyancy") { const y = num(m.p.surface, 700); x.strokeStyle = "#4dc3ff"; x.beginPath(); x.moveTo(-200, y); x.lineTo(s.frame.w + 200, y); x.stroke(); x.fillStyle = "#4dc3ff"; x.fillText("water line · " + m.name, 8 * px, y - 6 * px); }
    if (m.type === "attract" || m.type === "vortex") { const cx = num(m.p.cx), cy = num(m.p.cy), R = num(m.p.radius, 600); x.strokeStyle = m.type === "vortex" ? "#c08aff" : m.p.mode === "repel" ? "#ff6a6a" : "#7dff9a"; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(cx, cy, 6 * px, 0, Math.PI * 2); x.stroke(); x.setLineDash([8 * px, 6 * px]); x.fillStyle = x.strokeStyle; x.fillText(m.name, cx + 10 * px, cy - 8 * px); }
  }
  x.restore();
}
