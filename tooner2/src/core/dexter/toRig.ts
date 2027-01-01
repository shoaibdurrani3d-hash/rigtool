// Dexter-style characters: what the Dexter Character Builder (docs/prototypes/dexter/builder, opened inside Tooner by ui/dexterWindow.tsx)
// hands over -> a rigged Tooner character, built the way Max and Mia are (modes/baseChars.ts), so the SAME 360 turn plays it:
//  - the builder draws every part at the 5 key angles (its export.js: plain shapes, turned to the right); each shape gets its drawing for
//    every angle (extra.views). Head shapes turn on the head's ball between two drawn angles and change over half way (rig.headViews +
//    head360.ts: Tooner's 360 head); body shapes run on one smooth curve through the 5 angles;
//  - joints: the builder's own shoulder / elbow / wrist / hip / knee / ankle in every view (nothing guessed); arms and legs bend smoothly;
//  - the face features are named layers (eye_l, iris_l, brow_l, nose, mouth...): expressions, blink, lip-sync, head turn up / down;
//  - the hands of the builder's sheet are the hand parts' sprites (a key switches; Morph can be switched on in the Sprite Editor);
//  - soft shading = each part's own inner shade (it follows every pose and the light stays where it is).
import type { Geom, Id, Paint, Scene, SceneNode, ShapeNode, Stroke, Texture } from "../types";
import { addNodes, uid } from "../doc";
import { affApply, affInv, affMul, geomBox, type Aff } from "../geom";
import { parseD as readD, toD, type SubPath } from "../paths";
import { normalizePath, parseColor, parseTransform, parseXML } from "../../gen/svg";
import { SLOTS, applyRigs, bipedBones, partBind, poseBones, rigOf, setRig, type Bone, type BoneRest, type Rig, type Slot, type Views, type ShapeDraw } from "../rig";
import type { FaceEl, Head360, HPoint, HXf } from "../head360";
import type { JointMerge } from "../outlineMerge";
import type { ShadeSpec } from "../shading";
import { bendPreset } from "../bend";
import { ensureFx } from "../faceSetup";
import { setMasked } from "../headLayers";
import type { SpriteItem, SpriteRef } from "../sprites";
import { addToeBones } from "../toes";
import { readyTurn, setPitch } from "../turnRig";
import { VISEMES } from "../visemes";

type XY = [number, number];
interface PartInfo { n: string; lay: string; m: "face" | "body"; t: string; sp?: string; side?: "L" | "R"; of?: string; mask?: string; dyn?: string; sh?: [number, number, number, string] }
type Out = [string, string][];      // [part id, its drawing as SVG], back to front
/** what the builder hands over (its export.js, tnExport) */
export interface DexData {
  v: number; cx: number; ground: number; top: number; sex: "m" | "f"; ink: string; line: number; d3: number; col: { skin: string; hair: string };
  parts: Record<string, PartInfo>; views: Record<string, Out>; viewsL?: Record<string, Out>;      // (viewsL = the head turned to the left, as seen)
  joints: Record<string, Record<string, XY>>;
  kinds?: Record<string, Record<string, string>>; w?: Record<string, number>; lc?: Record<string, string>; groups?: string[][]; grad?: Record<string, Record<string, string>>;      // (groups = parts that show one outline; grad = the colour on the side away from the light) body shapes: the line of every piece of the outline (0 / 3 = line, 1 / 4 = a line that fades out / in, 2 = none), its width and colour
  hands: Record<"L" | "R", { n: string; h: Out }[]>; handNow: Record<"L" | "R", number>; mouths: Record<string, Record<string, Out> & { L?: Record<string, Out> }>;
  state?: unknown; name?: string;
}
/** where the head goes behind the neck (and its back in front of it): a point of its own on the pad, late enough that jaw and neck no longer lie on each other */
const SWX = 1.43, SWA = ((SWX + 1.5) / 2) * 90, FROM: Record<Slot, number> = { 0: -1, 45: 22.5, 90: 67.5, 135: SWA, 180: 157.5 }, TILL: Record<Slot, number> = { 0: 22.5, 45: 67.5, 90: SWA, 135: 157.5, 180: 181 };
const spanOf = (s: Slot[]): [number, number] => (s.length ? [FROM[Math.min(...s) as Slot], TILL[Math.max(...s) as Slot]] : [999, 999]);
export const DEX_H = 300;      // a Dexter character's height in Tooner units

// ---- the builder's SVG -> plain shapes ----
type El = ReturnType<typeof parseXML>;
interface Prim { d: string; fill: Paint | null; stroke: Stroke | null; op: number; blur: number; clip: string[]; tag: string; main?: boolean; img?: { href: string; x: number; y: number; w: number; h: number; M: Aff }; mul?: boolean; k?: number }      // k = its number in the part's drawing
const I: Aff = [1, 0, 0, 1, 0, 0], num = (v: string | undefined, d = 0) => { const q = parseFloat(v ?? ""); return Number.isFinite(q) ? q : d; };
const r2 = (v: number) => Math.round(v * 100) / 100, same = (m: Aff) => m.every((v, i) => Math.abs(v - I[i]) < 1e-9);
/** a path through a matrix (points and handles: exact) */
// path data read once per character (the same outline is asked for many times while it is built): READ ONLY
const READ = new Map<string, ReturnType<typeof readD>>();
const parseD = (d: string): ReturnType<typeof readD> => { let p = READ.get(d); if (!p) READ.set(d, (p = readD(d))); return p; };
export function xfPath(d: string, m: Aff): string {
  return toD(parseD(d).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((n) => { const [x, y] = affApply(m, n.x, n.y); return { x: r2(x), y: r2(y), ix: r2(m[0] * n.ix + m[2] * n.iy), iy: r2(m[1] * n.ix + m[3] * n.iy), ox: r2(m[0] * n.ox + m[2] * n.oy), oy: r2(m[1] * n.ox + m[3] * n.oy) }; }) })));
}
const ellipse = (cx: number, cy: number, rx: number, ry: number) => { const k = 0.5523, a = rx * k, b = ry * k; return `M ${cx - rx} ${cy} C ${cx - rx} ${cy - b} ${cx - a} ${cy - ry} ${cx} ${cy - ry} C ${cx + a} ${cy - ry} ${cx + rx} ${cy - b} ${cx + rx} ${cy} C ${cx + rx} ${cy + b} ${cx + a} ${cy + ry} ${cx} ${cy + ry} C ${cx - a} ${cy + ry} ${cx - rx} ${cy + b} ${cx - rx} ${cy} Z`; };
const FAR = "farc";      // the builder's cut of the front hair seen from the side (what hangs beyond the face lies behind it)
interface Ctx { el: Map<string, El> }
/** every drawing of one angle read once: its parts' SVG + the clips / gradients they share */
function readView(out: Out): { id: string; root: El }[] & { ctx: Ctx } {
  const ctx: Ctx = { el: new Map() }, L = out.map(([id, h]) => ({ id, root: parseXML(`<svg>${h}</svg>`) })) as { id: string; root: El }[] & { ctx: Ctx };
  const ids = (e: El) => { if (e.attrs.id && !ctx.el.has(e.attrs.id)) ctx.el.set(e.attrs.id, e); e.kids.forEach(ids); }; L.forEach((q) => ids(q.root)); L.ctx = ctx; return L;
}
const clipD = (ctx: Ctx, id: string): string => ctx.el.get(id)?.kids.find((k) => k.attrs.d)?.attrs.d ?? "";
const refId = (v: string | undefined) => /url\(\s*#([^)]+)\)/.exec(v ?? "")?.[1];
const paintIn = (p: Paint | null, m: Aff): Paint | null => { const s = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); if (!p || p.type === "solid") return p; const q = (x: number, y: number) => affApply(m, x, y);
  if (p.type === "linear") { const a = q(p.x0, p.y0), b = q(p.x1, p.y1); return { ...p, x0: a[0], y0: a[1], x1: b[0], y1: b[1] }; } if (p.type === "radial") { const c = q(p.cx, p.cy); return { ...p, cx: c[0], cy: c[1], r: p.r * s }; }
  if (p.type === "freeform") return { ...p, points: p.points.map((z) => { const c = q(z.x, z.y); return { ...z, x: c[0], y: c[1] }; }) }; return p; };
function prims(root: El, ctx: Ctx, self: string, M0: Aff = I): Prim[] {
  const out: Prim[] = [], own = clipD(ctx, "c_" + self);
  const paint = (v: string | undefined): Paint | null => {
    if (!v || v === "none") return null; const id = refId(v); if (!id) { const c = parseColor(v); return c ? { type: "solid", color: c } : null; }
    const g = ctx.el.get(id); if (!g) return null;
    if (g.tag === "tnfree") { const points = (g.attrs.p ?? "").split(";").map((q) => q.split(" ")).filter((q) => q.length >= 3).map(([x, y, c, rx, ry, rot]) => ({ x: +x, y: +y, color: c, ...(rx && (+rx !== 1 || +ry !== 1) ? { rx: +rx, ry: +ry } : {}), ...(rot && +rot ? { rot: +rot } : {}) })); return points.length ? { type: "freeform", points } : null; }
    const stops = g.kids.filter((q) => q.tag === "stop").map((q) => ({ at: Math.max(0, Math.min(1, num(q.attrs.offset))), color: parseColor(q.attrs["stop-color"]) ?? "#000000" })); if (!stops.length) return null;
    return g.tag === "linearGradient" ? { type: "linear", x0: num(g.attrs.x1), y0: num(g.attrs.y1), x1: num(g.attrs.x2), y1: num(g.attrs.y2), stops } : { type: "radial", cx: num(g.attrs.cx), cy: num(g.attrs.cy), r: num(g.attrs.r, 1), stops };
  };
  const walk = (e: El, M: Aff, op: number, clip: string[], blur: number, tag: string, mul: boolean) => {
    if (["defs", "clipPath", "mask", "filter", "linearGradient", "radialGradient", "tnfree", "use"].includes(e.tag)) return;
    const a = e.attrs, m = a.transform ? affMul(M, parseTransform(a.transform) as Aff) : M, o = op * num(a.opacity, 1), c = refId(a["clip-path"]), cl = c ? [...clip, c] : clip, f = refId(a.filter), b = f ? num(/(\d+)$/.exec(f)?.[1]) : blur, t = a["data-t"] ?? tag, mu = mul || /multiply/.test(a.style ?? "");
    if (e.tag === "g" || e.tag === "svg" || e.tag === "#root") { e.kids.forEach((q) => walk(q, m, o, cl, b, t, mu)); return; }
    if (e.tag === "image") { out.push({ d: "", fill: null, stroke: null, op: o, blur: 0, clip: cl, tag: t, img: { href: a.href ?? "", x: num(a.x), y: num(a.y), w: num(a.width), h: num(a.height), M: m } }); return; }
    let d = e.tag === "path" ? a.d ?? "" : e.tag === "ellipse" ? ellipse(num(a.cx), num(a.cy), num(a.rx), num(a.ry)) : e.tag === "rect" ? `M ${num(a.x)} ${num(a.y)} H ${num(a.x) + num(a.width)} V ${num(a.y) + num(a.height)} H ${num(a.x)} Z` : ""; if (!d) return;
    const fill = paint(a.fill), sc = parseColor(a.stroke), stroke = sc ? { color: sc, width: num(a["stroke-width"], 1) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) } : null; if (!fill && !stroke) return;
    const main = !!fill && cl.every((q) => q === FAR) && !!own && d === own; if (/[AHVQSTa-z]/.test(d.replace(/e/g, ""))) d = normalizePath(d, m as never); else if (!same(m)) d = xfPath(d, m);      // (arcs of round line ends)
    out.push({ d, fill, stroke, op: o, blur: b, clip: cl, tag: t, ...(main ? { main } : {}), ...(mu ? { mul: true } : {}) });
  };
  walk(root, M0, 1, [], 0, "", false); out.forEach((p, i) => { p.k = i; if (!same(M0)) p.fill = paintIn(p.fill, M0); }); return out;
}
const inside = (P: XY[], x: number, y: number) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

// ---- the same shape at every angle: the lists of the 5 angles lined up by what each shape is ----
interface Merged { sig: string; at: Partial<Record<Slot, Prim>>; ref: Prim }
const colKey = (p: Paint | null) => (!p ? "-" : p.type === "solid" ? p.color : p.type);
const sigOf = (p: Prim) => (p.main ? "main" : [p.tag, colKey(p.fill), p.stroke ? p.stroke.color : "-", p.blur ? 1 : 0, Math.round(p.op * 20), p.clip.some((q) => q !== FAR) ? 1 : 0, p.img ? "img" : ""].join("|"));
type Desc = { x: number; y: number; a: number | null };
const bb4 = (d: string) => geomBox({ type: "path", d });
/** where a piece lies in its part (0..1) and, for a long thin one, which way it runs */
function descOf(p: Prim, B: { x0: number; y0: number; x1: number; y1: number } | null): Desc | null {
  if (!B || p.img || !p.d) return null; const N = parseD(p.d).flatMap((q) => q.nodes); if (!N.length) return null; const w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1, mx = N.reduce((t, q) => t + q.x, 0) / N.length, my = N.reduce((t, q) => t + q.y, 0) / N.length; let xx = 0, yy = 0, xy = 0; for (const q of N) { const a = q.x - mx, b = q.y - my; xx += a * a; yy += b * b; xy += a * b; }
  const t = xx + yy, z = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy); return { x: (mx - B.x0) / w, y: (my - B.y0) / h, a: t > 0 && (t - z) / (t + z) < 0.12 ? 0.5 * Math.atan2(2 * xy, xx - yy) : null };
}
const FARAPART = 0.34;
function likeness(a: Desc | null, b: Desc | null): number { if (!a || !b) return 1; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d > FARAPART) return 0; if (a.a !== null && b.a !== null) { let t = Math.abs(a.a - b.a) % Math.PI; t = Math.min(t, Math.PI - t); if (t > 0.9) return 0; } return 1 + 0.6 * (1 - d / FARAPART); }
export function lineUp(lists: Partial<Record<Slot, Prim[]>>, first: Slot[], same9 = false): Merged[] {      // same9: the same drawing at every angle, pressed flat at some of them (an eye): piece by piece, wherever it lies
  const slots = SLOTS.filter((s) => lists[s]?.length); let M: (Merged & { ds: Desc | null })[] = [];
  for (const s of slots) {
    const L = lists[s]!, S = L.map(sigOf), mb = L.filter((p) => p.d && (p.main || !L.some((q) => q.main))).map((p) => bb4(p.d)), B = mb.length ? { x0: Math.min(...mb.map((q) => q.x0)), y0: Math.min(...mb.map((q) => q.y0)), x1: Math.max(...mb.map((q) => q.x1)), y1: Math.max(...mb.map((q) => q.y1)) } : null, D = L.map((p) => (p.main ? null : descOf(p, B)));
    const alone = (j: number) => S.filter((q) => q === S[j]).length === 1 && M.filter((q) => q.sig === S[j]).length === 1;      // (the one soft shadow of a part is the same one wherever it moved: the chin's on the neck)
    const n = M.length, k = L.length, T = Array.from({ length: n + 1 }, () => new Float64Array(k + 1)), W = (i: number, j: number) => (M[i].sig === S[j] ? (same9 ? (M[i].ref.k === L[j].k ? 1.6 : 1) : likeness(M[i].ds, D[j]) || (L[j].blur && alone(j) ? 1 : 0)) : 0);
    for (let i = n - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) { const w = W(i, j); T[i][j] = Math.max(w ? T[i + 1][j + 1] + w : 0, T[i + 1][j], T[i][j + 1]); }
    const out: typeof M = []; let i = 0, j = 0;
    while (i < n || j < k) { const w = i < n && j < k ? W(i, j) : 0; if (w && Math.abs(T[i][j] - (T[i + 1][j + 1] + w)) < 1e-9) { out.push({ ...M[i], at: { ...M[i].at, [s]: L[j] }, ds: D[j] }); i++; j++; } else if (j >= k || (i < n && T[i + 1][j] >= T[i][j + 1])) out.push(M[i++]); else { out.push({ sig: S[j], at: { [s]: L[j] }, ref: L[j], ds: D[j] }); j++; } }
    M = out;
  }
  for (const m of M) { const s = first.find((q) => m.at[q]); if (s !== undefined) m.ref = m.at[s]!; } return M;
}
const signOf = (d: string) => { const n = parseD(d)[0]?.nodes ?? []; return Math.sign(n.reduce((v, q, i) => { const z = n[(i + 1) % n.length]; return v + q.x * z.y - z.x * q.y; }, 0)); };
const backwards = (d: string) => toD(parseD(d).map((sp) => ({ closed: sp.closed, nodes: [...sp.nodes].reverse().map((n) => ({ x: n.x, y: n.y, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy })) })));
/** The head's outlines keep exactly their points; one that runs the other way round (seen from behind) is only read backwards, from the point
 *  that lies like the first point of the angle before it: point goes to point, nothing turns inside out. */
