// 3D-5 Bone hands (Cartoon Animator's 22-bone hands; mockup tests/browser/mockups-3d5-bonehands.html): a hand drawn by Tooner from
// 22 bones - 2 in the hand (wrist -> knuckles) + 4 in each finger and the thumb (the knuckle joint + 3 segments) - so fingers bend joint by
// joint and a hand closes smoothly. Three templates like CTA: Palm Front (palm toward the camera; "back" = the back of the hand), Palm Up
// and Palm Down (the hand from its edge, the palm on the up / down side). Finger curls are keys "rig.fc.<part>.<finger>" (0 straight ..
// 100 closed) that BLEND. This file only draws: in the hand's own frame (wrist at 0,0, the fingers along +x, the hand 1 long) mapped
// by the caller (rig.ts bonePass) onto the part. Pure maths, no scene.
import type { Paint } from "./types";

export const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;
export type Finger = (typeof FINGERS)[number];
// the keyed values: the 5 curls, spread (fingers fan out) and tu (the thumb raised: thumbs up), all 0..1
// j = one joint bent on its own (Ctrl + drag on the canvas): per finger 3 offsets (-1..1) added to its curl at joints 1, 2, 3 (knuckle -> tip);
// keys "rig.fc.<part>.<finger>.<1|2|3>" (-100..100, blending)
export type Joints = Partial<Record<Finger, [number, number, number]>>;
export type CurlVals = Record<Finger | "spread" | "tu", number>;
export type Curls = CurlVals & { j?: Joints };
const jc = (c: Curls, f: Finger, i: number) => Math.max(0, Math.min(1, c[f] + (c.j?.[f]?.[i] ?? 0)));
export const FC_KEYS = [...FINGERS, "spread", "tu"] as const;
export interface BoneHandOpts { size?: number; col?: [string, string, string] }      // size (1 = fitted to the hand's own drawing); skin, crease, cuff
export const BH_COLS: [string, string, string] = ["#f2caae", "#eba68f", "#402d49"];      // Ben's hand colours (his sheet)
export type Template = "front" | "back" | "up" | "down";
// ready gestures (CTA's styles, the Hand Pose Editor's 8 buttons): curls 0..1
const G = (thumb: number, index: number, middle: number, ring: number, pinky: number, spread = 0, tu = 0): Curls => ({ thumb, index, middle, ring, pinky, spread, tu });
export const BH_GESTURES: Record<string, Curls> = {
  Open: G(0, 0, 0, 0, 0, 0.2), Relaxed: G(0.25, 0.25, 0.32, 0.38, 0.45), Fist: G(0.85, 1, 1, 1, 1), Point: G(0.8, 0, 1, 1, 1),
  "Thumbs up": G(0, 1, 1, 1, 1, 0, 1), Peace: G(0.85, 0, 0, 1, 1, 1), OK: G(0.45, 0.62, 0.05, 0.1, 0.15, 0.2), Grip: G(0.5, 0.6, 0.62, 0.65, 0.68),
};
export const BH_REST = BH_GESTURES.Relaxed;
// a sprite / element name -> the gesture a bone hand shows for it (library and 3D motions key hands by drawing: "Fist", "Point"...)
export function gestureOfName(name: string | undefined | null): Curls | null {
  if (!name) return null; const n = name.toLowerCase();
  if (/fist|punch/.test(n)) return BH_GESTURES.Fist; if (/point/.test(n)) return BH_GESTURES.Point; if (/thumb/.test(n)) return BH_GESTURES["Thumbs up"];
  if (/peace|victory/.test(n)) return BH_GESTURES.Peace; if (/\bok\b/.test(n)) return BH_GESTURES.OK; if (/grip|hold|grab/.test(n)) return BH_GESTURES.Grip;
  if (/open|palm|wave|stop|spread/.test(n)) return BH_GESTURES.Open; if (/relax|rest|knee/.test(n)) return BH_GESTURES.Relaxed;
  return null;
}
// the gesture nearest to these curls (the ✋ Fingers row names its keys), "Custom" when none is close
export function nearestGesture(c: Curls): string {
  if (hasJoints(c)) return "Custom";      // a joint bent on its own: not one of the ready gestures
  let best = "Custom", bd = 0.06;
  for (const [k, g] of Object.entries(BH_GESTURES)) { let d = 0; for (const f of FC_KEYS) d += (c[f] - g[f]) ** 2; d /= FC_KEYS.length; if (d < bd) { bd = d; best = k; } }
  return best;
}
export const lerpCurls = (a: Curls, b: Curls, t: number): Curls => Object.fromEntries(FC_KEYS.map((k) => [k, a[k] + (b[k] - a[k]) * t])) as unknown as Curls;

