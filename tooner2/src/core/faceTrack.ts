// D3b Webcam face tracking: what the tracker reads (MediaPipe's 52 face values + the head's matrix) -> the character's own face sliders,
// the SAME values the Face Puppet and the Face Key Editor key (rig.hx / hy, rig.r.<head bone>, rig.e.<feature>.<expression>), so a take
// is an ordinary facial clip. Steps per camera frame: neutral pose taken off -> smoothing (One Euro: calm when still, quick when you
// move) -> dead zone -> strength per feature -> values. No camera and no UI in here (tests: tests/unit/faceTrack.test.ts).
import type { Id, Scene, SceneNode } from "./types";
import { rigOf, setRig } from "./rig";
import { valueAt, type Key } from "./anim";
import { headBoneOf } from "./faceKeys";
import { clipVals, fclipsOf, type FClip } from "./faceClips";
import { autoAngles, boxInParent } from "./head360";
import { mouthSwaps } from "./faceMouths";
import { expList, featureLayer, fxOf, propOf, type Exp, type FFeat } from "./faceSetup";

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export type WF = "turn" | "nod" | "tilt" | "brows" | "look" | "blink" | "lids" | "jaw" | "mouth" | "nose";
export const WFEATS: WF[] = ["turn", "nod", "tilt", "brows", "look", "blink", "lids", "jaw", "mouth", "nose"];
export const WF_LABEL: Record<WF, string> = { turn: "Head turn", nod: "Head nod", tilt: "Head tilt", brows: "Brows", look: "Eyes (look)", blink: "Blink", lids: "Wide / squint", jaw: "Mouth open", mouth: "Mouth shape", nose: "Nose" };

// ---- what the tracker gives ----
export interface Raw { yaw: number; pitch: number; roll: number; bs: Record<string, number> }      // degrees as the camera sees it: yaw + = to the picture's right, pitch + = up, roll + = the head's top leans to the picture's left
// the head's 4×4 matrix (column by column; x right, y up, z towards the camera)
export function rawOf(bs: Record<string, number>, m: ArrayLike<number> | null): Raw {
  if (!m || m.length < 12) return { yaw: 0, pitch: 0, roll: 0, bs };
  const n = Math.hypot(m[8], m[9], m[10]) || 1, D = 180 / Math.PI;
  return { yaw: Math.atan2(m[8], m[10]) * D, pitch: Math.asin(clamp(m[9] / n, -1, 1)) * D, roll: Math.atan2(m[1], m[5]) * D, bs };
}
// ☺ Set neutral: the average of what was read while you held your resting face
export function neutralOf(list: Raw[]): Raw | null {
  if (!list.length) return null; const bs: Record<string, number> = {}, av = (f: (r: Raw) => number) => list.reduce((a, r) => a + f(r), 0) / list.length;
  for (const k of Object.keys(list[0].bs)) bs[k] = +av((r) => r.bs[k] ?? 0).toFixed(4);
  return { yaw: +av((r) => r.yaw).toFixed(2), pitch: +av((r) => r.pitch).toFixed(2), roll: +av((r) => r.roll).toFixed(2), bs };
}

// ---- settings (saved as a profile) ----
export interface WSet { on: Record<WF, boolean>; k: Record<WF, number>; mirror: boolean; smooth: number; dead: number; neutral: Raw | null }      // k = strength (1 = as you do it), smooth / dead 0..1
const all = <T>(v: T) => Object.fromEntries(WFEATS.map((f) => [f, v])) as Record<WF, T>;
export const defaultSet = (): WSet => ({ on: all(true), k: all(1), mirror: true, smooth: 0.4, dead: 0.05, neutral: null });
// a saved profile read back (missing or broken values = the defaults)
export function cleanSet(d: unknown): WSet {
  const o = (d && typeof d === "object" ? d : {}) as Partial<WSet>, z = defaultSet(), num = (v: unknown, a: number, b: number, q: number) => (typeof v === "number" && isFinite(v) ? clamp(v, a, b) : q), n = o.neutral;
  for (const f of WFEATS) { z.on[f] = typeof o.on?.[f] === "boolean" ? o.on[f] : true; z.k[f] = num(o.k?.[f], 0, 3, 1); }
  return { ...z, mirror: typeof o.mirror === "boolean" ? o.mirror : true, smooth: num(o.smooth, 0, 1, z.smooth), dead: num(o.dead, 0, 0.4, z.dead), neutral: n && typeof n.yaw === "number" && typeof n.pitch === "number" && typeof n.roll === "number" && n.bs ? n : null };
}

