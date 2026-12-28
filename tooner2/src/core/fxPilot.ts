// Motion Pilot for effects (VFX): the mouse plays an effect like a puppet. The performance (cursor + button, one sample per frame) becomes
// ordinary keys on the effect: its place and turn, and its settings (amount, size, speed, heat, how far something has burnt ...). Because
// keys reach only the new particles, a fast swipe leaves a real trail behind. Pure: the window (ui/motionPilot.tsx) records and shows it.
import { newAnim, type Key } from "./anim";
import { BNK, burnOf, setBurnP } from "./fxBurn";
import { fxLayers } from "./fxScene";
import { affApply, affInv, affOf, affMul, type Aff } from "./geom";
import { EMK, EM_BY, emVal, emitOf } from "./particles";
import { thinKeys } from "./pilot";
import type { Id, Scene, SceneNode } from "./types";

export type FxSrc = "speed" | "x" | "y" | "dist" | "button";
export type FxDst = "rate" | "size" | "speed" | "op" | "heat" | "spread" | "grav" | "burn";
export interface FxMap { on: boolean; src: FxSrc; dst: FxDst; a: number; b: number }
export interface FxPilotOpts { follow: boolean; lazy: number; aim: "off" | "cursor" | "move"; button: "off" | "press" | "release"; maps: FxMap[]; smooth: number }
export const FX_SRC: [FxSrc, string][] = [["speed", "Mouse speed"], ["x", "Left - right"], ["y", "Down - up"], ["dist", "Distance from the effect"], ["button", "Button held (up to 1 s)"]];
export const FX_DST: [FxDst, string][] = [["rate", "Amount"], ["size", "Size"], ["speed", "Particle speed"], ["op", "Opacity"], ["heat", "Heat"], ["spread", "Spread"], ["grav", "Falls"], ["burn", "How far it burnt"]];
export const FXP_DEFAULT: FxPilotOpts = { follow: true, lazy: 20, aim: "off", button: "press", smooth: 40, maps: [{ on: true, src: "speed", dst: "rate", a: 0.3, b: 2 }, { on: false, src: "y", dst: "size", a: 0.4, b: 1.8 }, { on: false, src: "dist", dst: "speed", a: 0.5, b: 2 }] };
export interface FxProfile { id: string; name: string; note: string; o: Partial<FxPilotOpts> }
const M = (src: FxSrc, dst: FxDst, a: number, b: number, on = true): FxMap => ({ on, src, dst, a, b });
export const FXP_PROFILES: FxProfile[] = [
  { id: "f_wand", name: "Magic wand", note: "It follows the mouse, comes out while the button is held; a fast swipe gives more", o: { follow: true, lazy: 15, aim: "off", button: "press", maps: [M("speed", "rate", 0.4, 2.5), M("y", "size", 0.5, 1.6, false), M("dist", "speed", 0.5, 2, false)] } },
  { id: "f_thrower", name: "Flame thrower / hose", note: "It stays where it is and aims at the mouse; the button turns it on, further away = faster", o: { follow: false, lazy: 0, aim: "cursor", button: "press", maps: [M("dist", "speed", 0.6, 1.9), M("speed", "rate", 1, 1.5, false), M("y", "size", 0.6, 1.6, false)] } },
  { id: "f_breath", name: "Fire that breathes", note: "It stays; mouse up = big and hot, down = small", o: { follow: false, lazy: 0, aim: "off", button: "off", maps: [M("y", "size", 0.35, 1.9), M("y", "rate", 0.5, 1.8), M("y", "heat", 0.6, 1.25)] } },
  { id: "f_comet", name: "Comet", note: "It flies after the mouse and streams out behind it", o: { follow: true, lazy: 45, aim: "move", button: "off", maps: [M("speed", "rate", 0.6, 2), M("speed", "size", 0.7, 1.4), M("dist", "speed", 0.5, 2, false)] } },
  { id: "f_burn", name: "Burn it by hand", note: "A burning object: left = whole, right = gone, as slow or fast as you move", o: { follow: false, lazy: 0, aim: "off", button: "off", maps: [M("x", "burn", 0, 1), M("speed", "rate", 0.5, 2), M("y", "size", 0.6, 1.6, false)] } },
];
export const upFxPilot = (raw: unknown): FxPilotOpts => { const r = (raw ?? {}) as Partial<FxPilotOpts>; return { ...FXP_DEFAULT, ...r, maps: FXP_DEFAULT.maps.map((d, i) => ({ ...d, ...(r.maps?.[i] ?? {}) })) }; };
export interface FxIn { x: number; y: number; down: boolean }
const parentAff = (s: Scene, n: SceneNode): Aff => { let m: Aff = [1, 0, 0, 1, 0, 0], p = n.parent ? s.nodes[n.parent] : undefined; while (p) { m = affMul(affOf(p.t), m); p = p.parent ? s.nodes[p.parent] : undefined; } return m; };
// the effect a selection means (an effect, one of its layers, or an object that burns)
export function fxTarget(s: Scene, id: Id | undefined): { top: Id; list: Id[]; burn: Id | null } | null {
  const n = id ? s.nodes[id] : undefined; if (!n) return null; if (burnOf(n)) { const e = Object.values(s.nodes).find((q) => emitOf(q)?.src === n.id && emitOf(q)?.p.edge === "burn"), L = e ? fxLayers(s, e.id) : null; return { top: L?.top ?? n.id, list: L?.list.filter((q) => emitOf(s.nodes[q])) ?? [], burn: n.id }; }
  const L = fxLayers(s, n.id), list = L?.list.filter((q) => emitOf(s.nodes[q])) ?? []; if (!L || !list.length) return null; return { top: L.top, list, burn: list.map((q) => emitOf(s.nodes[q])?.src).find((q) => burnOf(s.nodes[q ?? ""])) ?? null };
}
// the whole take worked out from its samples (live = every frame a key, else the fewest keys that keep it)
export function fxTake(s0: Scene, T: { top: Id; list: Id[]; burn: Id | null }, F: FxIn[], o: FxPilotOpts, f0: number, live = false): Scene {
  let s: Scene = { ...s0, anim: s0.anim ?? newAnim() }; const n = s.nodes[T.top], N = F.length; if (!n || !N) return s0; const fps = s.anim!.fps ?? 24, W = s.frame.w, inv = affInv(parentAff(s, n)), G = parentAff(s, n), tr: Record<Id, Record<string, Key[]>> = {}, sm = Math.pow(Math.max(0, Math.min(99, o.smooth)) / 100, 0.5);
  const put = (id: Id, p: string, v: number[], tol: number) => { (tr[id] ??= {})[p] = (live ? v.map((q, f): Key => ({ f, v: Math.round(q * 1e3) / 1e3, i: "linear", o: "linear" })) : thinKeys(v, tol)).map((k) => ({ ...k, f: k.f + f0 })); };
  const X: number[] = [], Y: number[] = [], lz = Math.pow(Math.max(0, Math.min(98, o.lazy)) / 100, 0.45); let px = n.t.x, py = n.t.y; if (o.follow && !lz) [px, py] = affApply(inv, F[0].x, F[0].y);
  for (const q of F) { const [a, b] = affApply(inv, q.x, q.y); if (o.follow) { px = a + (px - a) * lz; py = b + (py - b) * lz; } X.push(px); Y.push(py); } if (o.follow) { put(T.top, "t.x", X, 0.6); put(T.top, "t.y", Y, 0.6); }
  const at = (i: number) => affApply(G, X[i], Y[i]);
  if (o.aim !== "off") {      // the main layer's own direction points at the mouse / away from the flight
    const main = T.list.find((q) => Math.abs(Number(emVal(emitOf(s.nodes[q])!, "speed"))) > 5) ?? T.list[0], own = main ? Number(emVal(emitOf(s.nodes[main])!, "dir")) : 0, R: number[] = []; let last = n.t.rot, un = n.t.rot;
    for (let i = 0; i < N; i++) { const [cx, cy] = at(i); let a: number | null = null; if (o.aim === "cursor") { const dx = F[i].x - cx, dy = F[i].y - cy; if (Math.hypot(dx, dy) > 12) a = (Math.atan2(dy, dx) * 180) / Math.PI - own; } else { const j = Math.max(0, i - 2), dx = X[i] - X[j], dy = Y[i] - Y[j]; if (Math.hypot(dx, dy) > 4) a = (Math.atan2(-dy, -dx) * 180) / Math.PI - own; } if (a !== null) { let d = (a - last) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; un += d; last = a; } R.push(un); } put(T.top, "t.rot", R, 0.8);
  }
  // the mouse as numbers 0..1
  const U = (src: FxSrc): number[] => { const out: number[] = []; let v = 0, held = 0; for (let i = 0; i < N; i++) { const q = F[i], p = F[Math.max(0, i - 1)]; let u = 0; if (src === "speed") u = (Math.hypot(q.x - p.x, q.y - p.y) * fps) / (W * 0.9); else if (src === "x") u = q.x / W; else if (src === "y") u = 1 - q.y / s.frame.h; else if (src === "dist") { const [a, b] = at(i); u = Math.hypot(q.x - a, q.y - b) / (W * 0.45); } else { held = q.down ? held + 1 / fps : Math.max(0, held - 2 / fps); held = Math.min(1, held); u = held; } u = Math.max(0, Math.min(1, u)); v = i ? u + (v - u) * sm : u; out.push(v); } return out; };
  const mul: Partial<Record<FxDst, number[]>> = {}; for (const m of o.maps) { if (!m.on) continue; const u = U(m.src).map((q) => m.a + (m.b - m.a) * q); mul[m.dst] = mul[m.dst] ? mul[m.dst]!.map((q, i) => q * u[i]) : u; }
  const gate = o.button === "off" ? null : F.map((q) => (q.down === (o.button === "press") ? 1 : 0));
  for (const id of T.list) { const e = emitOf(s.nodes[id])!, base = (k: string) => Number(emVal(e, k)), burst = e.p.mode === "burst", hold = e.p.mode === "hold";
    const K = (k: string, m: number[], tol: number) => { const q = EM_BY.get(k)!, b = base(k); if (!b) return; put(id, EMK + k, m.map((v) => Math.max(q.min ?? -1e9, Math.min((q.max ?? 1e9) * 2, b * v))), Math.abs(b) * tol); };
    if (!burst && !hold && (mul.rate || gate)) { const b = base("rate"), v = F.map((_, i) => b * (mul.rate?.[i] ?? 1) * (gate?.[i] ?? 1)); put(id, EMK + "rate", v, gate ? b * 0.004 : b * 0.03); } else if (hold && gate) K("op", F.map((_, i) => gate[i] * (mul.op?.[i] ?? 1)), 0.004); else if (burst && mul.rate) K("count", mul.rate, 0.03);
    if (mul.speed) K("speed", mul.speed, 0.02); if (mul.op && !(hold && gate)) K("op", mul.op, 0.01); if (mul.heat) K("heat", mul.heat, 0.01); if (mul.spread) K("spread", mul.spread, 0.02); if (mul.grav) K("grav", mul.grav, 0.02); }
  if (mul.size) { put(T.top, "t.sx", mul.size.map((v) => n.t.sx * v), 0.008); put(T.top, "t.sy", mul.size.map((v) => n.t.sy * v), 0.008); }
  if (mul.burn && T.burn) { put(T.burn, BNK + "amt", mul.burn.map((v) => Math.max(0, Math.min(1, v))), 0.003); s = { ...s, nodes: { ...s.nodes, [T.burn]: setBurnP(s.nodes[T.burn], { auto: false }) } }; }
  const tracks = { ...s.anim!.tracks }; for (const [id, ps] of Object.entries(tr)) { const old = { ...(tracks[id] ?? {}) }; for (const [p, ks] of Object.entries(ps)) old[p] = [...(old[p] ?? []).filter((k) => k.f < f0 || k.f > f0 + N - 1), ...ks].sort((a, b) => a.f - b.f); tracks[id] = old; }
  return { ...s, anim: { ...s.anim!, frames: Math.max(s.anim!.frames, f0 + N), tracks } };
}
