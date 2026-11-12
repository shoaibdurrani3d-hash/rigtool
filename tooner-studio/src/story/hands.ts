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
export interface HandOp { kind: "hold" | "pick" | "drop" | "give" | "throw" | "put"; who: string; what: string; t: number; hand: Hand; handSet?: boolean; to?: string; toHand?: Hand; on?: string; src?: number }   // handSet: the hand was named (else: the hand holding it); toHand: the hand that receives / catches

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
  if ((m = /^(?:throw|throws|throwing|toss|tosses|tossing|lob|lobs)\s+(?:the |a )?(\w+)\s+(at|to|toward|towards)\s+(\w+)$/.exec(clean))) return { kind: "throw", who, what: m[1], t, hand, to: m[3], on: m[2] === "to" ? "catch" : "hit" };
  if ((m = /^(?:put|puts|place|places|set|sets)\s+(?:the |a )?(\w+)\s+(?:on|onto|at|in)\s+(?:the )?(.+)$/.exec(clean))) return { kind: "put", who, what: m[1], t, hand, on: m[2] };
  return null;
}

export const attachFor = (layer: string, hand: Hand): PropAttach => (hand === "both" ? { layer, joint: "hands", at: 0.5, order: "between", scaleWith: false } : { layer, joint: hand === "L" ? "handL" : "handR", at: 1, order: "front", scaleWith: false });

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
