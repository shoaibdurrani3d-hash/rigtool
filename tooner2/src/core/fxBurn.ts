// Burn away / fall apart (VFX): an object, a picture or a whole character is eaten away along a moving front: paper that burns, a curtain
// that turns to ash, somebody who blows away as dust. One map says WHEN every place goes (0 = first .. 1 = last): a direction, a point, a
// line you draw, from the edges in, all mixed with noise. The picture (render/fxLayer.ts) and the particles (birth place "burning edge" in
// particles.ts) read the same map, so ash and sparks always come off the front itself.
import { affApply, affInv, affMul, affOf, worldAff, type Aff } from "./geom";
import { emitOf, inLoops, rnd, setEmit, zoneNode, type Emitter, type EmitVal } from "./particles";
import { valueAt, type Key } from "./anim";
import type { Id, Scene, SceneNode, ShapeNode } from "./types";

export type BurnVal = number | string | boolean;
export interface Burn { v: 1; style: string; box: [number, number, number, number]; p: Record<string, BurnVal> }      // box = the object's own space when it was set (a character that moves keeps the same map)
export const BNK = "bn.";
export interface BurnParam { k: string; label: string; g: "time" | "way" | "edge"; def: BurnVal; min?: number; max?: number; step?: number; color?: boolean; bool?: boolean; options?: [string, string][]; nokey?: boolean; tip?: string }
export const BURN_PARAMS: BurnParam[] = [
  { k: "auto", label: "Runs by itself", g: "time", def: true, bool: true, nokey: true, tip: "Off = you key How far yourself" },
  { k: "from", label: "Starts at frame", g: "time", def: 0, min: 0, max: 5000, step: 1, nokey: true },
  { k: "len", label: "Takes (frames)", g: "time", def: 72, min: 2, max: 1000, step: 1, nokey: true },
  { k: "amt", label: "How far", g: "time", def: 0, min: 0, max: 1, step: 0.005, tip: "0 = whole, 1 = gone. Key it to stop half way, go slower or run back" },
  { k: "back", label: "Runs backwards (comes together)", g: "time", def: false, bool: true, nokey: true },
  { k: "way", label: "Goes", g: "way", def: "up", nokey: true, options: [["up", "Upward"], ["down", "Downward"], ["right", "To the right"], ["left", "To the left"], ["point", "From a point"], ["edges", "From its edges in"], ["path", "Along a line you draw"], ["spots", "In spots everywhere"]] },
  { k: "px", label: "Point: sideways", g: "way", def: 0.5, min: 0, max: 1, step: 0.01, nokey: true }, { k: "py", label: "Point: down", g: "way", def: 0.5, min: 0, max: 1, step: 0.01, nokey: true },
  { k: "along", label: "Follows the line", g: "way", def: 0.7, min: 0, max: 1, step: 0.01, nokey: true, tip: "0 = all along the line at once, 1 = from its first point to its last, like a fuse" },
  { k: "rough", label: "Ragged", g: "way", def: 0.35, min: 0, max: 1, step: 0.01, nokey: true, tip: "0 = a straight front, 1 = torn, with holes that open ahead of it" },
  { k: "nsize", label: "Size of the tears", g: "way", def: 0.22, min: 0.02, max: 1, step: 0.01, nokey: true },
  { k: "nseed", label: "Another pattern", g: "way", def: 1, min: 0, max: 99, step: 1, nokey: true },
  { k: "edge", label: "Glowing edge", g: "edge", def: 9, min: 0, max: 80, step: 0.5 }, { k: "glow", label: "How bright", g: "edge", def: 1.3, min: 0, max: 4, step: 0.05 },
  { k: "hot", label: "Hot colour", g: "edge", def: "#ffe08a", color: true }, { k: "ember", label: "Ember colour", g: "edge", def: "#ff5a14", color: true },
  { k: "char", label: "Burnt border", g: "edge", def: 46, min: 0, max: 300, step: 1 }, { k: "dark", label: "How dark", g: "edge", def: 0.9, min: 0, max: 1, step: 0.01 }, { k: "ash", label: "Border colour", g: "edge", def: "#1c1210", color: true },
  { k: "shift", label: "Border crumples", g: "edge", def: 5, min: 0, max: 60, step: 0.5, tip: "The burnt border curls and shivers" },
];
export const BURN_BY = new Map(BURN_PARAMS.map((q) => [q.k, q]));
export const burnOf = (n: SceneNode | undefined): Burn | undefined => (n?.extra as { burn?: Burn } | undefined)?.burn;
export const burnVal = (b: Burn, k: string): BurnVal => b.p[k] ?? BURN_BY.get(k)!.def;
export const setBurnP = (n: SceneNode, p: Record<string, BurnVal>): SceneNode => { const b = burnOf(n); return b ? ({ ...n, extra: { ...(n.extra ?? {}), burn: { ...b, p: { ...b.p, ...p } } } } as SceneNode) : n; };
export const burnProp = (n: SceneNode, p: string): number | string | undefined => { const b = burnOf(n), q = BURN_BY.get(p.slice(BNK.length)); if (!b || !q || q.nokey) return undefined; const v = burnVal(b, q.k); return typeof v === "boolean" ? undefined : v; };
export const setBurnProp = (n: SceneNode, p: string, v: number | string): SceneNode => (burnProp(n, p) === undefined || burnProp(n, p) === v ? n : setBurnP(n, { [p.slice(BNK.length)]: v }));
// how far it is at frame f: its keys, else the clock
export function burnAmt(b: Burn, tr: Record<string, Key[]> | undefined, f: number): number {
  const ks = tr?.[BNK + "amt"]; let a = ks?.length ? Number(valueAt(ks, Math.max(0, f))) : burnVal(b, "auto") ? (f - Number(burnVal(b, "from"))) / Math.max(1, Number(burnVal(b, "len"))) : Number(burnVal(b, "amt")); a = Math.max(0, Math.min(1, a || 0)); return burnVal(b, "back") ? 1 - a : a;
}