type P = [number, number];
// the fingers: knuckle across (y), knuckle along (x), 3 segment lengths, width; the thumb: segment lengths, width
const F: [Finger, number, number, [number, number, number], number][] = [
  ["index", 0.16, 0.47, [0.23, 0.14, 0.11], 0.1], ["middle", 0.053, 0.49, [0.25, 0.15, 0.11], 0.102], ["ring", -0.053, 0.48, [0.23, 0.14, 0.105], 0.098], ["pinky", -0.155, 0.45, [0.18, 0.115, 0.095], 0.085],
];
const FAN: Record<string, number> = { index: 0.45, middle: -0.1, ring: -0.3, pinky: -0.55 };      // how each finger leans as they spread (+y = the index side)
const TH: [[number, number, number], number] = [[0.17, 0.13, 0.11], 0.11];
const FAT = 1.4;      // cartoon hands are chunky (Ben's)
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
// a round-ended segment as a closed path (4 cubic quarter circles)
function capsule(p: P, q: P, w: number): string {
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), r = w / 2;
  const ux = l > 1e-6 ? dx / l : 1, uy = l > 1e-6 ? dy / l : 0, nx = -uy * r, ny = ux * r, k = 0.5523 * r, tx = ux * k, ty = uy * k, kx = (-uy) * k, ky = ux * k;
  const A: P = [p[0] + nx, p[1] + ny], B: P = [q[0] + nx, q[1] + ny], C: P = [q[0] + ux * r, q[1] + uy * r], D: P = [q[0] - nx, q[1] - ny], E: P = [p[0] - nx, p[1] - ny], Fp: P = [p[0] - ux * r, p[1] - uy * r];
  const c = (_a: P, c1: P, c2: P, b: P) => `C ${r4(c1[0])} ${r4(c1[1])} ${r4(c2[0])} ${r4(c2[1])} ${r4(b[0])} ${r4(b[1])}`;
  return `M ${r4(A[0])} ${r4(A[1])} L ${r4(B[0])} ${r4(B[1])} ` + c(B, [B[0] + tx, B[1] + ty], [C[0] + kx, C[1] + ky], C) + " " + c(C, [C[0] - kx, C[1] - ky], [D[0] + tx, D[1] + ty], D) +
    ` L ${r4(E[0])} ${r4(E[1])} ` + c(E, [E[0] - tx, E[1] - ty], [Fp[0] - kx, Fp[1] - ky], Fp) + " " + c(Fp, [Fp[0] + kx, Fp[1] + ky], [A[0] - tx, A[1] - ty], A) + " Z";
}
const circle = (c: P, r: number) => capsule(c, [c[0] + 1e-4, c[1]], 2 * r);
export interface BhItem { d: string; fill: Paint | null; stroke: { color: string; width: number } | null; opacity?: number; evenodd?: boolean }
export interface BhDrawing { items: BhItem[]; bones: P[][]; names?: string[] }      // bones: the 22 bones as polylines (hand + each finger / thumb), same frame; names: what each polyline is
// a finger's straight length (knuckle -> tip) in hand lengths: dragging its tip closer to the knuckle curls it (Show Bone on the canvas)
export const FINGER_LEN: Record<string, number> = { index: 0.48, middle: 0.51, ring: 0.475, pinky: 0.39, thumb: 0.41 };
const solid = (color: string): Paint => ({ type: "solid", color });
// a layer of fingers: the crease-coloured edge under the skin (one item each, the capsules unite)
function fingersLayer(chains: { pts: P[]; w: number }[], col: [string, string, string]): BhItem[] {
  if (!chains.length) return [];
  const edge = chains.map((f) => f.pts.slice(1).map((q, i) => capsule(f.pts[i], q, f.w * FAT + 0.022)).join(" ")).join(" "), skin = chains.map((f) => f.pts.slice(1).map((q, i) => capsule(f.pts[i], q, f.w * FAT)).join(" ")).join(" ");
  return [{ d: edge, fill: solid(col[1]), stroke: null }, { d: skin, fill: solid(col[0]), stroke: null }];
}
// Palm Front / back of the hand: a finger curling toward the camera foreshortens and folds back over the palm
function front(c: Curls, col: [string, string, string], back: boolean): BhDrawing {
  const under: { pts: P[]; w: number }[] = [], over: { pts: P[]; w: number }[] = [], knuckles: P[] = [], bones: P[][] = [[[0, 0], [0.2, 0], [0.47, 0]]], kw: number[] = [];
  for (const [name, y, x0, L, w] of F) {
    const k = (jc(c, name, 0) + jc(c, name, 1) + jc(c, name, 2)) / 3, ang = [jc(c, name, 0) * 95, jc(c, name, 1) * 105, jc(c, name, 2) * 75], lean = c.spread * FAN[name]; let a = 0, p: P = [x0, y]; const pts: P[] = [[0.12, y * 0.6], p];
    for (let i = 0; i < 3; i++) { a += ang[i]; p = [p[0] + L[i] * Math.cos((a * Math.PI) / 180), p[1] + lean * L[i]]; pts.push(p); }
    bones.push(pts); const vis = pts.slice(1);
    if (k > 0.55 && !back) { over.push({ pts: vis, w }); knuckles.push(vis[1]); kw.push(w); } else under.push({ pts: vis, w });
  }
  const th = c.thumb, tu = c.tu, a0 = 48 + (4 - 48) * tu - jc(c, "thumb", 0) * 90, tb: P = [0.1 + 0.16 * tu, 0.17 + 0.04 * tu]; let a = a0, p = tb; const tp: P[] = [[0.04, 0.08], p];
  TH[0].forEach((l, i) => { p = [p[0] + l * Math.cos((a * Math.PI) / 180), p[1] + l * Math.sin((a * Math.PI) / 180)]; tp.push(p); a -= jc(c, "thumb", Math.min(2, i + 1)) * 30; });
  bones.push(tp);
  const palm = "M -0.02 -0.2 C 0.12 -0.24 0.42 -0.23 0.47 -0.19 L 0.5 0.2 C 0.42 0.25 0.16 0.27 0.08 0.24 C 0 0.2 -0.02 0.1 -0.02 0 Z";
  const thenar = `M 0.02 0.12 Q 0.1 0.3 ${r4(tp[2][0])} ${r4(tp[2][1])} L 0.3 0.12 Z`;
  const thumb = [...fingersLayer([{ pts: tp.slice(1), w: TH[1] }], col), { d: thenar, fill: solid(col[0]), stroke: null }];
  const items: BhItem[] = [...fingersLayer(under, col), { d: palm, fill: solid(col[0]), stroke: { color: col[1], width: 0.012 } }];
  if (!back) items.push({ d: "M 0.16 0.14 C 0.26 0.02 0.3 -0.1 0.36 -0.15", fill: null, stroke: { color: col[1], width: 0.018 } });      // the palm's crease
  if (th < 0.5 || back) items.push(...thumb);
  items.push(...fingersLayer(over, col));
  if (knuckles.length) items.push({ d: knuckles.map((q, i) => circle(q, kw[i] * 0.42)).join(" "), fill: solid(col[0]), stroke: { color: col[1], width: 0.012 } });      // a curled finger's knuckle seen end-on
  if (th >= 0.5 && !back) items.push(...thumb);
  items.push({ d: "M -0.08 -0.24 L 0.03 -0.25 L 0.03 0.25 L -0.08 0.26 Z", fill: solid(col[2]), stroke: null });      // the cuff
  return { items, bones, names: ["hand", "index", "middle", "ring", "pinky", "thumb"] };
}
// Palm Up / Palm Down: the hand seen from its edge, the fingers bend in the picture toward the palm side (s = +1: the palm on +y)
function side(c: Curls, col: [string, string, string], s: number): BhDrawing {
  const chains: { pts: P[]; w: number }[] = [], bones: P[][] = [[[0, 0], [0.2, 0], [0.47, 0]]];
  [...F].reverse().forEach(([name, , x0, L, w], j) => {
    const ang = [jc(c, name, 0) * 85, jc(c, name, 1) * 100, jc(c, name, 2) * 70]; let a = 0, p: P = [x0, -0.04 * s + 0.026 * j * s]; const pts: P[] = [p];
    for (let i = 0; i < 3; i++) { a += ang[i]; p = [p[0] + L[i] * Math.cos((a * Math.PI) / 180), p[1] + s * L[i] * Math.sin((a * Math.PI) / 180)]; pts.push(p); }
    chains.push({ pts, w: w * 1.05 }); bones.push([[0.12, 0], ...pts]);
  });
  let p: P = [0.15, 0.09 * s], a = 20 + jc(c, "thumb", 0) * 40 - c.tu * 60; const tp: P[] = [p];
  TH[0].forEach((l, i) => { p = [p[0] + l * Math.cos((a * Math.PI) / 180), p[1] + s * l * Math.sin((a * Math.PI) / 180)]; tp.push(p); a += jc(c, "thumb", Math.min(2, i + 1)) * 35; });
  bones.push([[0.04, 0.04 * s], ...tp]);
  const palm = "M -0.02 -0.13 C 0.15 -0.15 0.38 -0.14 0.49 -0.1 L 0.5 0.1 C 0.38 0.14 0.15 0.15 -0.02 0.13 Z";
  return { bones, names: ["hand", "pinky", "ring", "middle", "index", "thumb"], items: [...fingersLayer(chains, col), { d: palm, fill: solid(col[0]), stroke: { color: col[1], width: 0.012 } }, ...fingersLayer([{ pts: tp, w: TH[1] }], col), { d: "M -0.08 -0.16 L 0.03 -0.17 L 0.03 0.17 L -0.08 0.16 Z", fill: solid(col[2]), stroke: null }] };
}
// the hand in its own frame; mirror = the thumb on the other side (-y)
export function drawBoneHand(c: Curls, tpl: Template, col: [string, string, string] = BH_COLS, mirror = false): BhDrawing {
  const d = tpl === "up" || tpl === "down" ? side(c, col, tpl === "down" ? 1 : -1) : front(c, col, tpl === "back");
  if (!mirror) return d;
  const my = (s: string) => s.replace(/(-?\d*\.?\d+(?:e-?\d+)?) (-?\d*\.?\d+(?:e-?\d+)?)/g, (_m, x, y) => `${x} ${r4(-Number(y))}`);
  return { ...d, items: d.items.map((it) => ({ ...it, d: my(it.d) })), bones: d.bones.map((b) => b.map(([x, y]) => [x, -y] as P)) };
}
// the drawing mapped onto the part: wrist J, finger direction dir (deg), hand length len (part space)
export function placeBoneHand(d: BhDrawing, J: [number, number], dir: number, len: number): BhDrawing {
  const t = (dir * Math.PI) / 180, ux = Math.cos(t) * len, uy = Math.sin(t) * len, f = (x: number, y: number): P => [J[0] + ux * x - uy * y, J[1] + uy * x + ux * y];
  const map = (s: string) => s.replace(/(-?\d*\.?\d+(?:e-?\d+)?) (-?\d*\.?\d+(?:e-?\d+)?)/g, (_m, x, y) => { const q = f(Number(x), Number(y)); return `${r4(q[0])} ${r4(q[1])}`; });
  return { ...d, items: d.items.map((it) => ({ ...it, d: map(it.d), stroke: it.stroke ? { ...it.stroke, width: it.stroke.width * len } : null })), bones: d.bones.map((b) => b.map(([x, y]) => f(x, y))) };
}
// the curls of a part from its keyed values (rig.fc "<part>.<finger>", 0..100); none keyed = fallback (a gesture by name) or relaxed
export function curlsOf(fc: Record<string, number> | undefined, part: string, fallback?: Curls | null): Curls {
  const has = !!fc && (FC_KEYS.some((k) => fc[part + "." + k] !== undefined) || JOINT_KEYS.some((k) => fc[part + "." + k] !== undefined)); if (!has) return fallback ?? BH_REST;
  const c = Object.fromEntries(FC_KEYS.map((k) => [k, Math.max(0, Math.min(1, (fc![part + "." + k] ?? BH_REST[k] * 100) / 100))])) as unknown as Curls, j: Joints = {};
  for (const f of FINGERS) { const o = [1, 2, 3].map((i) => Math.max(-1, Math.min(1, (fc![`${part}.${f}.${i}`] ?? 0) / 100))) as [number, number, number]; if (o.some((v) => v)) j[f] = o; }
  return Object.keys(j).length ? { ...c, j } : c;
}
// the joint keys of a bone hand ("<finger>.<1|2|3>") and each segment's length in hand lengths (knuckle -> tip; Ctrl + drag on the canvas)
export const JOINT_KEYS = FINGERS.flatMap((f) => [1, 2, 3].map((i) => `${f}.${i}`));
export const SEG_LEN: Record<string, [number, number, number]> = { ...Object.fromEntries(F.map(([n, , , L]) => [n, L])), thumb: TH[0] };
export const hasJoints = (c: Curls) => !!c.j && Object.values(c.j).some((o) => o?.some((v) => Math.abs(v) > 1e-3));
