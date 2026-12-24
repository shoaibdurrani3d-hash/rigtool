// Hands and feet from a sprite sheet (owner 2026-12-24: "use the spritesheet method with animation style in between and morph setting ...
// select some of my premade SVG sliders ... import any sheet and use it as sliders"). A sheet = drawings (frames) of one hand or foot. All its
// frames are brought to the SAME layers and points once, so every place between two frames is a clean morph:
//   - in the 360 Creator each angle picks its frame (whole numbers, or anything between two frames); turning blends them;
//   - on the character the whole sheet is the hand / foot slider (Pose): keys blend from drawing to drawing (or switch: Morph off).
import { parseD } from "../paths";
import { handLibrary, spritesFromSvg, type Sprite } from "../sprites";
import type { Slot } from "../rig";
import { handLook } from "./hand2";
import { mix, prj, type V3 } from "./geom3";
import { shoeHull } from "./foot";
import type { BodyParams } from "./params";
import type { StandIn } from "./standin";
import type { P2 } from "./shape2";

export interface SheetItem { d: string; fill: string | null; stroke: string | null; w: number }
export interface SheetFrame { name: string; items: SheetItem[] }
export interface BodySheet { id: string; name: string; frames?: SheetFrame[]; at: Partial<Record<Slot, number>>; size: number; rot: number; dx: number; dy: number; flip?: boolean; recolor?: boolean; morph: boolean }      // id = a premade set or "own" (then frames); at = the frame of each angle; dx / dy in body heights
export type SheetRole = "hand" | "foot";

const hexOf = (p: Sprite["items"][0]["fill"]): string | null => (p?.type === "solid" ? p.color.slice(0, 7) : p && "stops" in p ? p.stops[0]?.color.slice(0, 7) ?? null : null);
export const framesOfSprites = (l: Sprite[]): SheetFrame[] => l.map((q) => ({ name: q.name, items: q.items.map((i) => ({ d: i.d, fill: hexOf(i.fill), stroke: i.stroke?.color.slice(0, 7) ?? null, w: i.stroke?.width ?? 0 })) }));
/** an SVG sheet: each top-level group = one frame, read row by row */
export function sheetFromSvg(src: string, name: string, role: SheetRole): BodySheet {
  const frames = framesOfSprites(spritesFromSvg(src, name)).filter((f) => f.items.length); if (!frames.length) throw new Error(`"${name}" has no shapes to use`);
  return newSheet("own", name, role, frames);
}
export const newSheet = (id: string, name: string, role: SheetRole, frames?: SheetFrame[]): BodySheet => { const n = frames?.length ?? 5; return { id, name, ...(frames ? { frames } : {}), at: Object.fromEntries([0, 45, 90, 135, 180].map((v, i) => [v, id === "own" || id === "hands54" ? (n >= 5 && role === "foot" ? i : 0) : i])), size: 1, rot: 0, dx: 0, dy: 0, recolor: role === "hand", morph: true }; };

