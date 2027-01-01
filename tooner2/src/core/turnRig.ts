// 🔄 The 360 Turn window on a character (ui/turnWindow.tsx): what the window needs to know about its head - the layers by name, their boxes at
// any angle, and your changes at the points (rig.h360.fix, see TurnFix in head360.ts). The drawn or generated turn stays as it is under them,
// so ↺ always goes back to it, and a character changed in its builder keeps them.
import { affApply, affInv, affMul, type Aff } from "./geom";
import { dvAt, fixPlace, headBoxes, nameOrder, padToTurn, QUICK_DEFAULT, padPoints, pkey, xfAff, xfAt, isZero, xfLayers, withName, type Head360, type HLayout, type TurnFix } from "./head360";
import { applyRigs, rigOf, setRig } from "./rig";
import type { Id, Scene, SceneNode } from "./types";

type G = SceneNode & { children: Id[] };
/** a layer's plain name (the same ones as in the Face Creator's 360 Turn); eye_r is the one on the picture's left */
export function plainName(n: string): string | null {
  if (/^(Eye|Iris|Brow|Ear) [LR]$/.test(n)) return n;      // a Face Creator head: its layers already have these names (L = on the picture's left)
  const q = n.toLowerCase().replace(/_line$/, ""), S = /[_ ]r$/.test(q) ? " L" : /[_ ]l$/.test(q) ? " R" : "", b = q.replace(/[_ ][lr]$/, "");
  if (/^(iris|pupil)s?$/.test(b)) return "Iris" + S;      // its own name (owner 2026-12-26: the iris apart from the eye's white): it goes with its eye and can be moved inside it
  if (/^(eye|white|lid)s?$/.test(b)) return "Eye" + S; if (/^(eye)?brows?$/.test(b)) return "Brow" + S; if (/^ears?$/.test(b)) return "Ear" + S;
  if (/^nose/.test(b)) return "Nose"; if (/^(mouth|lips?)$/.test(b)) return "Mouth"; if (b === "face" || b === "skull" || b === "skin") return "Face"; if (/^blush/.test(b)) return "Blush" + S;
  if (/^hair_(front|far)$/.test(b) || b === "hair front") return "Hair front"; if (b === "hair_cap") return "Hair cap"; if (b === "hair_back" || b === "back hair" || b === "hair back") return "Hair back"; if (b === "hair_style" || b === "hat") return "Hat, styling";
  return null;
}
/** the iris group inside an eye's layer (a Face Creator eye), or null */
export function irisIn(s: Scene, eye: Id): Id | null {
  const find = (id: Id, d: number): Id | null => { const n = s.nodes[id]; if (!n || n.kind !== "group" || d > 4) return null; if (d && /^Iris [LR]$/.test(n.name)) return id; for (const c of n.children) { const r = find(c, d + 1); if (r) return r; } return null; };
  return find(eye, 0);
}
const first = (n: string) => n.charAt(0).toUpperCase() + n.slice(1).replace(/_/g, " ");
/** the head's layers by name: every child of the head parts, those that belong together under one name */
export function headSets(s: Scene, id: Id): Record<string, Id[]> {
  const ch = s.nodes[id], r = rigOf(ch); if (!ch || ch.kind !== "group" || !r) return {}; const hb = new Set(r.bones.filter((b) => b.role === "head").map((b) => b.id)), out: Record<string, Id[]> = {};
  for (const p of r.parts) { if (!hb.has(p.bone)) continue; const n = s.nodes[p.node] as G | undefined; if (!n || n.kind !== "group") continue;
    for (const c of n.children) { const q = s.nodes[c]; if (!q || (q.extra as { isMask?: boolean } | undefined)?.isMask) continue; const nm = plainName(q.name) ?? first(q.name.replace(/_line$/, "")); (out[nm] ??= []).push(c);
      const iris = /^Eye [LR]$/.test(q.name) ? irisIn(s, c) : null; if (iris) out["Iris" + q.name.slice(3)] = [iris]; } }      // (a Face Creator eye: its iris is a group inside it)
  return out;
}
/** ready for the window: the names and the head's width on it (nothing else changes) */
export function readyTurn(s: Scene, id: Id): Scene {
  const h = rigOf(s.nodes[id])?.h360; if (!h) return s; const sets = headSets(s, id); if (h.sets && h.fw && JSON.stringify(h.sets) === JSON.stringify(sets)) return s;      // (names made by an older version are made again: Iris L / R were inside Eye L / R)
  const t = applyRigs(setRig(s, id, (r) => ({ ...r, view: 0, hx: 0, hy: 0, hl: 0 }))), b = headBoxes(t, id, { ...h, sets }).Face;
  // names an older version gave the wrong way round (a Face Creator head's "Eye L" was listed as "Eye R"): what you changed stays on the same eye
  const swap = h.sets && h.fix ? ["Eye", "Brow", "Ear"].filter((k) => { const a = h.sets![k + " L"], c = sets[k + " R"]; return !!a && !!c && a.join() === c.join() && a.join() !== (sets[k + " L"] ?? []).join(); }) : [];
  const fix = swap.length && h.fix ? swapSides(h.fix, swap) : h.fix;
  return setRig(s, id, (r) => ({ ...r, h360: { ...r.h360!, sets, fw: b ? b.x1 - b.x0 : 60, ...(fix ? { fix } : {}) } }));
}
function swapSides(f: TurnFix, kinds: string[]): TurnFix {
  const nm = (n: string) => { const m = /^(.*) ([LR])$/.exec(n); return m && kinds.includes(m[1]) ? `${m[1]} ${m[2] === "L" ? "R" : "L"}` : n; }, keys = <T,>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [nm(k), v])) : o);
  const pts = Object.fromEntries(Object.entries(f.pts).map(([k, p]) => [k, { ...p, ...(p.xf ? { xf: keys(p.xf) } : {}), ...(p.dv ? { dv: keys(p.dv) } : {}), ...(p.order?.head ? { order: { ...p.order, head: p.order.head.map(nm), ...(p.order.was ? { was: (p.order.was as string[]).map(nm) } : {}) } } : {}) }]));
  return { ...f, pts, ...(f.grid ? { grid: keys(f.grid) } : {}), ...(f.ed ? { ed: Object.fromEntries(Object.entries(f.ed).map(([k, l]) => [k, l.map(nm)])) } : {}) } as TurnFix;
}
export const newFix = (layout: HLayout = "9"): TurnFix => ({ layout, quick: { ...QUICK_DEFAULT }, pts: {} });
export const fixOnRig = (s: Scene, id: Id): TurnFix => rigOf(s.nodes[id])?.h360?.fix ?? newFix();
/** changes with a new order at a point: remembers what the order was there without them (only what you moved then moves) */
export function withWas(s: Scene, id: Id, f: TurnFix, before: TurnFix | undefined): TurnFix {
  const pts = { ...f.pts }; let any = false; for (const [k, p] of Object.entries(pts)) { const o = p.order?.head; if (!o || (p.order!.was && o.join() === before?.pts[k]?.order?.head?.join())) continue;
    const [x, y] = k.split(":").map(Number), hx = padToTurn(f, x), t = applyRigs(setRig(s, id, (r) => ({ ...r, view: 0, hl: 0, hx, hy: y, h360: { ...r.h360!, fix: undefined } }))); pts[k] = { ...p, order: { head: o, was: headAt(t, id, hx, y).order } }; any = true; }
  return any ? { ...f, pts } : f;
}
export const setFix = (s: Scene, id: Id, f: TurnFix): Scene => setRig(s, id, (r) => (r.h360 ? { ...r, h360: { ...r.h360, fix: Object.keys(f.pts).length || f.take || f.layout !== "9" || JSON.stringify(f.quick) !== JSON.stringify(QUICK_DEFAULT) ? f : undefined } } : r));