// ---- the map ----
export const BN = 160;
export interface BurnMap { id: number; box: [number, number, number, number]; F: Float32Array; pts: Float32Array; rgb: Uint8Array }      // F = BN x BN (y down), pts = x y when, sorted by when; rgb = the object's colour there
let seq = 0; const MAPS = new Map<string, BurnMap>();
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 11, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x: number, y: number, s: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v; };
const fbm = (x: number, y: number, s: number) => vn(x, y, s) * 0.52 + vn(x * 2.1 + 5.2, y * 2.1 + 1.3, s + 1) * 0.27 + vn(x * 4.3 + 9.1, y * 4.3 + 7.7, s + 2) * 0.14 + vn(x * 8.7, y * 8.7, s + 3) * 0.07;
const hex = (c: string): [number, number, number] => { const h = c.replace("#", ""), v = parseInt(h.length === 3 ? h.split("").map((q) => q + q).join("") : h.slice(0, 6), 16); return Number.isFinite(v) ? [v >> 16 & 255, v >> 8 & 255, v & 255] : [128, 128, 128]; };
const paintRgb = (f: unknown): [number, number, number] => { const q = f as { color?: string; stops?: { color: string }[] } | null; if (typeof q?.color === "string") return hex(q.color); if (q?.stops?.length) { const l = q.stops.map((s) => hex(s.color)); return [0, 1, 2].map((i) => l.reduce((a, c) => a + c[i], 0) / l.length) as [number, number, number]; } return [150, 140, 130]; };
interface Part { loops: number[][]; c: [number, number, number]; b: [number, number, number, number] }
function partsOf(s: Scene, n: SceneNode): Part[] {      // its shapes, the last one on top, in the object's own space
  const out: Part[] = []; const eat = (q: SceneNode, m: Aff) => { if (!q.visible || emitOf(q)) return; if (q.kind === "group") { for (const c of q.children) if (s.nodes[c]) eat(s.nodes[c], affMul(m, affOf(s.nodes[c].t))); return; } if (!q.fill) return; const loops = zoneNode(s, q).loops.map((p) => { const o: number[] = []; for (let i = 0; i < p.length; i += 2) { const w = affApply(m, p[i], p[i + 1]); o.push(w[0], w[1]); } return o; }); if (!loops.length) return; const b: Part["b"] = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of loops) for (let i = 0; i < p.length; i += 2) { b[0] = Math.min(b[0], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[2] = Math.max(b[2], p[i]); b[3] = Math.max(b[3], p[i + 1]); } out.push({ loops, c: paintRgb(q.fill), b }); };
  eat(n, [1, 0, 0, 1, 0, 0]); return out;
}
export const burnBox = (s: Scene, n: SceneNode): [number, number, number, number] => { const b = zoneNode(s, n).box, w = b.x1 - b.x0, h = b.y1 - b.y0; return [b.x0 - w * 0.12 - 4, b.y0 - h * 0.12 - 4, b.x1 + w * 0.12 + 4, b.y1 + h * 0.12 + 4]; };
export function burnMap(s: Scene, n: SceneNode): BurnMap | null {
  const b = burnOf(n); if (!b) return null; const way = String(burnVal(b, "way")), src = b.p.line ? s.nodes[String(b.p.line)] : undefined, key = JSON.stringify([n.id, b.box, ["way", "px", "py", "along", "rough", "nsize", "nseed"].map((k) => burnVal(b, k)), way === "path" && src?.kind === "shape" ? [src.geom, src.t] : 0, n.kind === "shape" ? n.geom : n.children]), hit = MAPS.get(key); if (hit) return hit;
  const [x0, y0, x1, y1] = b.box, W = x1 - x0, H = y1 - y0, D = Math.max(W, H, 1), num = (k: string) => Number(burnVal(b, k)), rough = num("rough"), ns = 1 / (Math.max(0.01, num("nsize")) * D), sd = num("nseed"), P = partsOf(s, n); let line: number[] = [], L = 1;
  if (way === "path" && src?.kind === "shape") { const M = affMul(affInv(worldAff(s, n, false)), worldAff(s, src, false)), E = zoneNode(s, src).edge; for (let i = 0; i < E.length; i += 4) { const q = affApply(M, E[i], E[i + 1]), w = affApply(M, E[i + 2], E[i + 3]), K = Math.max(1, Math.ceil(Math.hypot(w[0] - q[0], w[1] - q[1]) / (D / 60))); for (let k = 0; k < K; k++) line.push(q[0] + ((w[0] - q[0]) * k) / K, q[1] + ((w[1] - q[1]) * k) / K); } L = line.length / 2; if (L > 400) { const st = Math.ceil(L / 400); line = line.filter((_, i) => Math.floor(i / 2) % st === 0); L = line.length / 2; } }
  const rim: number[] = []; if (way === "edges") { const E = zoneNode(s, n).edge, st = Math.max(1, Math.ceil(E.length / 4 / 700)) * 4; for (let i = 0; i < E.length; i += st) rim.push(E[i], E[i + 1]); }
  const raw = (x: number, y: number): number => {
    const u = (x - x0) / W, v = (y - y0) / H; let a = 0;
    if (way === "up") a = (1 - v) * (H / D); else if (way === "down") a = v * (H / D); else if (way === "right") a = u * (W / D); else if (way === "left") a = (1 - u) * (W / D);
    else if (way === "point") a = Math.hypot(u - (0.107 + num("px") * 0.786), ((v - (0.107 + num("py") * 0.786)) * H) / W) * (W / D);
    else if (way === "path" && L > 0 && line.length) { let m = 1e9; const al = num("along"); for (let i = 0; i < L; i++) { const d = Math.hypot(x - line[i * 2], y - line[i * 2 + 1]) / D + (i / L) * al * 1.2; if (d < m) m = d; } a = m; }
    else if (way === "edges" && rim.length) { let m = 1e9; for (let i = 0; i < rim.length; i += 2) { const dx = x - rim[i], dy = y - rim[i + 1], d = dx * dx + dy * dy; if (d < m) m = d; } a = (Math.sqrt(m) / D) * 1.6; }
    return a + (fbm((x - x0) * ns, (y - y0) * ns, sd) - 0.5) * (way === "spots" ? 1.4 : 1.5) * rough * (way === "spots" ? 1 : 0.62) + (way === "spots" ? 0.5 : 0);
  };
  const F = new Float32Array(BN * BN); for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) F[j * BN + i] = raw(x0 + ((i + 0.5) / BN) * W, y0 + ((j + 0.5) / BN) * H);
  const at = (x: number, y: number) => { const u = Math.max(0, Math.min(BN - 1.001, ((x - x0) / W) * BN - 0.5)), v = Math.max(0, Math.min(BN - 1.001, ((y - y0) / H) * BN - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * BN + i; return (F[k] * (1 - f) + F[k + 1] * f) * (1 - g) + (F[k + BN] * (1 - f) + F[k + BN + 1] * f) * g; };
  // places on the object itself, in the order they go; then the map is stretched so that equal steps eat equal areas
  const got: [number, number, number, number][] = []; for (let i = 0; i < 26000 && got.length < 7000; i++) { const x = x0 + W * rnd(77, i, 1), y = y0 + H * rnd(77, i, 2); let c = -1; for (let q = P.length - 1; q >= 0; q--) { const z = P[q]; if (x >= z.b[0] && x <= z.b[2] && y >= z.b[1] && y <= z.b[3] && inLoops(z.loops, x, y)) { c = z.c[0] << 16 | z.c[1] << 8 | z.c[2]; break; } } if (c >= 0) got.push([x, y, at(x, y), c]); }
  if (got.length < 8) return null; got.sort((p, q) => p[2] - q[2]); const N = got.length, cut = got.map((q) => q[2]), rank = (v: number) => { if (v <= cut[0]) return (v - cut[0]) * 0.5; if (v >= cut[N - 1]) return 1 + (v - cut[N - 1]) * 0.5; let a = 0, z = N - 1; while (z - a > 1) { const m = (a + z) >> 1; if (cut[m] <= v) a = m; else z = m; } return (a + (v - cut[a]) / Math.max(1e-9, cut[z] - cut[a])) / (N - 1); };
  const soft = (v: number) => { const e = (cut[N - 1] - cut[0]) * 0.02; return (rank(v - e) + rank(v) * 2 + rank(v + e)) / 4; }; for (let i = 0; i < F.length; i++) F[i] = soft(F[i]);
  const pts = new Float32Array(N * 3), rgb = new Uint8Array(N * 3); got.forEach((q, i) => { pts[i * 3] = q[0]; pts[i * 3 + 1] = q[1]; pts[i * 3 + 2] = soft(q[2]); rgb[i * 3] = q[3] >> 16 & 255; rgb[i * 3 + 1] = q[3] >> 8 & 255; rgb[i * 3 + 2] = q[3] & 255; });
  const out: BurnMap = { id: ++seq, box: b.box, F, pts, rgb }; if (MAPS.size > 24) MAPS.delete(MAPS.keys().next().value!); MAPS.set(key, out); return out;
}
// the front as a height in the map: a little under everything at 0, over everything at 1
export const burnLevel = (a: number) => -0.03 + a * 1.06;
// a place on the front between two moments (x, y, colour), for particle i
export function burnBirth(M: BurnMap, a: number, b: number, r: number): [number, number, number] {
  const n = M.pts.length / 3, lo = Math.min(a, b), hi = Math.max(a, b), find = (v: number) => { let p = 0, q = n; while (p < q) { const m = (p + q) >> 1; if (M.pts[m * 3 + 2] < v) p = m + 1; else q = m; } return p; }, i0 = find(lo), i1 = Math.max(i0 + 1, find(hi)), i = Math.max(0, Math.min(n - 1, i0 + Math.floor(r * (i1 - i0)))); return [M.pts[i * 3], M.pts[i * 3 + 1], M.rgb[i * 3] << 16 | M.rgb[i * 3 + 1] << 8 | M.rgb[i * 3 + 2]];
}

// ---- ready ones: the look of the edge + the particles that come off it (library parts, core/fxLibrary.ts "bu-...") ----
export interface BurnStyle { id: string; label: string; note: string; p: Record<string, BurnVal>; fx: string }
export const BURN_STYLES: BurnStyle[] = [
  { id: "paper", label: "Paper burns", note: "Glowing edge, black border, ash and sparks", fx: "bu-paper", p: { way: "up", rough: 0.42, nsize: 0.2, edge: 8, glow: 1.5, char: 46, dark: 0.92, len: 84 } },
  { id: "cloth", label: "Cloth burns", note: "Real flames eat it from below", fx: "bu-cloth", p: { way: "up", rough: 0.35, nsize: 0.32, edge: 14, glow: 1.8, char: 80, dark: 0.95, len: 96 } },
  { id: "dust", label: "Blows away as dust", note: "Falls apart into bits of its own colours", fx: "bu-dust", p: { way: "right", rough: 0.5, nsize: 0.16, edge: 0, glow: 0, char: 16, dark: 0.25, ash: "#6b5a4c", shift: 0, len: 84 } },
  { id: "ash", label: "Turns to ash", note: "Goes grey, crumbles and drifts off", fx: "bu-ash", p: { way: "down", rough: 0.5, nsize: 0.14, edge: 3, glow: 0.7, char: 170, dark: 0.95, ash: "#4a4643", shift: 3, len: 96 } },
  { id: "magic", label: "Dissolves in light", note: "Blue edge, points of light rise", fx: "bu-magic", p: { way: "up", rough: 0.4, nsize: 0.18, edge: 12, glow: 2, hot: "#e8fbff", ember: "#3aa0ff", char: 40, dark: 0.5, ash: "#1c4a9c", shift: 0, len: 72 } },
  { id: "shadow", label: "Eaten by shadow", note: "Violet edge, black smoke", fx: "bu-shadow", p: { way: "edges", rough: 0.5, nsize: 0.25, edge: 8, glow: 1.3, hot: "#f0c8ff", ember: "#8a2cff", char: 90, dark: 1, ash: "#0c0616", shift: 10, len: 84 } },
];
export const setBurn = (s: Scene, id: Id, b: Burn | null): Scene => { const n = s.nodes[id]; if (!n) return s; const x = { ...(n.extra ?? {}) } as Record<string, unknown>; if (b) x.burn = b; else delete x.burn; return { ...s, nodes: { ...s.nodes, [id]: { ...n, extra: x } as SceneNode } }; };
// the emitters whose particles come off this object
export const burnEmitters = (s: Scene, id: Id): Id[] => Object.values(s.nodes).filter((n) => { const e = emitOf(n); return !!e && e.src === id && e.p.edge === "burn"; }).map((n) => n.id);
export const wireBurn = (n: ShapeNode, src: Id): ShapeNode => { return setEmit(n, { src } as Partial<Emitter>, { zone: "shape", edge: "burn", start: 0, stop: 0, pre: 0 } as Record<string, EmitVal>) as ShapeNode; };
// the ash and sparks of a burning object were deleted: the object is whole again
export function dropBurns(s: Scene, before: Scene): Scene { let out = s; for (const n of Object.values(before.nodes)) if (burnOf(n) && s.nodes[n.id] && burnEmitters(before, n.id).length && !burnEmitters(s, n.id).length) out = setBurn(out, n.id, null); return out; }