// ---- tracker values -> channels on the SCREEN's sides (l / r = left / right in the picture you look at; Mirror = like a mirror) ----
// head in 1 = 30 degrees; look x + = right, y + = up; brow: up, in (inner end up), down; everything else 0..1
export interface Chan { turn: number; nod: number; tilt: number; upL: number; upR: number; inn: number; downL: number; downR: number; lookX: number; lookY: number; blinkL: number; blinkR: number; wideL: number; wideR: number; sqL: number; sqR: number; jaw: number; smile: number; frown: number; pucker: number; wide: number; press: number; sneerL: number; sneerR: number; nose: number }
export const CHANS = ["turn", "nod", "tilt", "upL", "upR", "inn", "downL", "downR", "lookX", "lookY", "blinkL", "blinkR", "wideL", "wideR", "sqL", "sqR", "jaw", "smile", "frown", "pucker", "wide", "press", "sneerL", "sneerR", "nose"] as const;
const SIGNED = new Set<keyof Chan>(["turn", "nod", "tilt", "lookX", "lookY"]);
const HEAD_DEG = 30;
export function chanOf(raw: Raw, neutral: Raw | null, mirror: boolean): Chan {
  const n = neutral?.bs ?? {}, S = mirror ? -1 : 1;
  // a value above the resting face, stretched so its usual top (what a real face reaches) = 1
  const b = (k: string, top: number) => { const n0 = n[k] ?? 0; return clamp(((raw.bs[k] ?? 0) - n0) / Math.max(0.3 * top, top - n0)); };
  // the person's own left is on the picture's left in a mirror, on its right without
  const L = mirror ? "Left" : "Right", R = mirror ? "Right" : "Left";
  const d = (k: string) => (raw.bs[k] ?? 0) - (n[k] ?? 0);
  const ownLeft = (d("eyeLookOutLeft") + d("eyeLookInRight") - d("eyeLookInLeft") - d("eyeLookOutRight")) / 2;
  const up = (d("eyeLookUpLeft") + d("eyeLookUpRight") - d("eyeLookDownLeft") - d("eyeLookDownRight")) / 2, down = clamp((d("eyeLookDownLeft") + d("eyeLookDownRight")) / 2);
  // looking down lowers the lids too (not a blink), and closed eyes read as looking down (not a look): the lids nearly shut = a blink
  const shut = (v: number) => { const t = clamp((v - 0.45) / 0.3); return t * t * (3 - 2 * t); }, bl = (s: string) => { const v = b("eyeBlink" + s, 0.65); return clamp(v - 0.45 * down * (1 - shut(v))); };
  const open = 1 - Math.min(bl("Left"), bl("Right"));
  const two = (k: string, top: number) => (b(k + "Left", top) + b(k + "Right", top)) / 2;
  return { turn: (S * (raw.yaw - (neutral?.yaw ?? 0))) / HEAD_DEG, nod: (raw.pitch - (neutral?.pitch ?? 0)) / HEAD_DEG, tilt: (S * (raw.roll - (neutral?.roll ?? 0))) / HEAD_DEG,
    upL: b("browOuterUp" + L, 0.8), upR: b("browOuterUp" + R, 0.8), inn: b("browInnerUp", 0.8), downL: b("browDown" + L, 0.7), downR: b("browDown" + R, 0.7),
    lookX: clamp(S * ownLeft * 1.5, -1, 1), lookY: clamp(up * 1.5, -1, 1) * (up < 0 ? open : 1), blinkL: bl(L), blinkR: bl(R), wideL: b("eyeWide" + L, 0.5), wideR: b("eyeWide" + R, 0.5), sqL: b("eyeSquint" + L, 0.8), sqR: b("eyeSquint" + R, 0.8),
    jaw: b("jawOpen", 0.6), smile: two("mouthSmile", 0.8), frown: two("mouthFrown", 0.45), pucker: Math.max(b("mouthPucker", 0.95), b("mouthFunnel", 0.6)), wide: two("mouthStretch", 0.6), press: Math.max(two("mouthPress", 0.6), Math.min(b("mouthRollLower", 0.6), b("mouthRollUpper", 0.6))),
    sneerL: b("mouthUpperUp" + L, 0.7), sneerR: b("mouthUpperUp" + R, 0.7), nose: two("noseSneer", 0.5) };
}

