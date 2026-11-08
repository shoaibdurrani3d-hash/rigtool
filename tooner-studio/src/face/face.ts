// Face evaluation at time t (port of FaceRigPanel's rig + expressions): feature
// morphs with animation styles, idle loops and one-shot actions blended on top,
// size / spacing / rotation / pupil / mouth curve adjustments and the head turn.
import type { FaceKey, FaceLayer, FaceSlot } from "../engine/types";
import { trackAt } from "../engine/tracks";
import type { P2, VPath } from "../vector/geom";
import { famTarget, faceLib, type FamDef, type FamLook } from "./lib";
import { ACTIONS, ADEF, CENTRE, DEFANCH, IDLE, START, TURN_FEAT, TURN_STAND, TURN_WRAP } from "./packdata";

export const SLOTS: FaceSlot[] = ["eyeL", "eyeR", "browL", "browR", "mouth"];
export const slotType = (s: FaceSlot) => (s.startsWith("eye") ? "eye" : s.startsWith("brow") ? "brow" : "mouth") as "eye" | "brow" | "mouth";
export const STYLE_DEFAULT = (style: number) => { const d = ADEF[style] || [6, 0, 0]; return { dur: d[0], amt: d[1], cyc: d[2] }; };

// animation curve u 0..1 -> progress (may overshoot); styles as in the panel
export function curve(style: number, amt: number, cyc: number, u: number): number {
  if (u <= 0) return 0; if (u >= 1) return 1;
  if (style === 0) { const s = (Math.max(0, amt) / 10) * 1.70158; return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2); }
  if (style === 1) {
    const r = Math.min(0.9, Math.max(0.05, (amt / 100) * 0.7)), n = Math.max(1, Math.min(6, cyc));
    let T = 1; const hs: number[] = [];
    for (let i = 1; i <= n; i++) { const h = r * Math.pow(0.45, i - 1); hs.push(h); T += 2 * Math.sqrt(h); }
    let tau = u * T; if (tau < 1) return tau * tau; tau -= 1;
    for (let i = 0; i < n; i++) { const a = 2 * Math.sqrt(hs[i]); if (tau <= a) return 1 - hs[i] + Math.pow(tau - a / 2, 2); tau -= a; }
    return 1;
  }
  if (style === 2) {
    const n = Math.max(1, Math.min(8, cyc)), p = Math.min(0.95, Math.max(0.02, amt / 100));
    const q = Math.log(p) / Math.log(1 - 1 / (2 * n));
    return 1 - Math.pow(1 - u, q) * Math.cos(2 * Math.PI * n * u);
  }
  if (style === 3) return u * u * (3 - 2 * u);
  if (style === 5) return 1;
  if (style >= 8 && style <= 11) {
    const n = Math.max(1, Math.min(8, cyc)), q = Math.max(0, amt) / 100, s = u * u * (3 - 2 * u);
    if (style === 8) { const r = Math.min(1, q * 1.5); return s * (1 - r) + r * (1 - (1 - u) * (1 - u) * Math.cos(2 * Math.PI * (n + 0.5) * u)); }
    if (style === 9) return u + q * 0.2 * Math.sin(4 * Math.PI * n * u);
    if (style === 10) return s + q * 0.45 * Math.sin(2 * Math.PI * n * u * (1 + u)) * (1 - u) * (1 - u);
    return s + q * 0.3 * (Math.sin(2 * Math.PI * 5 * n * u) + 0.5 * Math.sin(2 * Math.PI * 8 * n * u + 1)) * (1 - u);
  }
  if (style === 6) return 1 - Math.pow(1 - u, 3);
  if (style === 7) return u * u * u;
  return u;
}

