// 🧍 Body Creator: your own changes on the FRONT drawing (points, curves, pen, FFD, colours, gradients, shades, new shapes made with the
// builder's tools). A change is kept next to the outline it was made on, so it can be carried to another version of that outline: the other
// four angles, and the front again after a slider moved. Every point finds its nearest place on the old outline and goes to the same place
// on the new one, with the same step in / out from it.
import type { Paint as Fill } from "../types";
import { SLOTS, type Slot } from "../rig";
import type { Body0, DrawV, Part0, Prim } from "./draw";

export type XY = [number, number];
type Seg = [XY, XY, XY, XY];
/** a path of M / L / C / Z (absolute) as curves, one list per piece */
export function segs(d: string): { S: Seg[]; closed: boolean }[] {
  const out: { S: Seg[]; closed: boolean }[] = [], T = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? []; let i = 0, c = "", at: XY = [0, 0], start: XY = [0, 0], cur: { S: Seg[]; closed: boolean } | null = null; const n = () => +T[i++];
  while (i < T.length) {
    if (/[MLCZ]/.test(T[i])) c = T[i++];
    if (c === "M") { at = start = [n(), n()]; out.push((cur = { S: [], closed: false })); c = "L"; }
    else if (c === "L") { const q: XY = [n(), n()]; cur!.S.push([at, at, q, q]); at = q; }
    else if (c === "C") { const a: XY = [n(), n()], b: XY = [n(), n()], q: XY = [n(), n()]; cur!.S.push([at, a, b, q]); at = q; }
    else if (c === "Z") { if (cur) { cur.closed = true; if (Math.hypot(at[0] - start[0], at[1] - start[1]) > 0.02) cur.S.push([at, at, start, start]); } at = start; c = ""; }
    else i++;
  }
  return out.filter((q) => q.S.length);
}
const r2 = (v: number) => Math.round(v * 100) / 100;
export const pathOf = (L: { S: Seg[]; closed: boolean }[]): string => L.map(({ S, closed }) => `M${r2(S[0][0][0])} ${r2(S[0][0][1])}` + S.map((s) => `C${s.slice(1).flat().map(r2).join(" ")}`).join("") + (closed ? "Z" : "")).join("");
const bz = (s: Seg, t: number): XY => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [a * s[0][0] + b * s[1][0] + c * s[2][0] + d * s[3][0], a * s[0][1] + b * s[1][1] + c * s[2][1] + d * s[3][1]]; };
const tan = (s: Seg, t: number): XY => { const a = bz(s, Math.max(0, t - 0.01)), b = bz(s, Math.min(1, t + 0.01)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const area = (L: Seg[]) => L.reduce((s, q) => s + q[0][0] * q[3][1] - q[3][0] * q[0][1], 0);
export interface Carry { (p: XY): XY; from(p: XY, anchor: XY): XY }
/** the same for two versions with a different number of curves: a place = how far along the outline it is */
function byLength(A: Seg[], B: Seg[]): Carry {
  const run = (L: Seg[]) => { const P: XY[] = [L[0][0]], D = [0]; for (const s of L) for (let k = 1; k <= 12; k++) { const q = bz(s, k / 12), z = P[P.length - 1]; P.push(q); D.push(D[D.length - 1] + Math.hypot(q[0] - z[0], q[1] - z[1])); } return { P, D, T: D[D.length - 1] || 1 }; }, X = run(A), Y = run(B), flip = area(A) * area(B) < 0 ? -1 : 1;
  const at = (R: typeof X, u: number): { q: XY; d: XY } => { const s = u * R.T; let i = 1; while (i < R.P.length - 1 && R.D[i] < s) i++; const a = R.P[i - 1], b = R.P[i], t = (s - R.D[i - 1]) / (R.D[i] - R.D[i - 1] || 1), c = R.P[Math.max(0, i - 2)], e = R.P[Math.min(R.P.length - 1, i + 1)], l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1; return { q: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d: [(e[0] - c[0]) / l, (e[1] - c[1]) / l] }; };
  const place = (p: XY): number => { let d = Infinity, u = 0; for (let i = 1; i < X.P.length; i++) { const a = X.P[i - 1], b = X.P[i], ex = b[0] - a[0], ey = b[1] - a[1], l = ex * ex + ey * ey || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l)), z = (a[0] + ex * t - p[0]) ** 2 + (a[1] + ey * t - p[1]) ** 2; if (z < d - 1e-9) { d = z; u = (X.D[i - 1] + (X.D[i] - X.D[i - 1]) * t) / X.T; } } return u; };
  const go = (p: XY, u: number): XY => { const q = at(X, u), z = at(Y, u), x = p[0] - q.q[0], y = p[1] - q.q[1], m = x * q.d[0] + y * q.d[1], n = (x * -q.d[1] + y * q.d[0]) * flip; return [z.q[0] + z.d[0] * m - z.d[1] * n, z.q[1] + z.d[1] * m + z.d[0] * n]; };
  const f = ((p: XY) => go(p, place(p))) as Carry; f.from = (p, an) => go(p, place(an)); return f;
}
/** from one outline to another version of it (the same number of curves): p -> its place there. from(p, anchor) = moved as its anchor moves (a curve's handles) */
export function carrier(a: string, b: string): Carry {
  const A = segs(a).flatMap((q) => q.S), B = segs(b).flatMap((q) => q.S), id = ((p: XY) => p) as unknown as Carry; id.from = (p) => p; if (a === b || !A.length || !B.length) return id; if (A.length !== B.length) return byLength(A, B);
  const N = 16, P = A.map((s) => Array.from({ length: N + 1 }, (_, k) => bz(s, k / N))), flip = area(A) * area(B) < 0 ? -1 : 1;
  const place = (p: XY) => { let i = 0, k = 0, d = Infinity; P.forEach((L, x) => L.forEach((q, y) => { const z = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (z < d - 1e-9) { d = z; i = x; k = y; } })); let t = k / N, w = 0.5 / N; for (let r = 0; r < 14; r++) { for (const u of [t - w, t + w]) { if (u < 0 || u > 1) continue; const q = bz(A[i], u), z = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (z < d) { d = z; t = u; } } w *= 0.6; } return { i, t }; };
  const go = (p: XY, at: { i: number; t: number }): XY => { const q = bz(A[at.i], at.t), z = bz(B[at.i], at.t), T = tan(A[at.i], at.t), U = tan(B[at.i], at.t), x = p[0] - q[0], y = p[1] - q[1], u = x * T[0] + y * T[1], v = (x * -T[1] + y * T[0]) * flip; return [z[0] + U[0] * u - U[1] * v, z[1] + U[1] * u + U[0] * v]; };
  const f = ((p: XY) => go(p, place(p))) as Carry; f.from = (p, an) => go(p, place(an)); return f;
}
/** a whole path carried */
export function carryPath(d: string, f: Carry): string { return pathOf(segs(d).map((q) => ({ closed: q.closed, S: q.S.map((s): Seg => [f(s[0]), f.from(s[1], s[0]), f.from(s[2], s[3]), f(s[3])]) }))); }

