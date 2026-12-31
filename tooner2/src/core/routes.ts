// ⤳ Paths as Cartoon Animator has them (Path Animation chapter): any object picks any drawn path at a frame, jumps to another path at a
// later frame, lets go at a frame, goes round more than once; the keys of an object can be kept on the path and used by others; ready
// paths; a path line is a helper: it is not in the film. The follower itself: core/mods.ts "path" (pose), a take's path: core/takePath.ts.
import type { Id, Scene, SceneNode, ShapeNode } from "./types";
import { MODK, newAnim, setKey, valueAt, type Key } from "./anim";
import { addNodes, uid } from "./doc";
import { newMod, pathPoint, type Modifier } from "./mods";
import { parseD, toD, type SubPath } from "./paths";
import { pathPlace } from "./takePath";

const L = (f: number, v: number | string, o: Partial<Key> = {}): Key => ({ f, v, i: "linear", o: "linear", ...o });
export const FREE = "";      // no path from this frame on
/** the object's path follower, also while it is off the path */
export const routeOf = (s: Scene, id: Id): Modifier | undefined => (s.mods ?? []).find((m) => m.type === "path" && !!m.p.pose && m.targets[0] === id);
const rows = (s: Scene, mid: string): Record<string, Key[]> => s.anim?.tracks[MODK + mid] ?? {};
const putRows = (s: Scene, mid: string, r: Record<string, Key[]>): Scene => { const A = s.anim ?? newAnim(); return { ...s, anim: { ...A, tracks: { ...A.tracks, [MODK + mid]: r } } }; };
const put = (ks: Key[] | undefined, k: Key): Key[] => [...(ks ?? []).filter((q) => q.f !== k.f), k].sort((a, b) => a.f - b.f);
/** which path at frame f */
export const pathAtFrame = (s: Scene, m: Modifier, f: number): string => { const k = rows(s, m.id)["p.path"]; return k?.length ? String(valueAt(k, f) ?? "") : String(m.p.path ?? ""); };
const setM = (s: Scene, mid: string, p: Modifier["p"]): Scene => ({ ...s, mods: (s.mods ?? []).map((m) => (m.id === mid ? { ...m, p: { ...m.p, ...p } } : m)) });

// ---------------- keys kept on a path ----------------
/** progress and offsets from the first one's frame on, and what else the object did on the way (turn, size, depth) */
export interface RouteKeys { len: number; rows: Record<string, Key[]>; t?: Record<string, Key[]>; from?: string }
export const keysOnPath = (n: SceneNode | undefined): RouteKeys | null => ((n?.extra as { routeKeys?: RouteKeys } | undefined)?.routeKeys ?? null);
const EXTRA = ["t.rot", "t.sx", "t.sy", "t.z"];
/** keep this object's way of going along its path on the path itself */
export function saveOnPath(s: Scene, id: Id, f = 0): { scene: Scene; path: Id } | null {
  const m = routeOf(s, id); if (!m) return null; const pid = pathAtFrame(s, m, f) || String(m.p.path ?? ""), P = s.nodes[pid], r = rows(s, m.id), pg = r["p.progress"]; if (!P || !pg || pg.length < 2) return null;
  // only its keys on this path (it may have jumped)
  const jk = r["p.path"] ?? [], a = Math.max(pg[0].f, ...jk.filter((k) => k.f <= f && k.v === pid).map((k) => k.f).slice(-1)), nx = jk.find((k) => k.f > a && k.v !== pid)?.f ?? Infinity, cut = (ks: Key[]) => ks.filter((k) => k.f >= a && k.f < nx).map((k) => ({ ...k, f: k.f - a }));
  const o: Record<string, Key[]> = {}; for (const [p, ks] of Object.entries(r)) if (p !== "p.path") { const c = cut(ks); if (c.length) o[p] = c; } const t: Record<string, Key[]> = {}, tr = s.anim?.tracks[id] ?? {}; for (const p of EXTRA) { const c = cut(tr[p] ?? []); if (c.length > 1) t[p] = c; }
  const len = Math.max(...Object.values(o).flatMap((ks) => ks.map((k) => k.f)));
  return { path: pid, scene: { ...s, nodes: { ...s.nodes, [pid]: { ...P, extra: { ...(P.extra as object), routeKeys: { len, rows: o, ...(Object.keys(t).length ? { t } : {}), from: s.nodes[id]?.name } } } as never } } };
}

