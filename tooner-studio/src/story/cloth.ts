// Cloth (Phase 10E): strips of cloth hanging from a body part — a scarf, a cape, a tail, a sash, straps, a flag —
// that swing with the body, fall with gravity, blow in the wind and drape over the ground. A verlet chain pinned to
// the joint, with stretch and bend stiffness, air drag, wind gusts, the body (a capsule it cannot pass through)
// and the ground; worked out at build time on the finished motion and drawn as a ribbon facing the camera.
//
//   Scarf = cloth | on: Rusty neck | length: 0.7m | width: 0.14m | color: #d8403a | stiffness: 0.5 | wind: 0.4
//   Cape  = cape  | on: Bo back    | length: 1.0m | width: 0.5m  | color: #3a6fd8 | side: back
import type { Animated, Project, PropLayer } from "../engine/types";
import { jointWorld, placementOf } from "../engine/render";

type V3 = [number, number, number];
export interface ClothSpec { host: Animated; joint: string; length: number; width: number; segments: number; stiffness: number; wind: number; drag: number; color: string; outline: string; side: "front" | "back" | "auto"; taper: number; kind: "strip" | "cape"; groundAt?: (x: number, z: number) => number }

const JOINTS: Record<string, string[]> = {
  neck: ["neckTop", "neck", "chest"], back: ["chest", "neckTop"], chest: ["chest"], shoulders: ["chest", "neckTop"], head: ["headC", "head", "neckTop"],
  hip: ["hip", "hipR", "hipL"], hips: ["hip", "hipR", "hipL"], waist: ["hip", "chest"], tail: ["hip"],
  hand: ["handR", "wristR"], right_hand: ["handR", "wristR"], left_hand: ["handL", "wristL"], handr: ["handR"], handl: ["handL"],
};