/** another layout (or other biggest angles): what you changed is read off the old grid at the new points, so nothing moves */
export function regrid(f: TurnFix, to: { layout?: HLayout; quick?: TurnFix["quick"] }): TurnFix {
  const g: TurnFix = { ...f, layout: to.layout ?? f.layout, quick: to.quick ?? f.quick, pts: {}, ed: {} }; if (g.layout === f.layout && !to.quick) return f;
  const H = { layout: f.layout, frame: "head", pts: f.pts, grid: f.grid } as Head360, names = xfLayers(H), dvn = [...new Set(Object.values(f.pts).flatMap((p) => Object.keys(p.dv ?? {})))]; if (!Object.keys(f.pts).length) return g;
  for (const [x, y] of padPoints(g.layout)) {
    if (!x && !y) continue; const t = g.layout === "full" ? x : (x * (x >= 0 ? g.quick.r : g.quick.l)) / 90, [a, b] = fixPlace(f, t, y), xf: Record<string, object> = {}, dv: Record<string, number[]> = {};
    for (const n of names) { const o = xfAt(H, n, a, b); if (!isZero(o)) xf[n] = { x: o.x, y: o.y, r: o.r, sx: o.sx, sy: o.sy, ...(o.h >= 0.5 ? { h: 1 } : {}) }; }
    for (const n of dvn) { const D = dvAt(H, n, a, b); if (D.some((q) => Math.abs(q) > 1e-6)) dv[n] = D; }
    let k = "", d = Infinity; for (const [c, e] of padPoints(f.layout)) { const q = Math.hypot(c - a, e - b); if (q < d - 1e-6) { d = q; k = pkey(c, e); } } const order = d < 0.3 ? f.pts[k]?.order : undefined;
    if (Object.keys(xf).length || Object.keys(dv).length || order) { g.pts[pkey(x, y)] = { ...(Object.keys(xf).length ? { xf } : {}), ...(Object.keys(dv).length ? { dv } : {}), ...(order ? { order } : {}) }; g.ed![pkey(x, y)] = [...new Set([...Object.keys(xf), ...Object.keys(dv), ...(order ? ["order"] : [])])]; }
  }
  return g;
}

