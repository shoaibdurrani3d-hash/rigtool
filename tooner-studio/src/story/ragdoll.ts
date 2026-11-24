// Ragdoll (Phase 10E): a character hit hard goes limp limb by limb. A verlet body of 12 points (hips, chest, neck,
// head, elbows, hands, knees, ankles) joined by sticks of the character's own bone lengths (with braces that keep
// the torso whole and stop knees / elbows folding flat), pushed by the hit, pulled by gravity, stopped by the
// ground. Each frame it is turned back into the character's own joint angles: the whole-body turn from the spine,
// the head from the neck, the limbs by IK onto the elbows / hands / knees / ankles, and the body carried along.
import type { Animated, Ease, Key, Project } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { poseCtx } from "../engine/posing";
import { SR } from "../core/sr";

type P2 = [number, number];
const NAMES = ["hip", "chest", "neckTop", "headC", "elbowR", "handR", "elbowL", "handL", "kneeR", "ankleR", "kneeL", "ankleL"] as const;
type N = (typeof NAMES)[number];
const STICKS: [N, N][] = [["hip", "chest"], ["chest", "neckTop"], ["neckTop", "headC"], ["chest", "elbowR"], ["elbowR", "handR"], ["chest", "elbowL"], ["elbowL", "handL"], ["hip", "kneeR"], ["kneeR", "ankleR"], ["hip", "kneeL"], ["kneeL", "ankleL"],
  ["hip", "neckTop"], ["hip", "headC"], ["chest", "headC"]];             // braces: the torso and head stay one piece
const MINS: [N, N, number][] = [["chest", "handR", 0.45], ["chest", "handL", 0.45], ["hip", "ankleR", 0.5], ["hip", "ankleL", 0.5], ["kneeR", "chest", 0.6], ["kneeL", "chest", 0.6]];   // no folding flat
// how much of the hit each part takes (the hit lands on the upper body: the body turns over as well as flies)
const SHARE: Record<N, number> = { hip: 0.9, chest: 1.25, neckTop: 1.35, headC: 1.45, elbowR: 1.2, handR: 1.3, elbowL: 1.2, handL: 1.3, kneeR: 0.7, ankleR: 0.45, kneeL: 0.7, ankleL: 0.45 };

export interface RagdollOpts { t: number; dir: [number, number, number]; speed: number; up: number; U: number; gy: number; dur?: number; fps?: number; limp?: number; groundAt?: (x: number, z: number) => number }   // groundAt: the top of what is under a world point (the ground, a rock, a crate)