// ---- smoothing (One Euro filter, Casiez 2012) + dead zone ----
interface F1 { x: number; dx: number }
const alpha = (cut: number, dt: number) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
export function euro(st: F1 | undefined, x: number, dt: number, min: number, beta: number): F1 {
  if (!st) return { x, dx: 0 }; const dx = st.dx + alpha(1, dt) * ((x - st.x) / dt - st.dx);
  return { x: st.x + alpha(min + beta * Math.abs(dx), dt) * (x - st.x), dx };
}
export const deadZone = (v: number, d: number) => (Math.abs(v) <= d ? 0 : (Math.sign(v) * (Math.abs(v) - d)) / (1 - d));

export interface DriveState { f: Partial<Record<keyof Chan, F1>>; at: number; mouth: string }
export const newDrive = (): DriveState => ({ f: {}, at: -1, mouth: "" });
// one camera frame at time t (seconds): the calm channels; st keeps the filters
export function step(st: DriveState, raw: Raw, set: WSet, t: number): Chan {
  const c = chanOf(raw, set.neutral, set.mirror), dt = st.at < 0 ? 1 / 30 : clamp(t - st.at, 1 / 240, 0.25); st.at = t;
  for (const k of CHANS) {
    if (set.smooth > 0) { const eye = k === "blinkL" || k === "blinkR", min = (eye ? 6 : 0) + 0.7 + 9 * (1 - set.smooth) ** 2; const f = euro(st.f[k], c[k], dt, min, eye ? 6 : 2.5 * (1.2 - set.smooth)); st.f[k] = f; c[k] = f.x; }      // a blink is over in 0.15 s: it is barely smoothed
    else st.f[k] = { x: c[k], dx: 0 };
    c[k] = deadZone(c[k], set.dead); if (!SIGNED.has(k)) c[k] = clamp(c[k]);
  }
  return c;
}

// the live meter of a feature, -1..1 (turn / nod / tilt / brows / look both ways) or 0..1, before its strength
export function meterOf(f: WF, c: Chan): number {
  switch (f) {
    case "turn": return clamp(c.turn, -1, 1); case "nod": return clamp(c.nod, -1, 1); case "tilt": return clamp(-c.tilt, -1, 1);
    case "brows": return clamp(Math.max(c.upL, c.upR, c.inn) - Math.max(c.downL, c.downR), -1, 1);
    case "look": return Math.abs(c.lookX) >= Math.abs(c.lookY) ? c.lookX : c.lookY;
    case "blink": return Math.max(c.blinkL, c.blinkR); case "lids": return clamp(Math.max(c.wideL, c.wideR) - Math.max(c.sqL, c.sqR), -1, 1);
    case "jaw": return c.jaw; case "mouth": return Math.max(c.smile, c.frown, c.pucker, c.wide, c.press); case "nose": return c.nose;
  }
}
export const TWO_WAY = new Set<WF>(["turn", "nod", "tilt", "brows", "look", "lids"]);

// ---- a Sprite Mode mouth swaps drawings: ONE mouth is picked (the clear winner; the one showing is kept until another is clearly better) ----
export function pickMouth(q: { jaw: number; smile: number; frown: number; pucker: number; wide: number; press: number; sneerL: number; sneerR: number }, prev: string, has: (e: string) => boolean): string {
  const s: Record<string, number> = {
    "": 0.34, Smile: q.smile * (1 - q.jaw), "Smile Open": q.smile > 0.25 && q.jaw > 0.2 ? (q.smile + q.jaw) * 0.65 : 0, Open: q.jaw * (1 - 0.6 * q.smile) * (1 - 0.6 * q.pucker),
    O: q.pucker > 0.2 && q.jaw > 0.2 ? (q.pucker + q.jaw) * 0.65 : 0, U: q.pucker * (1 - q.jaw), EE: q.wide * 0.9 * (1 - 0.5 * q.smile), Frown: q.frown * (1 - q.jaw), BMP: q.press * 0.8 * (1 - q.jaw) * (1 - q.smile), "Sneer L": (q.sneerL - q.sneerR) * 0.9, "Sneer R": (q.sneerR - q.sneerL) * 0.9 };
  let best = "", bv = -1; for (const [e, v0] of Object.entries(s)) { if (e && !has(e)) continue; const v = v0 + (e === prev ? 0.12 : 0); if (v > bv) { bv = v; best = e; } }
  return best;
}
const MOUTHS = ["Open", "Smile", "Smile Open", "Frown", "Pucker", "Wide", "Narrow", "Sneer L", "Sneer R", "O", "U", "EE", "BMP"];