// ------------------------------------------------------------ geometry helpers
export function lerpPath(a: VPath, b: VPath, f: number): VPath {
  if (f === 0) return a;
  if (f === 1) return b;
  return { closed: a.closed, nodes: a.nodes.map((n, i) => { const m = b.nodes[i] || n; return { x: n.x + (m.x - n.x) * f, y: n.y + (m.y - n.y) * f, ix: n.ix + (m.ix - n.ix) * f, iy: n.iy + (m.iy - n.iy) * f, ox: n.ox + (m.ox - n.ox) * f, oy: n.oy + (m.oy - n.oy) * f }; }) };
}
const hex = (c: string | null) => { const m = /^#?([0-9a-f]{6})/i.exec(c || ""); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mixHex = (a: string | null, b: string | null, f: number) => { if (!a) return b; if (!b) return a; const A = hex(a), B = hex(b), k = Math.max(0, Math.min(1, f)); return "#" + A.map((x, i) => Math.round(x + (B[i] - x) * k).toString(16).padStart(2, "0")).join(""); };
export interface FamGeo extends FamLook { def: FamDef; used: number }
function mixLook(a: FamGeo, b: FamLook & { used: boolean }, f: number): FamGeo {
  return { def: a.def, c: lerpPath(a.c, b.c, f), fill: mixHex(a.fill, b.fill, f), stroke: mixHex(a.stroke, b.stroke, f), sw: Math.max(0, a.sw + (b.sw - a.sw) * f), used: a.used + ((b.used ? 1 : 0) - a.used) * f };
}

// ------------------------------------------------------------ idles / actions
type Track = { k: string; v?: string; keys: number[][]; sides?: string };
function interpK(keys: number[][], t: number, n: number): number[] {
  if (!keys.length) return new Array(n).fill(0);
  if (t <= keys[0][0]) return keys[0].slice(1);
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last.slice(1);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t >= a[0] && t <= b[0]) { const u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]), e = u * u * (3 - 2 * u); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * e); }
  }
  return last.slice(1);
}
export interface Overlay { blends: Record<FaceSlot, { v: string; w: number }[]>; pupil: P2; rot: number; pos: P2; scale: number; squash: P2 }
export function overlayAt(F: FaceLayer, t: number): Overlay {
  const o: Overlay = { blends: { eyeL: [], eyeR: [], browL: [], browR: [], mouth: [] }, pupil: [0, 0], rot: 0, pos: [0, 0], scale: 0, squash: [0, 0] };
  const apply = (tracks: Track[], local: number, amount: number) => {
    for (const tr of tracks) {
      if (tr.k === "eye" || tr.k === "brow" || tr.k === "mouth") {
        const w = interpK(tr.keys, local, 1)[0] * amount;
        if (!w) continue;
        const slots: FaceSlot[] = tr.k === "mouth" ? ["mouth"] : (tr.sides || "LR").split("").map((sd) => (tr.k + sd) as FaceSlot);
        for (const s of slots) o.blends[s].push({ v: tr.v!, w });
      } else if (tr.k === "pupil") { const v = interpK(tr.keys, local, 2); o.pupil[0] += v[0] * amount; o.pupil[1] += v[1] * amount; }
      else if (tr.k === "rot") o.rot += interpK(tr.keys, local, 1)[0] * amount;
      else if (tr.k === "pos") { const v = interpK(tr.keys, local, 2); o.pos[0] += v[0] * amount; o.pos[1] += v[1] * amount; }
      else if (tr.k === "scale") o.scale += interpK(tr.keys, local, 1)[0] * amount;
      else if (tr.k === "scale2") { const v = interpK(tr.keys, local, 2); o.squash[0] += v[0] * amount; o.squash[1] += v[1] * amount; }
    }
  };
  for (const id of F.idles) {
    if (t < id.t0 || t >= id.t1) continue;
    const P = (IDLE as { n: string; L: number; tr: Track[] }[]).find((q) => q.n === id.name);
    if (!P) continue;
    const local = ((t - id.t0) * id.speed) % P.L;
    apply(P.tr, local, id.amount);
  }
  for (const a of F.actions) {
    const P = (ACTIONS as { n: string; L: number; tr: Track[] }[]).find((q) => q.n === a.name);
    if (!P || t < a.t) continue;
    const local = (t - a.t) * a.speed;
    if (local > P.L) continue;
    apply(P.tr, local, 1);
  }
  return o;
}

// ------------------------------------------------------------ feature morphs
// current + previous variant and the morph progress for a slot at t
export function slotState(F: FaceLayer, slot: FaceSlot, t: number, fps: number): { prev: string; cur: string; f: number } {
  const keys = (F.feat[slot] || []).slice().sort((a, b) => a.t - b.t);
  const def = (START as Record<string, string>)[slotType(slot)];
  let idx = -1;
  for (let i = 0; i < keys.length; i++) if (keys[i].t <= t + 1e-6) idx = i;
  if (idx < 0) return { prev: def, cur: def, f: 1 };
  const k: FaceKey = keys[idx], prev = idx > 0 ? keys[idx - 1].v : def;
  const u = k.style === 5 ? 1 : ((t - k.t) * fps) / Math.max(1, k.dur);
  return { prev, cur: k.v, f: curve(k.style, k.amt, k.cyc, u) };
}
export function featureGeo(F: FaceLayer, slot: FaceSlot, t: number, fps: number, ov: Overlay): FamGeo[] {
  const L = faceLib(), T = L.types[slotType(slot)];
  const st = slotState(F, slot, t, fps);
  const vp = T.variants[st.prev] || T.variants[(START as Record<string, string>)[slotType(slot)]], vc = T.variants[st.cur] || vp;
  return T.fams.map((def) => {
    const a = famTarget(def, vp), b = famTarget(def, vc);
    let g = mixLook({ ...a, def, used: a.used ? 1 : 0 }, b, st.f);
    for (const bl of ov.blends[slot]) g = mixLook(g, famTarget(def, T.variants[bl.v]), Math.max(0, Math.min(1, bl.w)));
    return g;
  });
}