export function simulateCloth(p: Project, c: ClothSpec, t0: number, t1: number, U: number, fps = 30): { t0: number; fps: number; frames: number[][] } {
  const names = JOINTS[c.joint.toLowerCase()] || [c.joint, "chest"];
  const H = c.host, n = Math.max(3, c.segments), seg = c.length / n;
  const anchor = (t: number): V3 => {
    const j = jointWorld(H, p, t, names);
    if (j) {
      // the neck / back: a little below the joint (where a scarf or cape sits)
      const down = /neck|back|shoulder/.test(c.joint) ? 0.06 * U : 0;
      return [j[0], j[1] + down, j[2]];
    }
    const q = placementOf(H, p, t); return [q.x, q.y - 1.3 * U, q.z];
  };
  const body = (t: number): { a: V3; b: V3; r: number } | null => {
    const hip = jointWorld(H, p, t, ["hip", "hipR"]), top = jointWorld(H, p, t, ["chest", "neckTop"]);
    return hip && top ? { a: hip, b: top, r: 0.17 * U } : null;
  };
  const hz = 240, dt = 1 / hz, every = Math.round(hz / fps);
  const a0 = anchor(t0);
  // hanging straight down to start (then let it settle for half a second before the shot needs it)
  const P: V3[] = Array.from({ length: n + 1 }, (_, i) => [a0[0], a0[1] + seg * i, a0[2] + (c.side === "back" ? 0.02 * U * i : 0)]);
  const Q: V3[] = P.map((q) => [...q] as V3);
  const g = 9.8 * U, frames: number[][] = [];
  const steps = Math.ceil((t1 - t0) * hz), warm = Math.round(0.5 * hz);
  for (let i = -warm; i <= steps; i++) {
    const t = t0 + Math.max(0, i) * dt;
    const A = anchor(t), B = body(t);
    // wind: a steady push and gusts (the same every render)
    const gust = c.wind * U * (1.2 + 0.8 * Math.sin(t * 1.7) + 0.5 * Math.sin(t * 4.3 + 1));
    for (let k = 1; k <= n; k++) {
      const p0 = P[k], q = Q[k], damp = 1 - c.drag;
      const v: V3 = [(p0[0] - q[0]) * damp, (p0[1] - q[1]) * damp, (p0[2] - q[2]) * damp];
      Q[k] = [...p0] as V3;
      P[k] = [p0[0] + v[0] + gust * dt * dt * (k / n), p0[1] + v[1] + g * dt * dt, p0[2] + v[2] + gust * 0.3 * dt * dt * Math.sin(t * 2.3 + k)];
    }
    P[0] = A; Q[0] = A;
    for (let it = 0; it < 8; it++) {
      // stretch: segment lengths; bend: every other point (stiffness)
      for (let k = 0; k < n; k++) fix(P, k, k + 1, seg, k === 0 ? 0 : 0.5, 1);
      if (c.stiffness > 0) for (let k = 0; k + 2 <= n; k++) fix(P, k, k + 2, seg * 2 * (0.94 + 0.05 * c.stiffness), k === 0 ? 0 : 0.5, c.stiffness * 0.35);
      P[0] = A;
      for (let k = 1; k <= n; k++) {
        // the body: pushed out of a capsule (hips to chest), to the side it is on
        if (B) {
          const ab: V3 = [B.b[0] - B.a[0], B.b[1] - B.a[1], B.b[2] - B.a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
          const u = Math.max(0, Math.min(1, ((P[k][0] - B.a[0]) * ab[0] + (P[k][1] - B.a[1]) * ab[1] + (P[k][2] - B.a[2]) * ab[2]) / l2));
          const cp: V3 = [B.a[0] + ab[0] * u, B.a[1] + ab[1] * u, B.a[2] + ab[2] * u], d: V3 = [P[k][0] - cp[0], P[k][1] - cp[1], P[k][2] - cp[2]], dl = Math.hypot(d[0], d[1], d[2]);
          if (dl < B.r) { const nd: V3 = dl > 1e-3 ? [d[0] / dl, d[1] / dl, d[2] / dl] : [0, 0, c.side === "back" ? 1 : -1]; P[k] = [cp[0] + nd[0] * B.r, cp[1] + nd[1] * B.r, cp[2] + nd[2] * B.r]; }
        }
        // the ground: it lies on it and drags
        const gk = (c.groundAt ? c.groundAt(P[k][0], P[k][2]) : p.groundY) - 2;
        if (P[k][1] > gk) { P[k][1] = gk; Q[k][0] = P[k][0] - (P[k][0] - Q[k][0]) * 0.5; Q[k][2] = P[k][2] - (P[k][2] - Q[k][2]) * 0.5; }
      }
    }
    if (i >= 0 && i % every === 0) frames.push(P.flatMap((q) => [Math.round(q[0]), Math.round(q[1]), Math.round(q[2])]));
  }
  return { t0, fps, frames };
}
function fix(P: V3[], a: number, b: number, len: number, wa: number, k: number) {
  const A = P[a], B = P[b], d: V3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(d[0], d[1], d[2]) || 1e-6;
  const f = ((l - len) / l) * k;
  const fa = wa, fb = 1 - wa;
  if (fa) { A[0] += d[0] * f * fa; A[1] += d[1] * f * fa; A[2] += d[2] * f * fa; }
  B[0] -= d[0] * f * fb * (wa ? 1 : 1); B[1] -= d[1] * f * fb; B[2] -= d[2] * f * fb;
}

// the CAST line -> a cloth layer with its simulated frames (drawn by the renderer as a ribbon)
export function clothLayer(p: Project, name: string, spec: ClothSpec, duration: number, U: number, fps: number): PropLayer {
  const sim = simulateCloth(p, spec, 0, duration, U, fps);
  return { id: "cloth_" + Math.random().toString(36).slice(2, 9), kind: "prop", name, visible: true, items: [], w: 100, h: 100, z: 0,
    tracks: { x: [{ t: 0, v: 0 }], y: [{ t: 0, v: 0 }], rot: [{ t: 0, v: 0 }], scale: [{ t: 0, v: 1 }], opacity: [{ t: 0, v: 1 }] },
    attach: { layer: spec.host.id, joint: "chest", at: 1, order: spec.side === "back" ? "back" : spec.side === "front" ? "front" : "auto", scaleWith: false },
    cloth: { ...sim, width: spec.width, color: spec.color, outline: spec.outline, taper: spec.taper, kind: spec.kind } } as PropLayer;
}
