// Physics (Phase 10D): one world for every object in a scene — pictures, SVGs, sprite sheets, 3D models, particles'
// hosts and the 2D characters, all placed in the same 3D world (x right, y down, z away, in world px). Worked out
// once at build time with a fixed step and baked into ordinary keys, so every render is the same.
//
//   dynamic bodies   spheres / boxes with mass, bounce, friction, drag, spin; gravity pulls them down
//   kinematic bodies follow their animation (a driven car, a character's body capsule): they push dynamic bodies
//                    and are hit by them, but nothing moves them
//   static colliders boxes (a crate, an anvil, the meshes of a 3D set: trees, rocks) and the ground
//
// Contacts are kept (who touched whom, when, where, how hard) for the logic rules, breaking objects and reactions.
export type V3 = [number, number, number];
export type Shape = { type: "sphere"; r: number } | { type: "box"; h: V3 } | { type: "capsule"; r: number; h: number };   // box: half sizes; capsule: radius, height (standing on its base)
export interface Body {
  id: string; name: string;
  kind: "dynamic" | "kinematic" | "static";
  shape: Shape;
  mass: number;            // kg
  bounce: number;          // 0..1 restitution
  friction: number;        // 0..1
  drag?: number;           // air drag per second (0 = none)
  pos: V3; vel: V3;        // dynamic: start state (box / sphere centre; capsule: base)
  spin?: number;           // degrees / s about its rolling axis (pictures turn on screen, models roll)
  path?: (t: number) => V3;   // kinematic: where it is at t
  t0?: number; t1?: number;   // dynamic: when it joins the world (a thrown ball) and leaves it
  sleep?: boolean;         // dynamic: stays put until something touches it
  group?: string;          // bodies in the same group do not collide (pieces of one broken thing)
  ignore?: { id: string; until: number };   // does not meet this body until then (the hand that just let it go)
  // 11B: a dynamic body that follows its animation (follow) until a time (freeAt) or its first touch (freeOnContact),
  // then flies on with the speed it had, plus a push (kick)
  follow?: (t: number) => V3; freeAt?: number; freeOnContact?: boolean; kick?: V3;
  kicks?: { t: number; mul: number }[];      // its speed scaled at these times (breaking through a pane of glass)
  // how this surface treats what hits it, at the contact point (a trampoline's mat, a sticky wall; zones decide where)
  react?: (at: V3, t: number) => { rebound?: number; sticky?: boolean; soft?: number } | null;
  // 12B (Jolt): its starting turn (three.js axes) and whether it turns only in the picture plane or freely
  q0?: [number, number, number, number]; dof?: "plane" | "all";
  // 12C (Jolt): a character that goes limp limb by limb when physics takes over: its joints (world) at a time, and
  // how thick its parts are (px). From then on every part collides on its own (head, torso, arms, legs)
  rag?: { at: (t: number) => Record<string, V3>; thick: { torso: number; limb: number; head: number } };
}
export interface Contact { t: number; a: string; b: string; at: V3; speed: number; impulse: number; normal: V3 }
export interface Track { t: number; pos: V3; rot: number; vel: V3; q?: [number, number, number, number] }   // q: full turn (Jolt, three.js axes)
export interface SimResult { tracks: Record<string, Track[]>; contacts: Contact[]; released?: Record<string, number> }
export interface World { gravity: number; groundY: number | null; units: number; bodies: Body[]; t0: number; t1: number; hz?: number; sample?: number; groundAt?: (x: number, z: number) => number; groundN?: (x: number, z: number) => V3 }   // groundAt / groundN: a real terrain (11A) instead of the flat ground

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// the box (axis-aligned) a body fills at a position
export function aabb(s: Shape, p: V3): { min: V3; max: V3 } {
  if (s.type === "sphere") return { min: add(p, [-s.r, -s.r, -s.r]), max: add(p, [s.r, s.r, s.r]) };
  if (s.type === "box") return { min: sub(p, s.h), max: add(p, s.h) };
  return { min: [p[0] - s.r, p[1] - s.h, p[2] - s.r], max: [p[0] + s.r, p[1], p[2] + s.r] };   // capsule stands on p (y down: its top is p.y - h)
}
// closest point of a shape to a point (for sphere tests)
function closest(s: Shape, p: V3, q: V3): V3 {
  if (s.type === "box") return [clamp(q[0], p[0] - s.h[0], p[0] + s.h[0]), clamp(q[1], p[1] - s.h[1], p[1] + s.h[1]), clamp(q[2], p[2] - s.h[2], p[2] + s.h[2])];
  if (s.type === "capsule") { const y = clamp(q[1], p[1] - s.h + s.r, p[1] - s.r), c: V3 = [p[0], y, p[2]], d = sub(q, c), n = len(d) || 1; return add(c, d, Math.min(1, s.r / n)); }
  const d = sub(q, p), n = len(d) || 1; return add(p, d, Math.min(1, s.r / n));
}
// a dynamic body is tested as a sphere of this radius (boxes: the size of their smallest side, so they rest flat)
const radiusOf = (s: Shape) => (s.type === "sphere" ? s.r : s.type === "box" ? Math.min(s.h[0], s.h[1], s.h[2]) : s.r);
const halfDown = (s: Shape) => (s.type === "sphere" ? s.r : s.type === "box" ? s.h[1] : 0);