// ------------------------------------------------------------ layout + turn
export const tv = (F: FaceLayer, k: string, t: number, def = 0) => (F.tracks[k]?.length ? trackAt(F, k, t) : def);
export interface SlotXform { x: number; y: number; sx: number; sy: number; rot: number; op: number }
const sm = (x: number, a: number, b: number) => { const q = Math.max(0, Math.min(1, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
export function anchors(F: FaceLayer): Record<string, P2> {
  const ch = faceLib().chars[F.char];
  return { ...(DEFANCH as Record<string, P2>), ...(ch?.anchors || {}) };
}
// size / spacing / rotation / offsets of a slot, then the head turn on a sphere
export function slotXform(F: FaceLayer, slot: FaceSlot, t: number, ov: Overlay): SlotXform {
  const A = anchors(F)[slot] || [200, 205], type = slotType(slot);
  const side = slot.endsWith("L") ? -1 : slot.endsWith("R") ? 1 : 0;
  const pre = type === "eye" ? "eye" : type === "brow" ? "brow" : "mouth";
  const size = tv(F, pre + "Size", t, 100) / 100, space = tv(F, pre + "Space", t), rot = tv(F, pre + "Rot", t);
  let x = A[0] + side * space + tv(F, pre + "X", t), y = A[1] + tv(F, pre + "Y", t);
  let sx = size * (type === "mouth" ? tv(F, "mouthStretchX", t, 100) / 100 : 1), sy = size * (type === "mouth" ? tv(F, "mouthStretchY", t, 100) / 100 : 1);
  if (side > 0) sx = -sx;                                   // the right side mirrors the left drawing
  let op = 1;
  const th = Math.max(-90, Math.min(90, tv(F, "turn", t)));
  if (th) {
    const key = slot === "mouth" ? "Mouth" : slot[0].toUpperCase() + slot.slice(1);
    const P = (TURN_FEAT as Record<string, { R: number; side: number; mink: number; fdx: number; fdy: number; fs: number }>)[key];
    if (P) {
      const a = (th * Math.PI) / 180, s = Math.sin(a);
      const dx0 = P.side === 0 ? 0 : x - CENTRE[0], R = P.R, d = Math.max(-R * 0.98, Math.min(R * 0.98, dx0)), p0 = Math.asin(d / R), f = Math.max(0, P.side * s);
      x = CENTRE[0] + R * Math.sin(p0 + a) + (x - CENTRE[0] - dx0) - P.side * P.fdx * f;
      y += P.fdy * f;
      let k = Math.max(0, Math.cos(p0 + a)) / Math.cos(p0);
      const kk = Math.max(P.mink, Math.min(1.15, Math.pow(k, 0.7))) * (1 - P.fs * f);
      sx *= kk;
      if (P.mink === 0) op = Math.min(1, Math.pow(k, 0.7) / 0.1);
      k = 0;
    }
  }
  void ov;
  return { x, y, sx, sy, rot: side > 0 ? -rot : rot, op };
}
// static character slots (hair, beard, glasses...) under the turn
export function staticXform(F: FaceLayer, slot: string, t: number): { dx: number; sx: number; warp?: number } {
  const th = Math.max(-90, Math.min(90, tv(F, "turn", t)));
  if (!th) return { dx: 0, sx: 1 };
  const a = (th * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  const key = slot[0].toUpperCase() + slot.slice(1);
  const W = (TURN_WRAP as Record<string, [number, number]>)[key];
  if (W) {
    const R = W[0], pm = (W[1] * Math.PI) / 180, up = R * Math.sin(Math.min(Math.PI / 2, a + pm)), lo = R * Math.sin(Math.max(-Math.PI / 2, a - pm));
    return { dx: (up + lo) / 2, sx: Math.max(0.05, (up - lo) / (2 * R * Math.sin(pm))) };
  }
  const S = (TURN_STAND as Record<string, [number, number]>)[key];
  if (S) return { dx: S[0] * s, sx: S[1] + (1 - S[1]) * c };
  if (key === "Glasses") return { dx: 0, sx: 1, warp: 80 };
  return { dx: 0, sx: 1 };
}
export const warpX = (x: number, R: number, th: number) => { const a = (th * Math.PI) / 180, q = Math.max(-0.98, Math.min(0.98, (x - 200) / R)); return 200 + R * Math.sin(Math.max(-Math.PI / 2, Math.min(Math.PI / 2, Math.asin(q) + a))); };
// nose (3D curve) and ears that appear as the head turns
export function turnPieces(F: FaceLayer, t: number): { nose: P2[]; noseFill: P2[]; noseOp: number; ears: { x: number; sx: number; op: number; front: boolean }[] } {
  const th = Math.max(-90, Math.min(90, tv(F, "turn", t))), a = (th * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  const key = [[-10, 80], [-2, 83], [7, 88], [15, 95], [22, 103], [28, 108], [32, 106], [33, 99], [31, 91]];
  const P: P2[] = [];
  for (let i = 0; i < key.length - 1; i++) {
    const p0 = key[Math.max(0, i - 1)], p1 = key[i], p2 = key[i + 1], p3 = key[Math.min(key.length - 1, i + 2)];
    for (let j = 0; j < 3; j++) {
      const u = j / 3, cr = (k: number) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u);
      P.push([cr(0), cr(1)]);
    }
  }
  P.push([key[key.length - 1][0], key[key.length - 1][1]]);
  const k = tv(F, "noseSize", t, 100) / 100, rt = (tv(F, "noseRot", t) * Math.PI) / 180, cr = Math.cos(rt), sr = Math.sin(rt), y0 = -10;
  const put = (yy: number, zz: number): P2 => { const dy = (yy - y0) * k, dz = (zz - 80) * k; return [CENTRE[0] + (80 + dy * sr + dz * cr) * s, CENTRE[1] + y0 + dy * cr - dz * sr]; };
  const nose = P.map((q) => put(q[0], q[1]));
  const noseFill = [...nose, put(P[P.length - 1][0], 80), put(y0, 80)];
  const ears: { x: number; sx: number; op: number; front: boolean }[] = [];
  for (const front of [false, true]) for (const side of [-1, 1]) {
    const nr = Math.max(0, -side * s);
    ears.push({ x: CENTRE[0] + side * 88 * c, sx: front ? Math.min(1, 0.25 + nr) : 1, op: (F.opts.ears ? 1 : 0) * (front ? sm(Math.abs(th), 14, 34) * (nr > 0 ? 1 : 0) : sm(Math.abs(th), 3, 14)), front });
  }
  return { nose, noseFill, noseOp: (F.opts.nose ? 1 : 0) * sm(Math.abs(th), 8, 30), ears };
}
// lip curve: bends every lip shape into a smile (+) or frown (-)
export function curvedPath(c: VPath, amt: number, hw: number): VPath {
  if (!amt) return c;
  const K = (hw * 0.45 * amt) / 100, dy = (x: number) => { const w = Math.min(1.5, (x / hw) * (x / hw)); return -K * (w - 0.4); };
  return { closed: c.closed, nodes: c.nodes.map((n) => ({ ...n, y: n.y + dy(n.x), iy: n.iy + dy(n.x + n.ix) - dy(n.x), oy: n.oy + dy(n.x + n.ox) - dy(n.x) })) };
}
export const PUPIL_R = 6;
// head transform in face units: rotation (deg), offset, scale, squash
export function headXform(F: FaceLayer, t: number, ov: Overlay) {
  const th = Math.max(-90, Math.min(90, tv(F, "turn", t)));
  const tilt = tv(F, "tilt", t, 7) * Math.sin((th * Math.PI) / 180);
  const sc = (tv(F, "headScale", t, 100) + ov.scale) / 100;
  return {
    rot: tv(F, "headRot", t) + ov.rot - tilt,
    dx: tv(F, "headX", t) + ov.pos[0], dy: tv(F, "headY", t) + ov.pos[1],
    sx: sc * (1 + (tv(F, "squashX", t) + ov.squash[0]) / 100), sy: sc * (1 + (tv(F, "squashY", t) + ov.squash[1]) / 100)
  };
}
// sliders that are percentages (or the default tilt) start at their rest value
export const FACE_TRACK_DEF: Record<string, number> = { eyeSize: 100, browSize: 100, mouthSize: 100, pupilSX: 100, pupilSY: 100, mouthStretchX: 100, mouthStretchY: 100, noseSize: 100, headScale: 100, tilt: 7 };
export function newFace(char = "Man"): Omit<FaceLayer, "id" | "name" | "x" | "y"> {
  return { kind: "face", visible: true, char, z: 0, scale: 1, attach: null, feat: { eyeL: [], eyeR: [], browL: [], browR: [], mouth: [] }, tracks: Object.fromEntries(Object.entries(FACE_TRACK_DEF).map(([k, v]) => [k, [{ t: 0, v }]])), idles: [], actions: [], extras: [], colorEvents: [], colors: {}, opts: { nose: true, ears: true, mouthLines: false, browThick: false } };
}
