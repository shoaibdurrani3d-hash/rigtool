// MP-2 Convert to Path (Cartoon Animator: select a recorded take's transform keys > right-click > Convert to Path): the object's keyed
// travel becomes an editable pen path and the object follows it (a "Path follow" modifier, core/mods.ts) at the take's own timing
// ("Follow path keys": Path progress keys). The path is an ordinary shape - move its points with the Direct select tool, add points
// with the Pen. Path Properties (ui/motionPilot.tsx): progression, follow path, offsets, reset, detach.
import type { Id, Scene, ShapeNode } from "./types";
import { MODK, newAnim, valueAt, type Key } from "./anim";
import { addNodes, uid } from "./doc";
import { affApply, affInv, worldAff, type Aff } from "./geom";
import { newMod, pathPoint, type Modifier } from "./mods";
import { toD, type SubPath } from "./paths";
import { thinKeys } from "./pilot";

// where on its path an object is at frame f (its parent's space, without the offset): the progress keys, else the progress setting
export function pathPlace(s: Scene, m: Modifier, f: number): [number, number] {
  const T = s.anim?.tracks[MODK + m.id], pk = T?.["p.progress"], jk = T?.["p.path"], u0 = (pk?.length ? Number(valueAt(pk, f)) : Number(m.p.progress ?? 0)) / 100, pid = String(jk?.length ? valueAt(jk, f) : m.p.path), pn = s.nodes[pid], u = u0 >= 0 && u0 <= 1 ? u0 : pn?.kind === "shape" && (pn.geom.type !== "path" || /z\s*$/i.test(pn.geom.d)) ? u0 : ((u0 % 1) + 1) % 1 || 1, q = pathPoint(s, pid, u), n = s.nodes[m.targets[0]];
  if (!q || !n) return [n?.t.x ?? 0, n?.t.y ?? 0];
  const par = n.parent ? s.nodes[n.parent] : null; return par ? affApply(affInv(worldAff(s, par, false)), q.x, q.y) : [q.x, q.y];
}
export const pathModOf = (s: Scene, id: Id): Modifier | undefined => (s.mods ?? []).find((m) => m.type === "path" && m.on && m.targets[0] === id && !!m.p.path && !!s.nodes[String(m.p.path)]);
const ID: Aff = [1, 0, 0, 1, 0, 0];
// the fewest points that keep a polyline within tol (the distance to the SEGMENT between two kept points, so the far end of a there-and-back
// run and the far side of a loop are kept)
function simplify(pts: [number, number][], tol: number): number[] {
  const keep = new Set([0, pts.length - 1]);
  const rdp = (a: number, b: number) => { let worst = -1, wd = tol; const [ax, ay] = pts[a], [bx, by] = pts[b], vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
    for (let i = a + 1; i < b; i++) { const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((pts[i][0] - ax) * vx + (pts[i][1] - ay) * vy) / l2)) : 0, d = Math.hypot(pts[i][0] - ax - vx * t, pts[i][1] - ay - vy * t); if (d > wd) { wd = d; worst = i; } }
    if (worst >= 0) { rdp(a, worst); keep.add(worst); rdp(worst, b); } };
  rdp(0, pts.length - 1);
  return [...keep].sort((a, b) => a - b);
}
// the frames [a, b] whose position keys are meant: the given range, else every position key
export function takeRange(s: Scene, id: Id, f0?: number, f1?: number): [number, number] | null {
  const tr = s.anim?.tracks[id], fs = [...(tr?.["t.x"] ?? []), ...(tr?.["t.y"] ?? [])].map((k) => k.f).filter((f) => (f0 === undefined || f >= f0) && (f1 === undefined || f <= f1));
  if (fs.length < 2) return null; const a = Math.min(...fs), b = Math.max(...fs); return b > a ? [a, b] : null;
}
export function takeToPath(s: Scene, id: Id, f0?: number, f1?: number): { scene: Scene; path: Id; mod: string } | null {
  const n = s.nodes[id], rg = takeRange(s, id, f0, f1); if (!n || !rg) return null; const [a, b] = rg, tr = s.anim!.tracks[id], kx = tr["t.x"], ky = tr["t.y"];
  const P = n.parent && s.nodes[n.parent] ? worldAff(s, s.nodes[n.parent], false) : ID, at = (f: number): [number, number] => affApply(P, kx?.length ? Number(valueAt(kx, f)) : n.t.x, ky?.length ? Number(valueAt(ky, f)) : n.t.y);
  const pts: [number, number][] = []; for (let f = a; f <= b; f++) pts.push(at(f));
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (len < 1) return null;      // it never moved
  const ref = s.frame?.h || 1080, idx = simplify(pts, ref * 0.006), C = idx.map((i) => pts[i]);
  const sp: SubPath = { closed: false, nodes: C.map((p, i) => { const q0 = C[Math.max(0, i - 1)], q1 = C[Math.min(C.length - 1, i + 1)], tx = (q1[0] - q0[0]) / 6, ty = (q1[1] - q0[1]) / 6, end = i === 0 || i === C.length - 1; return { x: p[0], y: p[1], ix: end && i === 0 ? 0 : -tx, iy: end && i === 0 ? 0 : -ty, ox: end && i > 0 ? 0 : tx, oy: end && i > 0 ? 0 : ty }; }) };
  const pid = uid("n"), shape: ShapeNode = { id: pid, kind: "shape", name: n.name + " path", parent: null, visible: true, locked: false, opacity: 1, depth: n.depth, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: toD([sp]) }, fill: null, stroke: { color: "#2f9e44", width: Math.max(2, ref / 400), dash: Math.max(6, ref / 120) }, extra: { route: 1 } as never };
  let out = addNodes(s, [shape], null);
  // Path progress at every frame (it passes where it was at the same frame), thinned to keys. Each frame is matched on ITS OWN stretch of
  // the path (between the two path points its frame lies between), going forward only - a path that runs back over itself or crosses
  // itself keeps its order. The samples are the Path follow modifier's own (16 a segment, core/mods.ts pathOf).
  const Nn = sp.nodes, smp: [number, number][] = [];
  for (let i = 0; i < Nn.length - 1; i++) { const A = Nn[i], B = Nn[i + 1]; for (let k = 0; k < 16; k++) { const t = k / 16, u = 1 - t; smp.push([u * u * u * A.x + 3 * u * u * t * (A.x + A.ox) + 3 * u * t * t * (B.x + B.ix) + t * t * t * B.x, u * u * u * A.y + 3 * u * u * t * (A.y + A.oy) + 3 * u * t * t * (B.y + B.iy) + t * t * t * B.y]); } }
  smp.push([Nn[Nn.length - 1].x, Nn[Nn.length - 1].y]);
  const cum = [0]; for (let i = 1; i < smp.length; i++) cum.push(cum[i - 1] + Math.hypot(smp[i][0] - smp[i - 1][0], smp[i][1] - smp[i - 1][1]));
  const total = cum[cum.length - 1] || 1, prog: number[] = []; let arc = 0, k = 0;
  for (let j = 0; j < pts.length; j++) {
    while (k < idx.length - 2 && j > idx[k + 1]) k++;
    let best = Infinity, at = arc; const [x, y] = pts[j];
    for (let m = k * 16; m < (k + 1) * 16; m++) { const P0 = smp[m], P1 = smp[m + 1], vx = P1[0] - P0[0], vy = P1[1] - P0[1], l2 = vx * vx + vy * vy; const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - P0[0]) * vx + (y - P0[1]) * vy) / l2)) : 0, d = Math.hypot(x - P0[0] - vx * t, y - P0[1] - vy * t), a2 = cum[m] + (cum[m + 1] - cum[m]) * t; if (a2 >= arc - 1e-9 && d < best) { best = d; at = a2; } }
    arc = Math.max(arc, at); prog.push((arc / total) * 100);
  }
  prog[0] = 0; prog[prog.length - 1] = 100;
  const pk: Key[] = thinKeys(prog, 0.12).map((k) => ({ ...k, f: k.f + a }));
  const m = newMod("path", [id]); m.name = "Path: " + shape.name; m.p = { ...m.p, path: pid, auto: false, speed: 0, progress: 0, orient: false, oax: "x", spread: 0, ox: 0, oy: 0, oz: 0, orot: 0, osw: 100, osh: 100, keysOn: true, pk: JSON.stringify(pk), f0: a, f1: b, pose: true };
  const A = out.anim ?? newAnim(), ntr = { ...A.tracks[id] }, cut = (ks: Key[] | undefined) => (ks ?? []).filter((k) => k.f < a || k.f > b);
  for (const p of ["t.x", "t.y"]) { const left = cut(ntr[p]); if (left.length) ntr[p] = left; else delete ntr[p]; }
  const tracks = { ...A.tracks, [MODK + m.id]: { "p.progress": pk } }; if (Object.keys(ntr).length) tracks[id] = ntr; else delete tracks[id];
  if (ntr["t.x"]?.length || ntr["t.y"]?.length) m.p.part = true;      // only some of its keys were converted: the others still rule outside these frames
  out = { ...out, mods: [...(out.mods ?? []), m], anim: { ...A, tracks } };
  return { scene: out, path: pid, mod: m.id };
}
const setP = (s: Scene, mid: string, patch: Modifier["p"]): Scene => ({ ...s, mods: (s.mods ?? []).map((m) => (m.id === mid ? { ...m, p: { ...m.p, ...patch } } : m)) });
// Follow path keys: on = it passes each point at the frame the take did; off = one even run from the take's first frame to its last
export function followPathKeys(s: Scene, mid: string, on: boolean): Scene {
  const m = (s.mods ?? []).find((q) => q.id === mid); if (!m || !s.anim) return s; let pk: Key[] = []; try { pk = JSON.parse(String(m.p.pk ?? "[]")); } catch { pk = []; }
  const a = Number(m.p.f0 ?? pk[0]?.f ?? 0), b = Number(m.p.f1 ?? pk[pk.length - 1]?.f ?? a + 24);
  const keys: Key[] = on && pk.length > 1 ? pk : [{ f: a, v: 0, i: "linear", o: "linear" }, { f: b, v: 100, i: "linear", o: "linear" }];
  return { ...setP(s, mid, { keysOn: on }), anim: { ...s.anim, tracks: { ...s.anim.tracks, [MODK + mid]: { ...(s.anim.tracks[MODK + mid] ?? {}), "p.progress": keys } } } };
}
// pick another path for the object (any pen path / shape): it keeps its progress keys
export const setPathOf = (s: Scene, mid: string, pathId: Id): Scene => (s.nodes[pathId]?.kind === "shape" ? setP(s, mid, { path: pathId }) : s);
export const resetPathOffset = (s: Scene, mid: string): Scene => { const t = s.anim?.tracks[MODK + mid]; let out = setP(s, mid, { ox: 0, oy: 0, oz: 0, orot: 0, osw: 100, osh: 100 });
  if (t && out.anim) { const nt = { ...t }; for (const p of ["p.ox", "p.oy", "p.oz", "p.orot", "p.osw", "p.osh"]) delete nt[p]; const tracks = { ...out.anim.tracks }; if (Object.keys(nt).length) tracks[MODK + mid] = nt; else delete tracks[MODK + mid]; out = { ...out, anim: { ...out.anim, tracks } }; }
  return out; };
// Detach From Path: the object stays where it is now and no longer follows (the path itself stays in the scene)
export function detachPath(s: Scene, mid: string): Scene {
  const m = (s.mods ?? []).find((q) => q.id === mid); if (!m) return s; const id = m.targets[0], n = s.nodes[id]; let out: Scene = { ...s, mods: (s.mods ?? []).filter((q) => q.id !== mid) };
  if (out.anim?.tracks[MODK + mid]) { const tracks = { ...out.anim.tracks }; delete tracks[MODK + mid]; out = { ...out, anim: { ...out.anim, tracks } }; }
  const q = n ? pathPoint(s, String(m.p.path), Number(m.p.progress ?? 0) / 100) : null;
  if (n && q) { const P = n.parent && s.nodes[n.parent] ? worldAff(s, s.nodes[n.parent], false) : ID, d = P[0] * P[3] - P[1] * P[2] || 1, x = q.x - P[4], y = q.y - P[5];
    out = { ...out, nodes: { ...out.nodes, [id]: { ...n, t: { ...n.t, x: (x * P[3] - y * P[2]) / d + Number(m.p.ox ?? 0), y: (y * P[0] - x * P[1]) / d + Number(m.p.oy ?? 0) } } } }; }
  return out;
}