// ---------------- pick, jump, let go ----------------
/** on this path from frame f on. at = where it gets on (0..1); keys = with the keys kept on the path. Already on another path = it jumps */
export function pickPath(s0: Scene, id: Id, path: Id, f: number, o: { at?: number; keys?: boolean } = {}): Scene {
  const P = s0.nodes[path], n = s0.nodes[id]; if (!P || !n || P.kind !== "shape" || path === id) return s0; let s = s0.anim ? s0 : { ...s0, anim: newAnim() }, m = routeOf(s, id); const u = Math.round((o.at ?? 0) * 1000) / 10, own = s.anim!.tracks[id] ?? {};
  if (!m) { m = newMod("path", [id]); m.name = "Path: " + P.name; m.p = { ...m.p, path, auto: false, speed: 0, progress: u, orient: false, oax: "x", spread: 0, ox: 0, oy: 0, oz: 0, orot: 0, osw: 100, osh: 100, keysOn: true, pose: true }; s = { ...s, mods: [...(s.mods ?? []), m] };
    s = putRows(s, m.id, { "p.progress": [L(f, u)], ...(f > 0 && [...(own["t.x"] ?? []), ...(own["t.y"] ?? [])].some((k) => k.f < f) ? { "p.path": [L(0, FREE, { o: "hold" }), L(f, path, { o: "hold" })] } : {}) }); }
  else { const r = { ...rows(s, m.id) }, pg = r["p.progress"] ?? [], was = pathAtFrame(s, m, Math.max(0, f - 1)), first = Math.min(...pg.map((k) => k.f), Infinity);
    if (f <= first) { r["p.path"] = r["p.path"]?.length ? put(r["p.path"].filter((k) => k.f > f), L(f, path, { o: "hold" })) : []; if (!r["p.path"].length) { delete r["p.path"]; s = setM(s, m.id, { path }); } }
    else { r["p.path"] = put(r["p.path"]?.length ? r["p.path"] : [L(0, was, { o: "hold" })], L(f, path, { o: "hold" })); const v = Number(valueAt(pg, f - 1) ?? 0); r["p.progress"] = put(put(pg.filter((k) => k.f < f || k.f > f), L(f - 1, v, { o: "hold" })), L(f, u)); }
    s = putRows(s, m.id, r); if (m.p.part) s = setM(s, m.id, { part: false }); }
  const K = o.keys ? keysOnPath(P) : null; if (!K) return posed(s, m.id, f);
  const r = { ...rows(s, m.id) }; for (const [p, ks] of Object.entries(K.rows)) r[p] = [...(r[p] ?? []).filter((k) => k.f < f || k.f > f + K.len), ...ks.map((k) => ({ ...k, f: k.f + f }))].sort((a, b) => a.f - b.f); s = putRows(s, m.id, r);
  if (K.t) { const T = { ...(s.anim!.tracks[id] ?? {}) }; for (const [p, ks] of Object.entries(K.t)) { const b = Number(ks[0].v), own0 = p === "t.sx" ? n.t.sx : p === "t.sy" ? n.t.sy : 0; T[p] = [...(T[p] ?? []).filter((k) => k.f < f || k.f > f + K.len), ...ks.map((k) => ({ ...k, f: k.f + f, v: p === "t.sx" || p === "t.sy" ? own0 * (Math.abs(b) > 1e-6 ? Number(k.v) / b : 1) : k.v }))].sort((a, z) => a.f - z.f); } s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [id]: T } } }; }
  return posed({ ...s, anim: { ...s.anim!, frames: Math.max(s.anim!.frames, f + K.len) } }, m.id, f);
}
/** the follower's own values as its keys say at frame f (so what is seen is right without a scrub) */
const posed = (s: Scene, mid: string, f: number): Scene => setM(s, mid, Object.fromEntries(Object.entries(rows(s, mid)).map(([p, ks]) => [p.slice(2), valueAt(ks, f) as number | string])));
/** it goes to this place on its path at frame f (a key); over 100 = round again */
export const progressKey = (s: Scene, id: Id, f: number, v: number): Scene => { const m = routeOf(s, id); if (!m) return s; const r = rows(s, m.id); return posed(putRows(s, m.id, { ...r, "p.progress": put(r["p.progress"], L(f, v)) }), m.id, f); };
/** how it goes between the two Progression keys round frame f (Transition Curve: even, speeding up, slowing down, soft both ways) */
export type Pace = "even" | "up" | "down" | "soft";
const stretch = (ks: Key[], f: number): number => { for (let i = ks.length - 2; i >= 0; i--) if (ks[i].f <= f) return i; return 0; };
export const paceAt = (s: Scene, id: Id, f: number): Pace => { const m = routeOf(s, id), ks = m ? rows(s, m.id)["p.progress"] ?? [] : []; if (ks.length < 2) return "even"; const i = stretch(ks, f), a = ks[i].o === "ease", b = ks[i + 1].i === "ease"; return a && b ? "soft" : a ? "up" : b ? "down" : "even"; };
export function setPace(s: Scene, id: Id, f: number, how: Pace): Scene { const m = routeOf(s, id), r = m ? rows(s, m.id) : {}, ks = [...(r["p.progress"] ?? [])]; if (!m || ks.length < 2) return s; const i = stretch(ks, f); ks[i] = { ...ks[i], o: how === "up" || how === "soft" ? "ease" : "linear", ho: undefined, fx: undefined }; ks[i + 1] = { ...ks[i + 1], i: how === "down" || how === "soft" ? "ease" : "linear", hi: undefined }; return posed(putRows(s, m.id, { ...r, "p.progress": ks }), m.id, f); }
/** off the path from frame f on (Detach from Path at a frame): it stays where it is there and moves by its own keys again */
export function letGo(s0: Scene, id: Id, f: number): Scene {
  const m = routeOf(s0, id), now = m ? pathAtFrame(s0, m, f) : ""; if (!m || !now) return s0; const r = rows(s0, m.id), at = Number(valueAt(r["p.progress"] ?? [], f) ?? m.p.progress ?? 0), q = pathPoint(s0, now, turns(s0, now, at)); let s = s0; const n = s.nodes[id];
  const [x, y] = q ? (() => { const g = pathPlace({ ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [MODK + m.id]: { ...r, "p.progress": [L(f, turns(s0, now, at) * 100)] } } } }, { ...m, p: { ...m.p, path: now } }, f), v = (k: string) => Number(r["p." + k]?.length ? valueAt(r["p." + k], f) : m.p[k] ?? 0); return [g[0] + v("ox"), g[1] + v("oy")]; })() : [n.t.x, n.t.y];
  s = putRows(s, m.id, { ...r, "p.path": put((r["p.path"]?.length ? r["p.path"] : [L(0, now, { o: "hold" })]).filter((k) => k.f < f), L(f, FREE, { o: "hold" })) }); if (m.p.part) s = setM(s, m.id, { part: false });
  s = setKey(setKey(s, id, "t.x", f, Math.round(x * 100) / 100), id, "t.y", f, Math.round(y * 100) / 100); return posed({ ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x, y } } as SceneNode } }, m.id, f);
}
/** progress in % -> 0..1 on the line; an open path starts again after each 100 */
export function turns(s: Scene, path: string, v: number): number { const n = s.nodes[path], u = v / 100; if (u >= 0 && u <= 1) return u; if (n?.kind === "shape" && (n.geom.type !== "path" || /z\s*$/i.test(n.geom.d))) return u; const k = ((u % 1) + 1) % 1; return k < 1e-9 ? 1 : k; }