export function simulate(w: World): SimResult {
  const hz = w.hz || 240, dt = 1 / hz, every = Math.max(1, Math.round(hz / (w.sample || 30)));
  const g = w.gravity;
  const dyn = w.bodies.filter((b) => b.kind === "dynamic").map((b) => ({ b, p: [...b.pos] as V3, v: [...b.vel] as V3, rot: 0, spin: b.spin || 0, awake: !b.sleep, rest: 0, free: !b.follow, stuck: null as { o: Body; off: V3 } | null, kicked: 0 }));
  const released: Record<string, number> = {};
  const live = (o: Body, t: number) => !((o.t0 !== undefined && t < o.t0) || (o.t1 !== undefined && t > o.t1));
  // where a dynamic body is tested: one sphere, or three along a standing capsule (feet, middle, head)
  const centres = (B: Body, p: V3): V3[] => B.shape.type === "capsule" ? [[p[0], p[1] - B.shape.r, p[2]], [p[0], p[1] - B.shape.h / 2, p[2]], [p[0], p[1] - B.shape.h + B.shape.r, p[2]]] : [p];
  const others = w.bodies.filter((b) => b.kind !== "dynamic");
  const tracks: Record<string, Track[]> = Object.fromEntries(dyn.map((d) => [d.b.id, [] as Track[]]));
  const contacts: Contact[] = [];
  const lastHit = new Map<string, number>();            // one contact record per pair per 0.15 s (a resting body touches every step)
  const record = (t: number, a: string, b: string, at: V3, speed: number, impulse: number, normal: V3) => {
    const k = a < b ? a + "|" + b : b + "|" + a, prev = lastHit.get(k);
    if (prev !== undefined && t - prev < 0.15) { lastHit.set(k, t); return; }
    lastHit.set(k, t);
    if (speed > 0.25 * w.units) contacts.push({ t: Math.round(t * 1000) / 1000, a, b, at: at.map((q) => Math.round(q)) as V3, speed: Math.round(speed), impulse: Math.round(impulse * 100) / 100, normal });
  };
  const kinPos = (k: Body, t: number): V3 => (k.path ? k.path(t) : k.pos);
  const kinVel = (k: Body, t: number): V3 => { if (!k.path) return [0, 0, 0]; const a = k.path(t - 0.01), b = k.path(t + 0.01); return mul(sub(b, a), 50); };
  const n = Math.ceil((w.t1 - w.t0) * hz);
  for (let i = 0; i <= n; i++) {
    const t = w.t0 + i * dt;
    for (const d of dyn) {
      const B = d.b;
      if (B.t0 !== undefined && t < B.t0) continue;
      if (B.t1 !== undefined && t > B.t1) continue;
      // following its animation (until a time or a touch); stuck to what it hit; speed changes (breaking through)
      if (!d.free && B.follow) {
        const a = B.follow(t - 0.01), b2 = B.follow(t + 0.01);
        d.p = B.follow(t); d.v = mul(sub(b2, a), 50);
        if (B.freeAt !== undefined && t >= B.freeAt) { d.free = true; released[B.id] = t; if (B.kick) d.v = add(d.v, B.kick); }
      } else if (d.stuck) {
        const o = d.stuck.o; d.p = add(o.kind === "kinematic" ? kinPos(o, t) : o.pos, d.stuck.off); d.v = o.kind === "kinematic" ? kinVel(o, t) : [0, 0, 0]; d.spin = 0;
      } else if (d.awake) {
        while (B.kicks && d.kicked < B.kicks.length && t >= B.kicks[d.kicked].t) { d.v = mul(d.v, B.kicks[d.kicked].mul); d.kicked++; }
        d.v[1] += g * dt;
        if (B.drag) d.v = mul(d.v, Math.exp(-B.drag * dt));
        d.p = add(d.p, d.v, dt);
        d.rot += d.spin * dt;
      }
      const r = radiusOf(B.shape);
      // the ground: flat, or the terrain under the body (its slope bounces it sideways)
      if (w.groundY !== null && d.free && !d.stuck) {
        const G = w.groundAt ? w.groundAt(d.p[0], d.p[2]) : w.groundY;
        const bottom = d.p[1] + halfDown(B.shape);
        if (bottom > G) {
          const n: V3 = w.groundN ? w.groundN(d.p[0], d.p[2]) : [0, -1, 0];       // up, out of the surface
          const vn = -(d.v[0] * n[0] + d.v[1] * n[1] + d.v[2] * n[2]);               // speed into the surface
          d.p[1] -= bottom - G;
          if (vn > 0) {
            const bounce = Math.abs(vn) > 0.6 * w.units ? B.bounce : 0;
            const vN: V3 = [-n[0] * vn, -n[1] * vn, -n[2] * vn], vt: V3 = [d.v[0] - vN[0], d.v[1] - vN[1], d.v[2] - vN[2]], vtl = len(vt);
            // friction: slows the slide; rolling: spin from the speed along the ground
            const dv = Math.min(vtl, B.friction * vn * 1.2), kt = vtl > 1e-6 ? (vtl - dv) / vtl : 0;
            d.v = [vt[0] * kt + n[0] * vn * bounce, vt[1] * kt + n[1] * vn * bounce, vt[2] * kt + n[2] * vn * bounce];
            if (B.shape.type === "sphere") d.spin = (Math.sign(d.v[0] || 1) * Math.hypot(d.v[0], d.v[2]) / Math.max(1, r)) * 57.3;
            else d.spin *= 0.6;
            record(t, B.id, "ground", [d.p[0], G, d.p[2]], vn, (B.mass * vn * (1 + bounce)) / w.units, n);
          } else {
            // resting / rolling on the ground: rolling resistance (and on a slope, it rolls down)
            const k = Math.exp(-(B.shape.type === "sphere" ? 0.6 : 4) * B.friction * dt);
            d.v[0] *= k; d.v[2] *= k; d.spin *= B.shape.type === "sphere" ? k : Math.exp(-6 * dt);
            if (d.v[1] > 0) d.v[1] = 0;
            if (B.shape.type === "sphere") d.spin = (Math.sign(d.v[0] || 1) * Math.hypot(d.v[0], d.v[2]) / Math.max(1, r)) * 57.3;
          }
        }
      }
      // static and moving (kinematic) colliders
      if (d.stuck) continue;
      for (const o of others) {
        if (o.group && o.group === B.group) continue;
        if (!live(o, t)) continue;
        // the hand that let it go: out of its way for a moment, and for as long as it is still inside it
        const ign = !!B.ignore && B.ignore.id === o.id;
        const op = o.kind === "kinematic" ? kinPos(o, t) : o.pos;
        const bx = aabb(o.shape, op);
        // the deepest of its test spheres inside the collider
        let best: { cc: V3; c: V3; dist: number } | null = null;
        for (const cc of centres(B, d.p)) {
          if (cc[0] + r < bx.min[0] || cc[0] - r > bx.max[0] || cc[1] + r < bx.min[1] || cc[1] - r > bx.max[1] || cc[2] + r < bx.min[2] || cc[2] - r > bx.max[2]) continue;
          const c = closest(o.shape, op, cc), dist = len(sub(cc, c));
          if (dist < r && (!best || dist < best.dist)) best = { cc, c, dist };
        }
        if (!best) { if (ign && t >= B.ignore!.until) B.ignore = undefined; continue; }
        if (ign) continue;
        const { cc, c, dist } = best, dv = sub(cc, c);
        const nrm: V3 = dist > 1e-6 ? mul(dv, 1 / dist) : [0, -1, 0];
        const ov = o.kind === "kinematic" ? kinVel(o, t) : [0, 0, 0] as V3;
        // still following its animation: a touch can set it free (else it goes on through, as animated)
        if (!d.free) {
          if (!B.freeOnContact) { record(t, B.id, o.id, c, len(sub(d.v, ov)), (B.mass * len(sub(d.v, ov))) / w.units, nrm); continue; }
          d.free = true; released[B.id] = t; if (B.kick) d.v = add(d.v, B.kick);
        }
        d.p = add(d.p, add(add(c, nrm, r + 0.01), cc, -1));
        const rel = sub(d.v, ov), vn = dot(rel, nrm);
        if (vn < 0) {
          d.awake = true;
          const R = o.react ? o.react(c, t) : null;
          if (R?.sticky) { d.stuck = { o, off: sub(d.p, op) }; d.v = ov; d.spin = 0; record(t, B.id, o.id, c, -vn, (B.mass * -vn) / w.units, nrm); continue; }
          let e = R?.rebound !== undefined ? R.rebound : Math.abs(vn) > 0.6 * w.units ? Math.max(B.bounce, o.bounce * 0.5) : 0;
          if (R?.soft) e *= 1 - Math.min(1, R.soft);
          d.v = add(d.v, nrm, -(1 + e) * vn);
          const tang = sub(rel, mul(nrm, vn)), tl = len(tang);
          if (tl > 1e-6) d.v = add(d.v, tang, -Math.min(1, ((B.friction + o.friction) / 2) * (Math.abs(vn) / tl)));
          d.spin += (tl / Math.max(1, r)) * 57.3 * 0.3 * Math.sign(tang[0] || 1);
          record(t, B.id, o.id, c, -vn, (B.mass * -vn * (1 + e)) / w.units, nrm);
        }
      }
    }
    // dynamic against dynamic (spheres)
    for (let a = 0; a < dyn.length; a++) for (let b = a + 1; b < dyn.length; b++) {
      const A = dyn[a], Bd = dyn[b];
      if ((A.b.t0 !== undefined && t < A.b.t0) || (Bd.b.t0 !== undefined && t < Bd.b.t0)) continue;
      if (A.b.group && A.b.group === Bd.b.group) continue;
      const ra = radiusOf(A.b.shape), rb = radiusOf(Bd.b.shape), dv = sub(Bd.p, A.p), dist = len(dv);
      if (dist >= ra + rb || dist < 1e-6) continue;
      if (!A.free && !Bd.free) continue;
      // (one still following its animation pushes the other and is not pushed)
      const nrm = mul(dv, 1 / dist), over = ra + rb - dist, ma = A.free ? A.b.mass : 1e9, mb = Bd.free ? Bd.b.mass : 1e9, tot = ma + mb;
      A.p = add(A.p, nrm, -over * (mb / tot)); Bd.p = add(Bd.p, nrm, over * (ma / tot));
      const vn = dot(sub(Bd.v, A.v), nrm);
      if (vn < 0) {
        A.awake = Bd.awake = true;
        const e = Math.min(A.b.bounce, Bd.b.bounce), j = (-(1 + e) * vn) / (1 / ma + 1 / mb);
        A.v = add(A.v, nrm, -j / ma); Bd.v = add(Bd.v, nrm, j / mb);
        record(t, A.b.id, Bd.b.id, add(A.p, nrm, ra), -vn, j / w.units, nrm);
      }
    }
    // keys
    if (i % every === 0) for (const d of dyn) {
      const B = d.b;
      if (B.t0 !== undefined && t < B.t0 - 1e-9) continue;
      if (B.t1 !== undefined && t > B.t1 + 1e-9) continue;
      tracks[B.id].push({ t: Math.round(t * 1000) / 1000, pos: d.p.map((q) => Math.round(q * 10) / 10) as V3, rot: Math.round(d.rot * 10) / 10, vel: d.v.map((q) => Math.round(q)) as V3 });
      // at rest on the ground: stop the tiny jitter
      if (Math.abs(d.v[1]) < 0.05 * w.units && Math.hypot(d.v[0], d.v[2]) < 0.05 * w.units && w.groundY !== null && Math.abs(d.p[1] + halfDown(B.shape) - (w.groundAt ? w.groundAt(d.p[0], d.p[2]) : w.groundY)) < 1) { d.rest++; if (d.rest > 6) { d.v = [0, 0, 0]; d.spin = 0; } } else d.rest = 0;
    }
  }
  return { tracks, contacts, released };
}

// keys from a track (drop points that lie on a straight line between their neighbours, to keep files small)
export function simplify(tr: Track[], tol = 0.6): Track[] {
  if (tr.length < 3) return tr;
  const out = [tr[0]];
  for (let i = 1; i < tr.length - 1; i++) {
    const a = out[out.length - 1], b = tr[i], c = tr[i + 1], u = (b.t - a.t) / (c.t - a.t || 1);
    const lin = (k: 0 | 1 | 2) => a.pos[k] + (c.pos[k] - a.pos[k]) * u, lr = a.rot + (c.rot - a.rot) * u;
    if (Math.abs(lin(0) - b.pos[0]) > tol || Math.abs(lin(1) - b.pos[1]) > tol || Math.abs(lin(2) - b.pos[2]) > tol || Math.abs(lr - b.rot) > tol * 2) out.push(b);
  }
  out.push(tr[tr.length - 1]);
  return out;
}
