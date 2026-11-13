// Body-part hits (Phase 10E): what hits a character moves the part it hits — a ball on the head snaps the head
// back, on the hand flings the arm, on the shin buckles the knee — not the whole body. The reaction is a damped
// spring kick on that part's joints (away from the hit), carried along the body by `spread`, held for a moment by
// `pressure`, and down the arm / leg either FK (the limb swings from the hit joint outwards) or IK (the hand / foot
// stays where it is and the elbow / knee gives). A hard enough hit takes a stagger step; a very hard one is a ragdoll.
//
//   CAST:  Bo = rusty_rig.svg (kit kiwi) | hit: strength 1 pressure 0.4 spread 0.5 arms fk legs ik ragdoll 150
import type { Animated, Key, Project } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { jointWorld, placementOf } from "../engine/render";
import { poseCtx } from "../engine/posing";
import { SR } from "../core/sr";

type V3 = [number, number, number];
export interface HitOpts { strength: number; pressure: number; spread: number; arms: "fk" | "ik"; legs: "fk" | "ik"; ragdoll: number; stagger: number }
export const HIT_DEFAULT: HitOpts = { strength: 1, pressure: 0.3, spread: 0.4, arms: "fk", legs: "ik", ragdoll: 150, stagger: 45 };
// "strength 1 pressure 0.4 spread 0.5 arms fk legs ik ragdoll 150 stagger 40"
export function parseHit(text?: string): HitOpts {
  const o = { ...HIT_DEFAULT };
  if (!text) return o;
  const w = text.toLowerCase(), num = (k: string) => { const m = new RegExp(k + "\\s*:?\\s*(-?[\\d.]+)").exec(w); return m ? Number(m[1]) : undefined; };
  o.strength = num("strength") ?? o.strength; o.pressure = num("pressure") ?? o.pressure; o.spread = num("spread") ?? o.spread;
  o.ragdoll = num("ragdoll") ?? o.ragdoll; o.stagger = num("stagger") ?? o.stagger;
  if (/arms\s*:?\s*ik/.test(w)) o.arms = "ik"; if (/arms\s*:?\s*fk/.test(w)) o.arms = "fk";
  if (/legs\s*:?\s*fk/.test(w)) o.legs = "fk"; if (/legs\s*:?\s*ik/.test(w)) o.legs = "ik";
  if (/\bno ragdoll|ragdoll\s*:?\s*off/.test(w)) o.ragdoll = Infinity;
  return o;
}

export type Part = "head" | "chest" | "hips" | "upperarmR" | "forearmR" | "handR" | "upperarmL" | "forearmL" | "handL" | "thighR" | "shinR" | "footR" | "thighL" | "shinL" | "footL";
const PART_JOINTS: [Part, string[]][] = [
  ["head", ["headC", "head"]], ["chest", ["chest"]], ["hips", ["hip"]],
  ["upperarmR", ["elbowR"]], ["handR", ["handR", "wristR"]], ["upperarmL", ["elbowL"]], ["handL", ["handL", "wristL"]],
  ["thighR", ["kneeR"]], ["footR", ["ankleR", "toeR"]], ["thighL", ["kneeL"]], ["footL", ["ankleL", "toeL"]],
];
// the body part nearest a world point (between two joints: the bone between them)
export function partAt(L: Animated, p: Project, t: number, at: V3): Part {
  const pts: { part: Part; q: V3 }[] = [];
  for (const [part, names] of PART_JOINTS) { const q = jointWorld(L, p, t, names); if (q) pts.push({ part, q }); }
  const el = (s: string) => pts.find((x) => x.part === s)?.q;
  // bone middles: forearm (elbow-hand), shin (knee-ankle)
  for (const [part, a, b] of [["forearmR", "upperarmR", "handR"], ["forearmL", "upperarmL", "handL"], ["shinR", "thighR", "footR"], ["shinL", "thighL", "footL"]] as [Part, string, string][]) {
    const A = el(a), B = el(b); if (A && B) pts.push({ part, q: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2] });
  }
  let best: Part = "chest", bd = Infinity;
  for (const x of pts) { const d = Math.hypot(x.q[0] - at[0], x.q[1] - at[1], (x.q[2] - at[2]) * 0.3); if (d < bd) { bd = d; best = x.part; } }
  return best;
}