export function ragdoll(p: Project, L: Animated, o: RagdollOpts) {
  const fps = o.fps || 30, c0 = poseCtx(L, p, o.t), sc = Math.max(0.05, c0.sc);
  const pts = c0.sol.pts as unknown as Record<string, P2>;
  if (!NAMES.every((k) => pts[k])) return false;
  const headR = (c0.P.headR || 30) * 0.9;
  // the hit in the body's plane (pose units: x along the body's plane, y down) and across it (slides the body)
  const ph = c0.ph, pl = Math.hypot(ph[0], ph[2]) || 1, ax: [number, number] = [ph[0] / pl, ph[2] / pl];
  const along = (o.dir[0] * ax[0] + o.dir[2] * ax[1]), across: [number, number] = [o.dir[0] - ax[0] * along, o.dir[2] - ax[1] * along];
  const vIn = (along * o.speed) / sc, vUp = o.up / sc;
  // points, last points (verlet), rest lengths
  const P: Record<N, P2> = {} as Record<N, P2>, Q: Record<N, P2> = {} as Record<N, P2>;
  const dt = 1 / 240;
  // left and right limbs start a little apart and take the hit a little differently, so they move on their own
  const SPLIT: Partial<Record<N, [number, number]>> = { kneeL: [9, 0], ankleL: [16, 0], elbowL: [8, 2], handL: [14, 4], kneeR: [-5, 0], ankleR: [-9, 0], elbowR: [-4, 0], handR: [-7, 2] };
  const SIDE: Partial<Record<N, number>> = { kneeL: 0.8, ankleL: 0.7, elbowL: 0.85, handL: 0.75, kneeR: 1.1, ankleR: 1.2, elbowR: 1.1, handR: 1.2 };
  for (const k of NAMES) { const o2 = SPLIT[k] || [0, 0]; P[k] = [pts[k][0] + o2[0], pts[k][1] + o2[1]]; const s = SHARE[k] * (SIDE[k] || 1); Q[k] = [P[k][0] - vIn * s * dt, P[k][1] + vUp * (0.6 + 0.4 * s) * dt]; }
  const rest = STICKS.map(([a, b]) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]));
  const mins = MINS.map(([a, b, f]) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]) * f);
  const g = (9.8 * o.U) / sc, ground = 0, limp = o.limp ?? 0.985;
  // thickness of each part (pose units): the torso is wide, the head round, the limbs thin
  const torso = (0.15 * o.U) / sc, limb = (0.05 * o.U) / sc;
  const THICK: Partial<Record<N, number>> = { hip: torso, chest: torso, neckTop: torso * 0.8, headC: headR, elbowR: limb, elbowL: limb, handR: limb, handL: limb, kneeR: limb * 1.2, kneeL: limb * 1.2, ankleR: limb, ankleL: limb };
  // the ground under a point of the body (pose x): what lies there (world) turned into pose units (0 = the floor)
  const ox0 = c0.origin[0], oz0 = c0.origin[2];
  const groundUnder = (px: number) => { if (!o.groundAt) return ground; const wx = ox0 + ax[0] * px * sc, wz = oz0 + ax[1] * px * sc; return (o.groundAt(wx, wz) - o.gy) / sc; };      // (a slope down from where it stood: lower; a rock: higher)
  const dur = o.dur ?? 2.6, n = Math.round(dur / dt), every = Math.round(240 / fps);
  const frames: { t: number; P: Record<N, P2> }[] = [];
  let slide = 1;
  for (let i = 0; i <= n; i++) {
    // move: verlet with air drag
    for (const k of NAMES) {
      const p0 = P[k], q = Q[k], vx = (p0[0] - q[0]) * limp, vy = (p0[1] - q[1]) * limp;
      Q[k] = [p0[0], p0[1]]; P[k] = [p0[0] + vx, p0[1] + vy + g * dt * dt];
    }
    // sticks and braces, a few rounds
    for (let it = 0; it < 6; it++) {
      STICKS.forEach(([a, b], j) => {
        const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 1e-6, f = (d - rest[j]) / d / 2;
        A[0] += dx * f; A[1] += dy * f; B[0] -= dx * f; B[1] -= dy * f;
      });
      MINS.forEach(([a, b], j) => {
        const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 1e-6;
        if (d >= mins[j]) return;
        const f = (d - mins[j]) / d / 2; A[0] += dx * f; A[1] += dy * f; B[0] -= dx * f; B[1] -= dy * f;
      });
      // the ground and what lies on it (a rock, a crate): nothing goes under it — the torso, head and limbs each keep
      // their thickness above it; friction where they touch
      for (const k of NAMES) {
        const r = THICK[k] ?? 4;
        const g = groundUnder(P[k][0]);
        if (P[k][1] > g - r) { P[k][1] = g - r; Q[k][0] = P[k][0] - (P[k][0] - Q[k][0]) * 0.6; Q[k][1] = Math.max(Q[k][1], P[k][1]); }
      }
    }
    if (i % every === 0) frames.push({ t: o.t + i * dt, P: Object.fromEntries(NAMES.map((k) => [k, [P[k][0], P[k][1]]])) as Record<N, P2> });
    slide *= Math.exp(-2.2 * dt);
  }
  applyRagFrames(p, L, o, frames, c0, THICK, sc, ax, across, null);
  return true;
}

