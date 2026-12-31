// 3D-4 Motion clips (owner 2026-12-15: "build 3D-4 as shown", mockup docs/mockups/mockups-3d4-clips.html; Cartoon Animator's motion clip
// track: Apply to Timeline puts down ONE clip; it can be moved, looped, sped up / slowed down, broken, blended into the next clip, aligned
// with the clip before; keys made while a clip plays are "layered animation" on top of it; Flatten / Collect Clip).
// A motion clip lives in the animation (anim.mclips): the 3D motion baked ONCE onto the character (its own keys, frames from 0, made by
// applyMotion3D) and played live: own time u = u0 + (frame - at) * speed, pass k = floor(u / len), own frame = off + (u - k len).
// Values: the bones / view / body bounce are the clip's own (absolute); the place on the ground (t.x, t.y) is ADDED to the character's
// base (where it stood when the first clip was made; its own t keys rule outside the clips) and the size (t.sx, t.sy) multiplies it; a walk's travel and
// a spin's turn add up pass after pass. Overlapping / Blend in = it fades in (curve) from what is under it; before the first clip the
// character keeps the pose it had, after a clip it holds the clip's last pose (until another clip or its own keys).
// Fixes on top: "mfix.<prop>" keys on the character are ADDED to what the clips give, wherever a clip plays (hold until the next fix key).
// Align with previous (ax = move along the ground, av = turn) is worked out when clips change (motionClipOps.alignClips).
import type { Id, Scene } from "./types";
import { valueAt, type Key } from "./anim";

