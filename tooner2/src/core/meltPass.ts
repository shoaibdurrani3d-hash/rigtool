// 🫧 Melting parts on a posed character (rig.blend, made with the Blend tool of the Body Creator's editor): after every pose the shapes of a
// group are joined into one outline (core/meltGeo.ts), so an arm melts into the shoulder at every angle and in every frame of a motion.
// The joined shape lies right under the lowest shape of the group, in its part ("extra.melt": made here, never saved as a drawing); the
// lines of the group's shapes are hidden inside it (extra.mb, drawn by the renderer as a mask).
import type { Geom, Id, SceneNode, ShapeNode, Stroke } from "./types";
import { affApply, affInv, affMul, affOf, type Aff } from "./geom";
import { geomToPaths } from "./paths";
import { melt } from "./meltGeo";

/** parts = the ids of the filled shapes; r = how near they must be, s = how soft the bridge is, keep = no swelling where outlines run side by side, grow = thicker / thinner, w = outline (x), touch = only where their outlines cross; m = strength per shape; lines = lines that belong to the shapes (a face's drawn outlines) */
export interface Blend { id: string; n?: string; on: boolean; parts: Id[]; r: number; s: number; keep: number; grow: number; w: number; touch?: boolean; m?: Record<Id, number>; lines?: Id[]; lw?: number }
type Get = (id: Id) => SceneNode | undefined; type Put = (n: SceneNode) => void;
export const isMelt = (n: SceneNode | undefined): boolean => !!(n?.extra as { melt?: 1 } | undefined)?.melt;
const K = 2.3;      // (the melting distances are the builder's: a body is about 640 high there)
const flat = (g: Geom, M: Aff): [number, number][] => { const sp = geomToPaths(g)[0], out: [number, number][] = []; if (!sp) return out; const n = sp.nodes.length;
  for (let i = 0; i < n; i++) { const a = sp.nodes[i], b = sp.nodes[(i + 1) % n], p0 = [a.x, a.y], p1 = [a.x + a.ox, a.y + a.oy], p2 = [b.x + b.ix, b.y + b.iy], p3 = [b.x, b.y], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), ch = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]), k = len - ch < 0.02 ? 1 : Math.max(2, Math.min(14, Math.ceil(len / 2.6)));
    for (let j = 0; j < k; j++) { const t = j / k, u = 1 - t, q = affApply(M, u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]); out.push([q[0] * K, q[1] * K]); } }
  return out.filter((q, i) => { const z = out[(i + out.length - 1) % out.length]; return Math.hypot(q[0] - z[0], q[1] - z[1]) > 0.05; }); };
