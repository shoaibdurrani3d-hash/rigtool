// The 35-expression set, built from each face's own rest shapes (so it works on the premade
// kit and on your art): every expression is a pose on the eyes, brows and mouth, made by
// moving the same few points (lid close / tilt, look, eye size, happy arcs, brow raise / tilt /
// bend, a mouth shape), plus two optional detail lines per eye (above / below) that only
// show in the poses that use them. Poses you drew yourself (angry, sad...) are kept.
import type { FaceKitLayer, FKLayerDef, FKPart } from "../engine/types";
import { bbox, mapB, type Bez, type P } from "./bez";

type Eye = { c?: number; r?: number; lo?: number; lr?: number; x?: number; y?: number; s?: number; sx?: number; sy?: number; cs?: number; arc?: number; lt?: number; lb?: number };
type Brow = { y?: number; r?: number; k?: number };
type Mouth = { w: number; cy: number; top: number; bot: number; skew?: number; wave?: number; tt?: number; tb?: number; tg?: [number, number, number, number]; dx?: number };
// a / b = the eye (brow) on the left / right of the screen, when they differ
interface Recipe { eye?: Eye; eyeA?: Eye; eyeB?: Eye; brow?: Brow; browA?: Brow; browB?: Brow; mouth: Mouth }
const smile = (w = 26, d = 6): Mouth => ({ w, cy: -d, top: d * 0.4, bot: d });
const frown = (w = 18, d = 5): Mouth => ({ w, cy: d, top: -d, bot: -d * 0.5 });
const flat = (w = 12): Mouth => ({ w, cy: 0, top: -1.1, bot: 1.1 });
const wavy = (w = 20, a = 3.2): Mouth => ({ w, cy: 0, top: -1.2, bot: 1.2, wave: a });
const oh = (w = 9, h = 12): Mouth => ({ w, cy: 2, top: -h * 0.5, bot: h, tg: [0, h * 0.9, w * 0.6, h * 0.3] });