export type MCurve = "linear" | "smooth" | "accelerate" | "decelerate" | "pausemove" | "momentum" | "damping" | "bounce" | "elastic" | "step";
export const MCURVES: [MCurve, string][] = [["linear", "Linear"], ["smooth", "Smooth"], ["accelerate", "Accelerate"], ["decelerate", "Decelerate"], ["pausemove", "Pause and Move"], ["momentum", "Gain momentum before Move"], ["damping", "Damping"], ["bounce", "End in a Bounce"], ["elastic", "Elastic End"], ["step", "Step"]];
export type MAlign = "off" | "feet" | "hip";
export type MSrc = { kind: "lib2d"; id: string; pose?: 1; name?: string } | { kind: "lib"; id: string; d3?: boolean } | { kind: "bvh"; id: string; name: string } | { kind: "collect" } | { kind: "my"; id: string; name: string } | { kind: "pilot" };      // my = a saved ★ My 3D motion (3D-9); pilot = a 🕹 Motion Pilot take (MP-1)
export const baked = (c: { src: MSrc }) => c.src.kind === "lib" || c.src.kind === "bvh";      // made from a 3D motion (it opens in Import 3D Motion)
export interface MClip {
  id: string; char: Id; name: string; at: number;
  off: number; len: number; full: number; u0?: number; speed?: number; loop?: number;      // trim in (own frames), frames used, baked length; play window
  keys: Record<string, Key[]>;      // own keys (t.x / t.y = move from its start, t.sx / t.sy = size factor)
  pre?: Record<string, number>; t0?: { x: number; y: number; sx: number; sy: number };      // the character before the clip (pose, place)
  src: MSrc; o?: import("./motion3d").M3Opts;      // what it was made from + the Import 3D Motion settings (to open it again)
  blendIn?: number; curve?: MCurve; strength?: number;      // join with the clip before
  tw?: MCurve; tws?: number;      // Time Warp (Cartoon Animator): the clip's own time runs on this curve from its first to its last frame (linear / unset = even); tws = strength
  align?: MAlign; foot?: "auto" | "L" | "R"; ax?: number; ay?: number; av?: number;      // Align with previous + the worked-out offsets
  cam?: [number, number];      // the frames whose camera keys it wrote (Camera Tracking)
  pin?: 1;      // MP-1: a Motion Pilot take - its place (ax / ay) and size are its own (never re-aligned), it does not crossfade over an overlap
  pd?: 1;      // a pad of the 🎛 Puppet Stage: over a pilot take it brings its own view; the place stays the take's
  tk?: 1;      // MP-2: a Motion Pilot "Puppet Clip" - while it plays, the object's own transform keys (the take's keys) rule over every clip
  fb?: 1;      // 3D-B: on a free-bone character (its bones' props "@mod:<modifier>|p.r_<bone>", core/fbMotion.ts)
  // ---- Phase 0.6 blending (owner 2026-12-20 "a single motion layer with advanced motion blending options with every part") ----
  ex?: 1;      // fades are explicit (Blend in / Fade out only - an overlap does not fade by itself): every 0.6 clip
  fadeOut?: number;      // frames it fades back out to what is under it (then it does not hold its last pose)
  weight?: number; wk?: Key[];      // how much it shows (0..1) and keys of it (clip frames from its start)
  mode?: "add";      // Add on top: its change from its own first frame is added to what is under it (a nod over any walk)
  mask?: Record<string, number>;      // body-part mask: bone id / "@<part node>" / "_root" -> 0..1 (missing = 0); undefined = the whole body
  moff?: Record<string, number>;      // per part: its fades start this many frames later (the hand after the shoulder)
  rev?: 1; noTravel?: 1; rb?: "angle" | "arc" | "ik";      // ik = hands / feet travel in a straight line during a fade (core/anim.ts ikBlend)      // play backwards; no travel on the ground; turns blend by number or the shortest way round
  lo?: { loops?: number; speed?: number; travel?: boolean; exaggerate?: number; mirror?: boolean; u?: number; hold?: number };      // a library clip's settings (made again on Mirror)
}
export const FIX = "mfix.";
export const ADD = new Set(["t.x", "t.y"]), MUL = new Set(["t.sx", "t.sy"]), ACC = new Set(["t.x", "t.y", "rig.view"]);      // added to a base / size factor / adds up pass after pass
const TKP = new Set(["t.x", "t.y", "t.z", "t.rot", "t.sx", "t.sy", "rig.view"]);
// MP-2: a Puppet Clip's "tko.x" / "tko.y" = what a walk's own steps add on top of the take's Position keys (core/pilot.ts takeKeys)
export const TKO = "tko.";
export function takeOffset(list: MClip[], f: number, axis: "x" | "y"): number {
  for (const c of list) { const ks = c.keys[TKO + axis]; if (!c.tk || !ks || f < c.at || f >= mend(c)) continue; const o = ownAt(c, f); if (o) return kv(ks, o[0]); }
  return 0;
}
export const mclipsOf = (s: Scene, char?: Id): MClip[] => ((s.anim as { mclips?: MClip[] } | undefined)?.mclips ?? []).filter((c) => !char || c.char === char);
export const putMClips = (s: Scene, list: MClip[]): Scene => ({ ...s, anim: { ...(s.anim ?? { fps: 24, frames: 120, tracks: {} }), mclips: list } as typeof s.anim });
export const mdur = (c: MClip) => Math.max(1, Math.round((c.len * (c.loop ?? 1)) / (c.speed ?? 1)));
export const mend = (c: MClip) => c.at + mdur(c);
let seq = 0; export const newMClipId = () => "mc" + Date.now().toString(36) + (seq++).toString(36);
export const setMClip = (s: Scene, id: string, p: Partial<MClip>) => putMClips(s, mclipsOf(s).map((c) => (c.id === id ? { ...c, ...p } : c)));
export const removeMClip = (s: Scene, id: string) => putMClips(s, mclipsOf(s).filter((c) => c.id !== id));
export const byTime = (l: MClip[]) => [...l].sort((a, b) => a.at - b.at);
// own time at a timeline frame (null = outside the clip): [own frame, pass]
export function ownAt(c: MClip, f: number): [number, number] | null {
  if (f < c.at || f >= mend(c)) return null;
  let u = (c.u0 ?? 0) + (f - c.at) * (c.speed ?? 1); const L = Math.max(1e-6, c.len);
  if (c.tw && c.tw !== "linear") { const n = mend(c) - 1 - c.at; if (n > 0) { const tot = n * (c.speed ?? 1); u = (c.u0 ?? 0) + Math.max(0, Math.min(1, curveAt((f - c.at) / n, c.tw, c.tws ?? 0.5))) * tot; } }      // Time Warp: the first and the last frame stay where they are
  const k = Math.floor(u / L + 1e-9);
  const r: [number, number] = k > 0 && u - k * L < 1e-9 ? [c.off + L, k - 1] : [c.off + Math.min(L, Math.max(0, u - k * L)), k];      // the seam between passes: the pass that ends (as one long bake has it)
  if (c.rev) r[0] = c.off + L - (r[0] - c.off);      // 0.6 Reverse
  return r;
}
const kv = (ks: Key[] | undefined, f: number) => (ks?.length ? Number(valueAt(ks, f) ?? 0) : 0);
// the clip's own value of p at timeline frame f (outside: its first / last frame); base = the character's own place / size there
export function clipValue(c: MClip, p: string, f: number, base: number): number {
  const ks = c.keys[p]; if (!ks) return base;
  let o = ownAt(c, f); if (!o) o = f < c.at ? ownAt(c, c.at)! : ownAt(c, mend(c) - 1)!;
  const [lf, k] = o;
  if (MUL.has(p) && c.pin) return base * kv(ks, lf);      // a pilot take: the size it recorded (a flip = a negative factor)
  if (MUL.has(p)) { const a = kv(ks, c.off), b = kv(ks, c.off + c.len), g = Math.abs(a) > 1e-9 ? b / a : 1; return base * (kv(ks, lf) / (Math.abs(a) > 1e-9 ? a : 1)) * Math.pow(g, k); }
  const v = kv(ks, lf), acc = ACC.has(p) ? kv(ks, c.off + c.len) - kv(ks, c.off) : 0;
  if (ADD.has(p) && c.noTravel) return base + (c.ax !== undefined && p === "t.x" ? c.ax : 0) + (c.ay !== undefined && p === "t.y" ? c.ay : 0);      // 0.6 No travel
  if (ADD.has(p)) return base + (c.ax !== undefined && p === "t.x" ? c.ax : 0) + (c.ay !== undefined && p === "t.y" ? c.ay : 0) + v - kv(ks, c.off) + acc * k;
  if (p === "rig.view") { const pk = c.o?.pk; const pd = pk?.length ? Number(valueAt(pk, c.off + c.len)) - Number(valueAt(pk, c.off)) : 0; return v + (acc - pd) * k + (c.av ?? 0); }      // 3D-9: a pass carries on the body's turn, not the projection keys' turn
  if (p.startsWith("rig.v.") && c.o?.head !== undefined) return v * c.o.head;      // the head's own turn, stronger or off (core/headRow.ts)
  return v;
}
// CTA transition curves (0..1 -> 0..1); strength 0..1 makes Accelerate / Decelerate / Smooth / Pause and Move stronger
export function curveAt(t0: number, c: MCurve = "smooth", st = 0.5): number {
  const t = Math.max(0, Math.min(1, t0)), e = 1 + 3 * Math.max(0, Math.min(1, st));
  switch (c) {
    case "linear": return t;
    case "accelerate": return Math.pow(t, e);
    case "decelerate": return 1 - Math.pow(1 - t, e);
    case "pausemove": return t < 0.5 ? 0.5 * Math.pow(2 * t, e + 1) * 0.2 : 0.1 + 0.9 * (1 - Math.pow(1 - (t - 0.5) * 2, e));
    case "momentum": return t * t * ((2.2 + 1) * t - 2.2);      // a little back first
    case "damping": return 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.5);
    case "bounce": { const n = 7.5625, d = 2.75; let x = t; if (x < 1 / d) return n * x * x; if (x < 2 / d) { x -= 1.5 / d; return n * x * x + 0.75; } if (x < 2.5 / d) { x -= 2.25 / d; return n * x * x + 0.9375; } x -= 2.625 / d; return n * x * x + 0.984375; }
    case "elastic": return t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    case "step": return t < 1 ? 0 : 1;
    default: { const k = 0.5 + st; const a = Math.pow(t, 1 + k), b = Math.pow(1 - t, 1 + k); return a / (a + b); }      // smooth: slow - fast - slow
  }
}
// the fade-in length: its Blend in, or the overlap with an older clip still playing when it starts (the longer)
export function mfadeIn(list: MClip[], i: number): number {
  const c = list[i]; let n = c.blendIn ?? 0;
  if (c.ex) return Math.min(n, mdur(c));      // 0.6: only its own Blend in
  if (!c.pin) for (let j = 0; j < i; j++) { const o = list[j]; if (o.at < c.at && mend(o) > c.at) n = Math.max(n, Math.min(mend(o), mend(c)) - c.at); }
  return Math.min(n, mdur(c));
}
export const mweight = (list: MClip[], i: number, f: number) => { const fi = mfadeIn(list, i), c = list[i]; return fi > 0 ? curveAt((f - c.at + 1) / (fi + 1), c.curve, c.strength) : 1; };
// ---- 0.6 ----
export const layered = (c: MClip) => !!(c.mask || c.mode === "add");
export const mfadeOut = (c: MClip) => Math.min(Math.max(0, Math.round(c.fadeOut ?? 0)), mdur(c));
// does a clip keep its last pose after it ends (a whole-body clip with no fade out, as Cartoon Animator)
export const holds = (c: MClip) => !c.ex || (!mfadeOut(c) && !layered(c));
// the mask key of a value: its bone ("rig.r.<bone>" ...), its part ("rig.fc.<part>.<finger>", "rig.p.<part>" ...) or "_root" (place, turn, body)
const BONE_P = /^rig\.(r|f|z|v|mx|my|ls|bs)\.(.+)$/, PART_P = /^rig\.(fc|hf|p|s|x|a|t)\.([^.]+)/;
export function maskKey(p: string): string { const b = BONE_P.exec(p); if (b) return b[2]; const q = PART_P.exec(p); if (q) return "@" + q[2]; return "_root"; }
// how much clip i shows at f (fades in / out, weight, its weight keys); f = the frame on the timeline (a part's offset already taken off)
export function clipWeight(list: MClip[], i: number, f: number): number {
  const c = list[i]; if (f < c.at || f >= mend(c) + (c.moff ? Math.max(0, ...Object.values(c.moff)) : 0)) return 0;
  const fi = mfadeIn(list, i), fo = mfadeOut(c), e = mend(c);
  let w = fi > 0 ? curveAt((f - c.at + 1) / (fi + 1), c.curve, c.strength) : 1;
  if (fo > 0) w *= f >= e ? 0 : curveAt((e - f) / (fo + 1), c.curve, c.strength);
  w *= c.weight ?? 1;
  if (c.wk?.length) w *= Math.max(0, Math.min(1, Number(valueAt(c.wk, f - c.at) ?? 1)));
  return Math.max(0, Math.min(1, w));
}
const ANG = /^rig\.(r|f|view|hx|hy|pitch)\b/;
const mix = (p: string, a: number, b: number, w: number, rb?: "angle" | "arc" | "ik") => (rb !== "angle" && rb !== undefined && ANG.test(p) ? a + ((((b - a) % 360) + 540) % 360 - 180) * w : a + (b - a) * w);
export const drivenProps = (list: MClip[]) => [...new Set(list.flatMap((c) => Object.keys(c.keys)))];
// is a clip of these playing at f
export const playing = (list: MClip[], f: number) => list.some((c) => f >= c.at && f < mend(c));
// the values a character's clips give at frame f (tracks = its own keys; fixes = add the mfix keys where a clip plays)
export function mclipVals(list0: MClip[], f: number, tracks: Record<string, Key[]> | undefined, fixes = true): Record<string, number> {
  const out: Record<string, number> = {}; if (!list0.length) return out;
  const list = byTime(list0), first = list[0], inside = playing(list, f);
  for (const p of new Set(drivenProps(list).map((q) => (q.startsWith(TKO) ? "t." + q.slice(TKO.length) : q)))) {      // a walk's stride correction (tko.x) plays on its Position X row
    const own = tracks?.[p]?.length ? tracks[p] : null, addP = ADD.has(p) || MUL.has(p);
    const t0 = first.t0, b0 = p === "t.x" ? t0?.x ?? 0 : p === "t.y" ? t0?.y ?? 0 : p === "t.sx" ? t0?.sx ?? 1 : p === "t.sy" ? t0?.sy ?? 1 : 0, baseOf = () => b0;      // the place on the ground: where it stood when the first clip was made
    if (p.startsWith("rig.p.")) {      // a hand drawing switches: a key of yours rules from its frame on (-1 = the clip's again), else the clip that plays (or played last) says which
      const mine = own && own[0].f <= f && kv(own, f) >= 0, c = [...list].reverse().find((q) => q.keys[p] && f >= q.at) ?? null; out[p] = mine ? kv(own, f) : c ? clipValue(c, p, Math.min(f, mend(c) - 1), 0) : first.pre?.[p] ?? 0; continue;
    }
    let v: number | undefined;
    if (own) v = kv(own, f);      // its own keys (outside the clips they rule; a clip fades in over them)
    else if (addP) v = b0;
    else if (f < first.at) v = first.pre?.[p];
    let lastEnd = -Infinity; const mk = maskKey(p);
    const plays = (c: MClip) => { const o = c.moff?.[mk] ?? 0; return f >= c.at + o && (f < mend(c) || (o > 0 && f < mend(c) + o && c.ex && (!!c.fadeOut || layered(c)))); };
    list.forEach((c, i) => {
      if (!c.keys[p]) return; const base = addP ? baseOf() : 0, mw = c.mask ? c.mask[mk] ?? 0 : 1; if (mw <= 0) return;
      const o = c.moff?.[mk] ?? 0;
      if (c.ex) {      // 0.6 clips: weight (fades, mask, weight keys), Replace / Add, the turn blend
        if (plays(c)) { const w = clipWeight(list, i, f - o) * mw, cv = clipValue(c, p, Math.min(f, mend(c) - 1), base); if (w <= 0) return;
          if (c.mode === "add") { const ref = clipValue(c, p, c.at, base); v = (v ?? (addP ? base : 0)) + (cv - ref) * w; }
          else v = v === undefined ? cv : mix(p, v, cv, w, c.rb); }
        else if (holds(c) && f >= mend(c) && mend(c) > lastEnd && (!own || own[own.length - 1].f < mend(c)) && !list.some((q) => q !== c && q.keys[p] && f >= q.at && f < mend(q))) { v = clipValue(c, p, mend(c) - 1, base); lastEnd = mend(c); }
        else if (f < c.at && v === undefined && holds(c)) v = clipValue(c, p, c.at, base);
        return;
      }
      if (f >= c.at && f < mend(c)) { const cv = clipValue(c, p, f, base), w = mweight(list, i, f); v = v === undefined ? cv : v + (cv - v) * w; }
      else if (f >= mend(c) && mend(c) > lastEnd && (!own || own[own.length - 1].f < mend(c))) { v = clipValue(c, p, mend(c) - 1, base); lastEnd = mend(c); }      // holding its last pose / place
      else if (f < c.at && v === undefined) v = clipValue(c, p, c.at, base);
    });
    if (own && TKP.has(p) && !(p === "rig.view" && list.some((c) => c.pd && c.keys[p] && plays(c))) && list.some((c) => c.tk && f >= c.at && f < mend(c))) v = kv(own, f) + (p === "t.x" ? takeOffset(list, f, "x") : p === "t.y" ? takeOffset(list, f, "y") : 0);      // MP-2: under a Puppet Clip the take's own transform keys rule (+ a walk's own steps)
    if (v === undefined) continue;
    if (fixes && inside) { const fx = tracks?.[FIX + p]; if (fx?.length) v += kv(fx, f); }
    out[p] = v;
  }
  return out;
}
// the keyable 3D camera (rig.m3cam keys): a clip made at projection P is seen from the keyed angle instead (multi-angle on one character)
export function camTurn(list: MClip[], f: number, camKeys: Key[] | undefined): number {
  if (!camKeys?.length) return 0; const c = byTime(list).filter((q) => q.at <= f).pop() ?? list[0]; if (!c?.o) return 0;
  const d = kv(camKeys, f) - c.o.proj; return c.o.flip ? -d : d;
}
// ---- plain edits (no posing needed) ----
// Break at the playhead: two clips playing on as before (nothing is lost: the parts keep the whole motion, drag an edge back out)
export function breakMClip(s: Scene, id: string, f: number): Scene {
  const c = mclipsOf(s).find((q) => q.id === id); if (!c || f <= c.at || f >= mend(c)) return s;
  const sp = c.speed ?? 1, du = (f - c.at) * sp, L = Math.max(1e-6, c.len), all = c.loop ?? 1;
  const A: MClip = { ...c, loop: du / L, tw: undefined, tws: undefined }, B: MClip = { ...c, tw: undefined, tws: undefined, id: newMClipId(), name: c.name.replace(/ \(\d+\)$/, "") + " (2)", at: f, u0: (c.u0 ?? 0) + du, loop: all - du / L, blendIn: undefined, align: "off", ax: c.ax, ay: c.ay, av: c.av, cam: undefined };
  return putMClips(s, mclipsOf(s).flatMap((q) => (q.id === id ? [A, B] : [q])));
}
// drag the right edge: loop (more / fewer passes, any frame) or speed (the same passes in fewer / more frames); left edge = trim the start
export function edgeMClip(c: MClip, mode: "loop" | "speed" | "left", d: number, base: MClip = c): Partial<MClip> {
  const sp = base.speed ?? 1, L = Math.max(1e-6, base.len), n0 = mdur(base);
  if (mode === "left") { const dd = Math.max(-base.at, Math.min(n0 - 1, Math.round(d))); return { at: base.at + dd, u0: Math.max(0, (base.u0 ?? 0) + dd * sp), loop: Math.max(1 / L, (base.loop ?? 1) - (dd * sp) / L) }; }
  const nd = Math.max(1, n0 + Math.round(d));
  return mode === "loop" ? { loop: Math.max(1 / L, (nd * sp) / L) } : { speed: Math.max(0.1, Math.min(10, (L * (base.loop ?? 1)) / nd)) };
}
/** How far a fix reaches: "on" = from this frame on (until you end it), "here" = only about this frame. It comes in over `ease` frames, so nothing jumps
 *  (owner 2026-12-31: "stop at the frame the issue starts, change the position or flip it, and the changes record on the motion layer"). */