/** a closed path through the points */
const path = (L: [number, number][], M: Aff): string => "M" + L.map((q) => { const p = affApply(M, q[0] / K, q[1] / K); return `${Math.round(p[0] * 100) / 100} ${Math.round(p[1] * 100) / 100}`; }).join("L") + "Z";
const inset = (L: [number, number][], d: number): [number, number][] => { let a = 0; L.forEach((p, i) => { const b = L[(i + 1) % L.length]; a += p[0] * b[1] - b[0] * p[1]; }); const s = Math.sign(a) || 1; return L.map((p, i) => { const a0 = L[(i + L.length - 1) % L.length], b = L[(i + 1) % L.length], l = Math.hypot(b[0] - a0[0], b[1] - a0[1]) || 1; return [p[0] - (s * (b[1] - a0[1]) * d) / l, p[1] + (s * (b[0] - a0[0]) * d) / l]; }); };
/** the shapes a group joins, in drawing order, with their place in the character's space */
export function meltPass(get: Get, put: Put, char: Id, groups: Blend[] | undefined, view = 0): void {
  // seen from the side the shapes lie over each other and their outlines run side by side: less melting there, or the whole body swells
  const t0 = Math.abs(((view % 360) + 540) % 360 - 180), t1 = Math.min(t0, 180 - t0), e0 = Math.max(0, Math.min(1, (t1 - 8) / 52)), side = e0 * e0 * (3 - 2 * e0);
  const ch = get(char); if (!ch || ch.kind !== "group") return; const want = new Set<Id>(), lines = new Map<Id, { id: Id; w: number }>();
  /** where a shape's group is in the character, and its place in the drawing order; null = hidden */
  const up = (id: Id): { M: Aff; at: number[] } | null => { let M: Aff = [1, 0, 0, 1, 0, 0], c = id; const at: number[] = []; for (let k = 0; k < 12; k++) { const p = get(get(c)?.parent ?? ""); if (!p || p.kind !== "group") return null; at.unshift(p.children.indexOf(c)); if (p.id === char) return { M, at }; if (!p.visible) return null; M = affMul(affOf(p.t), M); c = p.id; } return null; };
  const drop = (gid: Id) => { const g = get(gid); if (g?.kind === "group") { const k = g.children.filter((c) => !isMelt(get(c)) || (want.has(c) && get(c)!.parent === gid));      // (in one part only: with the arm in front / behind, the lowest shape of the group is in another part)
    if (k.length !== g.children.length) put({ ...g, children: k }); } };
  for (const g0 of groups ?? []) { if (!g0.on) continue; const g = side > 0 ? { ...g0, r: Math.round(g0.r * (1 - 0.65 * side) * 4) / 4, keep: Math.round((g0.keep + (1 - g0.keep) * side) * 100) / 100 } : g0; const on = new Set(g.parts), J: { n: ShapeNode; part: Id; M: Aff; at: number[] }[] = [];
    for (const c of on) { const n = get(c); if (n?.kind !== "shape" || !n.visible || !n.fill) continue; const u = up(c); if (u) J.push({ n, part: n.parent!, M: affMul(u.M, affOf(n.t)), at: u.at }); }
    J.sort((a, b) => { for (let i = 0; i < Math.min(a.at.length, b.at.length); i++) if (a.at[i] !== b.at[i]) return a.at[i] - b.at[i]; return a.at.length - b.at.length; });
    if (J.length < 2) continue; const polys = J.map((j) => flat(j.n.geom, j.M)); if (polys.some((p) => p.length < 3)) continue;
    const key = JSON.stringify([polys.map((p) => p.map((q) => [Math.round(q[0] * 8), Math.round(q[1] * 8)])), J.map((j) => g.m?.[j.n.id] ?? 1), g.r, g.s, g.keep, g.grow, !!g.touch, g.w]), low = J[0], inv = affInv(up(low.n.id)!.M);
    let L = MEM.get(key); if (!L) { L = melt(polys.map((P, i) => ({ P, L: P.map(() => 0), k: g.m?.[J[i].n.id] ?? 1 })), { r: g.r, s: g.s, keep: g.keep, grow: g.grow, touch: !!g.touch }).map((q) => q.map((z) => z.p)); if (MEM.size > 160) MEM.delete(MEM.keys().next().value!); MEM.set(key, L); }
    if (!L.length) continue; const lineOf = (j: { n: ShapeNode; part: Id }): ShapeNode[] => { const p = get(j.part); return p?.kind === "group" ? p.children.map(get).filter((q): q is ShapeNode => q?.kind === "shape" && !q.fill && (q.id === j.n.id + "_line" || q.id === j.n.id + "_line1")) : []; };
    const fl = (g.lines ?? []).map(get).find((q): q is ShapeNode => q?.kind === "shape"), st = lineOf(low)[0]?.stroke ?? low.n.stroke ?? (g.lines ? ({ color: fl?.stroke?.color ?? (fl?.fill?.type === "solid" ? fl.fill.color : "#33190f"), width: g0.lw ?? 1.4, join: "round", cap: "round" } as Stroke) : null), w = (st?.width ?? 1.6) * g.w, id = `${char}~melt_${g.id}`, inn = id + "_in", d = L.map((q) => path(q, inv)).join(""), din = L.map((q) => path(inset(q, (w * K) / 2), inv)).join("");
    const a0 = get(id) as ShapeNode | undefined, base = { kind: "shape" as const, parent: low.part, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } };
    if (!a0 || (a0.geom as { d?: string }).d !== d || a0.fill !== low.n.fill || a0.parent !== low.part || a0.stroke?.width !== w || a0.stroke?.color !== st?.color) { put({ ...base, id, name: "Joined", visible: true, geom: { type: "path", d }, fill: low.n.fill, stroke: st ? { ...st, width: w } : null, extra: { melt: 1 } } as unknown as ShapeNode); put({ ...base, id: inn, name: "Joined, inside", visible: false, geom: { type: "path", d: din }, fill: { type: "solid", color: "#ffffff" }, stroke: null, extra: { melt: 1 } } as unknown as ShapeNode); }
    want.add(id); want.add(inn); const P = get(low.part) as SceneNode & { children: Id[] }, at = P.children.indexOf(low.n.id), i0 = P.children.indexOf(id); if (i0 < 0 || i0 !== at - 1) { const k = P.children.filter((c) => c !== id && c !== inn); k.splice(k.indexOf(low.n.id), 0, inn, id); put({ ...P, children: k } as SceneNode); }
    for (const l of g.lines ?? []) if (get(l)) lines.set(l, { id: inn, w });
    for (const j of J) { for (const l of lineOf(j)) lines.set(l.id, { id: inn, w }); const p = get(j.part); if (p?.kind === "group") for (const c of p.children) { if (c === j.n.id) break; const q = get(c); if (q?.kind === "shape" && !q.fill && !isMelt(q)) lines.set(c, { id: inn, w }); } }      // (the lines that lie under it in its part too: the arm's under its sleeve)
  }
  const clean = (pid: Id) => { const p = get(pid); if (p?.kind !== "group") return; drop(pid); for (const c of p.children) { const n = get(c); if (n?.kind === "group") { clean(c); continue; } if (n?.kind !== "shape") continue; const b = lines.get(c), ex = n.extra as { mb?: { id: Id; w: number } } | undefined; if (b ? ex?.mb?.id !== b.id : ex?.mb) { const { mb: _m, ...rest } = (ex ?? {}) as Record<string, unknown>; void _m; put({ ...n, extra: (b ? { ...rest, mb: b } : rest) as never }); } } };
  for (const pid of ch.children) clean(pid);
}
const MEM = new Map<string, [number, number][][]>();