export const EXPRESSIONS: Record<string, Recipe> = {
  happy: { eye: { arc: 1 }, brow: { y: -0.03 }, mouth: smile(22, 8) },
  sad: { eye: { y: 0.35, lo: 0.12 }, brow: { r: -20, y: -0.02 }, mouth: frown(16, 6) },
  angry: { eye: { c: 0.3, r: 18 }, brow: { r: 24, y: 0.06 }, mouth: wavy(20, 3.5) },
  confused: { eyeA: { c: 0.3, x: 0.3, y: -0.2 }, eyeB: { s: 1.12, x: 0.3, y: -0.2 }, browA: { r: 6, y: 0.02 }, browB: { y: -0.1, r: -8, k: 0.6 }, mouth: oh(7, 9) },
  pleased: { eye: { c: 0.45, x: -0.3 }, brow: { y: -0.04 }, mouth: { ...smile(22, 6), skew: 2 } },
  pain: { eye: { c: 0.62, r: 24, lo: 0.75, lr: -24 }, brow: { r: 22, y: 0.05 }, mouth: wavy(22, 4) },
  scared: { eye: { s: 1.22, cs: 0.7 }, brow: { r: -24, y: -0.08 }, mouth: { w: 22, cy: 8, top: -12, bot: 22, tg: [0, 18, 12, 6] } },
  serious: { eye: { c: 0.38 }, brow: { y: 0.06, k: -0.7 }, mouth: flat(8) },
  silly: { eyeA: { x: 0.8, y: -0.6, cs: 0.8 }, eyeB: { x: -0.3, y: 0.5, cs: 0.8 }, brow: { y: -0.08 }, mouth: { ...wavy(18, 3), cy: -3 } },
  flirty: { eye: { c: 0.5, x: 0.5 }, browA: { y: -0.02 }, browB: { y: -0.09, r: -10 }, mouth: { ...smile(18, 5), skew: -4 } },
  nervous: { eye: { s: 1.1, cs: 0.6, x: 0.3, lb: 1 }, brow: { r: -16, y: -0.05 }, mouth: wavy(22, 3) },
  tired: { eye: { c: 0.62, lb: 1 }, brow: { r: -6 }, mouth: flat(9) },
  shocked: { eye: { s: 1.2, cs: 0.6 }, brow: { y: -0.13, k: 0.5 }, mouth: oh(10, 16) },
  irritated: { eye: { c: 0.32, r: 12 }, brow: { r: 22, y: 0.05 }, mouth: wavy(14, 2.5) },
  wtf: { eyeA: { s: 0.9, cs: 0.6 }, eyeB: { s: 1.45, cs: 1.25 }, browA: { r: -10, y: -0.06 }, browB: { y: -0.14 }, mouth: { w: 20, cy: 6, top: -10, bot: 24, tg: [0, 20, 11, 6] } },
  rage: { eye: { c: 0.3, r: 24, cs: 0.8 }, brow: { r: 30, y: 0.08 }, mouth: { w: 28, cy: 6, top: -8, bot: 13, tt: 7, tb: 6 } },
  disgusted: { eyeA: { c: 0.5, r: 10, x: 0.5, lo: 0.3 }, eyeB: { c: 0.2, x: 0.5, lo: 0.3 }, browA: { r: 20, y: 0.04 }, browB: { r: -8, y: -0.04 }, mouth: { w: 22, cy: 3, top: -6, bot: 8, tt: 5, tb: 4, skew: 4 } },
  confident: { eye: { arc: -1 }, brow: { y: -0.05, k: 0.4 }, mouth: smile(18, 6) },
  drunk: { eyeA: { c: 0.3, x: 0.7, y: 0.4 }, eyeB: { c: 0.45, x: -0.7, y: -0.4 }, browA: { r: -12 }, browB: { r: 12, y: -0.05 }, mouth: { w: 18, cy: 2, top: -6, bot: 14, skew: 5, tg: [6, 12, 9, 6] } },
  concerned: { eye: { cs: 0.9, y: 0.2 }, brow: { r: -18, y: -0.03 }, mouth: wavy(12, 1.2) },
  curious: { eyeA: { s: 1.15, x: 0.4, y: -0.3 }, eyeB: { x: 0.4, y: -0.3 }, browA: { y: -0.11, k: 0.5 }, browB: { y: -0.02, r: -8 }, mouth: oh(7, 10) },
  pouty: { eye: { c: 0.45, x: 0.5, y: 0.3 }, brow: { y: 0.03, k: -0.5 }, mouth: { ...frown(8, 5), dx: 6 } },
  sick: { eye: { c: 0.6, lo: 0.3, lb: 1, lt: 1 }, brow: { r: -10 }, mouth: wavy(14, 2.4) },
  laughing: { eye: { c: 0.62, r: 24, lo: 0.75, lr: -24 }, brow: { y: -0.07, k: 0.5 }, mouth: { w: 30, cy: -8, top: -4, bot: 26, tt: 7, tg: [0, 22, 15, 7] } },
  shame: { eye: { c: 0.3, x: 0.5, y: 0.5 }, brow: { r: -22, y: -0.02 }, mouth: wavy(18, 2.8) },
  incredulous: { eye: { c: 0.2, x: 0.5 }, browA: { y: 0.05, k: -0.6 }, browB: { y: -0.09, k: 0.4 }, mouth: { ...flat(12), skew: 3 } },
  bored: { eye: { c: 0.5, x: 0.4 }, brow: { y: 0.03 }, mouth: flat(9) },
  snooty: { eye: { arc: -1 }, brow: { y: -0.09, r: -5 }, mouth: frown(9, 4) },
  cold: { eye: { c: 0.42, r: 8, x: 0.4 }, brow: { r: 16, y: 0.05 }, mouth: flat(10) },
  calm: { eye: {}, brow: { y: -0.01 }, mouth: flat(10) },
  crying: { eye: { c: 0.35, lo: 0.3, lb: 1 }, brow: { r: -24, y: -0.02 }, mouth: frown(14, 7) },
  devious: { eye: { c: 0.42, r: 16, x: -0.4 }, brow: { r: 26, y: 0.05 }, mouth: { w: 24, cy: -5, top: -3, bot: 9, tt: 5, tb: 4, skew: -5 } },
  pensive: { eye: { c: 0.3, x: 0.4, y: 0.5 }, brow: { r: -14, y: -0.02 }, mouth: { ...frown(9, 4), skew: 2 } },
  excited: { eye: { s: 1.2, cs: 1.15 }, brow: { y: -0.11, k: 0.5 }, mouth: { w: 20, cy: -6, top: -3, bot: 20, tg: [0, 16, 11, 6] } },
  triumph: { eye: { arc: 1 }, brow: { y: -0.06, k: 0.4 }, mouth: { w: 26, cy: -8, top: -4, bot: 20, skew: -3, tg: [0, 16, 13, 6] } }
};
export const EXPRESSION_NAMES = ["happy", "sad", "angry", "confused", "pleased", "pain", "scared", "serious", "silly", "flirty", "nervous", "tired", "shocked", "irritated", "wtf", "rage", "disgusted", "confident", "drunk", "concerned", "curious", "pouty", "sick", "laughing", "shame", "incredulous", "bored", "snooty", "cold", "calm", "crying", "devious", "pensive", "excited", "triumph"];
export const EXPRESSION_LABEL: Record<string, string> = { wtf: "WTF?!", shocked: "Shocked / surprised", shame: "Shame / embarrassment", calm: "Calm / normal" };