export const fixReach: { mode: "on" | "here"; ease: number } = { mode: "on", ease: 4 };
/** one value's fix keys after a change to `nv` at frame f: where nothing was fixed yet it starts at f, not at the clip's start */
export function fixKeysAt(old: Key[] | undefined, f: number, nv: number, from: number, to: number): { f: number; v: number }[] {
  const ks = old ?? [], at = (x: number) => kv(ks, x), out: { f: number; v: number }[] = [], e = fixReach.ease, a = Math.max(from, f - e), was = at(f), running = Math.abs(was) > 1e-6 && !ks.some((k) => k.f === f), b = f + e;
  if (f > from && (!running || fixReach.mode === "here") && !ks.some((k) => k.f >= a && k.f < f)) out.push({ f: a, v: at(a) });      // (a fix that is on already changes from its last key to this one)
  out.push({ f, v: nv }); if (fixReach.mode === "here" && b < to && !ks.some((k) => k.f > f && k.f <= b)) out.push({ f: b, v: at(b) }); return out;
}
/** end every fix at f: held until just before, then the clip as it is */
export const fixEndKeys = (old: Key[], f: number, from: number): { f: number; v: number }[] => { const a = Math.max(from, f - fixReach.ease), v = kv(old, a); return [...(Math.abs(v) > 1e-6 && a < f && !old.some((k) => k.f >= a && k.f < f) ? [{ f: a, v }] : []), { f, v: 0 }]; };
/** the switches of a character that are on the motion layer too: flip, layer order, another drawing, a part moved on its own */
export const fixSwitch = (p: string) => /^rig\.(x|p|t|mx|my|bs|ls|fy|fd)\./.test(p) || p === "rig.lay";
// fix keys: the frames with a fix (any mfix prop) on a character, and whether all its values there are 0 ("back to the clip")
export function fixFrames(tracks: Record<string, Key[]> | undefined): { f: number; zero: boolean }[] {
  const by = new Map<number, boolean>();
  for (const [p, ks] of Object.entries(tracks ?? {})) if (p.startsWith(FIX)) { for (const k of ks) by.set(k.f, (by.get(k.f) ?? true) && Math.abs(Number(k.v)) < 1e-6); } else if (fixSwitch(p)) for (const k of ks) if (k.f > 0) by.set(k.f, (by.get(k.f) ?? true) && (k.v === "" || k.v === -1 || Number(k.v) === (/\.(w|h)$|^rig\.(bs|ls)\./.test(p) ? 1 : 0)));
  return [...by].map(([f, zero]) => ({ f, zero })).sort((a, b) => a.f - b.f);
}
// what the character's clips give at f WITHOUT the fixes (null = no clip plays there): a pose made there is stored as the difference
// from this (a fix on top) - the same value however often it is keyed (auto-key, Motion record, Key it at the playhead)
export function clipBase(s: Scene, char: Id, f: number): Record<string, number> | null {
  const list = mclipsOf(s, char); if (!playing(list, f)) return null;
  const v = mclipVals(list, f, s.anim?.tracks[char], false), ct = camTurn(list, f, s.anim?.tracks[char]?.["rig.m3cam"]); if (ct && v["rig.view"] !== undefined) v["rig.view"] += ct;
  return v;
}
