// Elastic joints (Phase 10E): secondary motion on a character's joints, like a spring on every bone. The finished
// motion of each joint (actions, gestures, ragdoll, everything) is run through a damped spring: the joint lags
// behind fast moves, overshoots where they stop and settles — more on the outer bones (forearms, hands, shins,
// head) than the inner ones. Worked out at build time and added onto the joint's keys.
//
//   CAST:  Rusty = rusty_rig.svg (kit kiwi) | joints: elastic 0.7      (or: springy, bouncy, stiff, off)
//   MOTION: overshoot elastic 0.6                                         (everyone)
import type { Animated, Key } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { poseAt } from "../engine/timeline";

export interface Elastic { amount: number; freq: number; damping: number }
// "elastic 0.7" | "springy" | "bouncy" | "stiff" | "off"
export function parseElastic(text?: string): Elastic | null {
  if (!text) return null;
  const w = text.toLowerCase();
  if (/\b(off|none|no)\b/.test(w)) return null;
  const n = Number(/(\d*\.?\d+)/.exec(w)?.[1] ?? NaN), a = isFinite(n) ? Math.max(0, Math.min(1.5, n)) : 0.7;
  if (/bounc/.test(w)) return { amount: a, freq: 2.6, damping: 0.22 };     // keeps wobbling a while
  if (/spring/.test(w)) return { amount: a, freq: 3.2, damping: 0.3 };
  if (/stiff/.test(w)) return { amount: a * 0.5, freq: 5, damping: 0.6 };
  return { amount: a, freq: 3.4, damping: 0.38 };                        // elastic
}

// joints and how much each follows through (the outer bones most): the pose key, its index and its track name
const JOINTS: { get: (p: Record<string, unknown>) => number; track: string; k: number }[] = [
  { get: (p) => (p.a as number[] | undefined)?.[0] ?? 0, track: "a0", k: 0.55 }, { get: (p) => (p.a as number[] | undefined)?.[1] ?? 0, track: "a1", k: 1 },
  { get: (p) => (p.a as number[] | undefined)?.[2] ?? 0, track: "a2", k: 0.55 }, { get: (p) => (p.a as number[] | undefined)?.[3] ?? 0, track: "a3", k: 1 },
  { get: (p) => (p.l as number[] | undefined)?.[1] ?? 0, track: "l1", k: 0.45 }, { get: (p) => (p.l as number[] | undefined)?.[3] ?? 0, track: "l3", k: 0.45 },
  { get: (p) => (p.l as number[] | undefined)?.[0] ?? 0, track: "l0", k: 0.2 }, { get: (p) => (p.l as number[] | undefined)?.[2] ?? 0, track: "l2", k: 0.2 },
  { get: (p) => (p.h as number) ?? 0, track: "h", k: 0.8 }, { get: (p) => (p.s as number) ?? 0, track: "s", k: 0.35 },
];

export function applyElastic(L: Animated, e: Elastic, t0: number, t1: number, fps = 30) {
  const hz = 240, dt = 1 / hz, n = Math.ceil((t1 - t0) * hz), every = Math.round(hz / fps);
  // the motion as it is (sampled once, all joints)
  const raw: number[][] = [];
  for (let i = 0; i <= n; i += 2) { const p = poseAt(L, t0 + i * dt) as unknown as Record<string, unknown>; raw.push(JOINTS.map((j) => j.get(p))); }
  const xAt = (i: number, j: number) => { const a = Math.floor(i / 2), b = Math.min(raw.length - 1, a + 1), u = (i % 2) / 2; return raw[a][j] * (1 - u) + raw[b][j] * u; };
  JOINTS.forEach((J, j) => {
    const w = 2 * Math.PI * e.freq / Math.sqrt(0.6 + 0.8 * J.k), z = e.damping;                         // outer bones: a little looser
    let y = xAt(0, j), v = 0;
    const deltas: { t: number; d: number }[] = [];
    for (let i = 0; i <= n; i++) {
      const x = xAt(i, j), a = w * w * (x - y) - 2 * z * w * v;
      v += a * dt; y += v * dt;
      if (i % every === 0) deltas.push({ t: t0 + i * dt, d: (y - x) * e.amount * J.k });
    }
    if (!deltas.some((q) => Math.abs(q.d) > 0.4)) return;
    const old = (L.tracks?.[J.track] || []) as Key<number>[];
    const out: Key<number>[] = old.filter((q) => q.t < t0 - 1e-4 || q.t > t1 + 1e-4);
    if (!old.length) out.push({ t: 0, v: 0, ease: "linear" });
    for (const q of deltas) out.push({ t: Math.round(q.t * 1000) / 1000, v: Math.round((evalKeys(old, q.t, 0) + Math.max(-50, Math.min(50, q.d))) * 100) / 100, ease: "linear" });
    L.tracks = { ...(L.tracks || {}), [J.track]: out.sort((a, b) => a.t - b.t) };
  });
}