// joint kicks per part: [track, degrees per unit of hit] (sign: away from the hit, on screen)
function kicks(part: Part, o: HitOpts): [string, number][] {
  const s = o.spread, side = part.endsWith("L") ? "L" : "R", a0 = side === "R" ? "a0" : "a2", a1 = side === "R" ? "a1" : "a3", l0 = side === "R" ? "l0" : "l2", l1 = side === "R" ? "l1" : "l3";
  switch (part) {
    case "head": return [["h", 48], ["s", 14 * s], ["b", 5 * s], ["a0", -10 * s], ["a2", -10 * s]];
    case "chest": return [["s", 22], ["b", 8 * s], ["h", -14 * s], ["a0", -14 * s], ["a2", -14 * s]];
    case "hips": return [["b", 14], ["l0", 10 * s], ["l2", -8 * s], ["s", -10 * s]];
    case "upperarmR": case "upperarmL": return o.arms === "fk" ? [[a0, 34], [a1, 20], ["s", 5 * s]] : [[a0, 14], [a1, -30], ["s", 5 * s]];
    case "forearmR": case "forearmL": return o.arms === "fk" ? [[a1, 42], [a0, 12 * s]] : [[a1, -34], [a0, 8]];
    case "handR": case "handL": return o.arms === "fk" ? [[a1, 50], [a0, 22]] : [[a1, -26], [a0, 10]];
    case "thighR": case "thighL": return o.legs === "fk" ? [[l0, 30], [l1, 18], ["b", 6 * s]] : [[l0, 16], [l1, 30], ["b", 8 * s]];
    case "shinR": case "shinL": return o.legs === "fk" ? [[l1, 40], [l0, 10]] : [[l1, 36], [l0, -10], ["b", 5 * s]];
    case "footR": case "footL": return o.legs === "fk" ? [[l1, 30], [l0, 26]] : [[l0, 18], [l1, 22], ["b", 10 * s]];
  }
}

function addKick(L: Animated, k: string, t0: number, f: (dt: number) => number, dur: number, fps = 60) {
  const old = (L.tracks?.[k] || []) as Key<number>[], t1 = t0 + dur;
  const out = old.filter((q) => q.t < t0 - 1e-4 || q.t > t1 + 1e-4);
  if (!old.length) out.push({ t: 0, v: 0, ease: "linear" });
  for (let t = t0; t <= t1 + 1e-6; t += 1 / fps) out.push({ t: Math.round(t * 1000) / 1000, v: Math.round((evalKeys(old, t, 0) + f(t - t0)) * 100) / 100, ease: "linear" });
  L.tracks = { ...(L.tracks || {}), [k]: out.sort((a, b) => a.t - b.t) };
}