/** a changed shape: a = the outline as the sliders drew it then, b = yours; ln = the part of it that shows a line; pts = the builder's own points (to open it again as you left it) */
export interface PartEdit { a: string; b: string; ln?: string; w?: number; fill?: Fill; hid?: boolean; ink?: boolean; edge?: { op: number; wid: number; blur: number; ang: number; color: string }; keep?: unknown }      // edge = a side shade
/** a shape or shade you drew: on = the shape it lies on (part/shape) */
export interface Drawn { id: string; n: string; on: string; a: string; d: string; fill: Fill | null; ln?: { d: string; w: number; color: string }; shade?: { op: number; blur: number; mode: "normal" | "multiply" | "screen" }; inside?: boolean; hid?: boolean; keep?: unknown }
export interface Shade0 { type: "soft"; amount: number; opacity: number; color: string; angle: number }
/** shapes changed or drawn at ONE angle only (on top of what the front gives it) */
export interface AngleEdits { ed: Record<string, PartEdit>; add: Drawn[]; keep?: unknown }
/** parts that melt together (core/meltPass.ts); parts = ids part/shape */
export interface BlendEd { id: string; n?: string; on: boolean; parts: string[]; r: number; s: number; keep: number; grow: number; w: number; touch?: boolean; m?: Record<string, number> }
/** at = changes at one angle; over = [a, b]: part a always lies in front of part b; po = the order of the shapes inside a part */
export interface Edits { ed: Record<string, PartEdit>; add: Drawn[]; look?: { d3: number; light: number }; keep?: unknown; at?: Partial<Record<Slot, AngleEdits>>; over?: [string, string][]; po?: Record<string, string[]>; blend?: BlendEd[] }