// a ragdoll's frames (pose units: x along the body's plane, y down, 0 = the floor) -> the character's own keys: the
// body turn (spine), the head (neck), the limbs joint by joint, a lift off the floor, and where the body is: from
// xz (world, per time: a ragdoll worked out in the 3D world, 12C) or carried with the hips along the plane
export type RagFrame = { t: number; P: Record<N, P2> };
export function applyRagFrames(p: Project, L: Animated, o: { t: number; speed: number }, frames: RagFrame[], c0: ReturnType<typeof poseCtx>, THICK: Partial<Record<N, number>>, sc: number, ax: [number, number], across: [number, number], xz: ((t: number) => [number, number]) | null) {
  const fps = Math.round(1 / Math.max(1e-3, (frames[1]?.t ?? frames[0].t + 1 / 30) - frames[0].t));
  const pts = c0.sol.pts as unknown as Record<string, P2>;
  // keys: per frame, the body turn (spine), the head (neck), the limbs (IK), where the body is
  const put = (k: string, t: number, v: number, ease: Ease = "linear") => { const old = (L.tracks?.[k] || []) as Key<number>[]; const out = old.filter((q) => Math.abs(q.t - t) > 1e-4); out.push({ t: Math.round(t * 1000) / 1000, v: Math.round(v * 100) / 100, ease }); L.tracks = { ...(L.tracks || {}), [k]: out.sort((a, b) => a.t - b.t) }; };
  const ang = (a: P2, b: P2) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const wrap = (x: number) => { while (x > 180) x -= 360; while (x < -180) x += 360; return x; };
  const x0 = evalKeys(L.x, o.t, p.width / 2), z0 = evalKeys(L.z, o.t, 0);
  // which way each joint turns its bone on screen (measured once on the solver: front / side views differ)
  const SEG1: [string, N, N][] = [["a0", "chest", "elbowR"], ["a2", "chest", "elbowL"], ["l0", "hip", "kneeR"], ["l2", "hip", "kneeL"]];
  const SEG2: [string, N, N][] = [["a1", "elbowR", "handR"], ["a3", "elbowL", "handL"], ["l1", "kneeR", "ankleR"], ["l3", "kneeL", "ankleL"]];
  const sgn: Record<string, number> = {};
  for (const [k, a, b] of [...SEG1, ...SEG2]) {
    const arr = k[0] === "a" ? "a" : "l", i = Number(k[1]);
    const pose2 = JSON.parse(JSON.stringify(c0.pose)) as Record<string, unknown>;
    const list = ((pose2[arr] as number[] | undefined) || [0, 0, 0, 0]).slice(); list[i] = (list[i] || 0) + 10; pose2[arr] = list;
    const s2 = SR.solve(pose2 as never, c0.P, c0.opt).pts as unknown as Record<string, P2>;
    const dA = wrap(ang(s2[a], s2[b]) - ang(pts[a], pts[b]));
    sgn[k] = dA < 0 ? -1 : 1;
  }
  const xs = (L.x || []).filter((q) => q.t < o.t - 1e-4), zs = (L.z || []).filter((q) => q.t < o.t - 1e-4);
  const hip0 = frames[0].P.hip;
  let acrossDist = 0;
  // the tracks the ragdoll drives are cleared over its time (it is in charge of the body then)
  for (const k of ["b", "h", "lift", "a0", "a1", "a2", "a3", "l0", "l1", "l2", "l3"]) { const old = (L.tracks?.[k] || []) as Key<number>[]; L.tracks = { ...(L.tracks || {}), [k]: old.filter((q) => q.t < o.t - 1e-4) }; if (old.length) L.tracks[k]!.push({ t: o.t, v: evalKeys(old, o.t, 0), ease: "linear" }); }
  frames.forEach((F, i) => {
    const t = F.t;
    // body turn: the spine (hips to neck) against the action's own spine at this moment
    const c = poseCtx(L, p, t), cur = c.sol.pts as unknown as Record<string, P2>;
    const db = wrap(ang(F.P.hip, F.P.neckTop) - ang(cur.hip, cur.neckTop));      // the turn since the last frame (keys build up, so full turns stay continuous)
    put("b", t, evalKeys(L.tracks?.b, t, 0) + db);
    const c2 = poseCtx(L, p, t), cur2 = c2.sol.pts as unknown as Record<string, P2>;
    put("h", t, evalKeys(L.tracks?.h, t, 0) + wrap(ang(F.P.neckTop, F.P.headC) - ang(cur2.neckTop, cur2.headC)));
    // limbs: joint by joint (FK), each bone turned to the ragdoll's bone — upper bones first, then the lower ones
    for (const [k, a, b] of SEG1) { const d = wrap(ang(F.P[a], F.P[b]) - ang(cur2[a], cur2[b])) * sgn[k]; put(k, t, evalKeys(L.tracks?.[k], t, 0) + d); }
    const c3 = poseCtx(L, p, t), cur3 = c3.sol.pts as unknown as Record<string, P2>;
    for (const [k, a, b] of SEG2) { const d = wrap(ang(F.P[a], F.P[b]) - ang(cur3[a], cur3[b])) * sgn[k]; put(k, t, evalKeys(L.tracks?.[k], t, 0) + d); }
    // where the body is: carried with the hips (along the plane), slid across it, lifted while in the air
    // the solver stands the lowest joint on the floor: lift it by how far the body really is above the floor (its
    // thickness, and what it lies on)
    const low = Math.max(...NAMES.map((k) => F.P[k][1] + (THICK[k] ?? 0) * (k === "headC" ? 1 : 0.9)));
    put("lift", t, Math.max(0, -low));
    acrossDist += ((o.speed * 0.6) / fps) * Math.exp(-2.2 * (t - o.t));
    const dx = (F.P.hip[0] - hip0[0]) * sc;
    const w = xz ? xz(t) : null;
    xs.push({ t: Math.round(t * 1000) / 1000, v: Math.round(w ? w[0] : x0 + ax[0] * dx + across[0] * acrossDist), ease: "linear" } as Key<number>);
    zs.push({ t: Math.round(t * 1000) / 1000, v: Math.round(w ? w[1] : z0 + ax[1] * dx + across[1] * acrossDist), ease: "linear" } as Key<number>);
    if (i === frames.length - 1) { for (const k of ["b", "h", "lift", "a0", "a1", "a2", "a3", "l0", "l1", "l2", "l3"]) { const tr = L.tracks?.[k]; if (tr?.length) tr[tr.length - 1] = { ...tr[tr.length - 1], ease: "hold" }; } }
  });
  if (xs.length) xs[xs.length - 1] = { ...xs[xs.length - 1], ease: "hold" };
  if (zs.length) zs[zs.length - 1] = { ...zs[zs.length - 1], ease: "hold" };
  L.x = xs; L.z = zs;
}
export const RAG_NAMES = NAMES;