const r2 = (v: number) => Math.round(v * 100) / 100;
const round = (b: Bez): Bez => mapB(b, ([x, y]) => [r2(x), r2(y)]);
const rot = (c: P, deg: number) => { const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a); return ([x, y]: P): P => [c[0] + (x - c[0]) * co - (y - c[1]) * si, c[1] + (x - c[0]) * si + (y - c[1]) * co]; };
const point = (b: Bez, p: P): Bez => ({ start: p, closed: b.closed, segs: b.segs.map(() => [p, p, p] as [P, P, P]) });
const restOf = (l: FKLayerDef, part: FKPart): Bez | undefined => l.poses[part.rest] || Object.values(l.poses)[0];
const line = (a: P, m: P, b: P): Bez => ({ start: a, closed: false, segs: [[[a[0] + (m[0] - a[0]) * 0.66, a[1] + (m[1] - a[1]) * 1.33], [b[0] + (m[0] - b[0]) * 0.66, b[1] + (m[1] - b[1]) * 1.33], b]] });

// ---- the two detail lines of an eye (above / below): hidden (a point) unless a pose or the
// "Line above / below" value shows them
export const LINE_ON = "_on";
export function ensureEyeLines(L: FaceKitLayer) {
  for (const part of L.parts) {
    if (part.kind !== "eye") continue;
    const ball = part.layers.find((l) => l.role === "ball") || part.layers.find((l) => l.role === "cornea");
    const rb = ball && restOf(ball, part);
    if (!ball || !rb) continue;
    const B = bbox([rb]), stroke = ball.style.stroke || "#2d1f0f", w = Math.max(1.5, (ball.style.width || 2) * 1.1);
    for (const [role, name, a, m, b] of [
      ["lineTop", "Line above", [B.x0 + B.w * 0.08, B.y0 - B.h * 0.1], [B.cx, B.y0 - B.h * 0.27], [B.x1 - B.w * 0.08, B.y0 - B.h * 0.1]],
      ["lineBottom", "Line below", [B.x0 + B.w * 0.14, B.y1 + B.h * 0.1], [B.cx, B.y1 + B.h * 0.24], [B.x1 - B.w * 0.14, B.y1 + B.h * 0.1]]
    ] as [string, string, P, P, P][]) {
      if (part.layers.some((l) => l.role === role)) continue;
      const on = line(a, m, b), poses: Record<string, Bez> = { [LINE_ON]: round(on) };
      for (const pose of part.poses) { const pb = ball.poses[pose] ? bbox([ball.poses[pose]]) : B; poses[pose] = point(on, [r2(pb.cx), r2(role === "lineTop" ? pb.y0 - B.h * 0.1 : pb.y1 + B.h * 0.1)]); }
      part.layers = [...part.layers, { id: role, role, name, visible: true, style: { fill: null, stroke, width: w, cap: "round", join: "round", opacity: 1 }, poses, quality: 1 }];
    }
  }
}

