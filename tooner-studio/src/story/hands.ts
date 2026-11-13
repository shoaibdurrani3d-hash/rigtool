// Story 2.0 hands (Phase 10C): characters hold, pick up, drop, give, throw and put down objects. The object
// switches parent at the moment of contact (keyable parent switching on the object), the arm reaches for it
// (two-bone IK, added on top of the action), a dropped / thrown object flies and falls (baked keys), a throw
// at someone is a hit (a fact for the rules) and a throw to someone is a catch.
import type { Animated, Ease, Key, Project, PropAttach, PropLayer } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { handWorld } from "../engine/render";
import { poseCtx, reachLimb, type PoseCtx } from "../engine/posing";
import { overlay } from "./behave";

export type Hand = "R" | "L" | "both";
export interface HandOp { kind: "hold" | "pick" | "drop" | "give" | "throw" | "put"; who: string; what: string; t: number; hand: Hand; handSet?: boolean; to?: string; toHand?: Hand; on?: string; part?: string; src?: number }   // part: aimed at a body part (throw Ball at Bo head)   // handSet: the hand was named (else: the hand holding it); toHand: the hand that receives / catches

// "hold Hammer (right hand)", "picks up Ticket", "drop Ball", "give Ticket to Ann", "throw Ball at Bob", "put Cup on Table"
export function parseHandOp(who: string, text: string, t: number): HandOp | null {
  let w = text.toLowerCase().replace(/[_]+/g, " ").trim();
  // the receiver's hand: "give Ticket to Ann's left hand", "throw Ball to Bo (catch left)", "… into Bo's left hand"
  let toHand: Hand | undefined;
  w = w.replace(/\s*\((?:catch|catches|caught|receive|receives)(?: with)?(?: the| his| her| their)? (left|right|both|two)(?: hands?)?\)/, (_m, h) => { toHand = h === "left" ? "L" : h === "right" ? "R" : "both"; return ""; })
       .replace(/\b(to|into|at) (\w+)'s (left|right|both|two) hands?\b/, (_m, p, who, h) => { toHand = h === "left" ? "L" : h === "right" ? "R" : "both"; return p + " " + who; });
  const handSet = /\b(left|right|both|two) hands?\b|\((?:in )?(?:the )?(?:left|right)\)/.test(w);
  const hand: Hand = /both hands|two hands/.test(w) ? "both" : /\bleft\b/.test(w) ? "L" : "R";
  const clean = w.replace(/\s*\((?:in )?(?:the )?(?:right|left|both|two)[ _]hands?\)\s*/g, " ").replace(/\s+in (?:the |his |her |their )?(?:right|left|both|two) hands?\b/g, "").replace(/\s+with (?:the |his |her |their )?(?:right|left|both|two) hands?\b/g, "").trim();
  const r = parseOp(who, clean, t, hand);
  return r ? { ...r, handSet, ...(toHand ? { toHand } : {}) } : null;
}
function parseOp(who: string, clean: string, t: number, hand: Hand): HandOp | null {
  let m: RegExpExecArray | null;
  if ((m = /^(?:hold|holds|holding|carry|carries|carrying|wield|wields)\s+(?:the |a )?(\w+)$/.exec(clean))) return { kind: "hold", who, what: m[1], t, hand };
  if ((m = /^(?:pick|picks|picking)(?:\s+up)?\s+(?:the |a )?(\w+)(?:\s+up)?$|^(?:grab|grabs|take|takes|lift|lifts)\s+(?:the |a )?(\w+)$/.exec(clean))) return { kind: "pick", who, what: m[1] || m[2], t, hand };
  if ((m = /^(?:drop|drops|dropping|let go of|lets go of|put down|puts down)\s+(?:the |a )?(\w+)$/.exec(clean))) return { kind: "drop", who, what: m[1], t, hand };
  if ((m = /^(?:give|gives|giving|hand|hands|pass|passes)\s+(?:the |a )?(\w+)\s+to\s+(\w+)$/.exec(clean))) return { kind: "give", who, what: m[1], t, hand, to: m[2] };
  if ((m = /^(?:throw|throws|throwing|toss|tosses|tossing|lob|lobs)\s+(?:the |a )?(\w+)\s+(at|to|toward|towards)\s+(\w+?)(?:'s)?(?:\s+(head|face|chest|body|belly|hips|legs?|knees?|shins?|feet|foot|hands?|arms?))?$/.exec(clean))) return { kind: "throw", who, what: m[1], t, hand, to: m[3], on: m[2] === "to" ? "catch" : "hit", ...(m[4] ? { part: m[4] } : {}) };
  if ((m = /^(?:put|puts|place|places|set|sets)\s+(?:the |a )?(\w+)\s+(?:on|onto|at|in)\s+(?:the )?(.+)$/.exec(clean))) return { kind: "put", who, what: m[1], t, hand, on: m[2] };
  return null;
}

export const attachFor = (layer: string, hand: Hand): PropAttach => (hand === "both" ? { layer, joint: "hands", at: 0.5, order: "between", scaleWith: false, keepSize: true } : { layer, joint: hand === "L" ? "handL" : "handR", at: 1, order: "front", scaleWith: false });

// world point -> the character's pose plane (the space reachLimb works in)
export function worldToPose(c: PoseCtx, p: [number, number, number]): [number, number] {
  const l2 = c.ph[0] * c.ph[0] + c.ph[2] * c.ph[2] || 1;
  return [((p[0] - c.origin[0]) * c.ph[0] + (p[2] - c.origin[2]) * c.ph[2]) / (c.sc * l2), (p[1] - c.origin[1]) / c.sc];
}
// the arm reaches for a world point around t (eases in before, holds a moment, eases back) on top of the action
export function reach(L: Animated, P: Project, side: "R" | "L", target: [number, number, number], t: number, before = 0.45, after = 0.4) {
  const c = poseCtx(L, P, t);
  const d = reachLimb(c, side === "L" ? "armL" : "armR", worldToPose(c, target));
  const t0 = Math.max(0, t - before), t1 = t + after, T = t1 - t0, peak = (t - t0) / T;
  const env = (u: number) => (u < peak ? smooth(u / Math.max(1e-3, peak)) : u < peak + 0.12 ? 1 : smooth(1 - (u - peak - 0.12) / Math.max(1e-3, 1 - peak - 0.12)));
  for (const [k, v] of Object.entries(d)) { if (!isFinite(v)) continue; L.tracks = { ...(L.tracks || {}), [k]: overlay(L.tracks?.[k], t0, t1, (u) => v * env(u), 12) }; }
}
const smooth = (x: number) => { const q = Math.max(0, Math.min(1, x)); return q * q * (3 - 2 * q); };

// object keys: put a key, keep the ones before
const putKey = (list: Key<number>[] | undefined, t: number, v: number, ease: Ease = "linear") => { const out = (list || []).filter((k) => Math.abs(k.t - t) > 1e-4); out.push({ t, v: Math.round(v * 100) / 100, ease }); return out.sort((a, b) => a.t - b.t); };
// free flight from a to b (parabola, apex `up` px above the higher end), then rest on the ground; samples as keys
export function fly(O: PropLayer, a: [number, number, number], b: [number, number, number], t0: number, dur: number, up: number, spin = 0) {
  const tr = O.tracks;
  const n = Math.max(6, Math.round(dur * 30 / 2));
  for (let i = 0; i <= n; i++) {
    const u = i / n, t = t0 + dur * u;
    const x = a[0] + (b[0] - a[0]) * u, z = a[2] + (b[2] - a[2]) * u;
    const top = Math.min(a[1], b[1]) - up, y = (1 - u) * (1 - u) * a[1] + 2 * u * (1 - u) * (2 * top - (a[1] + b[1]) / 2) + u * u * b[1];
    tr.x = putKey(tr.x, t, x); tr.y = putKey(tr.y, t, y); tr.z = putKey(tr.z, t, z);
    if (spin) tr.rot = putKey(tr.rot, t, evalKeys(tr.rot, t0, 0) + spin * u);
  }
  O.trackAnim = { ...(O.trackAnim || {}), x: true, y: true, z: true, ...(spin ? { rot: true } : {}) };
}
// falling from a point to the ground with a little bounce
export function fall(O: PropLayer, from: [number, number, number], groundY: number, t0: number, unit: number) {
  const h = Math.max(1, groundY - from[1]), g = 9.8 * unit;
  const tf = Math.sqrt((2 * h) / g), tr = O.tracks;
  const n = 8;
  for (let i = 0; i <= n; i++) { const u = i / n, t = t0 + tf * u; tr.x = putKey(tr.x, t, from[0]); tr.z = putKey(tr.z, t, from[2]); tr.y = putKey(tr.y, t, from[1] + h * u * u); }
  const b = h * 0.12, tb = Math.sqrt((2 * b) / g);
  tr.y = putKey(tr.y, t0 + tf + tb, groundY - b, "smooth"); tr.y = putKey(tr.y, t0 + tf + 2 * tb, groundY, "hold");
  O.trackAnim = { ...(O.trackAnim || {}), x: true, y: true, z: true };
  return t0 + tf;
}
export const handAt = (L: Animated, P: Project, t: number, hand: Hand): [number, number, number] | null => handWorld(L, P, t, hand) as [number, number, number] | null;

// ---------------------------------------------------------------- arm gestures (10D)
// A gesture: the hand goes through world points at times (IK at each moment, on top of the action), easing in
// from and back out to the action. Works for either arm, facing any way.
type V3 = [number, number, number];
export interface GKey { t: number; at: V3; w: number; ease?: "in" | "out" | "smooth" | "linear" }   // ease: how it moves into this key (in: speeding up, out: slowing down)
export function gesture(L: Animated, P: Project, side: "R" | "L", keys: GKey[], fps = 30) {
  if (keys.length < 2) return;
  keys = [...keys].sort((a, b) => a.t - b.t);
  const arm = side === "L" ? "armL" : "armR";
  const ds = keys.map((k) => { const c = poseCtx(L, P, Math.max(0, k.t)); return { t: Math.max(0, k.t), d: k.w > 0 ? reachLimb(c, arm, worldToPose(c, k.at)) : {}, w: k.w }; });
  const names = Array.from(new Set(ds.flatMap((q) => Object.keys(q.d))));
  // angles: each key takes the turn closest to the one before (no swing the long way round, through the head)
  for (const k of names) { let prev = 0; for (const q of ds) { if (q.d[k] === undefined) continue; let v = q.d[k]; while (v - prev > 180) v -= 360; while (v - prev < -180) v += 360; q.d[k] = v; prev = v; } }
  const t0 = ds[0].t, t1 = ds[ds.length - 1].t;
  const at = (name: string, t: number) => {
    let i = 0; while (i < ds.length - 2 && t > ds[i + 1].t) i++;
    const a = ds[i], b = ds[i + 1], r = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t)));
    const e = keys[i + 1]?.ease, u = e === "in" ? r * r * r : e === "out" ? 1 - (1 - r) ** 3 : e === "linear" ? r : smooth(r);
    return (a.d[name] ?? 0) * a.w * (1 - u) + (b.d[name] ?? 0) * b.w * u;
  };
  const step = 2 / fps;
  for (const k of names) {
    const base = L.tracks?.[k], old = base || [];
    const out = old.filter((q) => q.t < t0 - 1e-4 || q.t > t1 + 1e-4);
    if (!old.length) out.push({ t: 0, v: 0, ease: "smooth" });
    for (let t = t0; t <= t1 + 1e-6; t += step) { const v = evalKeys(old, t, 0) + at(k, t); if (isFinite(v)) out.push({ t: Math.round(t * 1000) / 1000, v: Math.round(v * 100) / 100, ease: "smooth" }); }
    L.tracks = { ...(L.tracks || {}), [k]: out.sort((a, b) => a.t - b.t) };
  }
}
// bend the knees / lean while picking something up from low (front: knees out, side: hips back and spine forward)
export function crouch(L: Animated, P: Project, t: number, amount: number, before = 0.45, after = 0.45) {
  const c = poseCtx(L, P, Math.max(0, t)), fw = c.wf, sw = 1 - fw, t0 = Math.max(0, t - before), t1 = t + after, T = t1 - t0, pk = (t - t0) / T;
  const env = (u: number) => (u < pk ? smooth(u / Math.max(1e-3, pk)) : smooth(1 - (u - pk) / Math.max(1e-3, 1 - pk)));
  const add: Record<string, number> = { s: 40 * sw, h: -10 * sw, l0: 30 * fw - 30 * sw, l1: -40 * fw + 50 * sw, l2: -30 * fw - 20 * sw, l3: 40 * fw + 40 * sw };
  for (const [k, v] of Object.entries(add)) if (Math.abs(v) > 0.1) L.tracks = { ...(L.tracks || {}), [k]: overlay(L.tracks?.[k], t0, t1, (u) => v * amount * env(u), 12) };
}
// shoulder (chest) and the facing of a character at t, in world space
export function bodyAt(L: Animated, P: Project, t: number): { chest: V3; unit: number } | null {
  const c = poseCtx(L, P, Math.max(0, t));
  const cp = c.sol.pts.chest as [number, number] | undefined;
  if (!cp) return null;
  const chest: V3 = [c.origin[0] + c.ph[0] * cp[0] * c.sc, c.origin[1] + cp[1] * c.sc, c.origin[2] + c.ph[2] * cp[0] * c.sc];
  const hip = c.sol.pts.hip as [number, number];
  return { chest, unit: Math.abs(hip[1]) * c.sc / 0.95 };   // unit: about a metre on this body
}
// the throw: wind up behind and above the shoulder, whip through towards the target, follow through down and across
export function throwGesture(L: Animated, P: Project, side: "R" | "L", target: V3, t: number, power = 1) {
  const b = bodyAt(L, P, t); if (!b) return;
  const { chest, unit: u } = b;
  let dx = target[0] - chest[0], dz = target[2] - chest[2]; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  // the throwing arm's own side (where its hand hangs), so the wind-up goes up and out on that side, never across the face
  const h0 = handWorld(L, P, Math.max(0, t - wind0(power) - 0.25), side);
  let sx = h0 ? h0[0] - chest[0] : side === "R" ? -1 : 1, sz = h0 ? h0[2] - chest[2] : 0; const sn = Math.hypot(sx, sz) || 1; sx /= sn; sz /= sn;
  const back = (f: number) => [-dx * f + sx * Math.abs(f) * 1.4, -dz * f + sz * Math.abs(f) * 1.4];
  const p = (f: number, up: number, out = 0): V3 => { const [bx, bz] = f < 0 ? back(-f).map((q) => q) : [dx * f, dz * f]; return [chest[0] + (bx + sx * out) * u, chest[1] - up * u, chest[2] + (bz + sz * out) * u]; };
  const wind = wind0(power);
  gesture(L, P, side, [
    // anticipation, then a snap: it speeds into the release and slows through the follow-through
    { t: t - wind - 0.24, at: p(0, 0), w: 0 },
    { t: t - wind - 0.1, at: p(0, -0.1, 0.7), w: 1, ease: "smooth" },   // arm swings out to its side first
    { t: t - wind, at: p(-0.15, 0.4, 0.55), w: 1, ease: "smooth" },     // wind-up
    { t: t - 0.1, at: p(-0.18, 0.88, 0.45), w: 1, ease: "out" },        // cocked high and back (held a beat)
    { t, at: p(0.9, 0.35), w: 1, ease: "in" },                          // whip through to the release
    { t: t + 0.13, at: p(0.55, -0.35), w: 1, ease: "out" },             // follow-through down and across
    { t: t + 0.5, at: p(0, 0), w: 0, ease: "smooth" },
  ]);
}
const wind0 = (power: number) => 0.2 + 0.16 * power;
// where a catcher's hands meet a ball thrown from `from`: in front of the chest, a little towards the thrower
export function catchPoint(L: Animated, P: Project, t: number, from: V3, side: Hand): V3 | null {
  const b = bodyAt(L, P, t); if (!b) return null;
  let dx = from[0] - b.chest[0], dz = from[2] - b.chest[2]; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  const h = side === "both" ? null : handWorld(L, P, t, side);
  const ox = h ? (h[0] - b.chest[0]) * 0.35 : 0, oz = h ? (h[2] - b.chest[2]) * 0.35 : 0;
  return [b.chest[0] + dx * 0.4 * b.unit + ox, b.chest[1] + 0.05 * b.unit, b.chest[2] + dz * 0.4 * b.unit + oz];
}
// the catch: hands come up towards where the object arrives, give a little with it, then settle
export function catchGesture(L: Animated, P: Project, side: "R" | "L" | "both", at: V3, t: number) {
  const b = bodyAt(L, P, t); if (!b) return;
  const sides: ("R" | "L")[] = side === "both" ? ["R", "L"] : [side];
  for (const s of sides) gesture(L, P, s, [
    { t: t - 0.5, at, w: 0 },
    { t: t - 0.12, at, w: 1 },
    { t: t + 0.08, at: [at[0] + (b.chest[0] - at[0]) * 0.35, at[1] + 0.08 * b.unit, at[2] + (b.chest[2] - at[2]) * 0.35], w: 1 },   // gives with it
    { t: t + 0.45, at, w: 0 },
  ]);
}
// picking up: crouch if it is low, reach, close the hand, come back up
export function pickGesture(L: Animated, P: Project, side: "R" | "L" | "both", at: V3, t: number, weight = 0) {
  const b = bodyAt(L, P, t); if (!b) return;
  const low = Math.max(0, Math.min(1, (at[1] - (b.chest[1] + 0.6 * b.unit)) / (0.7 * b.unit)));   // below the waist -> crouch
  const up = 0.5 + 0.7 * weight;                             // heavy: a slow, straining rise
  if (low > 0.05 || weight > 0.3) crouch(L, P, t, Math.min(1.2, low + 0.4 * weight), 0.45, up);
  const sides: ("R" | "L")[] = side === "both" ? ["R", "L"] : [side];
  for (const s of sides) gesture(L, P, s, [{ t: t - 0.55, at, w: 0 }, { t: t - 0.08, at, w: 1 }, { t: t + 0.08 + 0.2 * weight, at, w: 1 }, { t: t + up, at, w: 0 }]);
}

// ---------------------------------------------------------------- weight (10D)
// carrying something heavy: knees give, the hips sink, the spine leans back to balance, the arm(s) hang straight
// down with it; w = 0 (light) .. 1 (as heavy as can be carried)
export function carryWeight(L: Animated, P: Project, t0: number, t1: number, w: number, hand: Hand) {
  if (w < 0.05 || t1 - t0 < 0.2) return;
  const c = poseCtx(L, P, Math.max(0, t0)), fw = c.wf, sw = 1 - fw, ramp = Math.min(0.35 + 0.3 * w, (t1 - t0) / 3);
  const env = (u: number) => { const t = t0 + (t1 - t0) * u; return t < t0 + ramp ? smooth((t - t0) / ramp) : t > t1 - ramp ? smooth((t1 - t) / ramp) : 1; };
  const add: Record<string, number> = { l0: 18 * fw - 18 * sw, l1: -26 * fw + 30 * sw, l2: -18 * fw - 12 * sw, l3: 26 * fw + 24 * sw, s: -10 * sw, h: 6, sq0: 4, sq1: -6 };
  const n = Math.max(8, Math.round((t1 - t0) * 6));
  for (const [k, v] of Object.entries(add)) L.tracks = { ...(L.tracks || {}), [k]: overlay(L.tracks?.[k], t0, t1, (u) => v * w * env(u), n) };
  // the arm(s): hanging down, the hand near the hip (both hands: together in front of the belly)
  const b = bodyAt(L, P, t0); if (!b) return;
  const sides: ("R" | "L")[] = hand === "both" ? ["R", "L"] : [hand];
  for (const s of sides) {
    const keys: GKey[] = [];
    const steps = Math.max(2, Math.round((t1 - t0) / 0.5));
    for (let i = 0; i <= steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps, bb = bodyAt(L, P, t); if (!bb) continue;
      const h0 = handWorld(L, P, t, s); if (!h0) continue;
      const ox = hand === "both" ? (bb.chest[0] - h0[0]) * 0.6 : 0, oz = hand === "both" ? (bb.chest[2] - h0[2]) * 0.6 : 0;
      keys.push({ t, at: [h0[0] + ox, Math.max(h0[1], bb.chest[1] + 0.62 * bb.unit) + 0.06 * w * bb.unit, h0[2] + oz], w: i === 0 || i === steps ? 0 : w });
    }
    gesture(L, P, s, keys);
  }
}