// the hit: J (kg m/s) at a world point, coming along `dir` (world); returns what it did
export function bodyHit(p: Project, L: Animated, t: number, at: V3 | null, dir: V3, J: number, U: number, o: HitOpts): { part: Part; amount: number; stagger: boolean } {
  const part = at ? partAt(L, p, t, at) : "chest";
  const c = poseCtx(L, p, t), ph = c.ph, pl = Math.hypot(ph[0], ph[2]) || 1;
  const along = (dir[0] * ph[0] + dir[2] * ph[2]) / pl;            // + : the hit pushes towards the body's +x on screen
  const push = Math.abs(along) < 0.15 ? 1 : Math.sign(along);       // the push on screen: +x or -x in the body's plane
  // for each joint: which way to turn it so its bone's tip moves with the push (measured on the solver: views and rigs differ)
  const pts = c.sol.pts as unknown as Record<string, [number, number]>;
  const SEG: Record<string, [string, string]> = { h: ["neckTop", "headC"], s: ["hip", "chest"], b: ["hip", "neckTop"], a0: ["chest", "elbowR"], a1: ["elbowR", "handR"], a2: ["chest", "elbowL"], a3: ["elbowL", "handL"], l0: ["hip", "kneeR"], l1: ["kneeR", "ankleR"], l2: ["hip", "kneeL"], l3: ["kneeL", "ankleL"] };
  const ang = (a: [number, number], b: [number, number]) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const dirOf = (k: string): number => {
    const sg = SEG[k]; if (!sg || !pts[sg[0]] || !pts[sg[1]]) return push;
    const pose2 = JSON.parse(JSON.stringify(c.pose)) as Record<string, unknown>;
    if (/^[al]\d$/.test(k)) { const arr = k[0], i = Number(k[1]); const l = ((pose2[arr] as number[] | undefined) || [0, 0, 0, 0]).slice(); l[i] = (l[i] || 0) + 10; pose2[arr] = l; }
    else pose2[k] = ((pose2[k] as number) || 0) + 10;
    const s2 = SR.solve(pose2 as never, c.P, c.opt).pts as unknown as Record<string, [number, number]>;
    let d = ang(s2[sg[0]], s2[sg[1]]) - ang(pts[sg[0]], pts[sg[1]]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const trackTurn = d >= 0 ? 1 : -1;                                // + on the track turns the bone clockwise (+1) or not
    const v = [pts[sg[1]][0] - pts[sg[0]][0], pts[sg[1]][1] - pts[sg[0]][1]];
    const want = Math.sign(-v[1] * push) || 1;                        // clockwise moves the tip by (-v.y, v.x): with the push?
    return want * trackTurn;
  };
  const amount = Math.min(1.8, (J * o.strength) / 3.5);             // a light ball ~0.5, a heavy one ~1.5
  // spring: snaps away, held for the pressure, swings back past rest, settles
  const w = 2 * Math.PI * 2.6, z = 0.32, hold = o.pressure * 0.35;
  const spring = (dt: number) => { if (dt < 0.06) return Math.sin((dt / 0.06) * Math.PI / 2); if (dt < 0.06 + hold) return 1; const u = dt - 0.06 - hold; return Math.exp(-z * w * u) * Math.cos(w * Math.sqrt(1 - z * z) * u); };
  const dur = 0.06 + hold + 1.4;
  for (const [k, deg] of kicks(part, o)) { const d = dirOf(k), a = Math.min(Math.abs(deg) * amount, k === "h" ? 32 : k === "b" ? 20 : k === "s" ? 26 : 60) * Math.sign(deg); addKick(L, k, t, (dt) => d * a * spring(dt), dur); }
  // a stagger: one step with the body, the hips dip, then it catches itself
  const stagger = J * o.strength >= o.stagger;
  if (stagger) {
    const step = Math.min(0.6, 0.15 + (J * o.strength) / 300) * U, d = Math.hypot(dir[0], dir[2]) || 1, dx = (dir[0] / d) * step, dz = (dir[2] / d) * step;
    const x0 = evalKeys(L.x, t, p.width / 2), z0 = evalKeys(L.z, t, 0), te = t + 0.45;
    const keep = (k: Key<number>[] | undefined) => (k || []).filter((q) => q.t < t - 1e-4 || q.t > te + 1e-4);
    const xs = keep(L.x), zs = keep(L.z);
    for (let i = 0; i <= 9; i++) { const u = i / 9, e = 1 - (1 - u) ** 3, tt = Math.round((t + 0.45 * u) * 1000) / 1000; xs.push({ t: tt, v: Math.round(x0 + dx * e), ease: "linear" }); zs.push({ t: tt, v: Math.round(z0 + dz * e), ease: "linear" }); }
    // after the stagger it stays where it ended up
    const after = (k: Key<number>[], v0: number, dv: number) => k.map((q) => (q.t > te + 1e-4 ? { ...q, v: q.v + dv } : q));
    L.x = after(xs.sort((a, b) => a.t - b.t), x0, dx); L.z = after(zs.sort((a, b) => a.t - b.t), z0, dz);
    addKick(L, "lift", t, (dt) => -Math.sin(Math.min(1, dt / 0.45) * Math.PI) * 6 * Math.min(1, amount), 0.5);
    addKick(L, push > 0 ? "l1" : "l3", t, (dt) => Math.sin(Math.min(1, dt / 0.4) * Math.PI) * 25 * Math.min(1, amount), 0.45);
  }
  void placementOf;
  return { part, amount, stagger };
}