// ---- mouth shapes (mouth centre 0,0; the premade neutral lips are 22 wide each side)
function lens(m: Mouth): Bez {
  const sk = m.skew || 0, L: P = [-m.w, m.cy + sk], R: P = [m.w, m.cy - sk], T: P = [0, m.top], B: P = [0, m.bot], k = 0.56;
  return { start: L, closed: true, segs: [
    [[L[0], L[1] + (T[1] - L[1]) * k], [-m.w * k, T[1]], T], [[m.w * k, T[1]], [R[0], R[1] + (T[1] - R[1]) * k], R],
    [[R[0], R[1] + (B[1] - R[1]) * k], [m.w * k, B[1]], B], [[-m.w * k, B[1]], [L[0], L[1] + (B[1] - L[1]) * k], L]] };
}
function wave(m: Mouth): Bez {           // a zig-zag band (reads as a wavy line)
  const n = 6, th = 1.2, a = m.wave!, top: P[] = [], bot: P[] = [];
  for (let i = 0; i <= n; i++) { const x = -m.w + (2 * m.w * i) / n, y = m.cy + (i === 0 || i === n ? 0 : i % 2 ? -a : a) + (m.skew || 0) * (1 - (2 * i) / n); top.push([x, y - th]); bot.unshift([x, y + th]); }
  const pts = [...top, ...bot], segs: [P, P, P][] = [];
  for (let i = 1; i <= pts.length; i++) { const p = pts[i - 1], q = pts[i % pts.length]; segs.push([[p[0] + (q[0] - p[0]) / 3, p[1] + (q[1] - p[1]) / 3], [p[0] + ((q[0] - p[0]) * 2) / 3, p[1] + ((q[1] - p[1]) * 2) / 3], q]); }
  return { start: pts[0], closed: true, segs };
}
const boxB = (x0: number, y0: number, x1: number, y1: number): Bez => ({ start: [x0, y0], closed: true, segs: [[[x0 + (x1 - x0) / 3, y0], [x0 + ((x1 - x0) * 2) / 3, y0], [x1, y0]], [[x1, y0 + (y1 - y0) / 3], [x1, y0 + ((y1 - y0) * 2) / 3], [x1, y1]], [[x0 + ((x1 - x0) * 2) / 3, y1], [x0 + (x1 - x0) / 3, y1], [x0, y1]], [[x0, y0 + ((y1 - y0) * 2) / 3], [x0, y0 + (y1 - y0) / 3], [x0, y0]]] });
const blob = (cx: number, cy: number, rx: number, ry: number): Bez => { const k = 0.5523; return { start: [cx, cy - ry], closed: true, segs: [[[cx + rx * k, cy - ry], [cx + rx, cy - ry * k], [cx + rx, cy]], [[cx + rx, cy + ry * k], [cx + rx * k, cy + ry], [cx, cy + ry]], [[cx - rx * k, cy + ry], [cx - rx, cy + ry * k], [cx - rx, cy]], [[cx - rx, cy - ry * k], [cx - rx * k, cy - ry], [cx, cy - ry]]] }; };
function mouthPose(part: FKPart, m: Mouth): Record<string, Bez> | null {
  const lip = part.layers.find((l) => l.role === "lip"), rl = lip && restOf(lip, part);
  if (!rl) return null;
  const B = bbox([rl]), s = Math.max(0.2, B.w / 44) * 1.35, place = (b: Bez) => round(mapB(b, ([x, y]) => [B.cx + (x + (m.dx || 0)) * s, B.cy + y * s]));
  const top = Math.min(m.top, m.cy), bot = Math.max(m.bot, m.cy), out: Record<string, Bez> = { lip: place(m.wave ? wave(m) : lens(m)) };
  out.teethTop = place(boxB(-m.w, top - 3, m.w, top + Math.max(0.2, m.tt || 0)));
  out.teethBottom = place(boxB(-m.w, bot - Math.max(0.2, m.tb || 0), m.w, bot + 3));
  out.tongue = place(m.tg ? blob(...m.tg) : blob(0, (top + bot) / 2, 0.3, 0.3));
  return out;
}

