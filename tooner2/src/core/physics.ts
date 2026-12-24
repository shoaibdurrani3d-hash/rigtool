// Physics (A4): the objects in the lists of the physics modifiers (gravity, air flow, drag, spring, buoyancy, attractor, vortex, collision)
// are simulated frame by frame - deterministic, 4 sub-steps per frame - and the result is cached per scene: playback, scrubbing and export
// show the same motion. A body starts at its place at frame 0; with Spring it follows its keyframes on a spring instead (follow-through).
// The output per frame = an offset from the object's keyframed / resting place (x, y, rotation), added when drawing. Bake writes it as keys.
import type { Id, Scene, SceneNode } from "./types";
import { PHYS, type Modifier } from "./mods";
import { poseNode, newAnim, valueAt, MODK, type Key } from "./anim";
import { affApply, geomBox, worldAff } from "./geom";
import { geomToPaths } from "./paths";
import { noise1, seedOf } from "./motion";
import { emitOf } from "./particles";

const SUB = 4;
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
interface Body { id: Id; r: number; m: number; mods: Modifier[]; spring?: Modifier; x: number; y: number; vx: number; vy: number; a: number; va: number; ox: number; oy: number; held?: boolean; px?: number; py?: number; hull?: [number, number][]; a0?: number; I?: number }      // hull (exact collisions, phase 5): convex outline around the centre at the start angle a0; I = moment of inertia
interface Sim { key: string; bodies: Body[]; done: number; out: Map<Id, Float32Array>; frames: number }
let cache: Sim | null = null;
const physMods = (s: Scene) => (s.mods ?? []).filter((m) => m.on && PHYS.includes(m.type) && m.targets.length).map((m) => (m.targets.some((id) => emitOf(s.nodes[id])) ? { ...m, targets: m.targets.filter((id) => !emitOf(s.nodes[id])) } : m)).filter((m) => m.targets.length);      // VFX emitters: the force acts on their particles (core/particles.ts), the emitter itself stays
// the size of a node (shape or group) on the page: radius of a circle that roughly fills it
function radiusOf(s: Scene, n: SceneNode): { r: number; ox: number; oy: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const eat = (q: SceneNode) => { if (q.kind === "group") { q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c])); return; } const b = geomBox(q.geom), W = worldAff(s, q, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(W, x, y); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } };
  eat(n); if (!(x1 > x0)) return { r: 20, ox: 0, oy: 0 };
  const W = n.parent && s.nodes[n.parent] ? worldAff(s, s.nodes[n.parent], false) : null, [px, py] = W ? affApply(W, n.t.x, n.t.y) : [n.t.x, n.t.y];
  return { r: Math.max(4, ((x1 - x0) + (y1 - y0)) / 4), ox: (x0 + x1) / 2 - px, oy: (y0 + y1) / 2 - py };      // ox / oy: the centre of its box from its origin
}
// exact collisions (phase 5): the convex outline of a node (all its shapes, sampled curves) around its box centre, at most 32 points
function hullOf(s: Scene, n: SceneNode, cx: number, cy: number): [number, number][] {
  const pts: [number, number][] = [];
  const eat = (q: SceneNode) => {
    if (q.kind === "group") { q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c])); return; }
    if (q.name.endsWith("cast shadow")) return;
    const W = worldAff(s, q, false);
    for (const sp of geomToPaths(q.geom)) { const N = sp.nodes; for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length]; for (let k = 0; k < 6; k++) { const t = k / 6, u = 1 - t; const x = u * u * u * a.x + 3 * u * u * t * (a.x + a.ox) + 3 * u * t * t * (b.x + b.ix) + t * t * t * b.x, y = u * u * u * a.y + 3 * u * u * t * (a.y + a.oy) + 3 * u * t * t * (b.y + b.iy) + t * t * t * b.y; const w = affApply(W, x, y); pts.push([w[0] - cx, w[1] - cy]); } } }
  };
  eat(n);
  if (pts.length < 3) return [];
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  let h = lo.slice(0, -1).concat(up.slice(0, -1));
  while (h.length > 32) h = h.filter((_, i) => i % 2 === 0);
  return h;
}
const rot = (v: [number, number], th: number): [number, number] => { const c = Math.cos(th), si = Math.sin(th); return [v[0] * c - v[1] * si, v[0] * si + v[1] * c]; };
// world vertices of an exact body (around its centre, turned by how far it has rotated)
const verts = (b: Body): [number, number][] => { const th = ((b.a - (b.a0 ?? 0)) * Math.PI) / 180, cx = b.x + b.ox, cy = b.y + b.oy; return b.hull!.map((v) => { const r = rot(v, th); return [cx + r[0], cy + r[1]]; }); };
// an impulse at a contact point (r from the centre) along n on one body (exact bodies turn from it)
function hit(b: Body, rx: number, ry: number, nx: number, ny: number, j: number) {
  b.vx += (j * nx) / b.m; b.vy += (j * ny) / b.m;
  if (b.I) b.va += (((rx * ny - ry * nx) * j) / b.I) * (180 / Math.PI);
}
// SAT between two convex polygons: smallest overlap axis (pointing from a to c) + depth, or null
function sat(A: [number, number][], C: [number, number][]): { nx: number; ny: number; depth: number } | null {
  let best = Infinity, bx = 0, by = 0;
  for (const P of [A, C]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length]; let nx = q[1] - p[1], ny = p[0] - q[0]; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
    for (const v of A) { const d = v[0] * nx + v[1] * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of C) { const d = v[0] * nx + v[1] * ny; c0 = Math.min(c0, d); c1 = Math.max(c1, d); }
    const o = Math.min(a1, c1) - Math.max(a0, c0); if (o <= 0) return null;
    if (o < best) { best = o; bx = nx; by = ny; }
  }
  const ca = A.reduce((s2, v) => [s2[0] + v[0] / A.length, s2[1] + v[1] / A.length], [0, 0]), cc = C.reduce((s2, v) => [s2[0] + v[0] / C.length, s2[1] + v[1] / C.length], [0, 0]);
  if ((cc[0] - ca[0]) * bx + (cc[1] - ca[1]) * by < 0) { bx = -bx; by = -by; }
  return { nx: bx, ny: by, depth: best };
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
    const b: Body = { id, r, m: spring ? num(spring.p.mass, 1) : Math.max(0.2, Math.min(10, (r / 50) ** 2)), mods: my, spring, x: n0.t.x, y: n0.t.y, vx: 0, vy: 0, a: n0.t.rot, va: 0, ox, oy };
    if (my.some((m) => m.type === "collide" && m.p.exact)) {
      const W = n0.parent && s.nodes[n0.parent] ? worldAff(s, s.nodes[n0.parent], false) : null, [px, py] = W ? affApply(W, n0.t.x, n0.t.y) : [n0.t.x, n0.t.y];
      const hull = hullOf(s, { ...s.nodes[id], t: n0.t } as SceneNode, px + ox, py + oy);
      if (hull.length >= 3) { b.hull = hull; b.a0 = n0.t.rot; const R2 = hull.reduce((acc, v) => acc + v[0] * v[0] + v[1] * v[1], 0) / hull.length; b.I = b.m * R2 * 0.5; }
    }
    return b;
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
  // E6: a body waits until its modifiers' "from" frame (it follows its keys until then, and carries their speed x "carry" when it lets go:
  // a click drops it, a throw flings it)
  const fromOf = (b: Body) => Math.max(0, ...b.mods.map((m) => num(at(m).p.from, 0))), held = new Set<Id>();
  for (const b of B) { const fr = fromOf(b), rt = rest.get(b.id)!;
    if (fr > 0 && f <= fr) { held.add(b.id); if (b.px !== undefined) { b.vx = (rt.x - b.px) * fps; b.vy = (rt.y - (b.py ?? rt.y)) * fps; } b.x = rt.x; b.y = rt.y; b.a = rt.rot; b.va = 0; b.px = rt.x; b.py = rt.y; b.held = true; }
    else if (b.held) { b.held = false; const c = Math.max(...b.mods.map((m) => num(at(m).p.carry, 1))), tv = b.mods.find((m) => typeof at(m).p.tvx === "number");
      if (tv) { b.vx = num(at(tv).p.tvx, 0); b.vy = num(at(tv).p.tvy, 0); }      // a Motion Pilot throw: the hand's speed over its last movement (it often stops a moment before the button comes up)
      b.vx *= c; b.vy *= c; } }
  if (f > 0) for (let k = 0; k < SUB; k++) {
    const t = (f - 1) / fps + (k + 1) * dt;
    for (const b of B) {
      if (held.has(b.id)) continue;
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
    for (const b of B) for (const m0 of b.mods) if (m0.type === "collide" && !held.has(b.id)) {
      const m = at(m0), e = num(m.p.bounce, 0.5), mu = num(m.p.friction, 0.4), floor = num(m.p.floor, s.frame.h), cy = b.y + b.oy, cx = b.x + b.ox;
      // the floor: a line through (pivot x, floor y) at its angle; nx / ny = its normal pointing up (out of the floor)
      const fa = (num(m.p.angle) * Math.PI) / 180, nx = Math.sin(fa), ny = -Math.cos(fa), px = num(m.p.px, s.frame.w / 2);
      if (b.hull) {      // exact: the outline's deepest points under the floor push back and turn it (lands flat, tips over edges)
        const V = verts(b); let dmin = Infinity; for (const v of V) dmin = Math.min(dmin, (v[0] - px) * nx + (v[1] - floor) * ny);
        if (dmin < 0) {
          const cs = V.filter((v) => (v[0] - px) * nx + (v[1] - floor) * ny < dmin + 1.5), qx = cs.reduce((a2, v) => a2 + v[0], 0) / cs.length, qy = cs.reduce((a2, v) => a2 + v[1], 0) / cs.length;
          b.x -= nx * dmin; b.y -= ny * dmin;
          const rx = qx - cx, ry = qy - cy, w = (b.va * Math.PI) / 180, vx = b.vx - w * ry, vy = b.vy + w * rx, vn = vx * nx + vy * ny;
          const kn = 1 / b.m + ((rx * ny - ry * nx) ** 2) / (b.I || 1e9);
          let j = 0; if (vn < 0) { j = (-(1 + (Math.abs(vn) < 40 ? 0 : e)) * vn) / kn; hit(b, rx, ry, nx, ny, j); }
          const tx = -ny, ty = nx, w2 = (b.va * Math.PI) / 180, vt = (b.vx - w2 * ry) * tx + (b.vy + w2 * rx) * ty, kt = 1 / b.m + ((rx * ty - ry * tx) ** 2) / (b.I || 1e9);
          const jt = Math.max(-mu * Math.max(j, b.m * 980 * dt), Math.min(mu * Math.max(j, b.m * 980 * dt), -vt / kt)); hit(b, rx, ry, tx, ty, jt);
          b.va *= 0.995;
        }
        if (m.p.walls !== false) for (const v of verts(b)) { if (v[0] < 0) { b.x -= v[0]; if (b.vx < 0) b.vx = -b.vx * e; } else if (v[0] > s.frame.w) { b.x -= v[0] - s.frame.w; if (b.vx > 0) b.vx = -b.vx * e; } }
        continue;
      }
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
      if (held.has(B[i].id) || held.has(B[j].id)) continue;
      const a = B[i], c = B[j], ca = a.mods.find((m) => m.type === "collide" && m.p.bodies !== false), cc = c.mods.find((m) => m.type === "collide" && m.p.bodies !== false); if (!ca || !cc) continue;
      if (a.hull && c.hull) {      // exact: SAT overlap, push apart, impulse at the contact point (with spin)
        const VA = verts(a), VC = verts(c), h = sat(VA, VC); if (!h) continue;
        const tm2 = a.m + c.m; a.x -= h.nx * h.depth * (c.m / tm2); a.y -= h.ny * h.depth * (c.m / tm2); c.x += h.nx * h.depth * (a.m / tm2); c.y += h.ny * h.depth * (a.m / tm2);
        // contact point: the middle of C's points deepest toward A (a flat face resting on a face = its middle, no false torque)
        const dC = (v: [number, number]) => v[0] * h.nx + v[1] * h.ny, dmin = Math.min(...VC.map(dC)), cs = VC.filter((v) => dC(v) < dmin + 1.5);
        const sup: [number, number] = [cs.reduce((q, v) => q + v[0], 0) / cs.length, cs.reduce((q, v) => q + v[1], 0) / cs.length];
        const acx = a.x + a.ox, acy = a.y + a.oy, ccx = c.x + c.ox, ccy = c.y + c.oy, rax = sup[0] - acx, ray = sup[1] - acy, rcx = sup[0] - ccx, rcy = sup[1] - ccy;
        const rel = () => { const wa = (a.va * Math.PI) / 180, wc = (c.va * Math.PI) / 180; return [(c.vx - wc * rcy) - (a.vx - wa * ray), (c.vy + wc * rcx) - (a.vy + wa * rax)]; };
        let [rvx, rvy] = rel(); const vn = rvx * h.nx + rvy * h.ny; let j = 0;
        if (vn < 0) {
          const e2 = Math.abs(vn) < 40 ? 0 : Math.min(num(ca.p.bounce, 0.5), num(cc.p.bounce, 0.5)), kn = 1 / a.m + 1 / c.m + ((rax * h.ny - ray * h.nx) ** 2) / a.I! + ((rcx * h.ny - rcy * h.nx) ** 2) / c.I!; j = (-(1 + e2) * vn) / kn;
          hit(a, rax, ray, h.nx, h.ny, -j); hit(c, rcx, rcy, h.nx, h.ny, j);
        }
        // friction between the two (so a box on a box does not slide off)
        [rvx, rvy] = rel(); const tx = -h.ny, ty = h.nx, vt = rvx * tx + rvy * ty, mu2 = Math.sqrt(num(ca.p.friction, 0.4) * num(cc.p.friction, 0.4));
        const kt = 1 / a.m + 1 / c.m + ((rax * ty - ray * tx) ** 2) / a.I! + ((rcx * ty - rcy * tx) ** 2) / c.I!, lim = mu2 * Math.max(j, Math.min(a.m, c.m) * 980 * dt);
        const jt = Math.max(-lim, Math.min(lim, -vt / kt)); hit(a, rax, ray, tx, ty, -jt); hit(c, rcx, rcy, tx, ty, jt);
        continue;
      }
      const dx = c.x + c.ox - (a.x + a.ox), dy = c.y + c.oy - (a.y + a.oy), d = Math.hypot(dx, dy) || 1e-6, ov = a.r + c.r - d; if (ov <= 0) continue;
      const nx = dx / d, ny = dy / d, tm = a.m + c.m; a.x -= nx * ov * (c.m / tm); a.y -= ny * ov * (c.m / tm); c.x += nx * ov * (a.m / tm); c.y += ny * ov * (a.m / tm);
      const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (rv < 0) { const e = Math.min(num(ca.p.bounce, 0.5), num(cc.p.bounce, 0.5)), jimp = (-(1 + e) * rv) / (1 / a.m + 1 / c.m); a.vx -= (jimp / a.m) * nx; a.vy -= (jimp / a.m) * ny; c.vx += (jimp / c.m) * nx; c.vy += (jimp / c.m) * ny; }
    }
  }
  for (const b of B) {
    const rt = rest.get(b.id)!; let arr = sim.out.get(b.id)!;
    if (arr.length < (f + 1) * 3) { const na = new Float32Array(Math.max((f + 1) * 3, arr.length * 2 + 3)); na.set(arr); arr = na; sim.out.set(b.id, arr); }
    if (b.hull) {      // exact bodies turn around their centre: move the origin so the drawn centre stays where the body is
      const th = ((b.a - (b.a0 ?? 0)) * Math.PI) / 180, r = rot([b.ox, b.oy], th);
      arr[f * 3] = b.x + b.ox - r[0] - rt.x; arr[f * 3 + 1] = b.y + b.oy - r[1] - rt.y;
    } else { arr[f * 3] = b.x - rt.x; arr[f * 3 + 1] = b.y - rt.y; }
    arr[f * 3 + 2] = b.a - rt.rot;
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
  return { ...s, anim: { ...A, tracks }, mods: (s.mods ?? []).map((m) => (PHYS.includes(m.type) && !m.targets.some((id) => emitOf(s.nodes[id])) ? { ...m, on: false } : m)) };
}
// canvas guides: floors, water lines, attractor / vortex centres (dashed, while the timeline is open)
export function drawPhysicsGuides(x: CanvasRenderingContext2D, px: number, s: Scene) {
  const mods = (s.mods ?? []).filter((m) => m.on && PHYS.includes(m.type) && m.targets.length); if (!mods.length) return;
  x.save(); x.setLineDash([8 * px, 6 * px]); x.lineWidth = 1.5 * px; x.font = `${11 * px}px system-ui, sans-serif`;
  for (const m of mods) {
    if (m.type === "collide") { const y = num(m.p.floor, s.frame.h), a = (num(m.p.angle) * Math.PI) / 180, pvx = num(m.p.px, s.frame.w / 2), L = s.frame.w + 2000, dx = Math.cos(a) * L, dy = Math.sin(a) * L; x.strokeStyle = "#ffb04d"; x.beginPath(); x.moveTo(pvx - dx, y - dy); x.lineTo(pvx + dx, y + dy); x.stroke(); x.fillStyle = "#ffb04d"; x.fillText("floor · " + m.name, 8 * px, y - 6 * px + Math.tan(a) * (8 * px - pvx)); }
    if (m.type === "buoyancy") { const y = num(m.p.surface, 700); x.strokeStyle = "#4dc3ff"; x.beginPath(); x.moveTo(-200, y); x.lineTo(s.frame.w + 200, y); x.stroke(); x.fillStyle = "#4dc3ff"; x.fillText("water line · " + m.name, 8 * px, y - 6 * px); }
    if (m.type === "attract" || m.type === "vortex") { const cx = num(m.p.cx), cy = num(m.p.cy), R = num(m.p.radius, 600); x.strokeStyle = m.type === "vortex" ? "#c08aff" : m.p.mode === "repel" ? "#ff6a6a" : "#7dff9a"; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(cx, cy, 6 * px, 0, Math.PI * 2); x.stroke(); x.setLineDash([8 * px, 6 * px]); x.fillStyle = x.strokeStyle; x.fillText(m.name, cx + 10 * px, cy - 8 * px); }
  }
  x.restore();
}