/** looking up / down goes this far (degrees); the generated moves of the head's points follow */
export function setPitch(s: Scene, id: Id, u: number, d: number): Scene {
  return setRig(s, id, (r) => { const h = r.h360; if (!h) return r; const was = h.pit ?? [15, 15], ku = u / Math.max(1, was[0]), kd = d / Math.max(1, was[1]); if (Math.abs(ku - 1) < 1e-6 && Math.abs(kd - 1) < 1e-6) return { ...r, h360: { ...h, pit: [u, d] } };
    const pts = Object.fromEntries(Object.entries(h.pts).map(([k, p]) => { const y = +k.split(":")[1], m = y > 0 ? ku : y < 0 ? kd : 1; return [k, m === 1 || !p.xf ? p : { ...p, xf: Object.fromEntries(Object.entries(p.xf).map(([i, o]) => [i, { ...o, ...(o.y !== undefined ? { y: o.y * m } : {}), ...(o.sy !== undefined ? { sy: 1 + (o.sy - 1) * m } : {}) }])) }]; }));
    return { ...r, h360: { ...h, pts, pit: [u, d] } }; });
}

export interface HeadAt { box: Record<string, [number, number, number, number]>; T: Record<string, Aff | null>; order: string[]; hide: Record<string, boolean> }
/** the head at this turn: every name's box as drawn (character space), your move on it there, and the order of the names, back to front. `s` = posed at (hx, hy) */
export function headAt(s: Scene, id: Id, hx: number, hy: number): HeadAt {
  const r = rigOf(s.nodes[id])!, h = r.h360!, B = headBoxes(s, id, h, !!h.vol), f = h.fix, W = h.fw ?? 1, A = headBoxes.space(s, h), Ai = affInv(A), out: HeadAt = { box: {}, T: {}, order: [], hide: {} };
  for (const [n, b] of Object.entries(B)) { const P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(A, x, y)), X = P.map((p) => p[0]), Y = P.map((p) => p[1]); out.box[n] = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; out.T[n] = null; }
  if (f) { const [x, y] = fixPlace(f, hx, hy), H = { layout: f.layout, frame: h.frame, pts: f.pts, grid: f.grid } as Head360; for (const n of xfLayers(H)) { const b = B[n]; if (!b) continue; const o0 = xfAt(H, n, x, y), o = { ...o0, x: o0.x * W, y: o0.y * W }; out.hide[n] = o.h >= 0.5; if (!isZero(o)) out.T[n] = affMul(affMul(A, xfAff(o, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)), Ai); } }
  for (const n of Object.keys(B)) { const p = withName(n); if (!p || !B[p]) continue; const e = out.T[p]; if (e) out.T[n] = out.T[n] ? affMul(e, out.T[n]!) : e; if (out.hide[p]) out.hide[n] = true; }      // an iris goes with its eye
  const g = s.nodes[h.frame] as G | undefined; out.order = nameOrder((q) => s.nodes[q], h, g?.children ?? []).filter((n) => B[n]);
  return out;
}