// ---- channels -> the character's values: every value of the features that are ON (0 too, so a recording keys them all) ----
export function faceVals(s: Scene, charId: Id, c: Chan, set: WSet, st: DriveState): Record<string, number> {
  const r = rigOf(s.nodes[charId]), fx = fxOf(s, charId), out: Record<string, number> = {}; if (!r) return out;
  const on = (f: WF) => set.on[f], K = (f: WF) => set.k[f], has = (f: FFeat, e: string) => !!fx?.exp[f]?.[e];
  const put = (f: FFeat, e: string, v: number) => { if (has(f, e)) out[propOf(f, e)] = +clamp(v, 0, 1.5).toFixed(4); };
  // the head: your degrees = the character's degrees at strength 100 %
  if (r.h360) { const deg = (sign: number, i: 0 | 1) => Math.abs(autoAngles(r.h360!, i ? 0 : sign, i ? sign : 0)[i]) || 30;
    if (on("turn")) out["rig.hx"] = +clamp((c.turn * HEAD_DEG * K("turn")) / deg(c.turn < 0 ? -1 : 1, 0), -1, 1).toFixed(4);
    if (on("nod")) out["rig.hy"] = +clamp((c.nod * HEAD_DEG * K("nod")) / deg(c.nod < 0 ? -1 : 1, 1), -1, 1).toFixed(4); }
  const hb = headBoneOf(s, charId); if (hb && on("tilt")) out["rig.r." + hb] = +clamp(-c.tilt * HEAD_DEG * K("tilt"), -45, 45).toFixed(3);
  for (const sd of ["L", "R"] as const) { const v = (k: string) => c[(k + sd) as keyof Chan];
    if (on("brows")) { const k = K("brows"), f = ("brow" + sd) as FFeat, up = v("up"), dn = v("down") * (1 - 0.7 * up); put(f, "Raise", up * k); put(f, "Inner Up", Math.max(0, c.inn - up) * k); put(f, "Angry", dn * 0.75 * k); put(f, "Drop", dn * 0.4 * k); }
    const e = ("eye" + sd) as FFeat, blink = on("blink") ? clamp(v("blink") * K("blink")) : 0;
    if (on("blink")) put(e, "Blink", blink);
    if (on("lids")) { put(e, "Wide", v("wide") * (1 - blink) * K("lids")); put(e, "Squint", v("sq") * (1 - blink) * K("lids")); }      // a closed eye is not squinted too (the lids would cross)
    if (on("look")) { const k = K("look"), i = ("iris" + sd) as FFeat; put(i, "Look Left", Math.max(0, -c.lookX) * k); put(i, "Look Right", Math.max(0, c.lookX) * k); put(i, "Look Up", Math.max(0, c.lookY) * k); put(i, "Look Down", Math.max(0, -c.lookY) * k); }
  }
  if (on("nose")) put("nose", "Wrinkle", c.nose * K("nose"));
  if (on("jaw") || on("mouth")) {
    const j = on("jaw") ? c.jaw * K("jaw") : 0, m = on("mouth") ? K("mouth") : 0, q = { jaw: j, smile: c.smile * m, frown: c.frown * m, pucker: c.pucker * m, wide: c.wide * m, press: c.press * m, sneerL: c.sneerL * m, sneerR: c.sneerR * m };
    if (mouthSwaps(s, charId)) {
      const avail = (e: string) => has("mouth", e) && (on("mouth") || e === "Open"), w = (st.mouth = pickMouth(q, st.mouth, avail));
      for (const e of MOUTHS) if (avail(e)) put("mouth", e, e === w ? (e === "Smile" || e === "Smile Open" ? clamp(0.55 + 0.5 * q.smile, 0.55, 1.1) : 1) : 0);
    } else {
      if (on("jaw")) put("mouth", "Open", j);
      if (on("mouth")) { put("mouth", "Smile", q.smile); put("mouth", "Frown", q.frown * (1 - clamp(q.smile))); put("mouth", "Pucker", q.pucker); put("mouth", "Wide", q.wide); put("mouth", "Narrow", q.press * 0.6 * (1 - clamp(j))); put("mouth", "Sneer L", Math.max(0, q.sneerL - q.sneerR)); put("mouth", "Sneer R", Math.max(0, q.sneerR - q.sneerL)); }
    }
  }
  return out;
}