export function sameWay(ds: (string | null)[]): (string | null)[] {
  const out = [...ds]; let prev: string | null = null;
  for (let i = 0; i < ds.length; i++) {
    let d = out[i]; if (!d) continue; if (!prev) { prev = d; continue; }
    const A = parseD(prev), B0 = parseD(d); if (A.length !== 1 || B0.length !== 1 || !A[0].closed || !B0[0].closed || signOf(prev) === signOf(d)) { prev = d; continue; }
    d = backwards(d); const N = parseD(d)[0].nodes, P = A[0].nodes;
    if (N.length === P.length) { const b = bb4(d), a = bb4(prev), un = (q: { x: number; y: number }, z: typeof a) => [(q.x - z.x0) / (z.x1 - z.x0 || 1), (q.y - z.y0) / (z.y1 - z.y0 || 1)], U = P.map((q) => un(q, a)), V = N.map((q) => un(q, b)); let best = 0, bd = Infinity; for (let o = 0; o < N.length; o++) { let t = 0; for (let k = 0; k < N.length; k++) { const q = V[(k + o) % N.length]; t += (q[0] - U[k][0]) ** 2 + (q[1] - U[k][1]) ** 2; } if (t < bd) { bd = t; best = o; } } d = toD([{ closed: true, nodes: N.map((_, k) => N[(k + best) % N.length]) }]); }
    out[i] = d; prev = d;
  }
  return out;
}

/** The same outline at the 5 angles, where its points run the other way round at some of them (the back of an arm or a leg is its mirror):
 *  every angle is read again in the same order - from the top left corner along the top, the right side, the bottom and the left side - so
 *  side blends to side and the limb never turns inside out. Outlines that agree already stay exactly as they are. */