// ---- the ready-made sets ----
const line = (l: P2[], close = false) => l.map((p, i) => `${i ? "L" : "M"} ${Math.round(p[0] * 1000) / 1000} ${Math.round(p[1] * 1000) / 1000}`).join(" ") + (close ? " Z" : "");
function handFrame(P: BodyParams, psi: number, curl: number, name: string): SheetFrame {
  const L = handLook(psi, { ...P.hand, curl }), up = (q: P2[]) => q.map((p): P2 => [-p[0], -p[1]]), ow = Math.max(0.012, (P.style.ow / Math.max(8, P.hand.size * (P.H / P.heads) * 1.15)) || 0.03), ink = P.style.ink;
  return { name, items: [{ d: [line(up(L.palm)), ...L.digits.map((q) => line(up(q), true))].join(" "), fill: null, stroke: ink, w: ow * 2 }, { d: [L.palm, ...L.digits].map((q) => line(up(q), true)).join(" "), fill: P.hand.glove === "on" ? P.hand.gloveCol : P.skin, stroke: null, w: 0 }, { d: L.lines.map((q) => line(up(q))).join(" "), fill: null, stroke: ink, w: ow * 0.55 }] };
}
export interface Premade { id: string; name: string; role: SheetRole; hint: string; make: (P: BodyParams) => SheetFrame[] }
let H54: SheetFrame[] | null = null;
export const PREMADE: Premade[] = [
  { id: "fist", name: "Open → fist", role: "hand", hint: "This character's own hand closing in 5 drawings", make: (P) => [0, 0.25, 0.5, 0.75, 1].map((c, i) => handFrame(P, 100, c, ["Open", "Relaxed", "Half", "Closing", "Fist"][i])) },
  { id: "handturn", name: "Hand turning", role: "hand", hint: "The hand seen from the thumb side round to the palm", make: (P) => [35, 80, 125, 170, 215, 260].map((a, i) => handFrame(P, a, P.hand.curl, "Turn " + (i + 1))) },
  { id: "hands54", name: "54 hands", role: "hand", hint: "Your 54-hand sheet", make: () => (H54 ??= framesOfSprites(handLibrary())) },
  { id: "footturn", name: "Foot turning", role: "foot", hint: "This character's own shoe from front to back", make: (P) => [0, 45, 90, 135, 180].map((v) => { const hh = P.H / P.heads, pts = shoeHull([0, 0, 0], -1, v, P, hh), b = P.shoe.sole; return { name: `${v}°`, items: [{ d: line(pts, true), fill: P.shoe.kind === "bare" ? P.skin : P.shoe.col, stroke: P.style.ink, w: P.style.ow }, ...(P.shoe.kind === "bare" || b <= 0 ? [] : [{ d: line([[Math.min(...pts.map((p) => p[0])), -b], [Math.max(...pts.map((p) => p[0])), -b]]), fill: null, stroke: P.style.ink, w: P.style.ow * 0.8 }])] }; }) },
];
export const addPremade = (q: Premade) => { const i = PREMADE.findIndex((x) => x.id === q.id); if (i >= 0) PREMADE[i] = q; else PREMADE.push(q); };
export const framesOf = (P: BodyParams, sh: BodySheet): SheetFrame[] => sh.frames ?? PREMADE.find((q) => q.id === sh.id)?.make(P) ?? [];