// ---------------- the line itself ----------------
const LINE = "#2f9e44";
/** a path line is a helper: seen while you work, not in the film (routeShow = it is) */
export const isRoute = (s: Scene, n: SceneNode): boolean => { if (n.kind !== "shape") return false; const e = n.extra as { route?: 1 } | undefined; return !!e?.route || (n.stroke?.color === LINE && !!n.stroke.dash && (s.mods ?? []).some((m) => m.type === "path" && m.p.path === n.id)); };
export const inFilm = (n: SceneNode | undefined): boolean => !!(n?.extra as { routeShow?: 1 } | undefined)?.routeShow;
/** the scene without its helper lines (for the export) */
export function noRoutes(s: Scene): Scene { let nodes: Scene["nodes"] | null = null; for (const id in s.nodes) { const n = s.nodes[id]; if (n.visible && isRoute(s, n) && !inFilm(n)) { nodes ??= { ...s.nodes }; nodes[id] = { ...n, visible: false } as SceneNode; } } return nodes ? { ...s, nodes } : s; }
const smooth = (N: { x: number; y: number }[], closed: boolean): SubPath => ({ closed, nodes: N.map((p, i) => { const n = N.length, a = closed ? N[(i - 1 + n) % n] : N[Math.max(0, i - 1)], b = closed ? N[(i + 1) % n] : N[Math.min(n - 1, i + 1)], tx = (b.x - a.x) / 6, ty = (b.y - a.y) / 6, s0 = !closed && i === 0, e0 = !closed && i === n - 1; return { x: p.x, y: p.y, ix: s0 ? 0 : -tx, iy: s0 ? 0 : -ty, ox: e0 ? 0 : tx, oy: e0 ? 0 : ty }; }) });
/** the whole path: Smooth (one curve through all its points), Linear (straight between them), closed or open */
export function shapePath(s: Scene, path: Id, how: "smooth" | "linear" | "close" | "open" | "back"): Scene {
  const n = s.nodes[path]; if (n?.kind !== "shape" || n.geom.type !== "path") return s; const sp = parseD(n.geom.d).map((q): SubPath => { const N = q.nodes, c = how === "close" ? true : how === "open" ? false : q.closed; if (how === "back") return { closed: q.closed, nodes: [...N].reverse().map((v) => ({ x: v.x, y: v.y, ix: v.ox, iy: v.oy, ox: v.ix, oy: v.iy })) }; if (how === "linear") return { closed: c, nodes: N.map((v) => ({ x: v.x, y: v.y, ix: 0, iy: 0, ox: 0, oy: 0 })) }; if (how === "smooth") return smooth(N, c); return { closed: c, nodes: N }; });
  return { ...s, nodes: { ...s.nodes, [path]: { ...n, geom: { type: "path", d: toD(sp) } } } };
}
// ---------------- ready paths (Path Profiles) ----------------
export interface ReadyPath { id: string; name: string; closed?: boolean; len: number; pts: () => [number, number][]; ease?: (u: number) => number; follow?: 1 }      // points in a box about 2 wide round 0,0; the first = where it starts
const PI = Math.PI, arc = (n: number, f: (u: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i / (n - 1))), ring = (n: number, f: (u: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i / n));
export const READY_PATHS: ReadyPath[] = [
  { id: "line", name: "Straight", len: 72, pts: () => [[-1, 0], [1, 0]] },
  { id: "s", name: "S curve", len: 84, pts: () => arc(9, (u) => [-1 + 2 * u, -0.45 * Math.sin(u * PI * 2)]) },
  { id: "arch", name: "Throw (arch)", len: 48, pts: () => arc(7, (u) => [-1 + 2 * u, 0.55 - 2.4 * u * (1 - u) * 1.1]) },
  { id: "wave", name: "Waves", len: 120, pts: () => arc(17, (u) => [-1 + 2 * u, -0.22 * Math.sin(u * PI * 6)]) },
  { id: "zig", name: "Zigzag", len: 96, pts: () => Array.from({ length: 9 }, (_, i): [number, number] => [-1 + i / 4, i % 2 ? -0.28 : 0.28]) },
  { id: "bounce", name: "Bouncing ball", len: 96, pts: () => { const o: [number, number][] = []; let x = -1; for (const [w, h] of [[0.7, 0.95], [0.55, 0.6], [0.42, 0.34], [0.33, 0.16]]) { for (let k = 0; k < 6; k++) { const u = k / 6; o.push([x + w * u, 0.5 - h * 4 * u * (1 - u)]); } x += w; } o.push([x, 0.5]); return o; } },
  { id: "loop", name: "Looping", len: 96, pts: () => [[-1, 0.4], [-0.55, 0.42], [-0.1, 0.36], [0.27, 0.1], [0.3, -0.3], [0, -0.52], [-0.3, -0.3], [-0.27, 0.1], [0.1, 0.36], [0.55, 0.42], [1, 0.4]] },
  { id: "circle", name: "Circle", closed: true, len: 96, pts: () => ring(8, (u) => [-0.55 * Math.cos(u * PI * 2), -0.55 * Math.sin(u * PI * 2)]) },
  { id: "oval", name: "Oval", closed: true, len: 96, pts: () => ring(8, (u) => [-0.95 * Math.cos(u * PI * 2), -0.4 * Math.sin(u * PI * 2)]) },
  { id: "eight", name: "Figure 8", closed: true, len: 120, pts: () => ring(16, (u) => [-0.95 * Math.cos(u * PI * 2), -0.5 * Math.sin(u * PI * 4)]) },
  { id: "spiral", name: "Into a whirl", len: 144, pts: () => arc(25, (u) => { const r = 0.95 * (1 - u) + 0.03, a = PI + u * PI * 6; return [r * Math.cos(a), r * 0.75 * Math.sin(a)]; }) },
  { id: "heart", name: "Heart", closed: true, len: 120, pts: () => ring(20, (u) => { const a = u * PI * 2 + PI; return [0.05 * 16 * Math.pow(Math.sin(a), 3), -0.05 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; }) },
  { id: "leaf", name: "Falling leaf", len: 132, pts: () => arc(13, (u) => [0.6 * Math.sin(u * PI * 4) * (0.6 + 0.4 * u), -0.95 + 1.9 * u]) },
];
const angular = new Set(["line", "zig", "bounce"]);
export const readyD = (q: ReadyPath, w: number): string => { const p = q.pts().map(([x, y]) => ({ x: x * w, y: y * w })); if (q.id === "bounce") { const nodes = smooth(p, false).nodes.map((v, i, A) => { if (i % 6 || !i || i === A.length - 1) return v; const a = A[i - 1], b = A[i + 1]; return { ...v, ix: (a.x - v.x) / 3, iy: (a.y - v.y) / 3, ox: (b.x - v.x) / 3, oy: (b.y - v.y) / 3 }; }); return toD([{ closed: false, nodes }]); } return toD([angular.has(q.id) ? { closed: false, nodes: p.map((v) => ({ ...v, ix: 0, iy: 0, ox: 0, oy: 0 })) } : smooth(p, !!q.closed)]); };
export function newPathNode(s: Scene, name: string, d: string, x = 0, y = 0): ShapeNode { const ref = s.frame?.h || 1080; return { id: uid("n"), kind: "shape", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill: null, stroke: { color: LINE, width: Math.max(2, ref / 400), dash: Math.max(6, ref / 120) }, extra: { route: 1 } as never }; }
/** a ready path for this object: it starts where the object is and the object goes along it once (closed: comes back) */
export function useReady(s: Scene, id: Id, rid: string, f: number): { scene: Scene; path: Id } | null {
  const q = READY_PATHS.find((z) => z.id === rid), n = s.nodes[id]; if (!q || !n) return null; const w = s.frame.w * 0.32, a = q.pts()[0]; let P = newPathNode(s, q.name, readyD(q, w)); const [wx, wy] = placeOf(s, id);
  P = { ...P, t: { ...P.t, x: wx - a[0] * w, y: wy - a[1] * w } }; let o = addNodes(s, [P], null); o = pickPath(o, id, P.id, f); o = progressKey(o, id, f + q.len, 100); const A = o.anim!; o = { ...o, anim: { ...A, frames: Math.max(A.frames, f + q.len) } };
  return { scene: progressPose(o, id, f), path: P.id };
}
const progressPose = (s: Scene, id: Id, f: number): Scene => { const m = routeOf(s, id); return m ? posed(s, m.id, f) : s; };
const placeOf = (s: Scene, id: Id): [number, number] => { let x = s.nodes[id].t.x, y = s.nodes[id].t.y, p = s.nodes[id].parent; while (p && s.nodes[p]) { const t = s.nodes[p].t, c = Math.cos((t.rot * PI) / 180), q = Math.sin((t.rot * PI) / 180), X = x * t.sx, Y = y * t.sy; x = t.x + X * c - Y * q; y = t.y + X * q + Y * c; p = s.nodes[p].parent; } return [x, y]; };