// ---- eyes and brows: the rest shapes, moved
function eyePose(part: FKPart, e: Eye, sign: number): Record<string, Bez> {
  const rest: Record<string, Bez> = {};
  for (const l of part.layers) { const b = l.role.startsWith("line") ? l.poses[LINE_ON] : restOf(l, part); if (b) rest[l.role] = b; }
  const ballB = rest.ball || rest.cornea, B = bbox([ballB]), C: P = [B.cx, B.cy];
  const arc = e.arc || 0, sx = (e.s ?? 1) * (e.sx ?? 1), sy = arc ? 0.02 : (e.s ?? 1) * (e.sy ?? 1);
  const S = ([x, y]: P): P => [C[0] + (x - C[0]) * sx, C[1] + (y - C[1]) * sy];
  const bend = ([x, y]: P): P => { if (!arc) return [x, y]; const u = Math.max(-1, Math.min(1, (x - C[0]) / ((B.w / 2) * sx || 1))); return [x, y - arc * B.h * 0.34 * (1 - u * u) + arc * B.h * 0.12]; };
  const dTop = C[1] - (B.h / 2) * sy - B.y0, dBot = C[1] + (B.h / 2) * sy - B.y1;
  const cor = rest.cornea ? bbox([rest.cornea]) : B, mx = Math.max(0, B.w / 2 - cor.w / 2) * 0.85, my = Math.max(0, B.h / 2 - cor.h / 2) * 0.8;
  const out: Record<string, Bez> = {};
  for (const [role, b] of Object.entries(rest)) {
    if (role === "ball" && arc) { const hw = (B.w / 2) * 0.92 * sx, y0 = arc * B.h * 0.12, yt = -arc * B.h * 0.2; out[role] = mapB(lens({ w: hw, cy: y0, top: yt - 0.5, bot: yt + 0.5 }), ([x, y]) => [C[0] + x, C[1] + y]); }   // a clean closed-eye arc
    else if (role === "ball") out[role] = mapB(b, (p) => bend(S(p)));
    else if (role === "cornea" || role === "pupil" || role === "shine") { const k = arc ? 0.02 : e.cs ?? 1, dx = (e.x || 0) * mx * (rest.ball ? 1 : 0.3), dy = (e.y || 0) * my * (rest.ball ? 1 : 0.3); out[role] = mapB(b, ([x, y]) => bend(S([cor.cx + (x - cor.cx) * k + dx, cor.cy + (y - cor.cy) * k + dy]))); }
    else if (role === "lid" || role === "lidShadow") { const lb = bbox([rest.lid || b]), R = rot([lb.cx, lb.y1], (e.r || 0) * sign), dy = arc ? -B.h : dTop + (e.c || 0) * B.h * sy * 1.1; out[role] = mapB(b, (p) => { const q = R(p); return [q[0], q[1] + dy]; }); }
    else if (role === "lower") { const ob = bbox([b]), R = rot([ob.cx, ob.y0], (e.lr || 0) * sign), dy = arc ? B.h : dBot - (e.lo || 0) * B.h * sy * 0.5; out[role] = mapB(b, (p) => { const q = R(p); return [q[0], q[1] + dy]; }); }
    else if (role === "lineTop") out[role] = e.lt ? mapB(b, ([x, y]) => [x, y + dTop]) : point(b, [B.cx, B.y0 - B.h * 0.1 + dTop]);
    else if (role === "lineBottom") out[role] = e.lb ? mapB(b, ([x, y]) => [x, y + dBot]) : point(b, [B.cx, B.y1 + B.h * 0.1 + dBot]);
    else out[role] = mapB(b, (p) => bend(S(p)));
  }
  for (const k of Object.keys(out)) out[k] = round(out[k]);
  return out;
}
function browPose(part: FKPart, w: Brow, sign: number, R: number): Record<string, Bez> {
  const rest: Record<string, Bez> = {};
  for (const l of part.layers) { const b = restOf(l, part); if (b) rest[l.role] = b; }
  const B = bbox(Object.values(rest)), turn = rot([B.cx, B.cy], (w.r || 0) * sign), out: Record<string, Bez> = {};
  for (const [role, b] of Object.entries(rest)) out[role] = round(mapB(b, (p) => { const q = turn(p), u = Math.max(-1, Math.min(1, (p[0] - B.cx) / (B.w / 2 || 1))); return [q[0], q[1] + (w.y || 0) * R - (w.k || 0) * R * 0.06 * (1 - u * u)]; }));
  return out;
}

// add the missing expressions to a face (poses you already have keep your drawing)
export function addExpressionSet(L: FaceKitLayer): number {
  ensureEyeLines(L);
  const cxOf = (p: FKPart) => { const bs = p.layers.map((l) => restOf(l, p)).filter(Boolean) as Bez[]; return bs.length ? bbox(bs).cx : 0; };
  const eyes = L.parts.filter((p) => p.kind === "eye"), mid = eyes.length ? eyes.reduce((a, p) => a + cxOf(p), 0) / eyes.length : 0;
  let added = 0;
  for (const part of L.parts) {
    if (part.kind !== "eye" && part.kind !== "brow" && part.kind !== "mouth") continue;
    const left = cxOf(part) < mid || (eyes.length < 2 && part.side !== "R"), sign = left ? 1 : -1;
    const add: Record<string, Record<string, Bez>> = {};
    for (const name of EXPRESSION_NAMES) {
      if (part.poses.includes(name)) continue;
      const X = EXPRESSIONS[name];
      const shapes = part.kind === "eye" ? eyePose(part, { ...X.eye, ...(left ? X.eyeA : X.eyeB) }, sign) : part.kind === "brow" ? browPose(part, { ...X.brow, ...(left ? X.browA : X.browB) }, sign, L.radius) : mouthPose(part, X.mouth);
      if (shapes) add[name] = shapes;
    }
    const names = Object.keys(add);
    if (!names.length) continue;
    for (const l of part.layers) { const np = { ...l.poses }; for (const n of names) if (add[n][l.role]) np[n] = add[n][l.role]; l.poses = np; }
    part.poses = [...part.poses, ...names];
    added += names.length;
  }
  return added;
}