/** the hand you changed is one drawing of the sheet: its number and kind are in the key */
export const editKey = (part: string, prim: string, hand: number, kind: string): string => (part.startsWith("hand_") ? `${part}/${prim}#${kind}${hand}` : `${part}/${prim}`);
const LINE = /_line/;
/** which lines are this shape's own outline (they run along its curves) */
export function ownLines(p: Part0, q: Prim, s: Slot = 0): Prim[] {
  if (!q.fill || !q.v[s]) return []; const K = (a: XY, b: XY) => `${Math.round(a[0] * 10)},${Math.round(a[1] * 10)}|${Math.round(b[0] * 10)},${Math.round(b[1] * 10)}`, E = new Set<string>(); for (const { S } of segs(q.v[s]!)) for (const z of S) { E.add(K(z[0], z[3])); E.add(K(z[3], z[0])); }
  return p.prims.filter((l) => l.line && LINE.test(l.key) && l.key.startsWith(q.key) && l.v[s] && segs(l.v[s]!).every((z) => z.S.every((w) => E.has(K(w[0], w[3])))));
}
/** your changes put on a drawn body (every angle) */
export function applyEdits(B: Body0, E: Edits | undefined, hand: number, kind: string): Body0 {
  if (!E) return B; const front = new Map<string, DrawV>();      // the outlines before the changes: new shapes hang on those
  for (const p of B.parts) {
    for (const q of p.prims) front.set(`${p.key}/${q.key}`, q.v); const drop = new Set<Prim>();
    for (const q of [...p.prims]) {
      const k = editKey(p.key, q.key, hand, kind), e = E.ed[k];
      if (p.sheet && p.key.startsWith("hand_") && q.fill) p.sheet.forEach((c, i) => { const z = E.ed[editKey(p.key, q.key, i, kind)], at = c.prims.findIndex((w) => w.key === q.key); if (!z || at < 0) return; const was = c.prims[at].d, f = carrier(z.a, was), mine = (w: { key?: string }) => !!w.key?.startsWith(q.key + "_line"); if (z.hid) { c.prims = c.prims.filter((w) => w.key !== q.key && !mine(w)); return; } c.prims[at] = { ...c.prims[at], d: carryPath(z.b, f), ...(z.fill ? { paint: z.fill } : {}) };
        const l0 = c.prims.find(mine); if (z.ln !== undefined && (l0 || z.w)) { c.prims = c.prims.filter((w) => !mine(w)); if (z.ln) c.prims.splice(c.prims.findIndex((w) => w.key === q.key) + 1, 0, { key: q.key + "_line", d: carryPath(z.ln, f), line: z.w ?? l0?.line ?? 1 }); } });
      if (!e) continue;
      const ln = q.fill ? ownLines(p, q) : [], base = q.v; if (e.hid) { drop.add(q); ln.forEach((l) => drop.add(l)); continue; }
      const each = (d: string): DrawV => Object.fromEntries(SLOTS.map((s) => [s, base[s] ? carryPath(d, carrier(e.a, base[s]!)) : null])) as DrawV;
      const v = each(e.b), at = p.prims.indexOf(q), n: Prim = { ...q, v, ...(e.fill ? { paint: e.fill } : {}), ...(e.edge ? { edge: e.edge } : {}), ...(e.ink ? { line: undefined, fill: "ink" } : e.w !== undefined && q.line ? { line: e.w } : {}) }; p.prims[at] = n;
      if (q.fill && (ln.length || e.ln)) { const L = ln[0]; ln.slice(1).forEach((l) => drop.add(l)); const w = e.w ?? L?.line ?? 0, z: Prim = { ...(L ?? { key: q.key + "_line", name: q.name + " line", ink: "ink", tw: q.tw }), v: each(e.ln ?? e.b), line: w || undefined, ink: "ink" } as Prim; if (!w || e.ln === "") { if (L) drop.add(L); } else if (L) p.prims[p.prims.indexOf(L)] = z; else p.prims.splice(at + 1, 0, z); }
    }
    if (drop.size) p.prims = p.prims.filter((q) => !drop.has(q));
  }
  for (const u of E.add) {
    if (u.hid) continue; const [pk, qk] = u.on.split("/"), p = B.parts.find((q) => q.key === pk); if (!p) continue; const key = qk.split("#")[0], b0 = front.get(`${pk}/${key}`); if (!b0?.[0]) continue;
    const limb = /_[RL]$/.test(pk), box = (d: string) => { const X = segs(d).flatMap((q) => q.S.flatMap((s) => [s[0][0], bz(s, 0.5)[0], s[3][0]])); return [Math.min(...X), Math.max(...X)]; };
    /* a picture on the body goes round to the edge as he turns and is not there from behind; on a limb it stays where it is on the limb */
    const each = (d0: string, w = false): DrawV => { const d = carryPath(d0, carrier(u.a, b0[0]!)), [l, r] = box(b0[0]!), c = (l + r) / 2, h = Math.max(1, (r - l) / 2); void w;
      return Object.fromEntries(SLOTS.map((s) => { if (!b0[s]) return [s, null]; if (s === 0) return [s, d]; if (limb) return [s, s === 180 ? null : carryPath(d, carrier(b0[0]!, b0[s]!))]; if (s >= 135) return [s, null];
        const [l2, r2_] = box(b0[s]!), c2 = (l2 + r2_) / 2, h2 = (r2_ - l2) / 2, a = s === 45 ? 0.46 : 1.36; let seen = 0; const g = (q: XY): XY => { const f = Math.asin(Math.max(-1, Math.min(1, (q[0] - c) / h))) + a; if (f < Math.PI / 2 - 0.02) seen++; return [c2 + h2 * Math.sin(Math.min(Math.PI / 2, f)), q[1]]; };
        const o = pathOf(segs(d).map((q) => ({ closed: q.closed, S: q.S.map((z) => z.map(g) as Seg) }))); return [s, seen > 1 ? o : null]; })) as DrawV; };
    const last = p.prims.reduce((i, q, k) => (q.key === key || q.key.startsWith(key + "_line") ? k : i), p.prims.length - 1), mask = u.inside || u.shade ? key : undefined, N: Prim[] = [];
    N.push({ key: u.id, name: u.n, v: each(u.d), fill: "trim", paint: u.fill ?? { type: "solid", color: "#888888" }, tw: "curve", ...(mask ? { mask } : {}), ...(u.shade ? { shade: u.shade } : {}) });
    if (u.ln) N.push({ key: u.id + "_line", name: u.n + " line", v: each(u.ln.d), line: u.ln.w, ink: "ink", inkc: u.ln.color, tw: "curve", ...(mask ? { mask } : {}) });
    // a shade lies under the line of the shape it is on, a drawing on top of it
    const under = p.prims.findIndex((q) => q.key === key); p.prims.splice(u.shade && under >= 0 ? under + 1 : last + 1, 0, ...N);
  }
  return B;
}
/** the changes made at one angle: skip = without this angle's own (the drawing you change there) */
export function applyAngles(B: Body0, E: Edits | undefined, hand: number, kind: string, skip?: Slot): Body0 {
  if (E?.at) for (const s of SLOTS) { const A = E.at[s]; if (!A || s === skip) continue;
    for (const p of B.parts) { 
      p.prims.forEach((q, i) => { const e = A.ed[editKey(p.key, q.key, hand, kind)], d0 = q.v[s]; if (!e || !d0) return; const L = q.fill ? ownLines(p, q, s) : [], set = (z: Prim, d: string | null) => { const at = p.prims.indexOf(z), n = { ...z, v: { ...z.v, [s]: d } }; if (at >= 0) p.prims[at] = n; };
        if (e.hid) { set(q, null); L.forEach((l) => set(l, null)); return; } const f = carrier(e.a, d0); p.prims[i] = { ...q, v: { ...q.v, [s]: carryPath(e.b, f) } };
        if (e.ln !== undefined && L.length) { const ln = e.ln; L.forEach((l, k) => set(l, k || !ln ? null : carryPath(ln, f))); } });
    }
    for (const u of A.add) { if (u.hid) continue; const [pk, qk] = u.on.split("/"), p = B.parts.find((q) => q.key === pk), key = qk?.split("#")[0], b = p?.prims.find((q) => q.key === key); if (!p || !b?.v[s]) continue; const f = carrier(u.a, b.v[s]!), one = (d: string): DrawV => Object.fromEntries(SLOTS.map((z) => [z, z === s ? carryPath(d, f) : null])) as DrawV, mask = u.inside || u.shade ? key : undefined, last = p.prims.reduce((i, q, k) => (q.key === key || q.key.startsWith(key + "_line") ? k : i), p.prims.length - 1);
      p.prims.splice(last + 1, 0, { key: `${u.id}_${s}`, name: u.n, v: one(u.d), fill: "trim", paint: u.fill ?? { type: "solid", color: "#888888" }, tw: "snap", ...(mask ? { mask } : {}), ...(u.shade ? { shade: u.shade } : {}) }, ...(u.ln ? [{ key: `${u.id}_${s}_line`, name: u.n + " line", v: one(u.ln.d), line: u.ln.w, ink: "ink" as const, inkc: u.ln.color, tw: "snap" as const, ...(mask ? { mask } : {}) }] : [])); } }
  return B;
}
/** your order: whole parts at every angle, and the shapes inside a part */
export function applyOrder(B: Body0, E: Edits | undefined): Body0 {
  if (E?.over?.length) for (const s of SLOTS) { const L = B.order[s]?.slice(); if (!L) continue; for (const [a, b] of E.over) { const i = L.indexOf(a), j = L.indexOf(b); if (i < 0 || j < 0 || i > j) continue; L.splice(i, 1); L.splice(L.indexOf(b) + 1, 0, a); } B.order[s] = L; }
  if (E?.po) for (const p of B.parts) { const O = E.po[p.key]; if (!O) continue; const used = new Set<Prim>(), blocks: { k: string; q: Prim[] }[] = [];
    for (const q of p.prims) { if (used.has(q) || (q.shade && q.mask && p.prims.some((z) => z.key === q.mask)) || (q.line && p.prims.some((z) => z.fill && z !== q && q.key.startsWith(z.key + "_line")))) continue; const mine = p.prims.filter((z) => z !== q && !used.has(z) && ((z.shade && z.mask === q.key) || (z.line && q.fill && z.key.startsWith(q.key + "_line")))); [q, ...mine].forEach((z) => used.add(z)); blocks.push({ k: q.key, q: [q, ...mine.filter((z) => z.shade), ...mine.filter((z) => !z.shade)] }); }
    let last = -1; const rank = new Map(blocks.map((b) => { const i = O.indexOf(b.k); if (i >= 0) last = i; return [b, i >= 0 ? i : last + 0.5] as const; })), all = blocks.sort((x, y) => rank.get(x)! - rank.get(y)!).flatMap((b) => b.q); if (all.length === p.prims.length) p.prims = all; }
  return B;
}