export function agree(ds: (string | null)[], kinds?: (string | null)[]): { d: (string | null)[]; k: string | null } {
  const asIs = { d: ds, k: kinds?.find((q, i) => !!q && !!ds[i]) ?? null };
  const P = ds.map((d) => (d ? parseD(d) : null)), have = P.filter((q): q is NonNullable<typeof q> => !!q); if (have.length < 2 || have.some((q) => q.length !== 1 || q[0].nodes.length < 4 && !q[0].closed || q[0].closed !== have[0][0].closed)) return asIs;
  const area = (n: { x: number; y: number }[]) => n.reduce((v, q, i) => { const z = n[(i + 1) % n.length]; return v + q.x * z.y - z.x * q.y; }, 0), sg = have.map((q) => Math.sign(area(q[0].nodes))); if (sg.every((v) => v === sg[0])) return asIs;
  const flat = (sp: ReturnType<typeof parseD>[number]): XY[] => { const N = sp.nodes, o: XY[] = [], k = sp.closed ? N.length : N.length - 1; for (let i = 0; i < k; i++) { const A = N[i], B = N[(i + 1) % N.length]; for (let t = 0; t < 16; t++) { const u = t / 16, w = 1 - u; o.push([w * w * w * A.x + 3 * w * w * u * (A.x + A.ox) + 3 * w * u * u * (B.x + B.ix) + u * u * u * B.x, w * w * w * A.y + 3 * w * w * u * (A.y + A.oy) + 3 * w * u * u * (B.y + B.iy) + u * u * u * B.y]); } } if (!sp.closed) o.push([N[k].x, N[k].y]); return o; };
  const CNT = [8, 26, 8, 26];      // points on the top, the right, the bottom, the left
  let kinds2: string | null = null;
  const read = (sp: ReturnType<typeof parseD>[number], kd: string | null): string => {
    let L = flat(sp), KL = L.map((_, i) => (kd ? kd[Math.floor(i / 16)] ?? "0" : "0")); if (area(L.map(([x, y]) => ({ x, y }))) < 0) { L = L.reverse(); KL = [...KL.slice(0, -1).reverse(), KL[KL.length - 1]].map((q) => (q === "1" ? "4" : q === "4" ? "1" : q)); } const n = L.length, xs = L.map((q) => q[0]), ys = L.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0 || 1, h = y1 - y0 || 1;
    const corner = (cx: number, cy: number) => { let b = 0, bd = Infinity; L.forEach(([x, y], i) => { const d = Math.abs((x - cx) / w) + Math.abs((y - cy) / h); if (d < bd) { bd = d; b = i; } }); return b; };
    const C = [corner(x0, y0), corner(x1, y0), corner(x1, y1), corner(x0, y1)];      // (y goes down: positive area = clockwise on the screen = top left, top right, bottom right, bottom left)
    const seg = (i: number, j: number, k: number, wrapOk: boolean): XY[] | null => { if (!wrapOk && j < i) return null; const Q: XY[] = []; for (let q = i; ; q = (q + 1) % n) { Q.push(L[q]); if (q === j) break; if (Q.length > n) return null; } const D = [0]; for (let q = 1; q < Q.length; q++) D.push(D[q - 1] + Math.hypot(Q[q][0] - Q[q - 1][0], Q[q][1] - Q[q - 1][1])); const T = D[D.length - 1], o: XY[] = []; let z = 1; for (let q = 0; q < k; q++) { const t = (T * q) / k; while (z < D.length - 1 && D[z] < t) z++; const u = D.length > 1 ? (t - D[z - 1]) / (D[z] - D[z - 1] || 1) : 0; o.push(D.length > 1 ? [Q[z - 1][0] + (Q[z][0] - Q[z - 1][0]) * u, Q[z - 1][1] + (Q[z][1] - Q[z - 1][1]) * u] : [...Q[0]]); } return o; };
    let pts: XY[] = [], cut: number[] = [];
    if (sp.closed) for (let c = 0; c < 4; c++) { cut.push(pts.length); pts.push(...(seg(C[c], C[(c + 1) % 4], CNT[c], true) ?? [L[C[c]]])); }
    else { const s0 = C.map((_, c) => c).sort((q, z) => Math.min(C[q], n) - Math.min(C[z], n)), first = s0[0]; for (let c = 0; c < 3; c++) { const i = (first + c) % 4; cut.push(pts.length); pts.push(...(seg(C[i], C[(i + 1) % 4], CNT[i], false) ?? Array.from({ length: CNT[i] }, () => L[C[i]]))); } pts.push(L[C[(first + 3) % 4]]); cut.push(pts.length - 1); }
    if (kd && kinds2 === null) kinds2 = pts.map((q, i) => { const z = pts[(i + 1) % pts.length], mx = (q[0] + z[0]) / 2, my = (q[1] + z[1]) / 2; let b = 0, bd = Infinity; L.forEach(([x, y], j) => { const d = (x - mx) ** 2 + (y - my) ** 2; if (d < bd) { bd = d; b = j; } }); return KL[b]; }).join("");
    const S = new Set(cut), m = pts.length; return toD([{ closed: sp.closed, nodes: pts.map((q, i) => { if (S.has(i)) return { x: r2(q[0]), y: r2(q[1]), ix: 0, iy: 0, ox: 0, oy: 0 }; const A = pts[(i + m - 1) % m], B = pts[(i + 1) % m], tx = (B[0] - A[0]) / 6, ty = (B[1] - A[1]) / 6; return { x: r2(q[0]), y: r2(q[1]), ix: r2(-tx), iy: r2(-ty), ox: r2(tx), oy: r2(ty) }; }) }]);
  };
  const d = P.map((q, i) => (q ? read(q[0], kinds?.[i] ?? null) : null)); return { d, k: kinds2 };
}
/** the outline of a shape from its own points: the runs that have a line; a fading one is a thin wedge along them (the same points at every angle, so it never leaves its shape) */
export function outlineRuns(kind: string): { a: number; n: number; k: "line" | "in" | "out" }[] {
  const n = kind.length, K = [...kind].map((q) => (q === "2" ? "" : q === "1" ? "out" : q === "4" ? "in" : "line")); if (K.every((q) => q === K[0])) return K[0] ? [{ a: 0, n, k: K[0] as "line" }] : [];
  let s = 0; while (K[s] === K[(s + n - 1) % n]) s++; const out: { a: number; n: number; k: "line" | "in" | "out" }[] = []; for (let i = 0; i < n; ) { const k = K[(s + i) % n]; let j = i; while (j < n && K[(s + j) % n] === k) j++; if (k) out.push({ a: (s + i) % n, n: j - i, k: k as "line" }); i = j; } return out;
}
export function runPath(d: string, r: { a: number; n: number; k: "line" | "in" | "out" }, w: number): string {
  const N = parseD(d)[0].nodes, L = N.length; if (r.k === "line" && r.n === L) return d; const Q = Array.from({ length: r.n + 1 }, (_, i) => N[(r.a + i) % L]);
  if (r.k === "line") return toD([{ closed: false, nodes: Q.map((q, i) => ({ ...q, ...(i === 0 ? { ix: 0, iy: 0 } : {}), ...(i === r.n ? { ox: 0, oy: 0 } : {}) })) }]);
  const P: XY[] = []; for (let i = 0; i < r.n; i++) { const A = Q[i], B = Q[i + 1]; for (let t = 0; t < 5; t++) { const u = t / 5, z = 1 - u; P.push([z * z * z * A.x + 3 * z * z * u * (A.x + A.ox) + 3 * z * u * u * (B.x + B.ix) + u * u * u * B.x, z * z * z * A.y + 3 * z * z * u * (A.y + A.oy) + 3 * z * u * u * (B.y + B.iy) + u * u * u * B.y]); } } P.push([Q[r.n].x, Q[r.n].y]);
  const m = P.length - 1, side = (sg: number) => P.map(([x, y], i): XY => { const A = P[Math.max(0, i - 1)], B = P[Math.min(m, i + 1)], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, u = r.k === "out" ? i / m : 1 - i / m, h = (w / 2) * Math.max(0.04, 1 - u ** 1.6) * sg; return [r2(x - ((B[1] - A[1]) / l) * h), r2(y + ((B[0] - A[0]) / l) * h)]; });
  return [...side(1), ...side(-1).reverse()].map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`).join(" ") + " Z";
}

// ---- the skeleton: the biped's bones with every view's rest from the builder's joints ----
function bonesFrom(J: Record<string, Record<string, XY>>, H: number): Bone[] {
  const seg: Record<string, [string, string]> = { hips: ["hips", "chest"], chest: ["chest", "neck"], neck: ["neck", "head"], head: ["head", "top"] };
  for (const S of ["L", "R"]) { seg["ua" + S] = ["shoulder_" + S, "elbow_" + S]; seg["fa" + S] = ["elbow_" + S, "wrist_" + S]; seg["ha" + S] = ["wrist_" + S, "hand_" + S]; seg["th" + S] = ["hip_" + S, "knee_" + S]; seg["sh" + S] = ["knee_" + S, "ankle_" + S]; seg["ft" + S] = ["ankle_" + S, "toe_" + S]; }
  return bipedBones(H).map((b) => {
    const sg = seg[b.id]; if (!sg) return b; const S9 = J["90"], foot = Math.hypot(S9[sg[1]][0] - S9[sg[0]][0], S9[sg[1]][1] - S9[sg[0]][1]), rest: Partial<Record<Slot, BoneRest>> = {};
    for (const v of SLOTS) { const a = J[v][sg[0]], t = J[v][sg[1]]; rest[v] = b.role === "foot" ? { x: a[0], y: a[1], ang: 0, len: foot } : { x: a[0], y: a[1], ang: (Math.atan2(t[1] - a[1], t[0] - a[0]) * 180) / Math.PI, len: Math.max(0.5, Math.hypot(t[0] - a[0], t[1] - a[1])) }; }
    return { ...b, rest, curve: 1 as const };
  });
}

// ---- which Tooner part / layer a builder part goes into ----
const LIMB: Record<string, string> = { arm: "arm", hand: "hand", leg: "leg", foot: "foot" };
const LIMB_BONE: Record<string, string> = { arm: "ua", hand: "ha", leg: "th", foot: "ft" };
const LAYER: Record<string, string> = { skull: "skull", ear: "ear_l", earl: "ear_l", earF: "ear_r", earlF: "ear_r", face: "face", eyeN: "eye_l", eyeF: "eye_r", nose: "nose", noseP: "nose_side", browN: "brow_l", browF: "brow_r", cap: "hair_cap" };
const LAY: Record<string, string> = { Mouth: "mouth", hf: "hair_front", hs: "hair_style", hb: "hair_back" };
/** how deep each head layer sits on the head's ball (1 = on the face) */
const DEPTH: Record<string, number> = { nose: 1.12, ear_l: 0.9, ear_r: 0.9 };
const NICE: Record<string, string> = { arm: "arm", hand: "hand", leg: "leg", foot: "shoe" };
const FEATURES = ["eye_l", "eye_r", "iris_l", "iris_r", "brow_l", "brow_r", "nose", "mouth"];
const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };

const GROUPS = [["skull", "face", "noseP"], ["hb", "cap", "hf"]];
/** which drawing of the builder a shape was made from: the front and the back are the same drawing for both sides */
interface Src { g: string; k0?: number; k180?: number; sig: string }
interface Built { src: Map<Id, Src>; jx: number; nodes: SceneNode[]; rig: Rig; skins: [Id, string[]][]; masked: Id[]; face: Id; textures: Record<string, Texture> }
function build(D: DexData, cid: Id): Built { const R = side(D, cid, "R"), out = D.viewsL ? joinSides(R, side(D, cid, "L")) : R; READ.clear(); return out; }
/** the character turned to the right; L = only the head, turned to the left (worked out as its mirror image, joinSides puts it the right way round) */
function side(D: DexData, cid: Id, sd: "R" | "L"): Built {
  const L9 = sd === "L", FLP: Aff = L9 ? [-1, 0, 0, 1, 2 * D.cx, 0] : I, NEAR = L9 || !D.viewsL ? "ear_l" : "ear_r", FARE = NEAR === "ear_l" ? "ear_r" : "ear_l", src = new Map<Id, Src>();
  const k = DEX_H / (D.ground - D.top), P: Aff = [k, 0, 0, k, -D.cx * k, -D.ground * k], J: Record<string, Record<string, XY>> = {};
  for (const v of SLOTS) { J[v] = Object.fromEntries(Object.entries(D.joints[v]).map(([n, q]) => [n, affApply(P, q[0], q[1]) as XY])); J[v].top = affApply(P, D.cx, D.top) as XY; }
  const bones = bonesFrom(J, DEX_H), rig: Rig = { bones, parts: [], view: 0, pose: {}, template: "biped", morph: "auto", autoTurn: false, endsFollow: true, headViews: true, footOver: true };
  const MV = new Map(SLOTS.map((v) => [v, poseBones({ ...rig, view: v }, v)])), M0 = MV.get(0)!, frames = new Map<string, Aff>();
  /** page of angle v -> the part's own space (its bone's front rest) */
  const frame = (bone: string, v: Slot): Aff => { const key = bone + v; let m = frames.get(key); if (!m) frames.set(key, (m = affMul(affMul(M0.get(bone)!, affInv(MV.get(v)!.get(bone)!)), P))); return m; };
  const nodes = new Map<Id, SceneNode>(), textures: Record<string, Texture> = {}, order: Id[] = []; const put = (n: SceneNode) => { nodes.set(n.id, n); order.push(n.id); return n.id; };
  const idOf = (key: string) => `${cid}_${key.replace(/[^\w~]+/g, "_")}`;
  const group = (key: string, name: string, parent: Id, visible = true): Id => { const id = idOf(key); if (!nodes.has(id)) { put({ id, kind: "group", name, parent, visible, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] } as SceneNode); const p = nodes.get(parent) as (SceneNode & { children: Id[] }) | undefined; p?.children.push(id); } return id; };
  const info = (id: string): PartInfo => D.parts[id] ?? { n: id, lay: "", m: "face", t: "fill" };
  // ---- every angle read once
  const V = new Map(SLOTS.map((v) => [v, readView(L9 ? (v % 180 ? D.viewsL![v] ?? [] : D.views[v] ?? []).filter(([id]) => id.endsWith("~") || D.parts[id]?.m !== "body") : D.views[v] ?? [])]));
  // where a part goes at angle v
  interface Place { cont: "body" | "head" | "back"; key: string; name: string; bone: string; layer?: string }
  const placeOf = (id: string, v: Slot, list: string[]): Place | null => {
    const p = info(id); if (id.endsWith("~")) return null; if (id === "neck") return { cont: "body", key: "neck", name: "neck", bone: "neck" };
    if (p.m === "body") {
      const q = p.side ? p : p.of ? info(p.of) : p.mask ? info(p.mask) : p, kind = q.sp && q.side ? LIMB[q.sp] : undefined;
      if (kind) return { cont: "body", key: `${kind}_${q.side}`, name: `${NICE[kind]}_${q.side}`, bone: LIMB_BONE[kind] + q.side };      // (bone R = the picture's left seen from the front, as everywhere in Tooner)
      const base = p.of ?? p.mask ?? id, hips = /^(hips|belt|skirt)/.test(base); return { cont: "body", key: base, name: info(base).n.toLowerCase(), bone: hips ? "hips" : "chest" };
    }
    const src = p.of && p.t !== "shade" ? p.of : p.mask && !LAY[p.lay] && !LAYER[id] ? p.mask : id, L = LAYER[src] ?? LAY[info(src).lay] ?? LAY[p.lay] ?? "extra", nk = list.indexOf("neck"), before = nk >= 0 && list.indexOf(id) < nk;
    const cont = v < 67 ? (before ? "back" : "head") : v > 112 ? (before ? "head" : "back") : "head";
    return { cont, key: L, name: L, bone: "head", layer: L };
  };
  // ---- the shapes of every (place, builder part), angle by angle
  interface Bag { place: Place; id: string; lists: Partial<Record<Slot, Prim[]>> }
  const bags = new Map<string, Bag>(), seqs = new Map<Slot, string[]>(), layerSeq = { head: new Map<Slot, string[]>(), back: new Map<Slot, string[]>() };
  for (const v of SLOTS) {
    const W = V.get(v)!, ids = W.map((q) => q.id), seq: string[] = [];
    for (const { id, root } of W) {
      const pl = placeOf(id, v, ids); if (!pl) continue; const bk = `${pl.cont}:${pl.key}:${id}`; let b = bags.get(bk); if (!b) bags.set(bk, (b = { place: pl, id, lists: {} })); b.lists[v] = prims(root, W.ctx, id, FLP);
      if (pl.cont === "body") { const i = seq.indexOf(pl.key); if (i >= 0) seq.splice(i, 1); seq.push(pl.key); }
      else { const m = layerSeq[pl.cont], l = m.get(v) ?? []; if (!l.includes(pl.key)) l.push(pl.key); m.set(v, l); }
    }
    seqs.set(v, seq);
  }
  const mainOf = new Map<string, Id>(), lineIds = new Map<string, Id[]>();      // a builder part's main shape (the clip of what lies in it), a Tooner part's outlines
  const shapeNode = (key: string, name: string, parent: Id, views: Views, r: Prim, m: Aff, extra: Record<string, unknown>): Id => {
    const g0 = views[0] ?? SLOTS.map((v) => views[v]).find((g) => !!g)!, id = idOf(key), s = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    put({ id, kind: "shape", name, parent, visible: !!views[0], locked: false, opacity: r.op, depth: 1, t: { ...T0 }, geom: g0, fill: paintIn(r.fill, m), stroke: r.stroke ? { color: r.stroke.color, width: r2(r.stroke.width * s) } : null, ...(r.blur ? { blur: r2(r.blur * s) } : {}), ...(r.mul ? { blend: "multiply" } : {}), extra: { views, ...extra } } as ShapeNode);
    (nodes.get(parent) as SceneNode & { children: Id[] }).children.push(id); return id;
  };
  const shadeOf = (id: string, geom: Geom, s: number): ShadeSpec | null => { const q = info(id).sh; if (id === "hips" || !q || D.d3 < 0.02 || q[1] < 0.02) return null; const b = geomBox(geom), size = Math.max(1e-3, Math.min(b.x1 - b.x0, b.y1 - b.y0)), amount = Math.max(0.12, Math.min(0.85, ((q[0] * 1.5 + q[2] * 0.75) * s) / (0.55 * size)));
    const np = id === "noseP" ? 0.35 : 1; return { on: true, type: "soft", amount: amount * np, opacity: np * Math.min(0.75, q[1] * 1.15 * D.d3), color: q[3], hi: "#ffffff", tone: 0.15, light: "angle", angle: LIMB[info(id).sp ?? ""] ? -165 : id === "neck" ? -179 : -145, own: true }; };
  const frontOf = new Map<string, Id>(), rounds: { id: Id; part: string; cont: "head" | "back" }[] = [];
  const BIG = "M -900 -900 H 1900 V 3600 H -900 Z", farMask = new Map<Id, Id>();
  /** how far the outline goes left / right between two heights */
  const reach = (d: string, ya: number, yb: number): [number, number] => { let a = Infinity, b = -Infinity; for (const sp of parseD(d)) for (let i = 0; i < sp.nodes.length; i++) { const A = sp.nodes[i], B = sp.nodes[(i + 1) % sp.nodes.length]; for (let t = 0; t <= 8; t++) { const u = t / 8, z = 1 - u, y = z * z * z * A.y + 3 * z * z * u * (A.y + A.oy) + 3 * z * u * u * (B.y + B.iy) + u * u * u * B.y; if (y < ya || y > yb) continue; const x = z * z * z * A.x + 3 * z * z * u * (A.x + A.ox) + 3 * z * u * u * (B.x + B.ix) + u * u * u * B.x; a = Math.min(a, x); b = Math.max(b, x); } } return b > a ? [a, b] : [bb4(d).x0, bb4(d).x1]; };
  const runBox = (id: string, m0: Aff, v: Slot): [number, number] | null => { const G = (D.groups ?? GROUPS).find((g) => g.includes(id)), ids = G ? (G.includes("face") ? ["face"] : G) : [id]; if (G?.includes("face")) { v = 45; m0 = frame("head", 45); } let x0 = Infinity, x1 = -Infinity; for (const b of bags.values()) if (ids.includes(b.id)) { const p = b.lists[v]?.find((q) => q.main); if (!p) continue; const q = bb4(xfPath(p.d, m0)); x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); } return x1 > x0 ? [x0, x1] : null; };
  /** the hips end as wide as the legs under them (else the legs stick out beside them, a step) */
  const legsAt = (v: Slot, y: number): [number, number] | null => { let a = Infinity, b = -Infinity; for (const g of bags.values()) if (g.place.cont === "body" && /^leg_/.test(g.place.key)) { const p = g.lists[v]?.find((q) => q.main); if (!p) continue; const q = bb4(p.d); if (q.y1 < y) continue; const [x0, x1] = reach(p.d, Math.max(y, q.y0) - 1, Math.max(y, q.y0) + 14); a = Math.min(a, x0); b = Math.max(b, x1); } return b > a ? [a, b] : null; };
  const flare = (p: Prim, v: Slot): Prim => { const B = bb4(p.d), L = legsAt(v, B.y1 - 4); if (!L) return p; const cx = (B.x0 + B.x1) / 2, [hx0, hx1] = reach(p.d, B.y1 - 22, B.y1 + 1), dl = Math.min(0, L[0] - hx0), dr = Math.max(0, L[1] - hx1), t = (y: number) => { const u = Math.max(0, Math.min(1, (y - B.y0) / (B.y1 - B.y0 || 1))); return u * u * (3 - 2 * u); };
    return { ...p, d: toD(parseD(p.d).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((n) => { const k = n.x < cx ? dl : dr, side = Math.min(1, Math.abs(n.x - cx) / ((B.x1 - B.x0) / 2 || 1)); return { ...n, x: n.x + k * t(n.y) * side }; }) }))) }; };
  /** below the top of the legs the hips run in under them: their lower corners never stand out beside a leg that swings */
  const hipK: Partial<Record<Slot, string>> = {};      // (its line follows its points: which stretch of the outline has a line)
  const under = (p: Prim, v: Slot): Prim => { const B = bb4(p.d); let top = -Infinity; for (const g of bags.values()) if (g.place.cont === "body" && /^leg_/.test(g.place.key)) { const q = g.lists[v]?.find((z) => z.main); if (q && bb4(q.d).y0 < B.y1) top = Math.max(top, bb4(q.d).y0); } const cut = top + 2.6, H = B.y1 - B.y0; if (!Number.isFinite(cut) || cut < B.y0 + 0.2 * H || cut > B.y1 - 1 || B.y1 - cut > 0.7 * H) return p; const cx = (B.x0 + B.x1) / 2;
    const kd = D.kinds?.[v]?.hips; let ks = "";
    const r = { ...p, d: toD(parseD(p.d).map((sp) => { const n = sp.nodes.map((q) => ({ ...q })), out: typeof n = []; for (let i = 0; i < n.length; i++) { const a = n[i], b = n[(i + 1) % n.length]; out.push(a); ks += kd?.[i] ?? ""; if ((!sp.closed && i === n.length - 1) || (a.y - cut) * (b.y - cut) >= 0) continue;
      const Y = (t: number) => { const u = 1 - t; return u * u * u * a.y + 3 * u * u * t * (a.y + a.oy) + 3 * u * t * t * (b.y + b.iy) + t * t * t * b.y; }; let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if ((Y(m) - cut) * (a.y - cut) > 0) lo = m; else hi = m; } const t = (lo + hi) / 2, mix = (p0: XY, p1: XY): XY => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t], P0: XY = [a.x, a.y], P1: XY = [a.x + a.ox, a.y + a.oy], P2: XY = [b.x + b.ix, b.y + b.iy], P3: XY = [b.x, b.y], q0 = mix(P0, P1), q1 = mix(P1, P2), q2 = mix(P2, P3), r0 = mix(q0, q1), r1 = mix(q1, q2), z = mix(r0, r1);
      a.ox = q0[0] - a.x; a.oy = q0[1] - a.y; b.ix = q2[0] - b.x; b.iy = q2[1] - b.y; out.push({ ...a, x: z[0], y: z[1], ix: r0[0] - z[0], iy: r0[1] - z[1], ox: r1[0] - z[0], oy: r1[1] - z[1] }); ks += kd?.[i] ?? ""; }
      return { closed: sp.closed, nodes: out.map((q) => { const sq = (x: number, y: number) => (y > cut + 0.01 ? cx + (x - cx) * 0.4 : x); return q.y > cut + 0.01 ? { ...q, x: sq(q.x, q.y), ix: q.ix * 0.4, ox: q.ox * 0.4 } : { ...q, ...(q.iy > 0 && Math.abs(q.y - cut) < 0.01 ? { ix: 0, iy: 0 } : {}), ...(q.oy > 0 && Math.abs(q.y - cut) < 0.01 ? { ox: 0, oy: 0 } : {}) }; }) }; })) }; if (kd) hipK[v] = ks; return r; };
  /** the shapes of one builder part into `parent`; pick = only these tags (an eye is split into its white, lids and iris) */
  const pour = (b: Bag, parent: Id, first: Slot[], o: { key: string; bone: string; smooth?: boolean; pick?: (p: Prim) => boolean; noMask?: boolean; head?: boolean; seen?: Slot[]; fillIn?: Partial<Record<Slot, string>>; round?: boolean; whole?: boolean; follow?: Views; feature?: boolean; fade?: [number, number]; from?: number }) => {
    const lists: Partial<Record<Slot, Prim[]>> = {};
    for (const v of SLOTS) { const l = b.lists[v]; if (!l) continue; const ctx = V.get(v)!.ctx, far = clipD(ctx, FAR), FP = far ? (far.match(/-?[\d.]+/g) ?? []).map(Number).reduce<XY[]>((q, n, i, a) => (i % 2 ? [...q, affApply(FLP, a[i - 1], n) as XY] : q), []) : null;
      const own = (o.round || (b.place.cont === "body" && !!D.kinds?.[v]?.[b.id])) && l.some((p) => p.main);      // (its outline is made from the shape's own points below)
      lists[v] = (o.whole ? l.map((p) => (p.clip.includes(FAR) ? { ...p, clip: p.clip.filter((c) => c !== FAR) } : p)) : l).filter((p) => !(own && !p.main && p.clip.every((q) => q === FAR) && !p.img && !p.blur)).map((p) => (b.id === "hips" && p.main ? under(flare(p, v), v) : p)).filter((p) => !o.pick || o.pick(p)).filter((p) => { if (p.img) return true; if (p.clip.includes(FAR) && p.clip.length > 1 && FP) return parseD(p.d).every((sp) => sp.nodes.every((n) => inside(FP, n.x, n.y))); return true; }); }
    const outl: (() => void)[] = [];
    let mainV: Views | null = null, mainAt: Partial<Record<Slot, Prim>> = {};
    lineUp(lists, first, o.feature).forEach((m, i) => {
      const r = m.ref, views: Views = {}; let any: Slot | null = null; for (const v of SLOTS) { const p = m.at[v]; if (p && !p.img) { views[v] = { type: "path", d: xfPath(p.d, frame(o.bone, v)) }; any ??= v; } else views[v] = null; }
      const kd = r.main && b.place.cont === "body" ? SLOTS.map((v) => (views[v] ? (b.id === "hips" ? hipK[v] : undefined) ?? D.kinds?.[v]?.[b.id] ?? null : null)) : undefined, raw = SLOTS.map((v) => (views[v] as { d: string } | null)?.d ?? (r.main ? o.fillIn?.[v] ?? null : null)), ag = o.head ? { d: sameWay(raw), k: null } : /^hand_/.test(b.place.key) /* a hand keeps every point: read again corner to corner, its fingertips turned into spikes */ ? { d: sameWay(raw), k: kd?.find((q, z) => !!q && !!raw[z]) ?? null } : agree(raw, kd); SLOTS.forEach((v, q) => { if (ag.d[q]) views[v] = { type: "path", d: ag.d[q]! }; });
      let near: Slot[] | null = null;
      if (o.smooth && r.main) { mainV = views; mainAt = m.at; }
      else if (o.smooth && (mainV ?? o.follow) && !r.img) { const MV2: Views = (mainV ?? o.follow)!, at = m.at; if (mainV && SLOTS.every((v) => !at[v] || (!!mainAt[v] && at[v]!.d === mainAt[v]!.d))) for (const v of SLOTS) views[v] = MV2[v] ?? null;
        else { const has = SLOTS.filter((v) => at[v]); for (const v of SLOTS) { if (views[v] || !MV2[v]) continue; const w = [...has].sort((x, y) => Math.abs(x - v) - Math.abs(y - v)).find((q) => MV2[q]); if (w === undefined) continue; const A = geomBox(MV2[w]!), B = geomBox(MV2[v]!), sx = (B.x1 - B.x0) / (A.x1 - A.x0 || 1), sy = (B.y1 - B.y0) / (A.y1 - A.y0 || 1); views[v] = { type: "path", d: xfPath((views[w] as { d: string }).d, [sx, 0, 0, sy, B.x0 - A.x0 * sx, B.y0 - A.y0 * sy]) }; if (!o.fillIn?.[v] || mainAt[v]) near = has; } } }
      if (o.feature) { const has = SLOTS.filter((v) => views[v]); for (const v of SLOTS) if (!views[v] && has.length) { views[v] = views[[...has].sort((x, y) => Math.abs(x - v) - Math.abs(y - v))[0]]!; near = has; }
        if (has.includes(135)) near = SLOTS.filter((v) => v < 135 && (has.includes(v) || !near));      // (off the face by then)
        const f1 = faceD[135], f2 = faceD[180]; if (f1 && f2 && has.includes(135) && !has.includes(180)) { const d = (views[135] as { d: string }).d, q = bb4(d), dx = reach(f2, q.y0 - 1, q.y1 + 1)[1] - reach(f1, q.y0 - 1, q.y1 + 1)[1]; views[180] = { type: "path", d: xfPath(d, [1, 0, 0, 1, dx, 0]) }; } }      // (gone round the edge of the face: it stays behind the edge)
      const key = `${o.key}_${i}`, m0 = frame(o.bone, first.find((v) => m.at[v]) ?? any ?? 0), nm = r.main ? info(b.id).n : `${info(b.id).n} ${i + 1}`, turn: Record<string, unknown> = { turn: "smooth", tw: o.head ? "mono" : "curve", ...(o.fade ? { fade: o.fade } : {}) }, sn = near ? near.filter((v) => !o.seen || o.seen.includes(v)) : o.seen; if (sn) { if (o.head) turn.span = o.from !== undefined ? [Math.min(o.from, spanOf(sn)[0]) === o.from || sn[0] === 45 ? o.from : spanOf(sn)[0], spanOf(sn)[1]] : spanOf(sn); else turn.seen = sn; }
      if (r.img) { const q = r.img, W = affMul(m0, q.M), c = affApply(W, q.x + q.w / 2, q.y + q.h / 2), sx = Math.hypot(W[0], W[1]), w = q.w * sx, h = q.h * Math.hypot(W[2], W[3]), tex = idOf(key + "_tex"), id = idOf(key); textures[tex] = { id: tex, name: nm, kind: "image", data: q.href, w: 100, h: 100 };
        put({ id, kind: "shape", name: nm, parent, visible: true, locked: false, opacity: r.op, depth: 1, t: { x: c[0], y: c[1], rot: (Math.atan2(W[1], W[0]) * 180) / Math.PI, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "texture", tex, scale: w, angle: 0, ox: -w / 2, oy: -h / 2, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null, ...(mainOf.has(b.id) && r.clip.length ? { extra: { mask: { id: mainOf.get(b.id)!, mode: "alpha", invert: false } } } : {}) } as ShapeNode); (nodes.get(parent) as SceneNode & { children: Id[] }).children.push(id); return; }
      if (any === null) return;
      const extra: Record<string, unknown> = { ...turn };
      if (r.main) { const sh = shadeOf(b.id, views[0] ?? views[any]!, Math.sqrt(Math.abs(m0[0] * m0[3] - m0[1] * m0[2]))); if (sh) extra.shade = sh; }
      const inner = r.clip.filter((c) => c !== FAR), by = inner.length && !o.noMask ? [...inner].reverse().map((c) => mainOf.get(o.key.startsWith("mouth") ? `${o.key.split("|")[0]}|${c.slice(2)}` : c.slice(2))).find((q) => !!q) : undefined;
      if (by) extra.mask = { id: by, mode: "alpha", invert: false };
      else if (SLOTS.some((v) => m.at[v]?.clip.includes(FAR))) {      // the front hair from the side: the part beyond the face is cut off there
        let fm = farMask.get(parent); if (!fm) { const c90 = xfPath(clipD(V.get(90)!.ctx, FAR) || BIG, affMul(frame(o.bone, 90), FLP)), hb = SLOTS.flatMap((v) => { const d = b.lists[v]?.find((q) => q.main)?.d; return d ? [bb4(xfPath(d, frame(o.bone, v)))] : []; }), hx0 = Math.min(...hb.map((q) => q.x0)) - 6, hx1 = Math.max(...hb.map((q) => q.x1)) + 6, hy0 = Math.min(...hb.map((q) => q.y0)) - 6, hy1 = Math.max(...hb.map((q) => q.y1)) + 6;
          // (kept to the hair's own size; its front edge comes in from the side while the head turns)
          const cut = (wide: boolean) => toD(parseD(c90).map((sp) => ({ closed: true, nodes: sp.nodes.map((n, z) => ({ x: r2(z === 0 || z >= sp.nodes.length - 1 || n.x < hx0 ? (n.x > hx1 ? hx1 : Math.max(hx0, n.x)) : wide ? hx1 : Math.min(hx1, n.x)), y: r2(Math.max(hy0, Math.min(hy1, n.y))), ix: 0, iy: 0, ox: 0, oy: 0 })) }))), open = cut(true), shut = cut(false), mv = Object.fromEntries(SLOTS.map((v) => [v, { type: "path", d: v < 90 ? open : shut } as Geom])) as Views; fm = shapeNode(`${o.key}_cut`, "Far side cut", b.place.cont === "body" ? parent : b.place.cont === "head" ? head : back, mv, { d: "", fill: { type: "solid", color: "#ffffff" }, stroke: null, op: 1, blur: 0, clip: [], tag: "" }, m0, { isMask: true, turn: "smooth", tw: "mono" }); farMask.set(parent, fm); }
        extra.mask = { id: fm, mode: "alpha", invert: false };
      }
      const sv = first.find((v) => m.at[v]) ?? any ?? 0, gr = D.grad?.[sv]?.[b.id], bv: Slot = b.lists[45] ? 45 : sv, rb = r.main && gr && r.fill?.type === "solid" && !LIMB[info(b.id).sp ?? ""] && !/^ear/.test(b.place.layer ?? "") ? runBox(b.id, frame(o.bone, bv), bv) : null;
      const id = shapeNode(key, nm, parent, views, r, m0, extra); src.set(id, { g: o.key, k0: m.at[0]?.k, k180: m.at[180]?.k, sig: `${r.main ? "main" : ""}|${r.tag}|${colKey(r.fill)}|${r.stroke ? 1 : 0}|${r.blur ? 1 : 0}|${Math.round(r.op * 20)}` }); if (rb && r.fill?.type === "solid") { const n = nodes.get(id) as ShapeNode, g = views[sv] ? geomBox(views[sv]!) : { y0: 0, y1: 1 }, y = (g.y0 + g.y1) / 2; nodes.set(id, { ...n, fill: { type: "linear", x0: r2(rb[0]), y0: r2(y), x1: r2(rb[1]), y1: r2(y), stops: [{ at: 0, color: r.fill.color }, { at: 0.45, color: r.fill.color }, { at: 1, color: gr! }] } }); }
      if (r.main) mainOf.set(o.key.startsWith("mouth") ? `${o.key.split("|")[0]}|${b.id}` : b.id, id);
      if (r.main) frontOf.set(b.id, o.whole ? id : frontOf.get(b.id) ?? id);
      if (r.main && o.round) {      // one line round everything the group shows: this shape's own outline, drawn behind the whole group
        const L = b.place.layer!, lg = group(`${o.key}_line`, `${L}_line`, nodes.get(parent)!.parent!), hf = b.place.cont === "back" && (D.groups ?? GROUPS).some((g) => g.includes(b.id) && g.includes("hf")) ? frontOf.get("hf") : undefined, face = frontOf.get("face");
        const line = (key: string, mask: unknown) => shapeNode(key, `${info(b.id).n} line`, lg, views, { d: "", fill: null, stroke: { color: D.lc?.[b.id] ?? D.ink, width: 2.9 * D.line * 1.8 }, op: 1, blur: 0, clip: [], tag: "" }, m0, { ...turn, ...(mask ? { mask } : {}) });
        if (hf && face) { line(`${key}_round`, { id: hf, mode: "alpha", invert: true }); line(`${key}_round2`, { id: face, mode: "alpha", invert: false }); }      // (the front hair lies behind the face there: no line where the two pieces of hair meet, a line where the hair ends on the face)
        else line(`${key}_round`, extra.mask && !by ? extra.mask : null); rounds.push({ id: lg, part: b.id, cont: b.place.cont as "head" }); }
      if (r.main && ag.k && D.w?.[b.id]) outl.push(() => outlineRuns(ag.k!).forEach((run, z) => { const w = D.w![b.id] * Math.sqrt(Math.abs(m0[0] * m0[3] - m0[1] * m0[2])), lv = Object.fromEntries(SLOTS.map((v) => [v, views[v] ? ({ type: "path", d: runPath((views[v] as { d: string }).d, run, w) } as Geom) : null])) as Views, ink = D.lc?.[b.id] ?? D.ink, line = run.k === "line";
        const lid = shapeNode(`${key}_l${z}`, `${info(b.id).n} line${z ? " " + (z + 1) : ""}`, parent, lv, { d: "", fill: line ? null : { type: "solid", color: ink }, stroke: line ? { color: ink, width: D.w![b.id] } : null, op: 1, blur: 0, clip: [], tag: "" }, m0, { ...turn }); const q = lineIds.get(b.place.key) ?? []; q.push(lid); lineIds.set(b.place.key, q); }));
      if (!r.clip.length && !r.main && !r.blur) { const l = lineIds.get(b.place.key) ?? []; l.push(id); lineIds.set(b.place.key, l); }
    });
    outl.forEach((q) => q());      // the outline on top of what lies in the shape
  };

  // ---- the root's children: body parts, then the two head parts
  const root: SceneNode = { id: cid, kind: "group", name: D.name || "Dexter character", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] } as SceneNode; nodes.set(cid, root);
  const partId = new Map<string, Id>(), skins: [Id, string[]][] = [];
  const bind = (key: string, node: Id, bone: string, more: Record<string, unknown> = {}) => { partId.set(key, node); rig.parts.push({ node, bone, bind: affInv(M0.get(bone)!), ...more }); };
  const back = group("hair_back", "hair_back", cid);
  for (const b of bags.values()) if (b.place.cont === "body") {
    const q = b.place, gid = group(q.key, q.name, cid); if (!partId.has(q.key)) { bind(q.key, gid, q.bone); const S = q.key.slice(-1); if (/^arm_/.test(q.key)) skins.push([gid, ["ua" + S, "fa" + S]]); if (/^leg_/.test(q.key)) skins.push([gid, ["th" + S, "sh" + S]]); }
    pour(b, gid, [0, 45, 90, 135, 180], { key: `${q.key}_${b.id}`, bone: q.bone, smooth: true });
  }
  const head = group("head", "head", cid), layerId = { head: new Map<string, Id>(), back: new Map<string, Id>() };
  const layerIn = (cont: "head" | "back", L: string): Id => { let id = layerId[cont].get(L); if (!id) { id = group(cont === "head" ? "h_" + L : "b_" + L, cont === "back" && L === "hair_back" ? "back hair" : L, cont === "head" ? head : back); layerId[cont].set(L, id); } return id; };
  const HF: Slot[] = [45, 0, 90, 135, 180];
  // the head's layers in the order of the 3/4 drawing (each angle's own order comes with its 360 point)
  const seqAll: Record<"head" | "back", string[]> = { head: [], back: [] }; for (const c of ["head", "back"] as const) for (const v of HF) for (const L of layerSeq[c].get(v) ?? []) if (!seqAll[c].includes(L)) { const l = layerSeq[c].get(v)!, prev = l.slice(0, l.indexOf(L)).reverse().find((q) => seqAll[c].includes(q)); seqAll[c].splice(prev ? seqAll[c].indexOf(prev) + 1 : 0, 0, L); }
  // Face, skull, ears and hair: every point runs from angle to angle (no jump, no gap between two of them) - so a piece has a drawing at
  // every angle, also where the builder does not show it (there it lies hidden behind the face or the hair); the features turn on the ball.
  const HM = frame("head", 0), hAt = (id: string, v: Slot): string | null => { for (const b of bags.values()) if (b.id === id && b.place.cont !== "body") { const p = b.lists[v]?.find((q) => q.main); if (p) return xfPath(p.d, frame("head", v)); } return null; }; void HM;
  const fitBox = (d: string, x0: number, x1: number, y0?: number, y1?: number) => { const q = bb4(d), sx = (x1 - x0) / (q.x1 - q.x0 || 1), sy = y0 === undefined ? 1 : (y1! - y0) / (q.y1 - q.y0 || 1); return xfPath(d, [sx, 0, 0, sy, x0 - q.x0 * sx, y0 === undefined ? 0 : y0 - q.y0 * sy]); };
  /** the topmost stretch of a shape at the place x: from its upper edge down to where it ends first */
  const solid = (d: string) => { const P: XY[] = []; for (const sp of parseD(d)) for (let i = 0; i < sp.nodes.length; i++) { const A = sp.nodes[i], B = sp.nodes[(i + 1) % sp.nodes.length]; for (let t = 0; t < 8; t++) { const u = t / 8, z = 1 - u; P.push([z * z * z * A.x + 3 * z * z * u * (A.x + A.ox) + 3 * z * u * u * (B.x + B.ix) + u * u * u * B.x, z * z * z * A.y + 3 * z * z * u * (A.y + A.oy) + 3 * z * u * u * (B.y + B.iy) + u * u * u * B.y]); } }
    return (x: number): [number, number] | null => { const Y: number[] = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length]; if (a[0] <= x !== b[0] <= x) Y.push(a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0])); }); Y.sort((a, b) => a - b); return Y.length > 1 ? [Y[0], Y[1]] : null; }; };
  const faceD = Object.fromEntries(SLOTS.map((v) => [v, hAt("face", v)])) as Record<Slot, string | null>;
  const hidden = (id: string, L: string): Partial<Record<Slot, string>> => { const o: Partial<Record<Slot, string>> = {};
    if (id === "skull") for (const v of [0, 135, 180] as Slot[]) { const f = faceD[v]; if (f) { const q = bb4(f), k = v === 0 ? 0.9 : 0.97, w = ((q.x1 - q.x0) * (1 - k)) / 2, h = ((q.y1 - q.y0) * (1 - k)) / 2; o[v] = fitBox(f, q.x0 + w, q.x1 - w, q.y0 + h, q.y1 - h); } }
    else if (L === "nose_side") { const d = hAt(id, 90); if (d) { const q = bb4(d); for (const v of [0, 45, 135, 180] as Slot[]) { const f = faceD[v]; if (!f) continue; const [, x1] = reach(f, q.y0, q.y1), w = (q.x1 - q.x0) * (v === 45 || v === 135 ? 0.5 : 0.3), at = v === 0 || v === 180 ? (bb4(f).x0 + bb4(f).x1) / 2 + w / 2 : x1 - 1.2; o[v] = fitBox(d, at - w, at); } } }
    else if (L === FARE) { for (const v of [45, 90, 135] as Slot[]) { const src = hAt(id, v === 45 ? 0 : 180) ?? hAt(id, 0) ?? hAt(id, 180), back = v === 135 ? hAt("cap", 135) ?? hAt("hb", 135) ?? faceD[135] : faceD[v]; if (!src || !back) continue; const q = bb4(src), [a, b] = reach(back, q.y0, q.y1), w = (q.x1 - q.x0) * 0.45; o[v] = v === 135 ? fitBox(src, a + 1.5, a + 1.5 + w) : fitBox(src, b - 1.5 - w, b - 1.5); } }
    else if (L === "hair_cap") { const d = hAt(id, 90) ?? hAt(id, 135); if (d) for (const v of [0, 45] as Slot[]) { const h = hAt("hf", v) ?? hAt("hb", v); if (!h) continue; const H = bb4(h), W = H.x1 - H.x0, at9 = solid(h); let best: [number, number, number, number, number] | null = null;
      for (const w of [0.3, 0.2, 0.12, 0.08, 0.05]) for (let i = 0; i <= 8; i++) { const a = H.x0 + W * (0.06 + 0.055 * i), b = a + W * w; let t = -Infinity, u = Infinity; for (let z = 0; z <= 8; z++) { const q = at9(a + ((b - a) * z) / 8); if (!q) { u = -Infinity; break; } t = Math.max(t, q[0]); u = Math.min(u, q[1]); } const s = Math.min(b - a, u - t - 4) - i * 0.4; if (!best || s > best[4]) best = [a + 1.5, b - 1.5, t + 2, u - 2, s]; }
      if (best && best[3] > best[2] + 0.5) o[v] = fitBox(d, best[0], best[1], best[2], best[3]); } }      // (under the front hair, at the back of the head)
    return o; };
  const longHair = (id: string): boolean => { const d = hAt(id, 45), f = faceD[45]; if (!d || !f || !hAt(id, 0) || !hAt(id, 90)) return false; const q = bb4(d), F = bb4(f); return q.y1 > F.y1 && reach(d, (F.y0 + F.y1) / 2, F.y1)[1] > (F.x0 + F.x1) / 2; };
  const irisIn: Id[] = [], inGroup = (id: string) => (D.groups ?? GROUPS).some((g) => g.includes(id));
  for (const c of ["head", "back"] as const) for (const L of seqAll[c]) {
    const list = [...bags.values()].filter((b) => b.place.cont === c && b.place.key === L);
    if (/^eye_/.test(L)) { const sd = L.slice(-1), eye = layerIn(c, L), white = group(`h_white_${sd}`, `white_${sd}`, eye), lid = group(`h_lid_${sd}`, `lid_${sd}`, eye); for (const b of list) { pour(b, white, HF, { key: `h_white_${sd}_${b.id}`, bone: "head", head: true, smooth: true, feature: true, pick: (p) => p.tag === "" }); pour(b, lid, HF, { key: `h_lid_${sd}_${b.id}`, bone: "head", head: true, smooth: true, feature: true, pick: (p) => p.tag === "lid" }); }
      const ir = group(`h_iris_in_${sd}`, `iris_in_${sd}`, layerIn(c, "iris_" + sd)); irisIn.push(ir); for (const b of list) pour(b, ir, HF, { key: `h_iris_${sd}_${b.id}`, bone: "head", head: true, smooth: true, feature: true, pick: (p) => p.tag === "iris" && !(p.clip.length > 1 && p.blur > 4), noMask: true }); continue; }
    if (L === "mouth") { const g = layerIn(c, L), n0 = group("h_mouth_Neutral", "Neutral", g); for (const b of list) pour(b, n0, HF, { key: `mouth_N|${b.id}`, bone: "head", head: true, smooth: true, feature: true });
      for (const vm of VISEMES) { const M = D.mouths[vm]; if (!M) continue; const e = group("h_mouth_" + vm, vm, g, false), at = (v: Slot) => (L9 && v % 180 ? M.L?.[v] : M[v]), WV = new Map(([0, 45, 90, 135] as Slot[]).flatMap((v) => { const o = at(v); return o ? [[v, readView(o)] as const] : []; })), ids = [...new Set([...WV.values()].flatMap((W) => W.map((q) => q.id)))];
        for (const id of ids) { const lists: Bag["lists"] = {}; for (const [v, W] of WV) { const q = W.find((z) => z.id === id); if (q) lists[v] = prims(q.root, W.ctx, id, FLP); } pour({ place: { cont: "head", key: "mouth", name: "mouth", bone: "head" }, id, lists }, e, HF, { key: `mouth_${vm}|${id}`, bone: "head", head: true, smooth: true, feature: true }); } }
      continue; }
    const g = layerIn(c, L);
    for (const b of list) {
      const t = info(b.id).t, solid = t === "fill" || t === "lock" || /^ear_/.test(L), twin = bags.get(`${c === "head" ? "back" : "head"}:${L}:${b.id}`);      // (the same piece in front of the body at one angle and behind it at the next: both copies know every angle, one shows)
      if (!solid) { pour(b, g, HF, { key: `${c[0]}_${L}_${b.id}`, bone: "head", head: true, smooth: true, feature: true }); continue; }
      const far = c === "head" && !!b.lists[90]?.some((p) => p.clip.includes(FAR)), all: Bag = { ...b, lists: { ...(twin?.lists ?? {}), ...b.lists } }, fillIn = hidden(b.id, L); let own = SLOTS.filter((v) => b.lists[v] && !(far && v > 90)), extra = SLOTS.filter((v) => !all.lists[v] && fillIn[v] && !(L === FARE && v === 90));
      if (L === "hair_back" && longHair(b.id)) {      // long hair: behind the neck at the front, over the shoulder from the side - a curtain that grows from the back edge while the hair behind stays
        if (c === "back" && own.includes(45)) own = [...own, 90];
        else if (c === "head" && own.includes(90)) { const h90 = hAt(b.id, 90)!; for (const v of [0, 45] as Slot[]) { const q = bb4(hAt(b.id, v)!); const hv = hAt(b.id, v)!, h9 = bb4(h90), at0 = (y: number) => reach(hv, y - 4, y + 4)[0]; let yEnd = q.y0 + 8; while (yEnd < q.y1 - 2 && at0(yEnd) < q.x0 + (q.x1 - q.x0) * 0.3) yEnd += 2;      // (loose ends: the curtain stops where the back edge does)
            const edge = (y: number) => reach(hv, y - 4, y + 4)[0] + 0.5, K = 0.006;
          fillIn[v] = toD(parseD(fitBox(h90, h9.x0, h9.x1, q.y0 + 3, yEnd - 1)).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((n) => { const e = edge(n.y); return { x: r2(e + (n.x - h9.x0) * K), y: n.y, ix: r2(n.ix * K + edge(n.y + n.iy) - e), iy: n.iy, ox: r2(n.ox * K + edge(n.y + n.oy) - e), oy: n.oy }; }) }))); delete all.lists[v]; } extra = [45]; } }
      // (one copy for every colour the builder gives it: the back of the head is darker in 3/4 than from the side)
      const col = (v: Slot) => { const p = b.lists[v]?.find((q) => q.main); return p?.fill?.type === "solid" ? p.fill.color : ""; }, sets: { c: string; v: Slot[] }[] = [];
      for (const v of own) { const q = b.lists[v] ? col(v) : sets[0]?.c ?? "", e = sets.find((z) => z.c === q); if (e) e.v.push(v); else sets.push({ c: q, v: [v] }); }
      if (c === "head") for (const v of extra) { const e = [...sets].sort((x, y) => Math.min(...x.v.map((q) => Math.abs(q - v))) - Math.min(...y.v.map((q) => Math.abs(q - v))))[0]; e?.v.push(v); }
      sets.forEach((q, k) => pour(all, g, [...HF.filter((v) => q.v.includes(v)), ...HF.filter((v) => !q.v.includes(v))], { key: `${c[0]}_${L}_${b.id}${k ? "_" + (k + 1) : ""}`, bone: "head", head: true, smooth: true, fillIn, round: inGroup(b.id) && t === "fill", ...(far ? { fade: [108, 128] as [number, number] } : {}), ...(L === "hair_back" && c === "head" && extra.includes(45) ? { from: 45, fade: [62, 45] as [number, number] } : {}), ...(k && Math.min(...q.v) > Math.max(...sets[k - 1].v) ? { from: FROM[Math.min(...q.v) as Slot] - 16, fade: [FROM[Math.min(...q.v) as Slot], FROM[Math.min(...q.v) as Slot] - 16] as [number, number] } : {}), ...(/^ear_/.test(L) && /^earl/.test(b.id) ? { follow: Object.fromEntries(SLOTS.map((v) => { const d = hAt(b.id === "earl" ? "ear" : "earF", v); return [v, d ? { type: "path", d } : null]; })) as Views } : {}), ...(q.v.length < 5 ? { seen: [...q.v].sort((x, y) => x - y) } : {}) }));
      if (far) pour(all, layerIn("head", "hair_far"), HF, { key: `h_far_${b.id}`, bone: "head", head: true, smooth: true, whole: true, seen: [45, 90, 135, 180] });
    }
  }
  { const fm = frontOf.get("face"); if (fm) for (const id of irisIn) { const n = nodes.get(id)!; nodes.set(id, { ...n, extra: { ...(n.extra ?? {}), mask: { id: fm, mode: "alpha", invert: false } } } as SceneNode); } }      // (an iris is cut by its eye and by the edge of the face)
  bind("back", back, "head"); bind("head", head, "head");
  // the inside of a mouth, the nose and the lines are no "outlines of a body part"
  lineIds.delete("mouth");

  // ---- the layer order of the body at every angle; the back hair first and the head last (the head's own turn swaps the two)
  const bodyKeys = [...partId.keys()].filter((q) => q !== "head" && q !== "back"), ord: Partial<Record<Slot, Id[]>> = {};
  for (const v of SLOTS) { const l = [...seqs.get(v)!]; for (const q of bodyKeys) if (!l.includes(q)) { const f = seqs.get(0)!.includes(q) ? seqs.get(0)! : seqs.get(45)!, prev = f.slice(0, Math.max(0, f.indexOf(q))).reverse().find((z) => l.includes(z)); l.splice(prev ? l.indexOf(prev) + 1 : 0, 0, q); } ord[v] = [back, ...l.map((q) => partId.get(q)!), head]; }
  (root as SceneNode & { children: Id[] }).children = ord[0]!;

  // ---- the 360 head: which order its layers have at every angle, and looking up / down (every feature slides on the head's ball)
  const pts: Record<string, HPoint> = {}, HX: [Slot, number[]][] = [[0, [0]], [45, [0.5, -0.5]], [90, [1, -1]], [135, [1.5, -1.5]], [180, [2, -2]]], el: Record<Id, FaceEl> = {};
  for (const c of ["head", "back"] as const) for (const [L, id] of layerId[c]) { const role = /^eye/.test(L) ? "eye" : /^iris/.test(L) ? "iris" : /^brow/.test(L) ? "brow" : /^ear/.test(L) ? "ear" : L === "nose" ? "nose" : L === "mouth" ? "mouth" : L === "face" || L === "skull" ? "face" : L === "hair_front" || L === "hair_style" ? "hairF" : /^hair/.test(L) ? "hairB" : "extra"; void role; el[id] = { d: DEPTH[L] ?? 1, t: "ball" }; }
  const boxOf = (id: Id, v: Slot) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const w = (q: Id) => { const n = nodes.get(q); if (!n || n.name === "Far side cut" ) return; if (n.kind === "group") { if (!VISEMES.includes(n.name)) n.children.forEach(w); return; } const g = (n.extra as { views?: Views }).views?.[v]; if (!g) return; const b = geomBox(g); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }; w(id); return x1 > x0 ? { x0, y0, x1, y1 } : null; };
  const faceId = layerId.head.get("face")!;
  for (const [v, xs] of HX) {
    const l = (layerSeq.head.get(v) ?? []).flatMap((L) => (/^eye_/.test(L) ? [L, "iris_" + L.slice(-1)] : [L])).map((L) => layerId.head.get(L)!).filter(Boolean), all = (nodes.get(head) as SceneNode & { children: Id[] }).children, hOrd = [...all.filter((q) => !l.includes(q)), ...l];
    const capL = layerId.head.get("hair_cap"), skL = layerId.head.get("skull"); void skL; const hfL = layerId.head.get("hair_front"); if (capL && hfL && v < 67 && !l.includes(capL)) { hOrd.splice(hOrd.indexOf(capL), 1); hOrd.splice(hOrd.indexOf(hfL), 0, capL); }      // (the hair at the back grows out from under the front hair)
    const farL = layerId.head.get("hair_far"); if (farL) { hOrd.splice(hOrd.indexOf(farL), 1); hOrd.splice(hOrd.indexOf(faceId), 0, farL); }
    const bl = (layerSeq.back.get(v) ?? []).map((L) => layerId.back.get(L)!).filter(Boolean), bAll = (nodes.get(back) as SceneNode & { children: Id[] }).children, bOrd = [...bAll.filter((q) => !bl.includes(q)), ...bl], fb = boxOf(faceId, v);
    for (const [c, O] of [["head", hOrd], ["back", bOrd]] as const) for (const G of D.groups ?? GROUPS) { const R = rounds.filter((r) => r.cont === c && G.includes(r.part)); if (!R.length) continue; const lay = R.map((r) => layerId[c].get([...bags.values()].find((b) => b.id === r.part && b.place.cont === c)!.place.key)!), ids = new Set(R.map((r) => r.id)), rest = O.filter((q) => !ids.has(q)), here = (c === "head" ? l : bl) as Id[], at = Math.min(...lay.map((q) => (here.includes(q) ? rest.indexOf(q) : Infinity)).filter((q) => q >= 0)), gone = R.filter((_, q) => !here.includes(lay[q])).map((r) => r.id); O.splice(0, O.length, ...rest); O.splice(Number.isFinite(at) ? at : 0, 0, ...R.filter((r) => !gone.includes(r.id)).map((r) => r.id)); O.unshift(...gone); }
    for (const hx of xs) {
      pts[`${hx}:0`] = { order: { [cid]: v > 112 ? [head, back] : [back, head], [head]: hOrd, ...(bOrd.length > 1 ? { [back]: bOrd } : {}) } };
      if (!fb) continue; const Cx = (fb.x0 + fb.x1) / 2, Cy = (fb.y0 + fb.y1) / 2, Rx = (fb.x1 - fb.x0) / 2 || 1, Ry = (fb.y1 - fb.y0) / 2 || 1, fz = Math.cos((hx * Math.PI) / 2);
      const zero: Record<Id, HXf> = {}; const HAIRF = [layerId.head.get("hair_front"), layerId.head.get("hair_far"), ...rounds.filter((r) => r.cont === "head" && D.parts[r.part]?.lay === "hf").map((r) => r.id)].filter((q): q is Id => !!q);
      for (const L of FEATURES) { const id = layerId.head.get(L); if (id) zero[id] = { x: 0 }; } for (const id of HAIRF) zero[id] = { x: 0 }; pts[`${hx}:0`].xf = zero;
      for (const hy of [1, 0.5, -0.5, -1]) { const th = (hy * 15 * Math.PI) / 180, side = 0.3 + 0.7 * Math.max(0, fz), xf: Record<Id, HXf> = {};
        for (const L of FEATURES) { const id = layerId.head.get(L), b = id && boxOf(id, v); if (!id || !b || fz < -0.05) continue; const nx = Math.max(-1, Math.min(1, ((b.x0 + b.x1) / 2 - Cx) / Rx)), ny = Math.max(-1, Math.min(1, ((b.y0 + b.y1) / 2 - Cy) / Ry)), rr = Math.sqrt(Math.max(1e-6, 1 - nx * nx * 0.6)), nz = Math.sqrt(Math.max(0.02, rr * rr - ny * ny)) * Math.max(0.35, fz), a = Math.atan2(ny, nz), a2 = a - th, R = Math.hypot(ny, nz);
          xf[id] = { x: 0, y: r2((Math.sin(a2) * R - ny) * Ry * 0.8 * side), sy: r2(1 + (Math.max(0.6, Math.min(1.25, Math.cos(a2) / Math.max(0.2, Math.cos(a)))) - 1) * side) }; }
        for (const id of HAIRF) { const hb = boxOf(id, v); if (!hb || fz <= 0.05) continue; const H = hb.y1 - hb.y0, d = -Math.sin(th) * Ry * 0.28 * fz; xf[id] = { x: 0, y: r2(d / 2), sy: Math.round(Math.max(0.75, Math.min(1.3, (H + d) / H)) * 1e4) / 1e4 }; }      // (its top stays on the head, its lower edge moves)
        pts[`${hx}:${hy}`] = { xf }; }
    }
  }
  for (const s of [1, -1]) if (pts[`${s}:0`]?.order) pts[`${s * SWX}:0`] = { order: pts[`${s}:0`].order };
  const h360: Head360 = { layout: "full", frame: head, pts, el, auto: false, smooth: 14 };

  const list0 = () => order.map((id) => nodes.get(id)!).filter((n) => n.kind === "shape" || (n as SceneNode & { children: Id[] }).children.length || n.id === head || n.id === back), jx = M0.get("head")![4];
  if (L9) return { src, jx, nodes: [{ ...root, extra: { rig: { ...rig, h360 } } } as SceneNode, ...list0()], rig, skins, masked: [], face: faceId, textures };

  // ---- parts that meet show one outline (core/outlineMerge.ts): shoulders, hips, neck
  const rest = new Map(bones.map((b) => [b.id, b.rest[0]!])), wOf = (id: Id | undefined) => { const b = id && boxOf(id, 0); return b ? Math.min(b.x1 - b.x0, b.y1 - b.y0) : 20; };
  const note = (line: string, by: string, bone: string, r: number, at = by) => { const B = partId.get(by), A = partId.get(at), q = rest.get(bone); if (!B || !A || !q) return; for (const id of lineIds.get(line) ?? []) { const n = nodes.get(id)!, ex = n.extra as { jm?: JointMerge[] }; ex.jm = [...(ex.jm ?? []), { by: B, at: A, x: q.x, y: q.y, r: r2(r) }]; } };
  const tops = ["top", "jkL", "jkR", "torso"].filter((q) => partId.has(q));
  for (const S of ["L", "R"]) { const a = `arm_${S}`, l = `leg_${S}`, ra = wOf(partId.get(a)) * 1.5, rl = wOf(partId.get(l)) * 1.4; for (const t of tops) { note(t, a, "ua" + S, ra); note(a, t, "ua" + S, ra, a); } for (const t of ["hips", "torso"]) { note(t, l, "th" + S, rl); note(l, t, "th" + S, rl, l); } }
  note("torso", "neck", "neck", wOf(partId.get("neck")) * 1.6);

  // ---- the hands of the sheet as sprites (0 = the hand as drawn, with its own drawing at every angle)
  for (const S of ["L", "R"] as const) { const gid = partId.get(`hand_${S}`); if (!gid || !D.hands[S]?.length) continue; const m = frame("ha" + S, 0);
    const list: SpriteRef[] = D.hands[S].map((q) => { const items: SpriteItem[] = [], W = readView(q.h); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const { id, root: e } of W) for (const p of prims(e, W.ctx, id)) { if (p.blur || p.img) continue; const d = xfPath(p.d, m), b = geomBox({ type: "path", d }), s = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); items.push({ d, fill: paintIn(p.fill, m), stroke: p.stroke ? { color: p.stroke.color, width: r2(p.stroke.width * s) } : null, ...(p.op < 0.999 ? { opacity: p.op } : {}) }); }
      return { own: { name: q.n, items, local: true, box: { x0, y0, x1, y1 } } }; });
    const n = nodes.get(gid)!; nodes.set(gid, { ...n, extra: { ...(n.extra ?? {}), spr: { list } } }); }

  const list = list0();
  return { src, jx, nodes: [{ ...root, extra: { rig: { ...rig, order: ord, h360, hl: -45 } } } as SceneNode, ...list], rig, skins, masked: ["mouth", "eye_l", "eye_r", "brow_l", "brow_r"].map((L) => layerId.head.get(L)).filter((q): q is Id => !!q), face: frontOf.get("face") ?? faceId, textures };      // (cut by the outline of the face itself: its shades reach past it)
}
/** Both sides in one set of shapes: a shape keeps its drawings turned to the right (views) and gets those turned to the left (viewsL, as seen:
 *  nothing is mirrored any more). Two shapes are one when they are the same piece of the front (or back) drawing, which both sides share. */
function joinSides(R: Built, L: Built): Built {
  const F: Aff = [-1, 0, 0, 1, 2 * R.jx, 0], N = new Map(R.nodes.map((n) => [n.id, n])), NL = new Map(L.nodes.map((n) => [n.id, n])), cid = R.nodes[0].id, to = new Map<Id, Id>(), used = new Set<Id>(), byG = new Map<string, Id[]>();
  for (const [id, q] of R.src) { const l = byG.get(q.g) ?? []; l.push(id); byG.set(q.g, l); }
  const pair = (test: (a: Src, b: Src) => boolean) => { for (const [id, q] of L.src) { if (to.has(id)) continue; const m = (byG.get(q.g) ?? []).find((z) => !used.has(z) && test(q, R.src.get(z)!)); if (m) { to.set(id, m); used.add(m); } } };
  pair((a, b) => a.k0 !== undefined && a.k0 === b.k0); pair((a, b) => a.k0 === undefined && b.k0 === undefined && a.k180 !== undefined && a.k180 === b.k180); pair((a, b) => a.sig === b.sig && (a.k0 === undefined || b.k0 === undefined));
  for (const n of L.nodes) { if (n.id === cid || L.src.has(n.id)) continue; const base = /^(.*?)(_round2?)$/.exec(n.id), id = base ? (to.get(base[1]) ?? base[1]) + base[2] : n.id; if (n.kind === "group" || N.has(id)) { to.set(n.id, id); if (n.kind === "shape") used.add(id); } }
  const mirV = (v: Views | undefined): Views => { const seen = new Map<Geom, Geom>(), o: Views = {}; for (const s of SLOTS) { const g = v?.[s]; if (!g || g.type !== "path") { o[s] = null; continue; } let q = seen.get(g); if (!q) seen.set(g, (q = { ...g, d: xfPath(g.d, F) })); o[s] = q; } return o; };
  const none = (): Views => Object.fromEntries(SLOTS.map((s) => [s, null])) as Views, out = new Map(N); type E = { views?: Views; span?: [number, number]; fade?: [number, number]; mask?: { id: Id }; viewsL?: Views };
  const inHead = (id: Id | null): boolean => { for (let q = id, i = 0; q && i < 12; i++) { const n: SceneNode | undefined = N.get(q); if (!n) return false; if (n.name === "head" && n.parent === cid || n.name === "hair_back" && n.parent === cid) return true; q = n.parent; } return false; };
  for (const n of R.nodes) if (n.kind === "shape" && inHead(n.parent)) out.set(n.id, { ...n, extra: { ...(n.extra as object), noMirror: true, viewsL: none() } } as SceneNode);
  let prev: Id | null = null;
  for (const n of L.nodes) {
    if (n.id === cid) continue; const id = to.get(n.id), ex = (n.extra ?? {}) as E;
    if (id && out.has(id)) { if (n.kind === "shape") { const r = out.get(id)! as ShapeNode, re = r.extra as E, fl = r.fill, lf = n.fill;      // (light and dark stay where they are, whichever way the head looks: the run of the colour is as wide as the head, in its middle)
          const fill = fl?.type === "linear" && lf?.type === "linear" && R.src.get(id)?.sig.startsWith("main") && fl.y0 === fl.y1 ? { ...fl, x0: r2((fl.x0 + 2 * R.jx - lf.x1) / 2), x1: r2((fl.x1 + 2 * R.jx - lf.x0) / 2) } : fl;
          out.set(id, { ...r, fill, extra: { ...re, viewsL: mirV(ex.views), spanL: ex.span ?? [-1, 181], ...(ex.fade ? { fadeL: ex.fade } : {}) } } as SceneNode); } prev = id; continue; }
    // only there when turned to the left
    const nid = out.has(n.id) ? n.id + "~L" : n.id, par = to.get(n.parent!) ?? n.parent!, p = out.get(par) as (SceneNode & { children: Id[] }) | undefined; if (!p) continue; to.set(n.id, nid);
    const mk = ex.mask ? { mask: { ...ex.mask, id: to.get(ex.mask.id) ?? ex.mask.id } } : {};
    out.set(nid, n.kind === "group" ? ({ ...n, id: nid, parent: par, children: [] } as SceneNode) : ({ ...n, id: nid, parent: par, visible: false, geom: n.geom.type === "path" ? { ...n.geom, d: xfPath(n.geom.d, F) } : n.geom, fill: paintIn(n.fill, F), extra: { ...ex, ...mk, noMirror: true, views: none(), viewsL: mirV(ex.views), spanL: ex.span ?? [-1, 181], ...(ex.fade ? { fadeL: ex.fade } : {}) } } as SceneNode));
    const at = prev ? p.children.indexOf(prev) : -1; out.set(par, { ...p, children: at >= 0 ? [...p.children.slice(0, at + 1), nid, ...p.children.slice(at + 1)] : [...p.children, nid] } as SceneNode); prev = nid;
  }
  // the points of the turn: right half from one, left half from the other
  const root = out.get(cid)!, rg = rigOf(root)!, lh = rigOf(NL.get(cid))!.h360!, mp = (q: Id) => to.get(q) ?? q, pts = { ...rg.h360!.pts };
  for (const [k, p] of Object.entries(lh.pts)) if (+k.split(":")[0] < 0) pts[k] = { ...(p.xf ? { xf: Object.fromEntries(Object.entries(p.xf).map(([i, x]) => [mp(i), x])) } : {}), ...(p.order ? { order: Object.fromEntries(Object.entries(p.order).map(([c, o]) => [mp(c), o.map(mp)])) } : {}) };
  out.set(cid, { ...root, extra: { ...(root.extra as object), rig: { ...rg, h360: { ...rg.h360!, pts, two: true } } } } as SceneNode);
  return { ...R, nodes: [out.get(cid)!, ...[...out.values()].filter((n) => n.id !== cid)] };
}
/** The body holds together (owner 2026-12-31: "body parts are working separately on bone and keep showing up disconnected"): only arms and legs
 *  bent, the neck, the shirt and the top of the trousers were stiff pieces, each turning on a bone of its own. Now the hem of the shirt stays on
 *  the hips and the chest leans above it, the neck runs from the chest to the head, and the top of a leg stays with
 *  the hips. A part with a bend of its own is left alone. */
export function joinBody(s: Scene, cid: Id, old = false): Scene {      // old = made before: its trousers top was not drawn for legs that stay with the hips
  const r = rigOf(s.nodes[cid]); if (!r) return s; const has = (b: string) => r.bones.some((q) => q.id === b); if (!["hips", "chest", "neck", "head", "thL", "thR"].every(has)) return s;
  const own = (n: string) => r.parts.filter((p) => p.bone === n), sk = (b: string[], shape: "round" | "elbow" = "round") => ({ bones: b, soft: 0.5, ...bendPreset(shape, b) }); let any = false;
  const want = new Map<Id, NonNullable<Rig["parts"][number]["skin"]>>(); for (const p of own("chest")) want.set(p.node, sk(["hips", "chest"])); for (const p of own("neck")) want.set(p.node, sk(["chest", "neck", "head"]));
  // a skirt or a dress (it reaches down over the thighs): always over the legs, its edges go with them
  const th = r.bones.find((b) => b.id === "thL")!.rest[0]!, low = (id: Id): number => { const n = s.nodes[id]; if (!n) return -Infinity; if (n.kind === "group") return Math.max(-Infinity, ...n.children.map(low)); const g = n.kind === "shape" && n.fill ? ((n.extra as { views?: Views } | undefined)?.views?.[0] ?? n.geom) : null; return g ? geomBox(g).y1 : -Infinity; }, skirt = new Set([...own("hips"), ...own("chest")].filter((p) => low(p.node) > th.y + th.len * 0.14).map((p) => p.node)); for (const p of r.parts) if (skirt.has(p.node)) want.set(p.node, { bones: [...new Set([p.bone, "hips", "thL", "thR"])], soft: 0.35, cloth: true, seat: true });
  const parts = r.parts.map((p) => { if (!old && /^th[LR]$/.test(p.bone) && p.skin && p.skin.hip === undefined) { any = true; return { ...p, skin: { ...p.skin, hip: 0.3, hipUp: 0.2 } }; } const w = want.get(p.node); if (!w || p.skin) return p; any = true; return { ...p, skin: w, ...(skirt.has(p.node) ? { cover: "legs" as const } : skirt.size && !p.cover ? { cover: "hem" as const } : {}) }; });
  return napeTuck(softSwitch(hipJoin(farFront(jacketBack(any ? setRig(s, cid, (q) => ({ ...q, parts })) : s, cid), cid), cid), cid), cid);
}
/** characters of the builder and bodies of the Body Creator from an older file */
export function joinOld(s: Scene): Scene {
  let out = s; for (const id in s.nodes) { const n = s.nodes[id], r = rigOf(n), ex = n.extra as { dexter?: unknown; body?: unknown } | undefined; if (!r || !ex) continue;
    if (ex.dexter !== undefined) out = joinBody(tuckSkin(out, id), id, true); else if (ex.body && r.parts.some((p) => p.bone === "neck" && !p.skin)) out = setRig(out, id, (q) => ({ ...q, parts: q.parts.map((p) => (p.bone === "neck" && !p.skin ? { ...p, skin: { bones: ["chest", "neck", "head"], soft: 0.5, ...bendPreset("round", ["chest", "neck", "head"]) } } : p)) })); }
  return out;
}
/** an open jacket was drawn as its two fronts only: seen from behind one of them covered half of the back and the bare shoulder and hip showed beside it
 *  in a motion (owner 2026-12-31). It gets a back: the outline of the body, a little wider, in the colour of the jacket */
export function jacketBack(s: Scene, cid: Id): Scene {
  const r = rigOf(s.nodes[cid]); if (!r) return s; const part = (n: RegExp) => r.parts.map((p) => s.nodes[p.node]).find((q): q is SceneNode & { children: Id[] } => q?.kind === "group" && n.test(q.name)), L = part(/^left jacket front$/i), R = part(/^right jacket front$/i), T = part(/^torso$/i); if (!L || !R || !T || L.children.some((c) => s.nodes[c]?.name === "Jacket back")) return s;
  const sh = (g: { children: Id[] }, n: RegExp) => g.children.map((c) => s.nodes[c]).find((q): q is ShapeNode => q?.kind === "shape" && n.test(q.name)), body = sh(T, /^torso$/i), line = sh(T, /^torso line$/i), front = sh(R, /^right jacket front$/i), edge = sh(R, /line$/i); if (!body || !front?.fill) return s;
  const wide = (V?: Views): Views => Object.fromEntries(SLOTS.map((v) => { const g = v >= 135 ? V?.[v] : null; if (!g || g.type !== "path") return [v, null]; const b = geomBox(g), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, kx = 1.05, ky = 1.012; return [v, { ...g, d: xfPath(g.d, [kx, 0, 0, ky, cx - kx * cx, cy - ky * cy]) }]; })) as Views;
  const nodes = { ...s.nodes }, made: Id[] = []; for (const [q, ink] of [[body, false], [line, true]] as const) { if (!q) continue; const ex = q.extra as { views?: Views; viewsL?: Views } | undefined, id = `${L.id}_back${ink ? "_line" : ""}`; made.push(id);
    nodes[id] = { ...q, id, parent: L.id, name: ink ? "Jacket back line" : "Jacket back", visible: false, fill: ink ? null : front.fill, stroke: ink ? edge?.stroke ?? q.stroke : null, extra: { ...(q.extra as object), views: wide(ex?.views), ...(ex?.viewsL ? { viewsL: wide(ex.viewsL) } : {}) } } as SceneNode; }
  nodes[L.id] = { ...L, children: [...made, ...L.children] } as SceneNode; return { ...s, nodes };
}
/** the top of the trousers was a little wider than the legs under it: a step at the hip, seen best from the side. Its sides now run into the
 *  outer edges of the legs, at every angle; what is drawn on it (pockets, folds) comes along */
export function hipJoin(s: Scene, cid: Id): Scene {
  const r = rigOf(s.nodes[cid]); if (!r) return s; const G = r.parts.map((p) => s.nodes[p.node]).filter((q): q is SceneNode & { children: Id[] } => q?.kind === "group"), top = G.find((g) => /^(trousers|shorts) top$/i.test(g.name)); if (!top || (top.extra as { hj?: 1 } | undefined)?.hj) return s;
  type X = { views?: Views; viewsL?: Views }; const kids = (g: { children: Id[] }) => g.children.map((c) => s.nodes[c]).filter((n): n is ShapeNode => n?.kind === "shape"), main = kids(top).find((n) => !!n.fill), legs = G.filter((g) => /^leg_[LR]$/i.test(g.name)).flatMap((g) => kids(g).filter((n) => !!n.fill && /leg$/i.test(n.name)));
  // (from the side the hip joints stand elsewhere: a leg is taken where it is drawn at that angle, in the space of the trousers top)
  const MV = new Map<number, Map<string, Aff>>(), rest: Rig = { ...r, pose: {}, fw: {}, vo: undefined, z: {}, root: undefined, pins: undefined, sd: undefined }, mat = (node: Id, v: Slot): Aff => { let M = MV.get(v); if (!M) MV.set(v, (M = poseBones({ ...rest, view: v }, v))); const p = r.parts.find((q) => q.node === node)!, m = M.get(p.bone); return m ? affMul(m, partBind(r, p)) : [1, 0, 0, 1, 0, 0]; }; if (!main || !legs.length) return s;
  const cut = new Map<string, (number[] | null)[]>();
  const move = (k: "views" | "viewsL", v: Slot): ((x: number, y: number) => number) | null => { const of = (n: ShapeNode) => ((n.extra as X)?.[k] ?? (n.extra as X)?.views)?.[v], g = of(main); if (g?.type !== "path") return null; const N = parseD(g.d).flatMap((q) => q.nodes), b = geomBox(g), xm = (b.x0 + b.x1) / 2, back = affInv(mat(top.id, v)), L = legs.flatMap((n) => { const q = of(n); return q?.type === "path" ? [{ d: q.d, m: affMul(back, mat(n.parent!, v)) }] : []; }).map((q) => parseD(q.d).flatMap((sp) => { const f = flatOf(sp).map(([x, y]) => affApply(q.m, x, y) as XY); return f.map((a, i): [XY, XY] => [a, f[(i + 1) % f.length]]); })); if (!L.length) return null;
    const legX = (y: number, sg: number) => { let m: number | null = null; for (const F of L) for (const [a, c] of F) if ((a[1] - y) * (c[1] - y) <= 0 && a[1] !== c[1]) { const x = a[0] + ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]); if (m === null || x * sg > m * sg) m = x; } return m; };
    const side = [-1, 1].map((sg) => { const far = Math.max(...N.map((q) => (q.x - xm) * sg)), c = N.filter((q) => (q.x - xm) * sg > far - 2.6 && q.y > b.y0 + (b.y1 - b.y0) * 0.25).sort((p, q) => q.y - p.y)[0]; if (!c) return null; const x = legX(c.y + 1.5, sg), dx = x === null ? 0 : x - c.x; return { x: c.x, y: c.y, dx: Math.abs(dx) > 5 ? 0 : dx }; }); if (!side[0] && !side[1]) return null; cut.set(k + v, [side[0], side[1]].map((q) => (q ? [q.x, q.y] : null)));
    return (x, y) => { const q = side[x < xm ? 0 : 1]; if (!q) return x; const u = Math.max(0, Math.min(1, (y - b.y0) / Math.max(1, q.y - b.y0))), w = Math.max(0, Math.min(1.15, (x - xm) / (q.x - xm || 1))); return x + q.dx * w * u * u * (3 - 2 * u); }; };
  const nodes = { ...s.nodes }; for (const n of kids(top)) { const ex = n.extra as X | undefined; if (!ex) continue; const nx = { ...ex }; for (const k of ["views", "viewsL"] as const) { const V = ex[k]; if (!V) continue; const make = (short: boolean) => Object.fromEntries(Object.entries(V).map(([v, g]) => { const f = g?.type === "path" ? move(k, +v as Slot) : null; if (!f || g?.type !== "path") return [v, g]; const C = cut.get(k + v)!, trim = (sp: SubPath): SubPath => { if (!short || n.fill || sp.closed || !/line$/i.test(n.name)) return sp; const at = C.map((c) => (c ? sp.nodes.findIndex((q) => Math.hypot(q.x - c[0], q.y - c[1]) < 0.4) : -1)).filter((q) => q >= 0).sort((a, b) => a - b); if (at.length < 2) return sp; const N = sp.nodes.slice(at[0], at[1] + 1); N[0] = { ...N[0], ix: 0, iy: 0 }; N[N.length - 1] = { ...N[N.length - 1], ox: 0, oy: 0 }; return { ...sp, nodes: N }; };      // (its line ends at the corners: from there on it ran a little way across the leg)
    return [v, { ...g, d: toD(parseD(g.d).map(trim).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((q) => { const x = f(q.x, q.y); return { x: r2(x), y: q.y, ix: r2(f(q.x + q.ix, q.y + q.iy) - x), iy: q.iy, ox: r2(f(q.x + q.ox, q.y + q.oy) - x), oy: q.oy }; }) }))) }]; })) as Views; const a = make(true), len = (q: Geom | null | undefined) => (q?.type === "path" ? parseD(q.d).map((z) => z.nodes.length).join() : ""), L = Object.values(a).filter((q) => !!q).map(len), L0 = Object.values(V).filter((q) => !!q).map(len); nx[k] = L.some((q) => q !== L[0]) && !L0.some((q) => q !== L0[0]) ? make(false) : a; } nodes[n.id] = { ...n, geom: nx.views?.[0] ?? n.geom, extra: nx } as SceneNode; }
  nodes[top.id] = { ...top, extra: { ...(top.extra as object), hj: 1 } } as SceneNode; return { ...s, nodes };
}
/** the far half of an open jacket (its front and its lapel) had no drawing from the side, so it went out all at once at 67 degrees and the
 *  shirt jumped wider: from the side it is now a thin strip on the edge of the chest, and it gets there bit by bit as the body turns */
export function farFront(s: Scene, cid: Id): Scene {
  const r = rigOf(s.nodes[cid]); if (!r) return s; const G = r.parts.map((p) => s.nodes[p.node]).filter((q): q is SceneNode & { children: Id[] } => q?.kind === "group"), nodes = { ...s.nodes }; let any = false; type X = { views?: Views; viewsL?: Views };
  const chest = G.filter((g) => /^(right .*front|torso|shirt under it)$/i.test(g.name)).flatMap((g) => g.children.map((c) => s.nodes[c])).filter((n): n is ShapeNode => n?.kind === "shape" && !!n.fill && /front$|^torso$|^shirt under it$/i.test(n.name));
  for (const g of G) { if (!/^left .*(front|lapel)$/i.test(g.name)) continue;
    for (const c of g.children) { const n = nodes[c]; if (n?.kind !== "shape") continue; const ex = n.extra as X | undefined; let nx: X | null = null;
      for (const k of ["views", "viewsL"] as const) { const V = ex?.[k], g45 = V?.[45]; if (!V || V[90] || g45?.type !== "path") continue; const E = chest.map((q) => ((q.extra as X)?.[k] ?? (q.extra as X)?.views)?.[90]).filter((q): q is Geom & { type: "path" } => q?.type === "path"); if (!E.length) continue; const F = E.flatMap((q) => parseD(q.d)).flatMap((sp) => { const f = flatOf(sp); return f.map((a, i): [XY, XY] => [a, f[(i + 1) % f.length]]); });
        const bs = E.map(geomBox), eb = { y0: Math.max(...bs.map((b) => b.y0)), y1: Math.min(...bs.map((b) => b.y1)), x1: Math.max(...bs.map((b) => b.x1)) }, edge = (y: number) => { const Y = Math.max(eb.y0 + 0.5, Math.min(eb.y1 - 0.5, y)); let m = -Infinity; for (const [a, b] of F) if ((a[1] - Y) * (b[1] - Y) <= 0 && a[1] !== b[1]) m = Math.max(m, a[0] + ((b[0] - a[0]) * (Y - a[1])) / (b[1] - a[1])); return Number.isFinite(m) ? m : eb.x1; }, gb = geomBox(g45), w = Math.max(1, gb.x1 - gb.x0), at = (x: number, y: number) => edge(y) + 0.35 - ((gb.x1 - x) / w) * (/lapel/i.test(g.name) ? 0.3 : 1.4);
        const d = toD(parseD(g45.d).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((q) => { const x = at(q.x, q.y); return { x: r2(x), y: q.y, ix: r2(at(q.x + q.ix, q.y + q.iy) - x), iy: q.iy, ox: r2(at(q.x + q.ox, q.y + q.oy) - x), oy: q.oy }; }) }))); nx = { ...(nx ?? ex), [k]: { ...V, 90: { ...g45, d } } }; }
      if (nx) { nodes[c] = { ...n, extra: nx } as SceneNode; any = true; } } }
  return any ? { ...s, nodes } : s;
}
/** A piece of the chest that is drawn only from the front (a lapel, the far front of a jacket, the shirt under it) or only from behind (the
 *  back of a jacket, a collar at the back) showed or went all at once half way between the side and the 3/4 back view (112 degrees): the
 *  jacket jumped wider and its collar was suddenly there. Now such a piece has a drawing at the next angle too, pressed flat onto the edge
 *  of the chest it goes round: it gets narrower bit by bit as the body turns, and is gone (or starts) at that angle. The back of a jacket
 *  is the side of the body at 90 degrees, so it is already there, hidden, when the turn to the back begins. */
export function softSwitch(s: Scene, cid: Id): Scene {
  const r = rigOf(s.nodes[cid]); if (!r) return s; type X = ShapeDraw & { views?: Views }; const G = r.parts.filter((p) => p.bone === "chest").map((p) => s.nodes[p.node]).filter((q): q is SceneNode & { children: Id[] } => q?.kind === "group");
  const shapes = G.flatMap((g) => g.children.map((c) => s.nodes[c])).filter((n): n is ShapeNode => n?.kind === "shape" && !!(n.extra as X | undefined)?.views), has = (V: Views | undefined, v: Slot) => V?.[v]?.type === "path";
  const whole = shapes.filter((n) => !!n.fill && SLOTS.every((v) => has((n.extra as X).views, v))); if (!whole.length) return s;
  // the edge of the chest at an angle: the furthest filled outline at a height (front = +1, back = -1: the drawings are turned to the right)
  const edgeOf = (v: Slot) => { const E = whole.map((n) => (n.extra as X).views![v] as Geom & { type: "path" }), F = E.flatMap((q) => parseD(q.d)).flatMap((sp) => { const f = flatOf(sp); return f.map((a, i): [XY, XY] => [a, f[(i + 1) % f.length]]); }), bs = E.map(geomBox), y0 = Math.min(...bs.map((b) => b.y0)), y1 = Math.max(...bs.map((b) => b.y1));
    return (y: number, side: 1 | -1) => { const Y = Math.max(y0 + 0.5, Math.min(y1 - 0.5, y)); let m = -Infinity; for (const [a, b] of F) if ((a[1] - Y) * (b[1] - Y) <= 0 && a[1] !== b[1]) m = Math.max(m, side * (a[0] + ((b[0] - a[0]) * (Y - a[1])) / (b[1] - a[1]))); return Number.isFinite(m) ? side * m : 0; }; };
  const press = (g: Geom & { type: "path" }, edge: (y: number, side: 1 | -1) => number, side: 1 | -1): Geom => { const b = geomBox(g), w = Math.max(1, b.x1 - b.x0), at = (x: number, y: number) => edge(y, side) - side * (0.25 + ((side > 0 ? b.x1 - x : x - b.x0) / w) * 0.5);
    return { ...g, flat: 1, d: toD(parseD(g.d).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((q) => { const x = at(q.x, q.y); return { x: r2(x), y: q.y, ix: r2(at(q.x + q.ix, q.y + q.iy) - x), iy: q.iy, ox: r2(at(q.x + q.ox, q.y + q.oy) - x), oy: q.oy }; }) }))) }; };
  const wider = (g: Geom & { type: "path" }): Geom => { const b = geomBox(g), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, kx = 1.05, ky = 1.012; return { ...g, d: xfPath(g.d, [kx, 0, 0, ky, cx - kx * cx, cy - ky * cy]) }; };
  const torso = (ink: boolean) => shapes.find((n) => (ink ? /^torso line$/i : /^torso$/i).test(n.name)), nodes = { ...s.nodes }, cameRound = new Set<Id>(); let any = false, e90: ReturnType<typeof edgeOf> | null = null, e135: ReturnType<typeof edgeOf> | null = null;
  for (const n of shapes) { const ex = n.extra as X, V = ex.views!; if (SLOTS.every((v) => has(V, v))) continue;
    if (/^jacket back( line)?$/i.test(n.name)) { const t = torso(/line$/i.test(n.name)), g = (t?.extra as X | undefined)?.views?.[90]; if (has(V, 90) || g?.type !== "path") continue; nodes[n.id] = { ...n, extra: { ...ex, views: { ...V, 90: wider(g) }, span: [88, 181] } } as SceneNode; any = true; continue; }
    if (has(V, 90) && !has(V, 135) && !has(V, 180)) { nodes[n.id] = { ...n, extra: { ...ex, views: { ...V, 135: press(V[90] as Geom & { type: "path" }, (e135 ??= edgeOf(135)), 1) }, span: [ex.span?.[0] ?? -1, 134] } } as SceneNode; any = true; }      // from the front only: it goes round the front edge
    else if (has(V, 135) && !has(V, 90) && !has(V, 45)) { nodes[n.id] = { ...n, extra: { ...ex, views: { ...V, 90: press(V[135] as Geom & { type: "path" }, (e90 ??= edgeOf(90)), -1) }, span: [91, ex.span?.[1] ?? 181] } } as SceneNode; any = true; if (n.parent) cameRound.add(n.parent); } }      // from behind only: it comes round the back edge
  if (!any) return s; let out: Scene = { ...s, nodes };
  // a piece that comes round the back lies, from the side on, where it lies seen from behind (a collar at the back: over the neck, not under it until 112 degrees)
  const o90 = r.order?.[90], o135 = r.order?.[135]; if (cameRound.size && o90 && o135) { let l = [...o90]; for (const g of cameRound) { if (!o135.includes(g) || !l.includes(g)) continue; l = l.filter((q) => q !== g); const prev = o135.slice(0, o135.indexOf(g)).reverse().find((q) => l.includes(q)); l.splice(prev ? l.indexOf(prev) + 1 : 0, 0, g); } out = setRig(out, cid, (q) => ({ ...q, order: { ...q.order, 90: l } })); }
  return out;
}
/** From the side, the top corner of a T-shirt, dress or jacket stood behind the neck as a sharp spike: the neckline comes up to the nape
 *  there, a little further back than the neck itself. That corner now ends on the neck, so the cloth runs from the shoulder up to the neck
 *  as a collar does. Only the side drawing is changed; the turn takes it there bit by bit. */
export function napeTuck(s: Scene, cid: Id): Scene {
  const r = rigOf(s.nodes[cid]); if (!r) return s; type X = { views?: Views; nape?: 1 }; const grp = (bone: string) => r.parts.filter((p) => p.bone === bone).map((p) => s.nodes[p.node]).filter((q): q is SceneNode & { children: Id[] } => q?.kind === "group");
  const neck = grp("neck").flatMap((g) => g.children.map((c) => s.nodes[c])).find((n): n is ShapeNode => n?.kind === "shape" && !!n.fill && (n.extra as X | undefined)?.views?.[90]?.type === "path"); if (!neck) return s;
  const N = parseD(((neck.extra as X).views![90] as { d: string }).d).flatMap((sp) => { const f = flatOf(sp); return f.map((a, i): [XY, XY] => [a, f[(i + 1) % f.length]]); }), nb = geomBox((neck.extra as X).views![90]!), back = (y: number) => { const Y = Math.max(nb.y0 + 0.5, Math.min(nb.y1 - 0.5, y)); let m = Infinity; for (const [a, b] of N) if ((a[1] - Y) * (b[1] - Y) <= 0 && a[1] !== b[1]) m = Math.min(m, a[0] + ((b[0] - a[0]) * (Y - a[1])) / (b[1] - a[1])); return Number.isFinite(m) ? m : nb.x0; };
  const nodes = { ...s.nodes }; let any = false;
  for (const g of grp("chest")) for (const c of g.children) { const n = nodes[c]; if (n?.kind !== "shape") continue; const ex = n.extra as X | undefined, g90 = ex?.views?.[90]; if (!ex?.views || ex.nape || g90?.type !== "path") continue; const P = parseD(g90.d), b = geomBox(g90); let hit = false;
    const Q = P.map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((q, i) => { const nx = back(q.y) + 0.8; if (q.y > b.y0 + 1 || q.x >= nx) return q; const around = [sp.nodes[(i + 1) % sp.nodes.length], sp.nodes[(i + sp.nodes.length - 1) % sp.nodes.length]];
      const end = !sp.closed && !n.fill && (i === 0 || i === sp.nodes.length - 1);      // the neckline's own line ends in the same corner
      if (!end && !around.some((o) => o !== q && Math.abs(o.x - q.x) < 2.2 && o.y - q.y > 2.5)) return q; hit = true; return { ...q, x: r2(nx) }; }) }));      // the corner on top of an upright edge at the back, behind the neck
    if (hit) { nodes[c] = { ...n, extra: { ...ex, nape: 1, views: { ...ex.views, 90: { ...g90, d: toD(Q) } } } } as SceneNode; any = true; } }
  return any ? { ...s, nodes } : s;
}
/** skin that lies under a piece of clothing with the very same edge showed as a thin light line round it: there it goes in a little */
export function tuckSkin(s: Scene, cid: Id): Scene {
  const r = rigOf(s.nodes[cid]); if (!r) return s; const nodes = { ...s.nodes }, kids = (id: Id) => (nodes[id]?.kind === "group" ? (nodes[id] as SceneNode & { children: Id[] }).children : []), body = (id: Id) => { const n = nodes[id]; return n?.kind === "shape" && !!n.fill && (n.opacity ?? 1) > 0.99 && !(n.extra as { mask?: unknown } | undefined)?.mask ? n : null; }; let any = false;
  type X = { views?: Views; viewsL?: Views; skin0?: Geom; tk?: 1 }; const IN = 0.9;
  for (const p of r.parts) { if (!/^(chest|th[LR]|ua[LR])$/.test(p.bone)) continue; const K = kids(p.node), first = K.map(body).find((n) => !!n); if (!first || (first.extra as X)?.tk || !/^(torso|(right|left) (leg|arm))$/i.test(first.name)) continue;
    const over = [...K.slice(K.indexOf(first.id) + 1), ...(p.bone === "chest" ? r.parts.filter((q) => q.bone === "chest" && q.node !== p.node).flatMap((q) => kids(q.node)) : [])].map(body).filter((n): n is ShapeNode => !!n); if (!over.length) continue;
    const side = (k: "views" | "viewsL"): Views | undefined => { const V = (first.extra as X)[k]; if (!V) return undefined; return Object.fromEntries(Object.entries(V).map(([v, g]) => { if (!g || g.type !== "path") return [v, g]; const C = over.flatMap((n) => { const q = (n.extra as X)[k]?.[+v as Slot]; if (!q || q.type !== "path") return []; const b = geomBox(q), a = geomBox(g); return (b.x1 - b.x0) * (b.y1 - b.y0) > 0.12 * (a.x1 - a.x0) * (a.y1 - a.y0) ? parseD(q.d).map((sp) => flatOf(sp)) : []; }); if (!C.length) return [v, g];
        return [v, { ...g, d: toD(parseD(g.d).map((sp) => { const n = sp.nodes, F = flatOf(sp); let A = 0; F.forEach((q, i) => { const w = F[(i + 1) % F.length]; A += q[0] * w[1] - w[0] * q[1]; }); const sg = A > 0 ? 1 : -1, top = Math.min(...C.flat().map((c) => c[1])), leg = p.bone.startsWith("th") && top - Math.min(...F.map((c) => c[1])) < 10; return { closed: sp.closed, nodes: n.map((q0, i) => { const q = leg && q0.y < top + 1.2 ? { ...q0, y: top + 1.2, iy: 0, oy: Math.max(0, q0.oy) } : q0; if (!C.some((c) => distTo(c, q.x, q.y) < 1.1)) return q; const a = n[(i + n.length - 1) % n.length], b = n[(i + 1) % n.length], tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1; return { ...q, x: q.x - (ty / l) * sg * IN, y: q.y + (tx / l) * sg * IN }; }) }; })) }]; })) as Views; };
    const ex = first.extra as X, views = side("views"), viewsL = side("viewsL"); any = true; nodes[first.id] = { ...first, geom: views?.[0] ?? first.geom, extra: { ...ex, views, ...(viewsL ? { viewsL } : {}), tk: 1 } } as unknown as SceneNode; }
  return any ? { ...s, nodes } : s;
}
const flatOf = (sp: { nodes: { x: number; y: number; ix: number; iy: number; ox: number; oy: number }[] }): XY[] => sp.nodes.flatMap((a, i) => { const b = sp.nodes[(i + 1) % sp.nodes.length]; return [0, 0.25, 0.5, 0.75].map((t): XY => { const u = 1 - t; return [u * u * u * a.x + 3 * u * u * t * (a.x + a.ox) + 3 * u * t * t * (b.x + b.ix) + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * (a.y + a.oy) + 3 * u * t * t * (b.y + b.iy) + t * t * t * b.y]; }); });
const distTo = (P: XY[], x: number, y: number): number => { let m = Infinity; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], vx = b[0] - a[0], vy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1))); m = Math.min(m, Math.hypot(x - a[0] - vx * u, y - a[1] - vy * u)); } return m; };
/** arms / legs bend at the elbow / knee, toes, expressions, the features end at the face's edge */
function finish(s: Scene, cid: Id, B: Built): Scene {
  // (everything the rig needs is set in one go: applying a rig redraws every part)
  const root = s.nodes[cid], r0 = rigOf(root)!, parts = r0.parts.map((p) => { const bl = B.skins.find(([g]) => g === p.node)?.[1]; if (!bl || !s.nodes[p.node]) return p; return { ...p, skin: { ...(p.skin ?? {}), bones: bl, soft: 0.5, ...bendPreset("round", [...new Set([p.bone, ...bl])]), ...bendPreset("elbow", bl) } }; });
  let sc = joinBody(setRig(tuckSkin(s, cid), cid, (q) => ({ ...q, parts })), cid); sc = ensureFx(addToeBones(sc, cid), cid).scene; sc = setMasked(sc, cid, B.masked, true, B.face); return readyTurn(sc, cid);
}
interface DexExtra { rig: Rig; dexter?: unknown }
/** the builder's file this character was made from (to open it again), or null */
export const dexOf = (s: Scene, id: Id | null | undefined): unknown => (id ? ((s.nodes[id]?.extra as Partial<DexExtra> | undefined)?.dexter ?? null) : null);
/** ➕ a new character from the builder, feet at (x, y) */
export function addDexChar(s: Scene, D: DexData, x: number, y: number): { scene: Scene; id: Id } {
  const cid = uid("ch"), B = build(D, cid), [root, ...rest] = B.nodes; let sc: Scene = { ...s, textures: { ...(s.textures ?? {}), ...B.textures } };
  sc = addNodes(sc, [{ ...root, t: { ...T0, x, y }, extra: { ...(root.extra as object), dexter: D.state ?? null } } as SceneNode]); sc = { ...sc, nodes: { ...sc.nodes, ...Object.fromEntries(rest.map((n) => [n.id, n])) } };
  sc = { ...sc, nodes: { ...sc.nodes, [cid]: { ...sc.nodes[cid], children: (root as SceneNode & { children: Id[] }).children } as SceneNode } }; return { scene: finish(sc, cid, B), id: cid };
}
/** ✔ the character changed in the builder: new drawings on the same character; its place, pose, keys, motions and turn stay */
export function applyDexChar(s: Scene, cid: Id, D: DexData): Scene {
  const ch = s.nodes[cid], r0 = rigOf(ch); if (!ch || ch.kind !== "group" || !r0) return s; const B = build(D, cid), [root, ...rest] = B.nodes, nodes = { ...s.nodes }, keep = new Set(rest.map((n) => n.id));
  const drop = (id: Id) => { const q = nodes[id]; if (!q) return; if (q.kind === "group") q.children.forEach(drop); delete nodes[id]; }; ch.children.forEach(drop); for (const n of rest) nodes[n.id] = n; void keep;
  const n1 = rigOf(root)!, rig: Rig = { ...n1, view: r0.view, pitch: r0.pitch, ...(r0.bfix ? { bfix: r0.bfix } : {}), pose: r0.pose, fw: r0.fw, z: r0.z, vo: r0.vo, root: r0.root, pins: r0.pins, hx: r0.hx, hy: r0.hy, hl: r0.hl ?? n1.hl, fv: r0.fv, lip: r0.lip, sprite: r0.sprite, flip: r0.flip, turn: r0.turn, olMerge: r0.olMerge, ...(r0.ik ? { ik: r0.ik } : {}), h360: { ...n1.h360!, smooth: n1.h360!.smooth, ...(r0.h360?.fix ? { fix: r0.h360.fix } : {}) } };
  nodes[cid] = { ...ch, children: (root as SceneNode & { children: Id[] }).children, extra: { ...(ch.extra as object), rig, dexter: D.state ?? null } } as SceneNode;
  const out = finish({ ...s, nodes, textures: { ...(s.textures ?? {}), ...B.textures } }, cid, B), pit = r0.h360?.pit; return pit ? applyRigs(setPitch(out, cid, pit[0], pit[1])) : out;
}