// ---- recording ----
// Blend on the next take: on top of what the character already does at frame f - its keys AND its facial clips (head added, sliders added and capped)
export function blendOver(s: Scene, charId: Id, f: number, vals: Record<string, number>): Record<string, number> {
  const tr = s.anim?.tracks[charId], cl = clipVals(fclipsOf(s, charId), f, tr), out: Record<string, number> = {};
  for (const [p, v] of Object.entries(vals)) { const old = cl[p] ?? (tr?.[p]?.length ? Number(valueAt(tr[p], f) ?? 0) : 0); out[p] = p === "rig.hx" || p === "rig.hy" ? clamp(old + v, -1, 1) : p.startsWith("rig.r.") ? old + v : clamp(old + v, 0, 1.5); }
  return out;
}
// Reduce keys on a take: keys that the straight line between their neighbours gives anyway are dropped (tol in slider units; degrees × 30)
export function reduceClip(c: FClip, tol: number): FClip {
  if (tol <= 0) return c; const keys: Record<string, Key[]> = {};
  for (const [p, ks] of Object.entries(c.keys)) {
    const t = p.startsWith("rig.r.") ? tol * HEAD_DEG : tol, keep = new Set([0, ks.length - 1]);
    const go = (a: number, b: number) => { let w = -1, wd = t; for (let i = a + 1; i < b; i++) { const u = (ks[i].f - ks[a].f) / (ks[b].f - ks[a].f), d = Math.abs(Number(ks[i].v) - (Number(ks[a].v) + (Number(ks[b].v) - Number(ks[a].v)) * u)); if (d > wd) { wd = d; w = i; } } if (w >= 0) { keep.add(w); go(a, w); go(w, b); } };
    if (ks.length > 2) go(0, ks.length - 1); keys[p] = ks.filter((_, i) => keep.has(i));
  }
  return { ...c, keys };
}
export const keyCount = (c: FClip) => Object.values(c.keys).reduce((a, k) => a + k.length, 0);

// ---- Face Creator faces: their iris is drawn inside the eye layer (no layer of its own), so the look sliders did not exist on them. This
// adds Iris L / R › Look Left / Right / Up / Down / Small / Big that move the iris, pupil and shine inside the eye white (its mask stays). ----
export function ensureLook(s: Scene, charId: Id): Scene {
  const fx = fxOf(s, charId); if (!fx) return s; const add: Partial<Record<FFeat, Record<string, Exp>>> = {}, get = (id: Id) => s.nodes[id];
  for (const sd of ["L", "R"] as const) {
    const f = ("iris" + sd) as FFeat; if (fx.exp[f] || featureLayer(s, charId, f)) continue;
    const eye = featureLayer(s, charId, ("eye" + sd) as FFeat), E = eye && get(eye.id); if (!E || E.kind !== "group") continue;
    const g = E.children.map(get).find((n): n is SceneNode & { children: Id[] } => n?.kind === "group" && !!(n.extra as { mask?: { id: Id } } | undefined)?.mask), mk = g && get((g.extra as unknown as { mask: { id: Id } }).mask.id); if (!g || !mk) continue;
    const w = boxInParent(get, mk, mk.t); if (!w) continue; const W = w.x1 - w.x0, H = w.y1 - w.y0;
    // the iris parts = what is clearly narrower than the eye (the white's shade and the lid's shadow run its whole width)
    const ids = g.children.filter((c) => { const n = get(c), b = n && boxInParent(get, n, n.t); return !!b && b.x1 - b.x0 < 0.88 * W; }); if (!ids.length) continue;
    const ex = (xf: Exp["layers"][Id]["xf"]): Exp => ({ layers: Object.fromEntries(ids.map((i) => [i, { xf }])) });
    const all6: Record<string, Exp> = { "Look Left": ex({ x: -0.24 * W }), "Look Right": ex({ x: 0.24 * W }), "Look Up": ex({ y: -0.26 * H }), "Look Down": ex({ y: 0.26 * H }), Small: ex({ sx: 0.75, sy: 0.75 }), Big: ex({ sx: 1.25, sy: 1.25 }) };
    add[f] = Object.fromEntries(expList(fx, f).filter((e) => all6[e]).map((e) => [e, all6[e]]));
  }
  return Object.keys(add).length ? setRig(s, charId, (r) => ({ ...r, fx: { ...fx, exp: { ...fx.exp, ...add } } })) : s;
}