// ---- the same layers and points in every frame ----
export interface Norm { sig: { fill: string | null; stroke: string | null; w: number; closed: boolean }[]; frames: P2[][][][]; box: { x0: number; y0: number; x1: number; y1: number }[]; anchor: number[] }      // frames[f][layer][outline] = N points
const N = 44;
function flat(d: string): { p: P2[]; closed: boolean }[] {
  return parseD(d).map((sp) => { const o: P2[] = [], ns = sp.nodes, n = ns.length; for (let i = 0; i < (sp.closed ? n : n - 1); i++) { const a = ns[i], b = ns[(i + 1) % n], line = !a.ox && !a.oy && !b.ix && !b.iy; o.push([a.x, a.y]); if (!line) for (let k = 1; k < 8; k++) { const t = k / 8, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t; o.push([c0 * a.x + c1 * (a.x + a.ox) + c2 * (b.x + b.ix) + c3 * b.x, c0 * a.y + c1 * (a.y + a.oy) + c2 * (b.y + b.iy) + c3 * b.y]); } } if (!sp.closed && n) o.push([ns[n - 1].x, ns[n - 1].y]); return { p: o, closed: sp.closed }; }).filter((q) => q.p.length > 1);
}
function even(p: P2[], closed: boolean): P2[] { const P = closed ? [...p, p[0]] : p, L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const T = L[L.length - 1] || 1, o: P2[] = []; let j = 1; for (let k = 0; k < N; k++) { const d = (T * k) / (closed ? N : N - 1); while (j < P.length - 1 && L[j] < d) j++; const u = (d - L[j - 1]) / (L[j] - L[j - 1] || 1); o.push([mix(P[j - 1][0], P[j][0], u), mix(P[j - 1][1], P[j][1], u)]); } return o; }
const mid = (p: P2[]): P2 => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
const areaOf = (p: P2[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
// B's points started and turned like A's (compared round their middles)
function likeTo(A: P2[], B: P2[], closed: boolean): P2[] { const a = mid(A), b = mid(B), cost = (C: P2[], o: number, lim: number) => { let d = 0; for (let i = 0; i < N && d < lim; i++) { const q = C[(i + o) % N]; d += (A[i][0] - a[0] - q[0] + b[0]) ** 2 + (A[i][1] - a[1] - q[1] + b[1]) ** 2; } return d; };
  const R = [...B].reverse(); if (!closed) return cost(R, 0, Infinity) < cost(B, 0, Infinity) ? R : B; const C = B; let best = 0, bd = Infinity; for (let o = 0; o < N; o++) { const d = cost(C, o, bd); if (d < bd) { bd = d; best = o; } } return [...C.slice(best), ...C.slice(0, best)]; }
const CACHE = new WeakMap<object, Norm>(), KEYED = new Map<string, Norm>();
export function normalize(F: SheetFrame[], key?: string): Norm {
  const hit = key ? KEYED.get(key) : CACHE.get(F); if (hit) return hit;
  // each frame as runs of one look (fill + line), in drawing order; then one list of runs that holds every frame's order
  type Run = { s: string; fill: string | null; stroke: string | null; w: number; closed: boolean; subs: P2[][] };
  const runs = F.map((f) => { const o: Run[] = []; for (const it of f.items) for (const closed of [true, false]) { let subs = flat(it.d).filter((q) => q.closed === closed).map((q) => even(q.p, closed)); if (!subs.length) continue;
      if (closed && areaOf(subs.reduce((a, q) => (Math.abs(areaOf(q)) > Math.abs(areaOf(a)) ? q : a))) < 0) subs = subs.map((q) => [...q].reverse());      // every drawing turns the same way (its holes the other way): no holes while two drawings overlap in a morph
      const s = `${it.fill}|${it.stroke}|${closed}`, l = o[o.length - 1]; if (l?.s === s) l.subs.push(...subs); else o.push({ s, fill: closed ? it.fill : null, stroke: it.stroke, w: it.w, closed, subs }); } return o; });
  let all: Run[] = [];
  for (const r of runs) { const n = all.length, m = r.length, T = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = all[i].s === r[j].s ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    const o: Run[] = []; let i = 0, j = 0; while (i < n || j < m) { if (i < n && j < m && all[i].s === r[j].s) { o.push(all[i]); i++; j++; } else if (j >= m || (i < n && T[i + 1][j] >= T[i][j + 1])) o.push(all[i++]); else o.push(r[j++]); } all = o; if (all.length > 60) break; }
  // every frame laid into those runs; the outlines of a run paired with the first frame's by place, a missing one waits as a point inside its nearest neighbour
  const place = runs.map((r) => { const o: (P2[][] | null)[] = all.map(() => null); let i = 0; for (const q of r) { while (i < all.length && all[i].s !== q.s) i++; if (i < all.length) o[i++] = q.subs; } return o; });
  const whole = runs.map((r) => mid(r.flatMap((q) => q.subs.map(mid)).concat(r.length ? [] : [[0, 0]])));
  const frames: P2[][][][] = F.map(() => []);
  all.forEach((run, li) => { const most = place.reduce((m, q) => Math.max(m, q[li]?.length ?? 0), 0), k = Math.min(48, most), ref: (P2[] | null)[] = new Array(k).fill(null);
    place.forEach((q, fi) => { const have = q[li] ?? [], out: (P2[] | null)[] = new Array(k).fill(null), left = new Set(have.map((_, i) => i)), c = whole[fi];
      for (let a = 0; a < k; a++) { const R = ref[a]; if (!R) continue; const rm = mid(R); let b = -1, bd = Infinity; for (const i of left) { const m = mid(have[i]), d = Math.hypot(m[0] - c[0] - rm[0], m[1] - c[1] - rm[1]) + Math.abs(Math.sqrt(Math.abs(areaOf(have[i]))) - Math.sqrt(Math.abs(areaOf(R)))); if (d < bd) { bd = d; b = i; } } if (b >= 0) { out[a] = likeTo(R, have[b], run.closed); left.delete(b); } }
      for (const i of left) { const a = out.findIndex((x, n) => !x && !ref[n]); if (a >= 0) { out[a] = have[i]; } else { const n = out.findIndex((x) => !x); if (n >= 0) out[n] = have[i]; } }
      out.forEach((x, a) => { if (x && !ref[a]) ref[a] = x.map((p): P2 => [p[0] - c[0], p[1] - c[1]]); });
      frames[fi][li] = out.map((x, a) => { if (x) return x; const near = out.filter((y): y is P2[] => !!y).map(mid), t: P2 = ref[a] ? [mid(ref[a]!)[0] + c[0], mid(ref[a]!)[1] + c[1]] : c, m = near.length ? near.reduce((u, y) => (Math.hypot(y[0] - t[0], y[1] - t[1]) < Math.hypot(u[0] - t[0], u[1] - t[1]) ? y : u)) : t; return Array.from({ length: N }, (): P2 => [m[0], m[1]]); }); }); });
  const real = runs.map((r) => r.flatMap((q) => q.subs.flat())), box = real.map((p) => ({ x0: Math.min(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), x1: Math.max(...p.map((q) => q[0])), y1: Math.max(...p.map((q) => q[1])) }));
  const res: Norm = { sig: all.map((r) => ({ fill: r.fill, stroke: r.stroke, w: r.w, closed: r.closed })), frames, box, anchor: [] };
  if (key) { KEYED.set(key, res); if (KEYED.size > 24) KEYED.delete(KEYED.keys().next().value!); } else CACHE.set(F, res); return res;
}
/** where the wrist (bottom) / ankle (top) of each frame is, across */
function anchorX(nm: Norm, f: number, role: SheetRole): number { const b = nm.box[f], h = b.y1 - b.y0 || 1, pts = nm.frames[f].flat(2).filter((p) => (role === "hand" ? p[1] > b.y1 - h * 0.08 : p[1] < b.y0 + h * 0.12)); return pts.length ? (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2 : (b.x0 + b.x1) / 2; }
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), hx = (v: number[]) => "#" + v.map((q) => Math.max(0, Math.min(255, Math.round(q))).toString(16).padStart(2, "0")).join("");
/** the sheet in this character's colours: its biggest colour becomes the skin / glove / shoe colour, darker shades of it follow */
function recolour(nm: Norm, to: string): (c: string | null) => string | null {
  const A = new Map<string, number>(); nm.sig.forEach((q, i) => { if (q.fill && q.closed) A.set(q.fill, (A.get(q.fill) ?? 0) + nm.frames.reduce((s, f) => s + f[i].reduce((t, p) => t + Math.abs(areaOf(p)), 0), 0)); });
  const hue = (v: number[]) => Math.atan2(Math.sqrt(3) * (v[1] - v[2]), 2 * v[0] - v[1] - v[2]), L = [...A].filter(([c]) => Math.max(...rgb(c)) > 70).sort((x, y) => y[1] - x[1]), big = L[0]; if (!big) return (c) => c;
  const main = L.filter(([c, a]) => a > big[1] * 0.3 && Math.abs(hue(rgb(c)) - hue(rgb(big[0]))) < 0.35).sort((x, y) => rgb(y[0]).reduce((a, q) => a + q, 0) - rgb(x[0]).reduce((a, q) => a + q, 0))[0][0], m = rgb(main), t = rgb(to);      // the lit colour (a darker one often lies under it, bigger)
  return (c) => { if (!c) return c; if (c === main) return to; const v = rgb(c), k = Math.max(...v) / Math.max(...m), near = Math.abs(Math.atan2(Math.sin(hue(v) - hue(m)), Math.cos(hue(v) - hue(m)))) < 0.35; return near && k > 0.45 && k < 1.15 && Math.max(...v) - Math.min(...v) > 14 ? hx(v.map((q, i) => (m[i] ? (q / m[i]) * t[i] : t[i]))) : c; };
}
export interface SheetLayer { name: string; fill: string | null; stroke: { color: string; width: number } | null; sp: P2[][]; closed: boolean }
/** the sheet's drawing at place `f` (0 .. frames - 1, between two frames = the morph), on this hand / foot in angle v */
export function sheetLayers(P: BodyParams, S: StandIn, sh: BodySheet, role: SheetRole, s: "R" | "L", v: Slot, f: number): SheetLayer[] {
  const F = framesOf(P, sh); if (!F.length) return []; const nm = normalize(F, sh.frames || sh.id === "hands54" ? undefined : `${sh.id}|${JSON.stringify([P.hand, P.shoe, P.skin, P.style.ink, P.style.ow, P.H, P.heads])}`);
  const n = nm.frames.length, x = Math.max(0, Math.min(n - 1, f)), a = Math.floor(x), b = Math.min(n - 1, a + 1), u = x - a, hh = S.hh, own = !sh.frames && sh.id !== "hands54";
  const hs = nm.box.map((q) => (role === "hand" ? q.y1 - q.y0 : q.x1 - q.x0)).sort((p, q) => p - q), unit = role === "hand" ? (own ? 1 : hs[hs.length >> 1]) : own ? 1 : hs[hs.length - 1], want = role === "hand" ? P.hand.size * hh * (own ? 1.15 : 0.95) : own ? 1 : P.shoe.L * hh * 1.28, k = (want / (unit || 1)) * sh.size;
  const ax = mix(anchorX(nm, a, role), anchorX(nm, b, role), u), ay = role === "hand" ? (own ? 0 : mix(nm.box[a].y1, nm.box[b].y1, u)) : own ? 0 : mix(nm.box[a].y1, nm.box[b].y1, u), fx = (sh.flip ? -1 : 1) * (s === "L" ? -1 : 1) * (role === "foot" && v !== 0 && v !== 180 && s === "L" ? -1 : 1);
  let o: P2, dir: number; if (role === "hand") { const W = S.arms[s].pts[4], D = S.arms[s].dir, w = prj(W, v), e = prj([W[0] + D[0], W[1] + D[1], W[2] + D[2]] as V3, v); o = [w.x, w.y]; dir = Math.hypot(e.x - w.x, e.y - w.y) > 0.05 ? Math.atan2(e.y - w.y, e.x - w.x) + Math.PI / 2 : Math.PI; } else { const A = S.legs[s].pts[4], w = prj([A[0], 0, A[2]], v); o = [w.x, 0]; dir = 0; }
  const th = dir + (sh.rot * Math.PI) / 180 * (s === "L" ? -1 : 1), co = Math.cos(th), si = Math.sin(th), at = (p: P2): P2 => { const X = (p[0] - (own && role === "hand" ? 0 : own ? 0 : ax)) * k * fx, Y = (p[1] - ay) * k; return [o[0] + X * co - Y * si + sh.dx * P.H * (s === "L" ? -1 : 1), o[1] + X * si + Y * co + sh.dy * P.H]; };
  const col = sh.recolor && !own ? recolour(nm, role === "hand" ? (P.hand.glove === "on" ? P.hand.gloveCol : P.skin) : P.shoe.col) : (c: string | null) => c;
  return nm.sig.map((q, i) => ({ name: `${role === "hand" ? "Hand" : "Foot"} ${s} sheet ${i + 1}`, fill: col(q.fill), stroke: q.stroke ? { color: col(q.stroke)!, width: Math.max(0.3, q.w * k) } : null, closed: q.closed, sp: nm.frames[a][i].map((A, j) => { const B = nm.frames[b][i][j]; return A.map((p, m) => at([mix(p[0], B[m][0], u), mix(p[1], B[m][1], u)])); }) }));
}
export const frameCount = (P: BodyParams, sh: BodySheet): number => framesOf(P, sh).length;
/** a sheet from a file: plain drawings only */
export function cleanSheet(v: unknown, role: SheetRole): BodySheet | undefined {
  const o = v as BodySheet | undefined; if (!o || typeof o !== "object") return undefined; const N0 = (q: unknown, d: number) => (typeof q === "number" && isFinite(q) ? q : d), hexc = (c: unknown) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : null);
  const frames = Array.isArray(o.frames) ? o.frames.slice(0, 200).map((f, i) => ({ name: String(f?.name ?? i + 1).replace(/[<>&"]/g, "").slice(0, 60), items: (Array.isArray(f?.items) ? f.items : []).filter((q) => typeof q?.d === "string" && /^[MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]*$/.test(q.d)).map((q) => ({ d: q.d, fill: hexc(q.fill), stroke: hexc(q.stroke), w: N0(q.w, 0) })) })).filter((f) => f.items.length) : undefined;
  if (!frames?.length && !PREMADE.some((q) => q.id === o.id && q.role === role)) return undefined;
  const base = newSheet(frames?.length ? "own" : o.id, String(o.name ?? "Sheet").replace(/[<>&"]/g, "").slice(0, 60), role, frames?.length ? frames : undefined);
  return { ...base, at: Object.fromEntries([0, 45, 90, 135, 180].map((a) => [a, N0((o.at as Record<number, number> | undefined)?.[a], 0)])), size: N0(o.size, 1), rot: N0(o.rot, 0), dx: N0(o.dx, 0), dy: N0(o.dy, 0), flip: !!o.flip, recolor: !!o.recolor, morph: o.morph !== false };
}
